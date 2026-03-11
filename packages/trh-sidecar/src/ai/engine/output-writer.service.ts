import { Injectable, Logger } from '@nestjs/common';

import { TwentyApiService } from '../../twenty-api/twenty-api.service';

export type OutputMapping = {
  llm_output_key: string;
  target_field: string;
  target_entity: string; // 'self' or future: related entity reference
};

export type CreateNoteConfig = {
  enabled: boolean;
  title_template?: string;
  body_key?: string;
};

export type OutputConfig = {
  type: 'field_mapping' | 'note_only';
  mappings?: OutputMapping[];
  create_note?: CreateNoteConfig;
  timestamp_field?: string;
};

export type WriteResult = {
  fieldsWritten: Record<string, unknown>;
  noteCreated: boolean;
};

@Injectable()
export class OutputWriterService {
  private readonly logger = new Logger(OutputWriterService.name);

  // Map entity types to REST API paths
  private readonly entityPaths: Record<string, string> = {
    person: '/people',
    company: '/companies',
    opportunity: '/opportunities',
    ticket: '/tickets',
  };

  constructor(private readonly twentyApi: TwentyApiService) {}

  async write(
    entityType: string,
    entityId: string,
    llmOutput: Record<string, unknown>,
    config: OutputConfig,
    workflowName: string,
  ): Promise<WriteResult> {
    const fieldsWritten: Record<string, unknown> = {};
    let noteCreated = false;

    // 1. Field mappings
    if (config.type === 'field_mapping' && config.mappings) {
      const updates: Record<string, unknown> = {};

      for (const mapping of config.mappings) {
        const value = llmOutput[mapping.llm_output_key];

        if (value !== undefined) {
          if (mapping.target_entity === 'self') {
            updates[mapping.target_field] = value;
            fieldsWritten[mapping.target_field] = value;
          }
          // Future: support writing to related entities
        }
      }

      // Add timestamp if configured
      if (config.timestamp_field) {
        updates[config.timestamp_field] = new Date().toISOString();
        fieldsWritten[config.timestamp_field] = updates[config.timestamp_field];
      }

      if (Object.keys(updates).length > 0) {
        const path = this.entityPaths[entityType] || `/${entityType}s`;

        try {
          await this.twentyApi.restPatch(`${path}/${entityId}`, updates);

          this.logger.debug(
            `Wrote ${Object.keys(updates).length} fields to ${entityType}/${entityId}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to write fields to ${entityType}/${entityId}: ${(error as Error).message}`,
          );
          throw new Error(`Output write failed: ${(error as Error).message}`);
        }
      }
    }

    // 2. Create note if configured
    if (config.create_note?.enabled) {
      try {
        const noteTitle = (config.create_note.title_template || 'AI: {{workflow_name}} — {{date}}')
          .replace('{{workflow_name}}', workflowName)
          .replace('{{date}}', new Date().toISOString().split('T')[0]);

        const bodyKey = config.create_note.body_key || 'summary';
        const noteBody =
          typeof llmOutput[bodyKey] === 'string'
            ? (llmOutput[bodyKey] as string)
            : JSON.stringify(llmOutput, null, 2);

        const note = await this.twentyApi.createNote({
          title: noteTitle,
          body: noteBody,
        });

        // Associate note with the target record
        if (note?.id) {
          const targetField = this.getNoteTargetField(entityType);

          if (targetField) {
            await this.twentyApi.createNoteTarget({
              noteId: note.id,
              [targetField]: entityId,
            });
          }
        }

        noteCreated = true;

        this.logger.debug(
          `Created AI note "${noteTitle}" for ${entityType}/${entityId}`,
        );
      } catch (error) {
        this.logger.error(`Failed to create AI note: ${(error as Error).message}`);
        // Don't throw — note creation is secondary to field writes
      }
    }

    return { fieldsWritten, noteCreated };
  }

  private getNoteTargetField(entityType: string): string | null {
    const map: Record<string, string> = {
      person: 'personId',
      company: 'companyId',
      opportunity: 'opportunityId',
      ticket: 'ticketId',
    };

    return map[entityType] || null;
  }
}
