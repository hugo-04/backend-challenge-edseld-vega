import { Module } from '@nestjs/common';
import { UseCasesModule } from '../../bootstrap/use-cases.module';
import { ConfirmationDispatcherJob } from './confirmation-dispatcher.job';
import { SlotMaintenanceJob } from './slot-maintenance.job';

@Module({
  imports: [UseCasesModule],
  providers: [ConfirmationDispatcherJob, SlotMaintenanceJob],
  exports: [ConfirmationDispatcherJob, SlotMaintenanceJob],
})
export class JobsModule {}
