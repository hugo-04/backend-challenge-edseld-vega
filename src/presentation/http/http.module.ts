import { Module } from '@nestjs/common';
import { UseCasesModule } from '../../bootstrap/use-cases.module';
import { HTTP_CONTROLLERS } from './controllers';
import { HttpMapper } from './mappers/http.mapper';

@Module({
  imports: [UseCasesModule],
  controllers: HTTP_CONTROLLERS,
  providers: [HttpMapper],
})
export class HttpModule {}
