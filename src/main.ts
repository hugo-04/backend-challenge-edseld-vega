import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './bootstrap/app.module';
import { APP_CONFIG, AppConfig } from './infrastructure/config/app-config';
import { configureHttpApp } from './presentation/http/http-app.setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new ConsoleLogger({ json: process.env.LOG_JSON === 'true' }),
  });
  const config = app.get<AppConfig>(APP_CONFIG);
  configureHttpApp(app, config);
  await app.listen(config.port);
}

bootstrap().catch((err: Error) => {
  new Logger('Bootstrap').error(`No se pudo arrancar: ${err.message}`, err.stack);
  process.exit(1);
});
