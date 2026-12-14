/** Producción usa la hora de Postgres: un solo reloj para todas las instancias. */
export abstract class Clock {
  abstract now(): Promise<Date>;
}
