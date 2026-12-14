import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { CUPOS_API_CONTRACT_PATH } from './contract-location';

export interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string; description?: string };
  paths: Record<string, Record<string, { operationId?: string } | unknown>>;
  [key: string]: unknown;
}

let cached: OpenApiDocument | undefined;

export function loadOpenApiDocument(): OpenApiDocument {
  cached ??= parse(readFileSync(CUPOS_API_CONTRACT_PATH, 'utf8')) as OpenApiDocument;
  return cached;
}
