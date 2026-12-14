import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DatabaseHealth } from '../../../application/ports/health';
import { SELECT_ONE } from '../native-sql';

@Injectable()
export class PostgresDatabaseHealth extends DatabaseHealth {
  private readonly logger = new Logger(PostgresDatabaseHealth.name);

  constructor(private readonly dataSource: DataSource) {
    super();
  }

  async isUp(): Promise<boolean> {
    // La sonda responde "caída" en vez de propagar, pero deja el motivo en el log.
    try {
      await this.dataSource.query(SELECT_ONE);
      return true;
    } catch (error) {
      this.logger.error('La base de datos no responde', error instanceof Error ? error.stack : String(error));
      return false;
    }
  }
}
