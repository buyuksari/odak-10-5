// Opt-in live pilot. The process has no provider credentials.
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { blank, istanbul } from '../../backend/assistant-plan.mjs';
import { pilotScenarios } from './assistant-scenarios.mjs';

const origin = 'http://127.0.0.1:' + Number(process.env.ODAK_PILOT_PORT || 8799);
const today = istanbul(new Date()).date;
const { cases, draft, day } = pilotScenarios(today);

const mode = await fetch(origin + '/api/assistant/status').then((r) => r.json());
if (mode.mode !== 'groq') throw new Error('Pilot sağlayıcısı Groq değil.');
const records = [];
await mkdir('test-results', { recursive: true });
let minute = -1;
let calls = 0;
let prior;
const session = randomUUID();
const requested = process.argv.slice(2).map(Number);
const output = 'test-results/assistant-pilot' + (process.env.ODAK_PILOT_PORT ? '-' + Number(process.env.ODAK_PILOT_PORT) : '') +
  (requested.length ? '-' + requested.join('-') : '') + '.json';
for (const [id, message, expected, initial] of cases.filter(([id]) => !requested.length || requested.includes(id))) {
  if (minute !== Math.floor(Date.now() / 60000)) { minute = Math.floor(Date.now() / 60000); calls = 0; }
  if (calls >= 2) {
    await wait(60500 - Date.now() % 60000);
    minute = Math.floor(Date.now() / 60000);
    calls = 0;
  }
  const existing = id === 12 ? prior?.draft || { ...blank(), date: day(1), party: 2 } : initial || blank();
  const held = [];
  try {
    if (id === 10) {
      for (let i = 0; i < 5; i++) {
        const setup = await fetch(origin + '/api/holds', {
          method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
            'Idempotency-Key': randomBytes(32).toString('base64url') },
          body: JSON.stringify({ area: 'bir', date: draft.date, time: draft.time, minutes: draft.minutes, party: 6 }),
        });
        const result = await setup.json();
        if (!setup.ok) throw new Error('Sentetik doluluk kurulamadı: ' + setup.status);
        held.push({ ref: result.reference, cookie: setup.headers.get('set-cookie').split(';')[0] });
      }
    }
    const start = performance.now();
    const response = await fetch(origin + '/api/assistant/turn', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ session: [11, 12].includes(id) ? session : randomUUID(),
        message, draft: existing, pending: id === 12 ? 'time' : null }),
    });
    calls += 1;
    const result = await response.json();
    if (id === 11 && response.ok) prior = result;
    const pass = (response.ok && result.mode === 'groq' || id === 23) && expected(result, response.status);
    const record = { id, pass, status: response.status, ms: Math.round(performance.now() - start), message, result };
    records.push(record);
    console.log(JSON.stringify({ id, pass, status: response.status, ms: record.ms, inference: result.inference }));
    await writeFile(output, JSON.stringify(records, null, 2));
    if (response.status === 429) break;
  } catch {
    records.push({ id, pass: false, status: 0, message, result: { error: { code: 'pilot_fixture_or_transport' } } });
    console.log(JSON.stringify({ id, pass: false, status: 0 }));
    await writeFile(output, JSON.stringify(records, null, 2));
  } finally {
    for (const item of held) await fetch(origin + '/api/reservations/' + item.ref, {
      method: 'DELETE', headers: { Origin: origin, Cookie: item.cookie },
    });
  }
}
