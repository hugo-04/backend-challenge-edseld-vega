/** Un cupo por fila: nunca existe el cupo N+1. */
export enum SlotStatus {
  FREE = 'FREE',
  HELD = 'HELD',
  CONFIRMED = 'CONFIRMED',
  QUARANTINE = 'QUARANTINE',
}
