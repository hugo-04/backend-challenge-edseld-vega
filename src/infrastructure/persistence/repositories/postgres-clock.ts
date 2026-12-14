import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Clock } from '../../../application/ports/clock';
import { SELECT_DATABASE_NOW } from '../native-sql';

/** Reloj único para todas las instancias: la hora de Postgres. */
@Injectable()
export class PostgresClock extends Clock {
  constructor(private readonly dataSource: DataSource) {
    super();
  }

  async now(): Promise<Date> {
    const [row] = await this.dataSource.query(SELECT_DATABASE_NOW);
    return row.now;
  }
}
