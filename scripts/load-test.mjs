// Uso: node scripts/load-test.mjs [baseUrl] [reqPorSegundo] [segundos] [cupos]
const [baseUrl = 'http://localhost:3000', rps = '300', seconds = '20', slots = '500'] = process.argv.slice(2);
const RPS = Number(rps);
const TOTAL = RPS * Number(seconds);

const promo = await fetch(`${baseUrl}/promotions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Carga', totalSlots: Number(slots), endsAt: new Date(Date.now() + 3600e3).toISOString() }),
}).then((r) => r.json());
console.log(`Promoción ${promo.id}: ${TOTAL} reclamos a ${RPS} req/s`);

const latencies = [];
const codes = {};
const pending = [];
const started = Date.now();
for (let i = 0; i < TOTAL; i++) {
  const due = started + (i * 1000) / RPS;
  const wait = due - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const t0 = performance.now();
  pending.push(
    fetch(`${baseUrl}/promotions/${promo.id}/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: `load-${i}` }),
    })
      .then(async (r) => {
        await r.arrayBuffer();
        codes[r.status] = (codes[r.status] ?? 0) + 1;
      })
      .catch(() => (codes.error = (codes.error ?? 0) + 1))
      .finally(() => latencies.push(performance.now() - t0)),
  );
}
await Promise.all(pending);
latencies.sort((a, b) => a - b);
const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))].toFixed(0);
console.log(`Códigos: ${JSON.stringify(codes)}`);
console.log(`Latencia ms: p50=${pct(0.5)} p95=${pct(0.95)} p99=${pct(0.99)} max=${pct(1)}`);
const report = await fetch(`${baseUrl}/promotions/${promo.id}/report`).then((r) => r.json());
console.log('Reporte:', JSON.stringify(report.claims), JSON.stringify(report.slots));
