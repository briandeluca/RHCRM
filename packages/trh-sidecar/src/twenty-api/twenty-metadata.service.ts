import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Client for Twenty CRM's /metadata GraphQL endpoint.
 * Used to manage custom objects and fields programmatically.
 */
@Injectable()
export class TwentyMetadataService {
  private readonly logger = new Logger(TwentyMetadataService.name);

  constructor(private config: ConfigService) {}

  private get metadataUrl(): string {
    return `${this.config.get<string>('env.twentyApiUrl')}/metadata`;
  }

  private get apiKey(): string {
    return this.config.get<string>('env.twentyApiKey')!;
  }

  async metadataQuery<T = unknown>(
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> {
    const res = await fetch(this.metadataUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Metadata API ${res.status}: ${text.slice(0, 500)}`);
    }

    const json = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };

    if (json.errors?.length) {
      throw new Error(`Metadata GraphQL error: ${json.errors[0].message}`);
    }

    return json.data as T;
  }

  /**
   * Find an object by nameSingular. Returns its metadata ID or null.
   */
  async findObjectByName(nameSingular: string): Promise<string | null> {
    const data = await this.metadataQuery<{
      objects: { edges: Array<{ node: { id: string; nameSingular: string } }> };
    }>(
      `query ListObjects {
        objects(paging: { first: 200 }) {
          edges { node { id nameSingular } }
        }
      }`,
    );

    const edges = data.objects?.edges || [];
    const match = edges.find((e) => e.node.nameSingular === nameSingular);
    return match ? match.node.id : null;
  }

  /**
   * Check if a field already exists on an object by name.
   */
  async fieldExists(objectMetadataId: string, fieldName: string): Promise<boolean> {
    const data = await this.metadataQuery<{
      object: { fields: { edges: Array<{ node: { name: string } }> } };
    }>(
      `query GetObjectFields($id: UUID!) {
        object(id: $id) {
          fields(paging: { first: 500 }) {
            edges { node { name } }
          }
        }
      }`,
      { id: objectMetadataId },
    );

    const edges = data.object?.fields?.edges || [];
    return edges.some((e) => e.node.name === fieldName);
  }

  /**
   * Create a custom object. Returns its metadata ID.
   */
  async createObject(input: {
    nameSingular: string;
    namePlural: string;
    labelSingular: string;
    labelPlural: string;
    description?: string;
    icon?: string;
  }): Promise<string> {
    const data = await this.metadataQuery<{
      createOneObject: { id: string };
    }>(
      `mutation CreateObject($input: CreateOneObjectInput!) {
        createOneObject(input: $input) { id }
      }`,
      { input: { object: input } },
    );

    return data.createOneObject.id;
  }

  /**
   * Create a scalar field on an object.
   */
  async createField(input: {
    objectMetadataId: string;
    name: string;
    label: string;
    type: string;
    description?: string;
    isNullable?: boolean;
  }): Promise<string> {
    const data = await this.metadataQuery<{
      createOneField: { id: string };
    }>(
      `mutation CreateField($input: CreateOneFieldMetadataInput!) {
        createOneField(input: $input) { id }
      }`,
      {
        input: {
          field: {
            objectMetadataId: input.objectMetadataId,
            name: input.name,
            label: input.label,
            type: input.type,
            description: input.description || null,
            isNullable: input.isNullable ?? true,
          },
        },
      },
    );

    return data.createOneField.id;
  }

  /**
   * Create a RELATION field linking source object to a target object.
   * This creates a MANY_TO_ONE relation from the source perspective
   * (many source records → one target record).
   */
  async createRelationField(input: {
    objectMetadataId: string;
    name: string;
    label: string;
    description?: string;
    targetObjectMetadataId: string;
    targetFieldLabel: string;
    targetFieldIcon?: string;
  }): Promise<string> {
    const data = await this.metadataQuery<{
      createOneField: { id: string };
    }>(
      `mutation CreateRelationField($input: CreateOneFieldMetadataInput!) {
        createOneField(input: $input) { id }
      }`,
      {
        input: {
          field: {
            objectMetadataId: input.objectMetadataId,
            name: input.name,
            label: input.label,
            type: 'RELATION',
            description: input.description || null,
            relationCreationPayload: {
              type: 'MANY_TO_ONE',
              targetObjectMetadataId: input.targetObjectMetadataId,
              targetFieldLabel: input.targetFieldLabel,
              targetFieldIcon: input.targetFieldIcon || 'IconList',
            },
          },
        },
      },
    );

    return data.createOneField.id;
  }
}
