import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const CONTRACTS = [
  {
    spec: 'contracts/cupos-api.yaml',
    output: 'src/presentation/http/contract/cupos-api.generated.ts',
  },
  {
    // Copia sin cambios del contrato del proveedor.
    spec: 'contracts/provider-api.yaml',
    output: 'src/infrastructure/provider/contract/provider-api.generated.ts',
  },
];

const cli = join(ROOT, 'node_modules', 'openapi-typescript', 'bin', 'cli.js');

export function generate(spec, outputPath) {
  execFileSync(process.execPath, [cli, join(ROOT, spec), '-o', outputPath], { stdio: 'pipe' });
}
