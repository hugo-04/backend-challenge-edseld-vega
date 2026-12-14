import { Module } from '@nestjs/common';
import { ClaimRepository } from '../application/ports/claim.repository';
import { Clock } from '../application/ports/clock';
import { ConfirmationProvider } from '../application/ports/confirmation-provider';
import { ConfirmationQueue } from '../application/ports/confirmation-queue';
import { PromotionReportReader, PromotionRepository } from '../application/ports/promotion.repository';
import { SlotLifecycleRepository } from '../application/ports/slot-lifecycle.repository';
import { ExponentialBackoffPolicy } from '../infrastructure/resilience/exponential-backoff.policy';
import { RetryPolicy } from '../application/policies/retry-policy';
import { ClaimSlotUseCase } from '../application/use-cases/claims/claim-slot.use-case';
import { GetClaimUseCase } from '../application/use-cases/claims/get-claim.use-case';
import { ConfirmClaimUseCase } from '../application/use-cases/confirmation/confirm-claim.use-case';
import { LeasePendingConfirmationsUseCase } from '../application/use-cases/confirmation/lease-pending-confirmations.use-case';
import { ConfirmedHandler, RejectedHandler, RetryHandler } from '../application/use-cases/confirmation/outcome-handlers';
import { RunSlotMaintenanceUseCase } from '../application/use-cases/maintenance/run-slot-maintenance.use-case';
import { CreatePromotionUseCase } from '../application/use-cases/promotions/create-promotion.use-case';
import { GetPromotionReportUseCase } from '../application/use-cases/promotions/get-promotion-report.use-case';
import { GetPromotionUseCase } from '../application/use-cases/promotions/get-promotion.use-case';
import { APP_CONFIG, AppConfig } from '../infrastructure/config/app-config';
import { PersistenceModule } from '../infrastructure/persistence/persistence.module';
import { ProviderModule } from '../infrastructure/provider/provider.module';

/** Composition root: construye los casos de uso e inyecta los adaptadores en sus puertos. */
@Module({
  imports: [PersistenceModule, ProviderModule],
  providers: [
    {
      provide: RetryPolicy,
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => new ExponentialBackoffPolicy({ baseMs: c.retry.baseMs, maxMs: c.retry.maxMs }),
    },
    {
      provide: CreatePromotionUseCase,
      inject: [PromotionRepository, Clock],
      useFactory: (promotions: PromotionRepository, clock: Clock) => new CreatePromotionUseCase(promotions, clock),
    },
    {
      provide: GetPromotionUseCase,
      inject: [PromotionRepository, Clock],
      useFactory: (promotions: PromotionRepository, clock: Clock) => new GetPromotionUseCase(promotions, clock),
    },
    {
      provide: GetPromotionReportUseCase,
      inject: [GetPromotionUseCase, PromotionReportReader],
      useFactory: (get: GetPromotionUseCase, reports: PromotionReportReader) => new GetPromotionReportUseCase(get, reports),
    },
    {
      provide: ClaimSlotUseCase,
      inject: [PromotionRepository, ClaimRepository, Clock],
      useFactory: (promotions: PromotionRepository, claims: ClaimRepository, clock: Clock) =>
        new ClaimSlotUseCase(promotions, claims, clock),
    },
    {
      provide: GetClaimUseCase,
      inject: [ClaimRepository],
      useFactory: (claims: ClaimRepository) => new GetClaimUseCase(claims),
    },
    {
      provide: LeasePendingConfirmationsUseCase,
      inject: [ConfirmationQueue, ConfirmationProvider, APP_CONFIG],
      // El arriendo dura más que el timeout: nadie retoma un reclamo en curso.
      useFactory: (queue: ConfirmationQueue, provider: ConfirmationProvider, c: AppConfig) =>
        new LeasePendingConfirmationsUseCase(queue, provider, c.provider.timeoutMs + c.worker.leaseMarginMs),
    },
    {
      provide: ConfirmClaimUseCase,
      inject: [ConfirmationProvider, ConfirmationQueue, RetryPolicy, APP_CONFIG],
      useFactory: (provider: ConfirmationProvider, queue: ConfirmationQueue, retry: RetryPolicy, c: AppConfig) =>
        new ConfirmClaimUseCase(provider, [
          new ConfirmedHandler(queue),
          new RejectedHandler(queue, c.quarantineSeconds),
          new RetryHandler(queue, retry),
        ]),
    },
    {
      provide: RunSlotMaintenanceUseCase,
      inject: [SlotLifecycleRepository],
      useFactory: (slots: SlotLifecycleRepository) => new RunSlotMaintenanceUseCase(slots),
    },
  ],
  exports: [
    PersistenceModule,
    ProviderModule,
    CreatePromotionUseCase,
    GetPromotionUseCase,
    GetPromotionReportUseCase,
    ClaimSlotUseCase,
    GetClaimUseCase,
    LeasePendingConfirmationsUseCase,
    ConfirmClaimUseCase,
    RunSlotMaintenanceUseCase,
  ],
})
export class UseCasesModule {}
