import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import { json } from 'express';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AppConfig } from '../../infrastructure/config/app-config';
import { ApiExceptionFilter, apiErrorHandler } from './filters/api-exception.filter';
import { CUPOS_API_CONTRACT_PATH } from './openapi/contract-location';
import { contractValidationMiddleware } from './openapi/contract-validation';
import { loadOpenApiDocument } from './openapi/openapi-document';

/** Orden: JSON (antes del validador; Nest parsea recién en init) → validación → errores. */
export function configureHttpApp(app: NestExpressApplication, config: AppConfig): void {
  app.use(json({ limit: '100kb' }));
  app.use(contractValidationMiddleware({ validateResponses: config.validateResponses }));
  app.use(apiErrorHandler);

  app.useGlobalFilters(new ApiExceptionFilter());

  SwaggerModule.setup('docs', app, loadOpenApiDocument() as never, { jsonDocumentUrl: 'docs/openapi.json' });

  const publicDir = join(dirname(dirname(CUPOS_API_CONTRACT_PATH)), 'public');
  if (existsSync(publicDir)) app.useStaticAssets(publicDir);

  app.enableShutdownHooks();
}
