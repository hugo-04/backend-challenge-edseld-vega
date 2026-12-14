// Falla si los tipos generados no coinciden con los contratos (para CI).
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONTRACTS, ROOT, generate } from './contracts.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'contract-check-'));
let failed = false;
try {
  CONTRACTS.forEach(({ spec, output }, i) => {
    const committed = join(ROOT, output);
    const fresh = join(tmp, `${i}.ts`);
    generate(spec, fresh);
    const normalize = (s) => s.replace(/\r\n/g, '\n');
    if (!existsSync(committed) || normalize(readFileSync(committed, 'utf8')) !== normalize(readFileSync(fresh, 'utf8'))) {
      console.error(`DESACTUALIZADO: ${output} no coincide con ${spec}. Ejecuta: npm run contract:generate`);
      failed = true;
    } else {
      console.log(`OK: ${output}`);
    }
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
