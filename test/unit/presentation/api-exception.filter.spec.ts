import { HttpException, NotFoundException } from '@nestjs/common';
import { ClaimNotFoundError } from '../../../src/domain/claim/claim.errors';
import {
  InvalidPromotionWindowError,
  PromotionEndedError,
  PromotionNotFoundError,
  PromotionNotStartedError,
} from '../../../src/domain/promotion/promotion.errors';
import { DomainError } from '../../../src/domain/shared/domain-error';
import { toErrorReply } from '../../../src/presentation/http/filters/api-exception.filter';

describe('toErrorReply (errores → schema Error del contrato)', () => {
  it.each([
    [new PromotionNotFoundError('p'), 404, 'PROMOTION_NOT_FOUND'],
    [new ClaimNotFoundError('c'), 404, 'CLAIM_NOT_FOUND'],
    [new PromotionNotStartedError('p'), 409, 'PROMOTION_NOT_STARTED'],
    [new PromotionEndedError('p'), 409, 'PROMOTION_ENDED'],
    [new InvalidPromotionWindowError(), 400, 'INVALID_PROMOTION_WINDOW'],
  ])('%s → %i %s', (error, status, code) => {
    const reply = toErrorReply(error);
    expect(reply.status).toBe(status);
    expect(reply.body).toEqual({ error: code, message: error.message });
  });

  it('un error de dominio sin categoría conocida es 422', () => {
    class OtherRule extends DomainError {
      readonly code = 'OTHER_RULE';
    }
    expect(toErrorReply(new OtherRule('x'))).toEqual({ status: 422, body: { error: 'OTHER_RULE', message: 'x' } });
  });

  it('conserva el status de una HttpException de Nest', () => {
    expect(toErrorReply(new NotFoundException('Cannot GET /nada'))).toEqual({
      status: 404,
      body: { error: 'NOT_FOUND', message: 'Cannot GET /nada' },
    });
  });

  it('respeta un cuerpo que ya cumple el contrato', () => {
    const body = { error: 'DATABASE_UNAVAILABLE', message: 'La base de datos no responde' };
    expect(toErrorReply(new HttpException(body, 503))).toEqual({ status: 503, body });
  });

  it('cualquier otra cosa es 500 sin filtrar detalles', () => {
    expect(toErrorReply(new Error('password=secreto'))).toEqual({
      status: 500,
      body: { error: 'INTERNAL_ERROR', message: 'Error interno' },
    });
  });
});
