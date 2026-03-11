import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { json } from 'express';
import cookieParser from 'cookie-parser';
import type { IncomingMessage, ServerResponse } from 'http';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Parse cookies (needed for reading Twenty's tokenPair cookie)
  app.use(cookieParser());

  // Enable CORS for the admin UI (same localhost, different port)
  app.enableCors({
    origin: true,
    credentials: true,
  });

  // Explicit JSON body parser for admin API routes
  app.use('/admin/api', json({ limit: '1mb' }));

  // JSON body parser for tracking beacon endpoints (small payloads from sendBeacon)
  app.use('/api/tracking', json({ limit: '10kb' }));

  // Stripe webhooks need the raw body for signature verification.
  // Apply raw body parser only to /webhooks/* routes.
  app.use(
    '/webhooks',
    json({
      verify: (req: IncomingMessage & { rawBody?: Buffer }, _res: ServerResponse, buf: Buffer) => {
        req.rawBody = buf;
      },
    }),
  );

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`TRH Sidecar running on port ${port}`);
}
bootstrap();
