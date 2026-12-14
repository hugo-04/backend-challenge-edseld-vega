import { DomainConflictError, DomainValidationError, EntityNotFoundError } from '../shared/domain-error';

export class PromotionNotFoundError extends EntityNotFoundError {
  readonly code = 'PROMOTION_NOT_FOUND';
  constructor(id: string) {
    super(`No existe la promoción ${id}`);
  }
}

export class PromotionNotStartedError extends DomainConflictError {
  readonly code = 'PROMOTION_NOT_STARTED';
  constructor(id: string) {
    super(`La promoción ${id} todavía no empieza`);
  }
}

export class PromotionEndedError extends DomainConflictError {
  readonly code = 'PROMOTION_ENDED';
  constructor(id: string) {
    super(`La promoción ${id} ya terminó y no acepta reclamos`);
  }
}

export class InvalidPromotionWindowError extends DomainValidationError {
  readonly code = 'INVALID_PROMOTION_WINDOW';
  constructor() {
    super('endsAt debe ser posterior a startsAt (o a la hora actual si no se envía startsAt)');
  }
}

export class InvalidTotalSlotsError extends DomainValidationError {
  readonly code = 'INVALID_TOTAL_SLOTS';
  constructor(max: number) {
    super(`totalSlots debe ser un entero entre 1 y ${max}`);
  }
}
