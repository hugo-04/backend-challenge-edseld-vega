import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClaimRepository } from '../../application/ports/claim.repository';
import { Clock } from '../../application/ports/clock';
import { ConfirmationQueue } from '../../application/ports/confirmation-queue';
import { DatabaseHealth } from '../../application/ports/health';
import { PromotionReportReader, PromotionRepository } from '../../application/ports/promotion.repository';
import { SlotLifecycleRepository } from '../../application/ports/slot-lifecycle.repository';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { ORM_ENTITIES } from './entities';
import { PersistenceMapper } from './mapping/persistence.mapper';
import { InitSchema1734134400000 } from './migrations/1734134400000-InitSchema';
import { PostgresClaimRepository } from './repositories/postgres-claim.repository';
import { PostgresClock } from './repositories/postgres-clock';
import { PostgresConfirmationQueue } from './repositories/postgres-confirmation.queue';
import { PostgresDatabaseHealth } from './repositories/postgres-database.health';
import { PostgresPromotionReportReader } from './repositories/postgres-promotion-report.reader';
import { PostgresPromotionRepository } from './repositories/postgres-promotion.repository';
import { PostgresSlotLifecycleRepository } from './repositories/postgres-slot-lifecycle.repository';

export const MIGRATIONS = [InitSchema1734134400000];

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        type: 'postgres',
        url: config.databaseUrl,
        entities: ORM_ENTITIES,
        migrations: MIGRATIONS,
        migrationsRun: config.runMigrations,
        synchronize: false,
        extra: { max: config.dbPoolSize },
      }),
    }),
    TypeOrmModule.forFeature(ORM_ENTITIES),
  ],
  providers: [
    PersistenceMapper,
    { provide: PromotionRepository, useClass: PostgresPromotionRepository },
    { provide: PromotionReportReader, useClass: PostgresPromotionReportReader },
    { provide: ClaimRepository, useClass: PostgresClaimRepository },
    { provide: ConfirmationQueue, useClass: PostgresConfirmationQueue },
    { provide: SlotLifecycleRepository, useClass: PostgresSlotLifecycleRepository },
    { provide: Clock, useClass: PostgresClock },
    { provide: DatabaseHealth, useClass: PostgresDatabaseHealth },
  ],
  exports: [
    PromotionRepository,
    PromotionReportReader,
    ClaimRepository,
    ConfirmationQueue,
    SlotLifecycleRepository,
    Clock,
    DatabaseHealth,
  ],
})
export class PersistenceModule {}
