import { Controller, Get, Post, Body, Req, Res, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { join } from 'path';
import { existsSync } from 'fs';

@Controller('admin')
export class AdminController {
  private readonly staticDir = join(__dirname, 'static');
  private readonly logger = new Logger(AdminController.name);

  constructor(private readonly config: ConfigService) {}

  // Public endpoint (no auth guard) to test token validation against Twenty.
  // Mounted at /admin/debug-token (NOT under /admin/api/ to avoid the auth guard).
  @Post('debug-token')
  async debugValidateToken(@Body() body: { token: string }) {
    try {
      let rawToken = body.token || '';

      // Auto-extract JWT from tokenPair JSON or URL-encoded blob
      if (!rawToken.startsWith('eyJ')) {
        try {
          const decoded = decodeURIComponent(rawToken);
          const parsed = JSON.parse(decoded);

          rawToken =
            parsed?.accessOrWorkspaceAgnosticToken?.token ||
            parsed?.accessToken?.token ||
            rawToken;
        } catch {
          // not parseable, use as-is
        }
      }

      if (!rawToken || !rawToken.startsWith('eyJ')) {
        return {
          ok: false,
          error: 'Could not extract JWT from input. Token should start with eyJ...',
          receivedPrefix: rawToken.substring(0, 30),
        };
      }

      const twentyUrl =
        this.config.get<string>('env.twentyApiUrl') || 'http://server:3000';

      this.logger.log(
        `Debug: validating JWT (${rawToken.substring(0, 20)}...) against ${twentyUrl}/metadata`,
      );

      const response = await fetch(`${twentyUrl}/metadata`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${rawToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: `query { currentUser { id email firstName lastName } }`,
        }),
      });

      const text = await response.text();

      this.logger.log(
        `Debug: Twenty status=${response.status} body=${text.substring(0, 500)}`,
      );

      let parsed: unknown;

      try {
        parsed = JSON.parse(text);
      } catch {
        return {
          ok: false,
          status: response.status,
          error: 'Non-JSON response from Twenty',
          body: text.substring(0, 500),
        };
      }

      return { ok: true, status: response.status, response: parsed };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }

  // Serve the React SPA for all /admin/* routes
  @Get('*')
  serveAdmin(@Req() req: Request, @Res() res: Response) {
    const urlPath = req.path.replace(/^\/admin\/?/, '');

    if (urlPath.startsWith('api/') || urlPath.startsWith('api')) {
      res.status(404).json({ error: 'Not found' });

      return;
    }

    if (/\.\w+$/.test(urlPath)) {
      const filePath = join(this.staticDir, urlPath);

      if (existsSync(filePath)) {
        res.sendFile(filePath);
      } else {
        res.status(404).end();
      }

      return;
    }

    const indexPath = join(this.staticDir, 'index.html');

    if (existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      res.status(503).json({
        message: 'Admin UI not built yet. Run: cd admin-ui && npm run build',
      });
    }
  }
}
