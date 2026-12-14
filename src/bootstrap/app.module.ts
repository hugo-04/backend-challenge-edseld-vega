import { Module } from '@nestjs/common';
import { AppConfigModule } from '../infrastructure/config/config.module';
import { HttpModule } from '../presentation/http/http.module';
import { JobsModule } from '../presentation/jobs/jobs.module';

/** APP_ROLE decide qué adaptadores de entrada se activan. */
@Module({
  imports: [AppConfigModule, HttpModule, JobsModule],
})
export class AppModule {}
