import { EntityNotFoundError } from '../shared/domain-error';

export class ClaimNotFoundError extends EntityNotFoundError {
  readonly code = 'CLAIM_NOT_FOUND';
  constructor(id: string) {
    super(`No existe el reclamo ${id}`);
  }
}
