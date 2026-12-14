import { Logger } from '@nestjs/common';
import type { RequestHandler } from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import { ErrorReply } from '../filters/error-reply';
import { CUPOS_API_CONTRACT_PATH } from './contract-location';

export interface ContractValidationOptions {
  /** Una respuesta inválida es un bug nuestro: 500. */
  validateResponses: boolean;
}

/** ignoreUndocumented: /docs y el frontend no se validan. */
export function contractValidationMiddleware(options: ContractValidationOptions): RequestHandler[] {
  return OpenApiValidator.middleware({
    apiSpec: CUPOS_API_CONTRACT_PATH,
    validateRequests: { allowUnknownQueryParameters: false },
    validateResponses: options.validateResponses,
    validateFormats: true,
    ignoreUndocumented: true,
  }) as unknown as RequestHandler[];
}

interface ValidatorError extends Error {
  status: number;
  errors?: Array<{ path?: string; message?: string }>;
}

interface BodyParserError extends Error {
  type: string;
  status: number;
}

const VALIDATOR_ERRORS = Object.values(OpenApiValidator.error);

function isValidatorError(err: unknown): err is ValidatorError {
  return VALIDATOR_ERRORS.some((type) => err instanceof type);
}

function isBodyParserError(err: unknown): err is BodyParserError {
  return typeof (err as BodyParserError)?.type === 'string' && typeof (err as BodyParserError).status === 'number';
}

const CODE_BY_STATUS: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  406: 'NOT_ACCEPTABLE',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
};

const logger = new Logger('ContractValidation');

/** Devuelve null si el error no es de esta capa. */
export function contractErrorToReply(err: unknown): ErrorReply | null {
  if (!isValidatorError(err)) {
    if (!isBodyParserError(err)) return null;
    if (err.type === 'entity.parse.failed') {
      return { status: 400, body: { error: 'INVALID_JSON', message: 'El cuerpo no es un JSON válido' } };
    }
    return { status: err.status, body: { error: CODE_BY_STATUS[err.status] ?? 'BAD_REQUEST', message: err.message } };
  }

  if (err.status >= 500) {
    // 5xx del validador = respuesta nuestra fuera de contrato.
    logger.error(`Respuesta fuera de contrato: ${err.message} ${JSON.stringify(err.errors ?? [])}`);
    return { status: 500, body: { error: 'RESPONSE_CONTRACT_VIOLATION', message: 'La respuesta no cumple el contrato' } };
  }

  const details = (err.errors ?? []).map((e) => ({ path: e.path ?? '', message: e.message ?? '' }));
  return {
    status: err.status,
    body: {
      error: CODE_BY_STATUS[err.status] ?? 'VALIDATION_ERROR',
      message: err.status === 400 ? 'La petición no cumple el contrato' : err.message,
      ...(details.length > 0 ? { details } : {}),
    },
  };
}
