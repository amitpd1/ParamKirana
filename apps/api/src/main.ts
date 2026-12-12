import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { validateRuntimeSecurityConfig } from './common/env-security';
import { appLogger } from './common/logger';

async function bootstrap(): Promise<void> {
  validateRuntimeSecurityConfig();
  const app = await NestFactory.create(AppModule, { logger: false });
  app.enableCors({ origin: true, credentials: true });

  const openApiConfig = new DocumentBuilder()
    .setTitle('ParamKirana API')
    .setDescription('Multi-tenant digital shop platform API (Consumer, Owner & Control Center)')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, openApiConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env['PORT'] ?? 4000);
  await app.listen(port);
  appLogger.info({ port }, 'ParamKirana API listening');
}

bootstrap().catch((error: unknown) => {
  appLogger.error({ err: error }, 'Fatal startup failure');
  process.exit(1);
});
