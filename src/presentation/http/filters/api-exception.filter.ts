import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ErrorRequestHandler, Response } from 'express';
import { DomainError } from '../../../domain/shared/domain-error';
import { ErrorResponse } from '../contract/api-types';
import { contractErrorToReply } from '../openapi/contract-validation';
import { statusForDomainError } from './domain-error-status.registry';
import { ErrorReply } from './error-reply';

export type { ErrorReply } from './error-reply';

const HTTP_CODES: Partial<Record<number, string>> = {
  400: 'BAD_REQUEST',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  503: 'SERVICE_UNAVAILABLE',
};

/** Cualquier excepción → schema Error del contrato; lo desconocido es 500 sin detalles internos. */
export function toErrorReply(exception: unknown): ErrorReply {
  if (exception instanceof DomainError) {
    return { status: statusForDomainError(exception), body: { error: exception.code, message: exception.message } };
  }
  const contractReply = contractErrorToReply(exception);
  if (contractReply) return contractReply;

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const response = exception.getResponse();
    if (isErrorResponse(response)) return { status, body: response };
    return { status, body: { error: HTTP_CODES[status] ?? `HTTP_${status}`, message: exception.message } };
  }
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: { error: 'INTERNAL_ERROR', message: 'Error interno' },
  };
}

const ERROR_KEYS = new Set(['error', 'message', 'details']);

/** Descarta el cuerpo por defecto de Nest. */
function isErrorResponse(value: unknown): value is ErrorResponse {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.error === 'string' && typeof v.message === 'string' && Object.keys(v).every((k) => ERROR_KEYS.has(k))
  );
}

const logger = new Logger('ApiErrors');

/** Único punto que escribe respuestas de error. */
export function sendError(exception: unknown, res: Response): void {
  const reply = toErrorReply(exception);
  if (reply.status >= 500) logger.error((exception as Error)?.stack ?? String(exception));
  if (!res.headersSent) res.status(reply.status).json(reply.body);
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    sendError(exception, host.switchToHttp().getResponse<Response>());
  }
}

/** Errores previos a Nest (JSON inválido, fuera de contrato). */
export const apiErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => sendError(err, res);
