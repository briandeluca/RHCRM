import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import Anthropic from '@anthropic-ai/sdk';
import { IntegrationConfigService } from '../admin/integration-config.service';

export type AiCallParams = {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
};

export type AiCallResult = {
  content: string;
  inputTokens: number;
  outputTokens: number;
};

@Injectable()
export class AiClientService implements OnModuleInit {
  private readonly logger = new Logger(AiClientService.name);
  private client!: Anthropic;
  private readonly redis: Redis;

  private readonly rateLimitKey = 'trh:ai:rate_limit';
  private readonly maxRequestsPerMinute = 10;

  constructor(
    private readonly config: ConfigService,
    private readonly integrationConfig: IntegrationConfigService,
  ) {
    const redisUrl = this.config.get<string>('env.redisUrl')!;

    this.redis = new Redis(redisUrl);
  }

  async onModuleInit(): Promise<void> {
    const { config: resolved, source } = await this.integrationConfig.resolveConfig('ai-enrichment');
    const apiKey = resolved?.anthropicApiKey;

    if (!apiKey) {
      this.logger.warn('Anthropic API key not configured — AI features disabled');
      return;
    }

    this.client = new Anthropic({ apiKey });
    this.logger.log(`Anthropic client initialized (config from ${source})`);
  }

  async call(params: AiCallParams): Promise<AiCallResult> {
    if (!this.client) {
      throw new Error('Anthropic client not initialized — check ANTHROPIC_API_KEY');
    }

    await this.acquireRateLimit();

    const model = params.model || 'claude-sonnet-4-5-20250929';
    const temperature = params.temperature ?? 0.3;
    const maxTokens = params.maxTokens || 2000;

    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await this.client.messages.create({
          model,
          max_tokens: maxTokens,
          temperature,
          system: params.systemPrompt,
          messages: [{ role: 'user', content: params.userPrompt }],
        });

        const textBlock = response.content.find((block) => block.type === 'text');
        const content = textBlock?.type === 'text' ? textBlock.text : '';

        return {
          content,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        };
      } catch (error) {
        lastError = error as Error;

        // Don't retry on auth errors or invalid requests
        if ((error as any)?.status === 401 || (error as any)?.status === 400) {
          throw error;
        }

        // Exponential backoff: 1s, 2s, 4s
        if (attempt < 3) {
          const delayMs = Math.pow(2, attempt - 1) * 1000;

          this.logger.warn(
            `AI call attempt ${attempt} failed, retrying in ${delayMs}ms: ${(error as Error).message}`,
          );
          await this.sleep(delayMs);
        }
      }
    }

    throw lastError || new Error('AI call failed after 3 attempts');
  }

  // Token bucket rate limiter via Redis
  // Allows maxRequestsPerMinute in a sliding 60-second window
  private async acquireRateLimit(): Promise<void> {
    const now = Date.now();
    const windowMs = 60_000;

    // Remove entries older than the window
    await this.redis.zremrangebyscore(this.rateLimitKey, 0, now - windowMs);

    // Count current requests in window
    const count = await this.redis.zcard(this.rateLimitKey);

    if (count >= this.maxRequestsPerMinute) {
      // Find the oldest entry to calculate wait time
      const oldest = await this.redis.zrange(this.rateLimitKey, 0, 0, 'WITHSCORES');
      const oldestTime = oldest.length >= 2 ? parseInt(oldest[1], 10) : now;
      const waitMs = oldestTime + windowMs - now + 100; // +100ms buffer

      this.logger.warn(`Rate limit reached (${count}/${this.maxRequestsPerMinute}), waiting ${waitMs}ms`);
      await this.sleep(waitMs);

      // Retry after waiting
      return this.acquireRateLimit();
    }

    // Add this request to the window
    await this.redis.zadd(this.rateLimitKey, now, `${now}:${Math.random()}`);

    // Auto-expire the sorted set after 2 minutes
    await this.redis.expire(this.rateLimitKey, 120);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // Cost estimation per model
  estimateCost(inputTokens: number, outputTokens: number, model: string): number {
    const pricing: Record<string, { input: number; output: number }> = {
      'claude-sonnet-4-5-20250929': { input: 3.0, output: 15.0 },
      'claude-haiku-4-5-20251001': { input: 0.80, output: 4.0 },
      'claude-opus-4-5-20251101': { input: 15.0, output: 75.0 },
    };

    const rates = pricing[model] || pricing['claude-sonnet-4-5-20250929'];
    const inputCost = (inputTokens / 1_000_000) * rates.input;
    const outputCost = (outputTokens / 1_000_000) * rates.output;

    return Math.round((inputCost + outputCost) * 10000) / 10000; // 4 decimal places
  }
}
