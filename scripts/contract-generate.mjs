// Regenera los tipos desde contracts/ (npm run contract:generate).
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CONTRACTS, ROOT, generate } from './contracts.mjs';

for (const { spec, output } of CONTRACTS) {
  const target = join(ROOT, output);
  mkdirSync(dirname(target), { recursive: true });
  generate(spec, target);
  console.log(`${spec} -> ${output}`);
}
