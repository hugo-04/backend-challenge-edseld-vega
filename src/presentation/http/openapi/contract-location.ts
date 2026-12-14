import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const CONTRACT_RELATIVE_PATH = join('contracts', 'cupos-api.yaml');

/** Sube directorios: funciona desde src/ y desde dist/. */
function findContract(from: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, CONTRACT_RELATIVE_PATH);
    if (existsSync(candidate)) return candidate;
    if (dirname(dir) === dir) throw new Error(`No se encontró ${CONTRACT_RELATIVE_PATH} subiendo desde ${from}`);
  }
}

export const CUPOS_API_CONTRACT_PATH = findContract(__dirname);
