/** Sin HTTP: la presentación traduce cada error a un status. */
export abstract class DomainError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export abstract class DomainValidationError extends DomainError {}

export abstract class EntityNotFoundError extends DomainError {}

export abstract class DomainConflictError extends DomainError {}
