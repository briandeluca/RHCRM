import { Injectable, Logger } from '@nestjs/common';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { AuditLogService } from '../audit-log/audit-log.service';

// The external ID field name on Company for each system
const SYSTEM_FIELD_MAP: Record<string, string> = {
  stripe: 'stripeCustomerId',
  'license-db': 'trhOrgId',
  hubspot: 'hubspotCompanyId',
};

export interface LinkAttempt {
  system: string;
  externalId: string;
  externalName?: string;
  email?: string;
  domain?: string;
}

export interface LinkResult {
  matched: boolean;
  companyId: string | null;
  companyName: string | null;
  matchMethod: 'external-id' | 'domain' | 'exact-name' | 'none';
  autoLinked: boolean;
}

@Injectable()
export class CompanyLinkerService {
  private readonly logger = new Logger(CompanyLinkerService.name);

  constructor(
    private twentyApi: TwentyApiService,
    private auditLog: AuditLogService,
  ) {}

  // Extract domain from email address
  extractDomain(email: string): string | null {
    const parts = email.split('@');
    if (parts.length !== 2) return null;
    const domain = parts[1].toLowerCase().trim();
    // Skip generic email providers
    const generic = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'live.com', 'aol.com', 'icloud.com', 'mail.com', 'protonmail.com'];
    if (generic.includes(domain)) return null;
    return domain;
  }

  // Main linking method: tries external ID → domain → exact name
  async resolveCompany(attempt: LinkAttempt): Promise<LinkResult> {
    const fieldName = SYSTEM_FIELD_MAP[attempt.system];
    if (!fieldName) {
      this.logger.warn(`Unknown system: ${attempt.system}`);
      return { matched: false, companyId: null, companyName: null, matchMethod: 'none', autoLinked: false };
    }

    // Tier 1: Direct lookup by external ID field
    const byId = await this.twentyApi.findCompanyByField(fieldName, attempt.externalId);
    if (byId) {
      return {
        matched: true,
        companyId: byId.id as string,
        companyName: byId.name as string,
        matchMethod: 'external-id',
        autoLinked: false, // Already linked, no action needed
      };
    }

    // Tier 2: Domain-based matching
    const domain = attempt.domain || (attempt.email ? this.extractDomain(attempt.email) : null);
    if (domain) {
      const byDomain = await this.twentyApi.findCompanyByField('domain', domain);
      if (byDomain) {
        // Auto-link: set the external ID on this company
        await this.twentyApi.updateCompany(byDomain.id as string, { [fieldName]: attempt.externalId });
        await this.auditLog.log('company', byDomain.id as string, 'auto-link', attempt.system, {
          matchMethod: 'domain',
          domain,
          externalId: attempt.externalId,
          externalName: attempt.externalName,
        });

        this.logger.log(`Auto-linked ${attempt.system}:${attempt.externalId} → company ${byDomain.id} via domain "${domain}"`);

        return {
          matched: true,
          companyId: byDomain.id as string,
          companyName: byDomain.name as string,
          matchMethod: 'domain',
          autoLinked: true,
        };
      }
    }

    // Tier 3: Exact name match
    if (attempt.externalName) {
      const byName = await this.twentyApi.findCompanyByField('name', attempt.externalName);
      if (byName) {
        // Auto-link: set the external ID on this company
        await this.twentyApi.updateCompany(byName.id as string, { [fieldName]: attempt.externalId });
        await this.auditLog.log('company', byName.id as string, 'auto-link', attempt.system, {
          matchMethod: 'exact-name',
          externalName: attempt.externalName,
          externalId: attempt.externalId,
        });

        this.logger.log(`Auto-linked ${attempt.system}:${attempt.externalId} → company ${byName.id} via exact name "${attempt.externalName}"`);

        return {
          matched: true,
          companyId: byName.id as string,
          companyName: byName.name as string,
          matchMethod: 'exact-name',
          autoLinked: true,
        };
      }
    }

    // No match found
    this.logger.debug(`No match for ${attempt.system}:${attempt.externalId} (name="${attempt.externalName}", domain="${domain}")`);
    return { matched: false, companyId: null, companyName: null, matchMethod: 'none', autoLinked: false };
  }

  // Batch link: link all customers from an external system
  async bulkLink(attempts: LinkAttempt[]): Promise<{ linked: number; unmatched: number; alreadyLinked: number }> {
    const stats = { linked: 0, unmatched: 0, alreadyLinked: 0 };

    for (const attempt of attempts) {
      const result = await this.resolveCompany(attempt);
      if (result.matched && result.autoLinked) {
        stats.linked++;
      } else if (result.matched && !result.autoLinked) {
        stats.alreadyLinked++;
      } else {
        stats.unmatched++;
      }
    }

    this.logger.log(`Bulk link complete: ${stats.linked} linked, ${stats.alreadyLinked} already linked, ${stats.unmatched} unmatched`);
    return stats;
  }
}
