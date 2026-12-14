import { Controller, Get, HttpException, HttpStatus, Inject } from '@nestjs/common';
import { ConfirmationProvider } from '../../../application/ports/confirmation-provider';
import { DatabaseHealth } from '../../../application/ports/health';
import { APP_CONFIG, AppConfig } from '../../../infrastructure/config/app-config';
import { ErrorResponse, HealthResponse } from '../contract/api-types';

@Controller('health')
export class HealthController {
  constructor(
    private readonly database: DatabaseHealth,
    private readonly provider: ConfirmationProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  async check(): Promise<HealthResponse> {
    if (!(await this.database.isUp())) {
      const body: ErrorResponse = { error: 'DATABASE_UNAVAILABLE', message: 'La base de datos no responde' };
      throw new HttpException(body, HttpStatus.SERVICE_UNAVAILABLE);
    }
    const health: HealthResponse = { status: 'ok', role: this.config.role };
    // En api el breaker no se usa.
    if (this.config.role !== 'api') health.providerCircuit = this.provider.circuitState();
    return health;
  }
}
