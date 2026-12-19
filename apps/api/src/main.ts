import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import {
  isSwaggerEnabled,
  resolveAllowedCorsOrigins,
  validateRuntimeSecurityConfig,
} from './common/env-security';
import { appLogger } from './common/logger';

async function bootstrap(): Promise<void> {
  validateRuntimeSecurityConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });

  // Trust single reverse-proxy hop (Caddy) so req.ip reflects the real client IP for OTP rate limits.
  app.set('trust proxy', 1);
  app.enableShutdownHooks();

  const allowedOrigins = resolveAllowedCorsOrigins();
  app.enableCors({ origin: allowedOrigins, credentials: true });

  if (isSwaggerEnabled()) {
    const openApiConfig = new DocumentBuilder()
      .setTitle('ParamKirana API')
      .setDescription('Multi-tenant digital shop platform API (Consumer, Owner & Control Center)')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, openApiConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env['PORT'] ?? 4000);
  await app.listen(port);
  appLogger.info(
    {
      port,
      swaggerEnabled: isSwaggerEnabled(),
      corsMode: allowedOrigins === true ? 'dev-open' : 'allowlist',
      corsOriginCount: Array.isArray(allowedOrigins) ? allowedOrigins.length : null,
    },
    'ParamKirana API listening',
  );
}

bootstrap().catch((error: unknown) => {
  appLogger.error({ err: error }, 'Fatal startup failure');
  process.exit(1);
});
