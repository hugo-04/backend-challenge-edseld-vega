import { Module } from '@nestjs/common';
import { ConfirmationProvider } from '../../application/ports/confirmation-provider';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { HttpConfirmationProvider } from './http-confirmation-provider';
import { ResilientConfirmationProvider } from './resilient-confirmation-provider';

@Module({
  providers: [
    {
      provide: ConfirmationProvider,
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) =>
        new ResilientConfirmationProvider(new HttpConfirmationProvider(c.provider.url), {
          maxConcurrency: c.provider.maxConcurrency,
          timeoutMs: c.provider.timeoutMs,
          failureThreshold: c.circuitBreaker.failureThreshold,
          halfOpenAfterMs: c.circuitBreaker.halfOpenAfterMs,
        }),
    },
  ],
  exports: [ConfirmationProvider],
})
export class ProviderModule {}
