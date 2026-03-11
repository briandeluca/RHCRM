import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { CompanyLinkerService } from '../company-linker/company-linker.service';
import { IntegrationConfigService } from '../../admin/integration-config.service';

const SOURCE = 'stripe';

interface TwentyRecord {
  id: string;
  [key: string]: unknown;
}

@Injectable()
export class StripeService implements OnModuleInit {
  private readonly logger = new Logger(StripeService.name);
  private stripe!: Stripe;

  constructor(
    private config: ConfigService,
    private twentyApi: TwentyApiService,
    private auditLog: AuditLogService,
    private syncStatus: SyncStatusService,
    private companyLinker: CompanyLinkerService,
    private integrationConfig: IntegrationConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const { config: resolved, source } = await this.integrationConfig.resolveConfig('stripe-enrichment');
    const secretKey = resolved?.secretKey;
    if (secretKey) {
      this.stripe = new Stripe(secretKey);
      this.logger.log(`Stripe integration active (config from ${source})`);
    } else {
      this.logger.warn('Stripe API key not configured — integration inactive');
    }
  }

  // Resolve a Stripe customer to a Twenty company, with auto-link fallback
  private async resolveCompany(customerId: string): Promise<TwentyRecord | null> {
    // Tier 1: direct lookup by stripeCustomerId
    const direct = await this.twentyApi.findCompanyByField('stripeCustomerId', customerId);
    if (direct) return direct;

    // Tier 2+: use CompanyLinker (domain, name matching) with Stripe customer metadata
    try {
      const customer = await this.stripe.customers.retrieve(customerId);
      if (customer.deleted) return null;

      const result = await this.companyLinker.resolveCompany({
        system: 'stripe',
        externalId: customerId,
        externalName: customer.name || undefined,
        email: customer.email || undefined,
      });

      if (result.matched && result.companyId) {
        // CompanyLinker already set the stripeCustomerId on the company
        return { id: result.companyId, name: result.companyName } as TwentyRecord;
      }
    } catch (err) {
      this.logger.warn(`CompanyLinker fallback failed for ${customerId}: ${err}`);
    }

    return null;
  }

  // ── MRR Computation ──────────────────────────────────────────────

  computeMRR(subscription: Stripe.Subscription): number {
    let mrr = 0;
    for (const item of subscription.items.data) {
      const amount = (item.price.unit_amount ?? 0) / 100;
      const qty = item.quantity ?? 1;
      const interval = item.price.recurring?.interval;
      const count = item.price.recurring?.interval_count ?? 1;
      if (interval === 'month') mrr += (amount * qty) / count;
      else if (interval === 'year') mrr += (amount * qty) / (12 * count);
    }
    return Math.round(mrr * 100) / 100;
  }

  // ── Event Handlers ───────────────────────────────────────────────

  async handleSubscriptionEvent(data: Record<string, unknown>): Promise<void> {
    const sub = data as unknown as Stripe.Subscription;
    const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
    if (!customerId) {
      this.logger.warn('Subscription event missing customer ID');
      return;
    }

    // Find company by Stripe customer ID (with auto-link fallback)
    const company = await this.resolveCompany(customerId);
    if (!company) {
      this.logger.warn(`No company found for Stripe customer ${customerId}`);
      return;
    }

    // Fetch the full subscription from Stripe API for accurate data
    let fullSub: Stripe.Subscription;
    try {
      fullSub = await this.stripe.subscriptions.retrieve(sub.id, { expand: ['items.data.price'] });
    } catch {
      fullSub = sub;
    }

    const mrr = this.computeMRR(fullSub);
    const arr = Math.round(mrr * 12 * 100) / 100;
    const status = fullSub.status;
    const renewalDate = fullSub.current_period_end
      ? new Date(fullSub.current_period_end * 1000).toISOString()
      : '';

    // Determine payment term from first line item
    const firstInterval = fullSub.items?.data?.[0]?.price?.recurring?.interval || '';
    const paymentTerm = firstInterval === 'year' ? 'ANNUAL' : firstInterval === 'month' ? 'MONTHLY' : '';

    const updates: Record<string, unknown> = {
      mrr: { amountMicros: Math.round(mrr * 1000000), currencyCode: 'CAD' },
      arr: { amountMicros: Math.round(arr * 1000000), currencyCode: 'CAD' },
      renewalDate,
      paymentTerm,
      churnRisk: status === 'past_due' || status === 'unpaid',
    };

    await this.twentyApi.updateCompany(company.id, updates);
    await this.auditLog.log('company', company.id, 'stripe-subscription-update', SOURCE, {
      stripeSubscriptionId: sub.id,
      mrr,
      arr,
      status,
    });

    this.logger.log(`Updated company ${company.id}: MRR=$${mrr}, ARR=$${arr}, status=${status}`);
  }

  async handleSubscriptionDeleted(data: Record<string, unknown>): Promise<void> {
    const sub = data as unknown as Stripe.Subscription;
    const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
    if (!customerId) return;

    const company = await this.resolveCompany(customerId);
    if (!company) return;

    const updates: Record<string, unknown> = {
      mrr: { amountMicros: 0, currencyCode: 'CAD' },
      arr: { amountMicros: 0, currencyCode: 'CAD' },
      churnRisk: true,
    };

    await this.twentyApi.updateCompany(company.id, updates);
    await this.auditLog.log('company', company.id, 'stripe-subscription-deleted', SOURCE, {
      stripeSubscriptionId: sub.id,
    });

    this.logger.log(`Subscription deleted for company ${company.id}, MRR/ARR zeroed`);
  }

  async handlePaymentFailed(data: Record<string, unknown>): Promise<void> {
    const invoice = data as unknown as Stripe.Invoice;
    const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
    if (!customerId) return;

    const company = await this.resolveCompany(customerId);
    if (!company) return;

    await this.twentyApi.updateCompany(company.id, { churnRisk: true });
    await this.auditLog.log('company', company.id, 'stripe-payment-failed', SOURCE, {
      invoiceId: invoice.id,
      amountDue: invoice.amount_due,
    });

    this.logger.warn(`Payment failed for company ${company.id}, churn_risk flagged`);
  }

  async handlePaymentSucceeded(data: Record<string, unknown>): Promise<void> {
    const invoice = data as unknown as Stripe.Invoice;
    const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
    if (!customerId) return;

    const company = await this.resolveCompany(customerId);
    if (!company) return;

    await this.twentyApi.updateCompany(company.id, { churnRisk: false });
    await this.auditLog.log('company', company.id, 'stripe-payment-succeeded', SOURCE, {
      invoiceId: invoice.id,
      amountPaid: invoice.amount_paid,
    });

    this.logger.log(`Payment succeeded for company ${company.id}, churn_risk cleared`);
  }

  // ── Daily Enrichment ─────────────────────────────────────────────

  async runDailyEnrichment(): Promise<{ updated: number; errors: number }> {
    const stats = { updated: 0, errors: 0 };

    try {
      // Iterate through all Stripe customers and reconcile
      let hasMore = true;
      let startingAfter: string | undefined;

      while (hasMore) {
        const customers = await this.stripe.customers.list({
          limit: 100,
          starting_after: startingAfter,
        });

        for (const customer of customers.data) {
          try {
            const company = await this.twentyApi.findCompanyByField('stripeCustomerId', customer.id);
            if (!company) continue;

            // Get active subscriptions for this customer
            const subs = await this.stripe.subscriptions.list({
              customer: customer.id,
              status: 'active',
              limit: 10,
            });

            let totalMRR = 0;
            let latestRenewal = '';
            let paymentTerm = '';

            for (const sub of subs.data) {
              totalMRR += this.computeMRR(sub);
              const endDate = new Date(sub.current_period_end * 1000).toISOString();
              if (endDate > latestRenewal) latestRenewal = endDate;
              const interval = sub.items.data[0]?.price?.recurring?.interval || '';
              if (!paymentTerm) paymentTerm = interval === 'year' ? 'ANNUAL' : 'MONTHLY';
            }

            const totalARR = Math.round(totalMRR * 12 * 100) / 100;
            totalMRR = Math.round(totalMRR * 100) / 100;

            await this.twentyApi.updateCompany(company.id, {
              mrr: { amountMicros: Math.round(totalMRR * 1000000), currencyCode: 'CAD' },
              arr: { amountMicros: Math.round(totalARR * 1000000), currencyCode: 'CAD' },
              renewalDate: latestRenewal,
              paymentTerm,
              churnRisk: customer.delinquent || false,
            });

            stats.updated++;
          } catch (err) {
            stats.errors++;
            this.logger.error(`Enrichment failed for customer ${customer.id}: ${err}`);
          }
        }

        hasMore = customers.has_more;
        if (customers.data.length > 0) {
          startingAfter = customers.data[customers.data.length - 1].id;
        }
      }

      await this.syncStatus.markSuccess('stripe-enrichment');
      this.logger.log(`Daily enrichment: ${stats.updated} updated, ${stats.errors} errors`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.syncStatus.markError('stripe-enrichment', msg);
      this.logger.error(`Daily enrichment failed: ${msg}`);
    }

    return stats;
  }
}
