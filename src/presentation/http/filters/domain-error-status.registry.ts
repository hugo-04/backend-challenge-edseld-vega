import { HttpStatus } from '@nestjs/common';
import {
  DomainConflictError,
  DomainError,
  DomainValidationError,
  EntityNotFoundError,
} from '../../../domain/shared/domain-error';

type DomainErrorClass = abstract new (...args: never[]) => DomainError;

/** Por clase base; se recorre en orden. */
export const DOMAIN_ERROR_STATUS: ReadonlyArray<readonly [DomainErrorClass, HttpStatus]> = [
  [EntityNotFoundError, HttpStatus.NOT_FOUND],
  [DomainConflictError, HttpStatus.CONFLICT],
  [DomainValidationError, HttpStatus.BAD_REQUEST],
];

export const DEFAULT_DOMAIN_ERROR_STATUS = HttpStatus.UNPROCESSABLE_ENTITY;

export function statusForDomainError(error: DomainError): HttpStatus {
  const match = DOMAIN_ERROR_STATUS.find(([type]) => error instanceof type);
  return match ? match[1] : DEFAULT_DOMAIN_ERROR_STATUS;
}
