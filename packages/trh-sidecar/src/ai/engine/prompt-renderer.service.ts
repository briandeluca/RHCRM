import { Injectable, Logger } from '@nestjs/common';
import * as Handlebars from 'handlebars';

@Injectable()
export class PromptRendererService {
  private readonly logger = new Logger(PromptRendererService.name);

  constructor() {
    this.registerHelpers();
  }

  async render(
    template: string,
    context: Record<string, unknown>,
  ): Promise<string> {
    try {
      const compiled = Handlebars.compile(template, {
        noEscape: true, // Don't HTML-escape values
        strict: false,  // Don't throw on missing variables
      });

      const result = compiled({
        ...context,
        current_date: new Date().toISOString().split('T')[0],
        current_time: new Date().toISOString(),
      });

      return result;
    } catch (error) {
      this.logger.error(`Template rendering failed: ${(error as Error).message}`);
      throw new Error(`Prompt template rendering failed: ${(error as Error).message}`);
    }
  }

  private registerHelpers() {
    // {{json value}} — serialize an object for inclusion in prompts
    Handlebars.registerHelper('json', (value: unknown) => {
      try {
        return JSON.stringify(value, null, 2);
      } catch {
        return String(value);
      }
    });

    // {{truncate value maxLength}} — truncate long strings
    Handlebars.registerHelper(
      'truncate',
      (value: string, maxLength: number) => {
        if (!value || typeof value !== 'string') return '';
        if (value.length <= maxLength) return value;

        return value.slice(0, maxLength) + '...';
      },
    );

    // {{default value fallback}} — provide a default if value is falsy
    Handlebars.registerHelper(
      'default',
      (value: unknown, fallback: unknown) => {
        return value || fallback;
      },
    );

    // {{formatDate value}} — format ISO date to readable
    Handlebars.registerHelper('formatDate', (value: string) => {
      if (!value) return 'N/A';

      try {
        return new Date(value).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
      } catch {
        return value;
      }
    });

    // {{count array}} — get array length
    Handlebars.registerHelper('count', (value: unknown[]) => {
      return Array.isArray(value) ? value.length : 0;
    });

    // {{ifEqual a b}} — conditional equality check
    Handlebars.registerHelper(
      'ifEqual',
      function (this: unknown, a: unknown, b: unknown, options: Handlebars.HelperOptions) {
        return a === b ? options.fn(this) : options.inverse(this);
      },
    );
  }
}
