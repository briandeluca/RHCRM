import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// Types for Twenty REST API responses
interface TwentyListResponse<T> {
  data: Record<string, T[]>;
  totalCount: number;
}

interface TwentyRecordResponse<T> {
  data: Record<string, T>;
}

interface TwentyRecord {
  id: string;
  [key: string]: unknown;
}

// Simple rate limiter: max N requests per window
class RateLimiter {
  private timestamps: number[] = [];
  constructor(private maxRequests: number, private windowMs: number) {}

  async waitForSlot(): Promise<void> {
    while (true) {
      const now = Date.now();
      this.timestamps = this.timestamps.filter(t => now - t < this.windowMs);
      if (this.timestamps.length < this.maxRequests) {
        this.timestamps.push(now);
        return;
      }
      const oldest = this.timestamps[0];
      const waitTime = this.windowMs - (now - oldest) + 50;
      await new Promise(r => setTimeout(r, waitTime));
    }
  }
}

@Injectable()
export class TwentyApiService {
  private readonly logger = new Logger(TwentyApiService.name);
  // Twenty allows 100 tokens per 60s; stay well under with buffer
  private readonly limiter = new RateLimiter(40, 60000);

  constructor(private config: ConfigService) {}

  private get baseUrl(): string {
    return this.config.get<string>('env.twentyApiUrl')!;
  }

  private get apiKey(): string {
    return this.config.get<string>('env.twentyApiKey')!;
  }

  private get headers(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
    };
  }

  // Generic REST helpers with rate limiting
  async restGet<T = TwentyRecord>(path: string): Promise<T> {
    await this.limiter.waitForSlot();
    const url = `${this.baseUrl}/rest${path}`;
    const res = await fetch(url, { headers: this.headers });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`GET ${path} failed (${res.status}): ${body.slice(0, 500)}`);
    }
    return res.json() as Promise<T>;
  }

  async restPost<T = TwentyRecord>(path: string, data: Record<string, unknown>): Promise<T> {
    await this.limiter.waitForSlot();
    const url = `${this.baseUrl}/rest${path}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`POST ${path} failed (${res.status}): ${body.slice(0, 500)}`);
    }
    return res.json() as Promise<T>;
  }

  async restPatch<T = TwentyRecord>(path: string, data: Record<string, unknown>): Promise<T> {
    await this.limiter.waitForSlot();
    const url = `${this.baseUrl}/rest${path}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: this.headers,
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`PATCH ${path} failed (${res.status}): ${body.slice(0, 500)}`);
    }
    return res.json() as Promise<T>;
  }

  // Generic record creation for custom objects (webSessions, etc.)
  async createRecord(objectPluralName: string, data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<TwentyRecordResponse<TwentyRecord>>(
      `/${objectPluralName}`,
      data,
    );
    return res.data?.[objectPluralName] || (res as unknown as TwentyRecord);
  }

  // Company operations
  // Twenty REST filter format: fieldName[operator]:value
  async findCompanyByField(fieldName: string, value: string): Promise<TwentyRecord | null> {
    try {
      const filter = `${fieldName}[eq]:${value}`;
      const res = await this.restGet<TwentyListResponse<TwentyRecord>>(
        `/companies?filter=${encodeURIComponent(filter)}&limit=1`
      );
      const companies = res.data?.companies || [];
      return companies.length > 0 ? companies[0] : null;
    } catch (err) {
      this.logger.warn(`findCompanyByField(${fieldName}, ${value}) failed: ${err}`);
      return null;
    }
  }

  async updateCompany(id: string, data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPatch<{ data: { updateCompany: TwentyRecord } }>(`/companies/${id}`, data);
    return res.data.updateCompany;
  }

  async createCompany(data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<{ data: { createCompany: TwentyRecord } }>('/companies', data);
    return res.data.createCompany;
  }

  // Person operations
  async findPersonByEmail(email: string): Promise<TwentyRecord | null> {
    try {
      // Twenty EMAILS is a composite type: { primaryEmail, additionalEmails }
      const filter = `emails.primaryEmail[eq]:${email}`;
      const res = await this.restGet<TwentyListResponse<TwentyRecord>>(
        `/people?filter=${encodeURIComponent(filter)}&limit=1`
      );
      const people = res.data?.people || [];
      return people.length > 0 ? people[0] : null;
    } catch (err) {
      this.logger.warn(`findPersonByEmail(${email}) failed: ${err}`);
      return null;
    }
  }

  async createPerson(data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<TwentyRecordResponse<TwentyRecord>>('/people', data);
    return res.data?.people || (res as unknown as TwentyRecord);
  }

  async updatePerson(id: string, data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPatch<TwentyRecordResponse<TwentyRecord>>(`/people/${id}`, data);
    return res.data?.people || (res as unknown as TwentyRecord);
  }

  // Note operations
  // Twenty REST POST returns { data: { createNote: { id, ... } } }
  async createNote(data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<{ data: { createNote: TwentyRecord } }>('/notes', data);
    return res.data.createNote;
  }

  // Twenty REST PATCH returns { data: { updateNote: { id, ... } } }
  async updateNote(id: string, data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPatch<{ data: { updateNote: TwentyRecord } }>(`/notes/${id}`, data);
    return res.data.updateNote;
  }

  async findNotes(filter: string, limit = 20): Promise<TwentyRecord[]> {
    try {
      const res = await this.restGet<TwentyListResponse<TwentyRecord>>(
        `/notes?filter=${encodeURIComponent(filter)}&limit=${limit}`
      );
      return res.data?.notes || [];
    } catch (err) {
      this.logger.warn(`findNotes failed: ${err}`);
      return [];
    }
  }

  // Note target (association) operations — link notes to persons/companies/opportunities
  async createNoteTarget(data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<{ data: { createNoteTarget: TwentyRecord } }>('/noteTargets', data);
    return res.data.createNoteTarget;
  }

  // ContactAttribution operations (custom object for UTM/click ID tracking)
  async createContactAttribution(data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<TwentyRecordResponse<TwentyRecord>>('/contactAttributions', data);
    return res.data?.contactAttributions || (res as unknown as TwentyRecord);
  }

  async findContactAttributionsByPerson(personId: string): Promise<TwentyRecord[]> {
    try {
      const filter = `personId[eq]:${personId}`;
      const res = await this.restGet<TwentyListResponse<TwentyRecord>>(
        `/contactAttributions?filter=${encodeURIComponent(filter)}&limit=20`
      );
      return res.data?.contactAttributions || [];
    } catch (err) {
      this.logger.warn(`findContactAttributionsByPerson(${personId}) failed: ${err}`);
      return [];
    }
  }

  // Meeting Transcript operations (custom object)
  async createMeetingTranscript(data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<{ data: { createMeetingTranscript: TwentyRecord } }>(
      '/meetingTranscripts',
      data,
    );
    return res.data.createMeetingTranscript;
  }

  async updateMeetingTranscript(id: string, data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPatch<{ data: { updateMeetingTranscript: TwentyRecord } }>(
      `/meetingTranscripts/${id}`,
      data,
    );
    return res.data.updateMeetingTranscript;
  }

  async findMeetingTranscripts(filter: string, limit = 20): Promise<TwentyRecord[]> {
    try {
      const res = await this.restGet<TwentyListResponse<TwentyRecord>>(
        `/meetingTranscripts?filter=${encodeURIComponent(filter)}&limit=${limit}`,
      );
      return res.data?.meetingTranscripts || [];
    } catch (err) {
      this.logger.warn(`findMeetingTranscripts failed: ${err}`);
      return [];
    }
  }

  async findMeetingTranscriptByFirefliesId(firefliesId: string): Promise<TwentyRecord | null> {
    const results = await this.findMeetingTranscripts(
      `firefliesTranscriptId[eq]:${firefliesId}`,
      1,
    );
    return results.length > 0 ? results[0] : null;
  }

  // Meeting Transcript Target operations (custom join object)
  async createMeetingTranscriptTarget(data: Record<string, unknown>): Promise<TwentyRecord> {
    const res = await this.restPost<{ data: { createMeetingTranscriptTarget: TwentyRecord } }>(
      '/meetingTranscriptTargets',
      data,
    );
    return res.data.createMeetingTranscriptTarget;
  }

  // Person query: recently updated (for daily batch syncs)
  async findRecentlyUpdatedPersons(since: string, limit = 200): Promise<TwentyRecord[]> {
    try {
      const filter = `updatedAt[gte]:${since}`;
      const res = await this.restGet<TwentyListResponse<TwentyRecord>>(
        `/people?filter=${encodeURIComponent(filter)}&limit=${limit}&order_by=updatedAt[AscNullsLast]`
      );
      return res.data?.people || [];
    } catch (err) {
      this.logger.warn(`findRecentlyUpdatedPersons(since=${since}) failed: ${err}`);
      return [];
    }
  }

  // Company lookup by domain (for auto-association from email domain)
  async findCompanyByDomain(domain: string): Promise<TwentyRecord | null> {
    return this.findCompanyByField('domain', domain);
  }

  // Opportunity operations
  async findOpportunitiesByCompany(companyId: string): Promise<TwentyRecord[]> {
    try {
      const filter = `companyId[eq]:${companyId}`;
      const res = await this.restGet<TwentyListResponse<TwentyRecord>>(
        `/opportunities?filter=${encodeURIComponent(filter)}&limit=10`
      );
      return res.data?.opportunities || [];
    } catch (err) {
      this.logger.warn(`findOpportunitiesByCompany(${companyId}) failed: ${err}`);
      return [];
    }
  }
}
