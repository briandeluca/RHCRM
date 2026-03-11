import { Injectable, CanActivate, ExecutionContext, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

export type AdminUser = {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  workspaceMemberRole: string;
};

// Extend Express Request to include adminUser
declare module 'express' {
  interface Request {
    adminUser?: AdminUser;
  }
}

@Injectable()
export class AdminAuthGuard implements CanActivate {
  private readonly logger = new Logger(AdminAuthGuard.name);

  constructor(private readonly config: ConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(request);

    if (!token) {
      this.logger.debug('No auth token found in request');

      return false;
    }

    try {
      const user = await this.validateToken(token);

      if (!user) {
        this.logger.debug('Token validation failed');

        return false;
      }

      request.adminUser = user;

      return true;
    } catch (error) {
      this.logger.error(`Auth guard error: ${(error as Error).message}`);

      return false;
    }
  }

  private extractToken(request: Request): string | null {
    // 1. Check Authorization header (from admin UI API calls)
    const authHeader = request.headers.authorization;

    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }

    // 2. Check Twenty's tokenPair cookie
    // Twenty stores auth as a JSON cookie: { accessToken: { token, expiresAt }, refreshToken: {...} }
    const tokenPairRaw = request.cookies?.['tokenPair'];

    if (tokenPairRaw) {
      try {
        const parsed =
          typeof tokenPairRaw === 'string'
            ? JSON.parse(decodeURIComponent(tokenPairRaw))
            : tokenPairRaw;
        // Twenty uses 'accessOrWorkspaceAgnosticToken' (not 'accessToken')
        const accessToken =
          parsed?.accessOrWorkspaceAgnosticToken?.token ||
          parsed?.accessToken?.token;

        if (accessToken) {
          this.logger.debug('Token extracted from tokenPair cookie');

          return accessToken;
        }
      } catch {
        this.logger.debug('Failed to parse tokenPair cookie');
      }
    }

    // 3. Check query param fallback (for direct links with token)
    const queryToken = request.query?.token as string;

    if (queryToken) return queryToken;

    return null;
  }

  private async validateToken(token: string): Promise<AdminUser | null> {
    try {
      // Validate against Twenty's /metadata GraphQL endpoint.
      // The currentUser query is a core resolver registered on the metadata schema,
      // NOT the workspace /api schema.
      const twentyUrl = this.getTwentyUrl();

      this.logger.debug(`Validating token against ${twentyUrl}/metadata`);

      const response = await fetch(`${twentyUrl}/metadata`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: `
            query GetCurrentUser {
              currentUser {
                id
                email
                firstName
                lastName
              }
            }
          `,
        }),
      });

      this.logger.debug(`Twenty responded with status ${response.status}`);

      if (!response.ok) {
        const text = await response.text();

        this.logger.debug(`Twenty error response: ${text.substring(0, 300)}`);

        return null;
      }

      const result = (await response.json()) as {
        data?: {
          currentUser?: {
            id: string;
            email: string;
            firstName?: string;
            lastName?: string;
          };
        };
        errors?: unknown[];
      };

      if (result.errors) {
        this.logger.debug(
          `GraphQL errors: ${JSON.stringify(result.errors).substring(0, 300)}`,
        );

        return null;
      }

      if (!result.data?.currentUser) {
        this.logger.debug('No currentUser in response');

        return null;
      }

      const user = result.data.currentUser;

      this.logger.log(`Authenticated admin user: ${user.email}`);

      // Any authenticated Twenty user can access the admin panel for now.
      // TODO: Add role-based access control once Twenty RBAC model is mapped.
      return {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        workspaceMemberRole: 'ADMIN',
      };
    } catch (error) {
      this.logger.error(`Token validation error: ${(error as Error).message}`);

      return null;
    }
  }

  private getTwentyUrl(): string {
    return this.config.get<string>('env.twentyApiUrl') || 'http://server:3000';
  }
}
