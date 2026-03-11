import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'crypto';
import { IntegrationConfigEntity } from './integration-config.entity';
import {
  INTEGRATION_REGISTRY,
  getIntegrationMeta,
} from '../integrations/integration-registry';

const ALGO = 'aes-256-gcm';

@Injectable()
export class IntegrationConfigService {
  private readonly log = new Logger(IntegrationConfigService.name);
  private readonly encKey: Buffer;

  constructor(
    @InjectRepository(IntegrationConfigEntity)
    private readonly repo: Repository<IntegrationConfigEntity>,
    private readonly config: ConfigService,
  ) {
    const secret = this.config.get<string>('env.appSecret') || 'trh-sidecar-default-secret';
    this.encKey = createHash('sha256').update(secret).digest();
  }

  // --- Encryption helpers ---

  private encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGO, this.encKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    // Format: base64(iv):base64(tag):base64(encrypted)
    return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  private decrypt(ciphertext: string): string {
    const [ivB64, tagB64, encB64] = ciphertext.split(':');
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const encrypted = Buffer.from(encB64, 'base64');
    const decipher = createDecipheriv(ALGO, this.encKey, iv);
    decipher.setAuthTag(tag);
    return decipher.update(encrypted) + decipher.final('utf8');
  }

  // --- CRUD ---

  async getConfig(name: string): Promise<Record<string, string> | null> {
    const entity = await this.repo.findOneBy({ integrationName: name });
    if (!entity?.configData) return null;
    try {
      return JSON.parse(this.decrypt(entity.configData));
    } catch {
      this.log.error(`Failed to decrypt config for ${name}`);
      return null;
    }
  }

  async getEntity(name: string): Promise<IntegrationConfigEntity | null> {
    return this.repo.findOneBy({ integrationName: name });
  }

  async saveConfig(
    name: string,
    data: Record<string, string>,
    isEnabled: boolean,
    updatedBy?: string,
  ): Promise<IntegrationConfigEntity> {
    let entity = await this.repo.findOneBy({ integrationName: name });
    if (!entity) {
      entity = this.repo.create({ integrationName: name });
    }
    entity.configData = this.encrypt(JSON.stringify(data));
    entity.isEnabled = isEnabled;
    entity.updatedBy = updatedBy;
    return this.repo.save(entity);
  }

  async deleteConfig(name: string): Promise<void> {
    await this.repo.delete({ integrationName: name });
  }

  /**
   * Returns masked config for API responses.
   * Passwords/keys show first 6 chars + ••••
   */
  async getMaskedConfig(name: string): Promise<Record<string, string> | null> {
    const raw = await this.getConfig(name);
    if (!raw) return null;

    const meta = getIntegrationMeta(name);
    if (!meta) return raw;

    const masked: Record<string, string> = {};
    for (const [key, val] of Object.entries(raw)) {
      const field = meta.fields.find((f) => f.key === key);
      if (field?.type === 'password' && val.length > 6) {
        masked[key] = val.substring(0, 6) + '••••';
      } else {
        masked[key] = val;
      }
    }
    return masked;
  }

  /**
   * Resolve config for runtime use: DB first (if enabled), then env fallback.
   * Returns the effective config and its source ('db' | 'env' | null).
   */
  async resolveConfig(
    name: string,
  ): Promise<{ config: Record<string, string> | null; source: 'db' | 'env' | null }> {
    // Try DB first (only if enabled — for runtime use)
    const entity = await this.repo.findOneBy({ integrationName: name });
    if (entity?.configData && entity.isEnabled) {
      try {
        const config = JSON.parse(this.decrypt(entity.configData));
        return { config, source: 'db' };
      } catch {
        this.log.error(`Failed to decrypt DB config for ${name}, falling back to env`);
      }
    }

    // Env fallback
    const envConfig = this.getEnvFallback(name);
    if (envConfig) {
      return { config: envConfig, source: 'env' };
    }

    return { config: null, source: null };
  }

  /**
   * Check connection status for all integrations.
   * "Connected" means credentials are saved (DB or env), regardless of enabled flag.
   */
  async getConnectionStatuses(): Promise<
    Record<string, { isConnected: boolean; source: 'db' | 'env' | null }>
  > {
    const statuses: Record<string, { isConnected: boolean; source: 'db' | 'env' | null }> = {};

    for (const meta of Object.values(INTEGRATION_REGISTRY)) {
      if (meta.type === 'webhook-only') {
        statuses[meta.name] = { isConnected: true, source: null };
        continue;
      }

      // Check DB config (regardless of isEnabled — config exists = connected)
      const dbConfig = await this.getConfig(meta.name);
      if (dbConfig) {
        const hasRequired = meta.fields
          .filter((f) => f.required)
          .every((f) => dbConfig[f.key] && dbConfig[f.key].length > 0);
        if (hasRequired) {
          statuses[meta.name] = { isConnected: true, source: 'db' };
          continue;
        }
      }

      // Check env fallback
      const envConfig = this.getEnvFallback(meta.name);
      if (envConfig) {
        const hasRequired = meta.fields
          .filter((f) => f.required)
          .every((f) => envConfig[f.key] && envConfig[f.key].length > 0);
        statuses[meta.name] = { isConnected: hasRequired, source: 'env' };
      } else {
        statuses[meta.name] = { isConnected: false, source: null };
      }
    }

    return statuses;
  }

  // --- Env var fallback mapping ---

  private getEnvFallback(name: string): Record<string, string> | null {
    const map: Record<string, () => Record<string, string> | null> = {
      'stripe-enrichment': () => {
        const key = this.config.get<string>('env.stripeSecretKey');
        return key ? { secretKey: key, webhookSecret: this.config.get<string>('env.stripeWebhookSecret') || '' } : null;
      },
      'fireflies': () => {
        const key = this.config.get<string>('env.firefliesApiKey');
        return key ? { apiKey: key } : null;
      },
      'customerio': () => {
        const siteId = this.config.get<string>('env.customerioSiteId');
        const apiKey = this.config.get<string>('env.customerioApiKey');
        return siteId && apiKey ? { siteId, apiKey } : null;
      },
      'stape-sgtm': () => {
        const domain = this.config.get<string>('env.stapeSgtmDomain');
        return domain ? { sgtmDomain: domain } : null;
      },
      'ai-enrichment': () => {
        const key = this.config.get<string>('env.anthropicApiKey');
        return key ? { anthropicApiKey: key } : null;
      },
      'license-db': () => {
        const user = this.config.get<string>('env.licenseDbUser');
        const pw = this.config.get<string>('env.licenseDbPassword');
        return user && pw
          ? {
              server: this.config.get<string>('env.licenseDbServer') || '',
              port: String(this.config.get<number>('env.licenseDbPort') || 1433),
              database: this.config.get<string>('env.licenseDbDatabase') || '',
              user,
              password: pw,
            }
          : null;
      },
      'gtm-tracking': () => {
        const id = this.config.get<string>('env.gtmContainerId');
        return id ? { containerId: id } : null;
      },
    };

    const resolver = map[name];
    return resolver ? resolver() : null;
  }
}
