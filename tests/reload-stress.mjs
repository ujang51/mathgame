// Diagnosa: reload halaman pemain berulang kali saat game berjalan; layar harus selalu ikut maju.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const APP = 'http://127.0.0.1:4173/';
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '54329', '-U', 'postgres', '-d', 'ms', '-Atc', q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
sql(`update game_config set value=4 where key='question_seconds'; update game_config set value=3 where key in ('reveal_seconds','countdown_seconds')`);
sql('delete from rooms');
const b = await chromium.launch();
const mk = async (name) => { const c = await b.newContext({ viewport: { width: 900, height: 700 } }); const p = await c.newPage(); p.on('console', (m) => { if (process.env.V) console.log(`[${name}]`, m.type(), m.text().slice(0, 200)); }); p.on('pageerror', (e) => console.log(`[${name}] PAGEERROR`, e.message)); return p; };
const host = await mk('host'), a = await mk('a'), c = await mk('c');
await host.goto(APP); await host.getByRole('button', { name: /Buat Room/ }).click();
const code = (await host.getByTestId('room-code').innerText()).trim();
for (const [p, n, i] of [[a, 'Ana', 0], [c, 'Cici', 2]]) {
  await p.goto(APP + '#/gabung'); await p.getByLabel('Nama kamu').fill(n); await p.getByLabel('Kode room').fill(code);
  await p.getByRole('radio').nth(i).click(); await p.getByRole('button', { name: /Masuk ke Room/ }).click(); await p.getByTestId('room-code').waitFor();
}
await host.getByRole('button', { name: /Mulai Permainan/ }).click();
const roomId = sql(`select id from rooms where code='${code}'`);
let stuck = 0, reloads = 0;
const t0 = Date.now();
while (Date.now() - t0 < 60000) {
  await a.reload(); reloads++;
  const t = Date.now();
  // setelah reload layar harus tampil (bukan "Memuat room") dan harus mengikuti DB dalam <= 4 dtk
  let ok = false;
  while (Date.now() - t < 5000) {
    const dbPhase = sql(`select phase from rooms where id='${roomId}'`);
    const txt = await a.innerText('body').catch(() => '');
    const showsQ = /Soal \d+\/15/.test(txt), showsCount = /Bersiap/.test(txt), showsRes = /Pemenangnya|Juara bersama/.test(txt);
    const hasReveal = /Jawaban benar:/.test(txt);
    if ((dbPhase === 'question' && showsQ && !hasReveal) || (dbPhase === 'reveal' && hasReveal) || (dbPhase === 'countdown' && showsCount) || (dbPhase === 'finished' && showsRes)) { ok = true; break; }
    await sleep(150);
  }
  if (!ok) { stuck++; console.log(`MACET setelah reload #${reloads}: db=${sql(`select phase||' q='||q_index from rooms where id='${roomId}'`)} layar=${(await a.innerText('body')).replace(/\n+/g, ' | ').slice(0, 160)}`); }
  await sleep(300 + Math.random() * 900);
  if (sql(`select phase from rooms where id='${roomId}'`) === 'finished') break;
}
console.log(`reload=${reloads} macet=${stuck}`);
await b.close();
