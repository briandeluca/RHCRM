import { Injectable, Logger } from '@nestjs/common';

import { TwentyApiService } from '../../twenty-api/twenty-api.service';

export type RelatedDataSource = {
  name: string;
  source: 'relation' | 'related_records' | 'notes' | 'activities';
  // For 'relation' source
  relation?: string;
  fields?: string[];
  // For 'related_records' source
  entity?: string;
  relation_field?: string;
  filter?: Record<string, unknown>;
  // Common
  limit?: number;
  sort?: string;
};

export type ContextConfig = {
  include_record: boolean;
  related_data?: RelatedDataSource[];
};

@Injectable()
export class ContextAssemblerService {
  private readonly logger = new Logger(ContextAssemblerService.name);

  constructor(private readonly twentyApi: TwentyApiService) {}

  async assemble(
    entityType: string,
    entityId: string,
    config: ContextConfig,
  ): Promise<Record<string, unknown>> {
    const context: Record<string, unknown> = {};

    // 1. Fetch the target record
    if (config.include_record) {
      try {
        context.record = await this.getRecord(entityType, entityId);
      } catch (error) {
        this.logger.warn(`Failed to fetch target record ${entityType}/${entityId}: ${(error as Error).message}`);
        context.record = { id: entityId, _error: 'Failed to fetch record' };
      }
    }

    // 2. Fetch each related data source
    for (const source of config.related_data || []) {
      try {
        context[source.name] = await this.fetchRelatedData(source, entityId, context);
      } catch (error) {
        this.logger.warn(`Failed to fetch related data '${source.name}': ${(error as Error).message}`);
        context[source.name] = null;
      }
    }

    return context;
  }

  private async fetchRelatedData(
    source: RelatedDataSource,
    entityId: string,
    context: Record<string, unknown>,
  ): Promise<unknown> {
    switch (source.source) {
      case 'relation': {
        // Follow FK to related record
        const record = context.record as Record<string, unknown> | undefined;
        const relatedId = record?.[source.relation || ''] as string | undefined;

        if (!relatedId) return null;

        const relatedEntity = this.inferEntityFromRelation(source.relation || '');

        return this.getRecord(relatedEntity, relatedId, source.fields);
      }

      case 'related_records': {
        // Query records that reference this entity
        const entityPlural = this.getEntityPlural(source.entity || '');
        const limit = source.limit || 10;

        let filterStr = `${source.relation_field || 'id'}[eq]:${entityId}`;

        // Add optional filter conditions
        if (source.filter) {
          const extra = this.buildFilterString(source.filter);

          if (extra) filterStr += `&filter=${encodeURIComponent(extra)}`;
        }

        const res = await this.twentyApi.restGet<{
          data: Record<string, unknown[]>;
        }>(
          `/${entityPlural}?filter=${encodeURIComponent(filterStr)}&limit=${limit}${this.sortParam(source.sort)}`,
        );

        return res.data?.[entityPlural] || [];
      }

      case 'notes': {
        // Fetch notes associated with this record
        const limit = source.limit || 10;

        // Use noteTargets to find notes linked to this entity
        const entityPlural = this.getEntityPlural('note');
        const res = await this.twentyApi.restGet<{
          data: Record<string, unknown[]>;
        }>(
          `/${entityPlural}?limit=${limit}${this.sortParam(source.sort)}`,
        );

        return res.data?.[entityPlural] || [];
      }

      case 'activities': {
        // Fetch activities for this record
        const limit = source.limit || 15;
        const res = await this.twentyApi.restGet<{
          data: Record<string, unknown[]>;
        }>(
          `/activities?limit=${limit}${this.sortParam(source.sort)}`,
        );

        return res.data?.activities || [];
      }

      default:
        this.logger.warn(`Unknown data source type: ${source.source}`);

        return null;
    }
  }

  private async getRecord(
    entityType: string,
    id: string,
    fields?: string[],
  ): Promise<unknown> {
    const entityPlural = this.getEntityPlural(entityType);
    const fieldsParam = fields?.length ? `?fields=${fields.join(',')}` : '';
    const res = await this.twentyApi.restGet<{
      data: Record<string, unknown>;
    }>(`/${entityPlural}/${id}${fieldsParam}`);

    return res.data?.[this.getEntitySingular(entityType)] || res.data || res;
  }

  // Map relation field names to entity types
  private inferEntityFromRelation(relation: string): string {
    const map: Record<string, string> = {
      companyId: 'company',
      personId: 'person',
      opportunityId: 'opportunity',
      ticketId: 'ticket',
    };

    return map[relation] || relation.replace(/Id$/, '');
  }

  // Map entity singular to REST API plural path
  private getEntityPlural(entity: string): string {
    const map: Record<string, string> = {
      person: 'people',
      company: 'companies',
      opportunity: 'opportunities',
      ticket: 'tickets',
      note: 'notes',
      activity: 'activities',
      contactAttribution: 'contactAttributions',
      meetingTranscript: 'meetingTranscripts',
      meetingTranscriptTarget: 'meetingTranscriptTargets',
    };

    return map[entity] || `${entity}s`;
  }

  private getEntitySingular(entity: string): string {
    // For response parsing — some endpoints return singular keys
    return entity;
  }

  private sortParam(sort?: string): string {
    if (!sort) return '';

    // Convert 'createdAt_desc' → '&order_by=createdAt[DescNullsLast]'
    const [field, dir] = sort.split('_');
    const direction = dir === 'desc' ? 'DescNullsLast' : 'AscNullsFirst';

    return `&order_by=${field}[${direction}]`;
  }

  private buildFilterString(filter: Record<string, unknown>): string {
    const { field, operator, value } = filter as {
      field: string;
      operator: string;
      value: unknown;
    };

    if (!field || !operator) return '';

    const opMap: Record<string, string> = {
      equals: 'eq',
      not_equals: 'neq',
      in: 'in',
      not_in: 'not_in',
      contains: 'like',
    };

    const op = opMap[operator] || operator;

    if (Array.isArray(value)) {
      return `${field}[${op}]:${value.join(',')}`;
    }

    return `${field}[${op}]:${value}`;
  }
}
