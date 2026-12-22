import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../../backend/assistant-agent.mjs';
import { spokenDate, spokenTime } from '../../backend/assistant-time.mjs';
import { assistantHandler } from '../../backend/assistant.mjs';

// 22 Aralık 2026, Salı.
const now = new Date('2026-12-22T09:00:00+03:00');
const areas = ['bahce', 'zemin', 'bir', 'toplanti', 'iki'].map((code) => ({ code, max_party: code === 'iki' ? 1 : 30 }));
const call = (args) => ({ tool_calls: [{ id: 'tc', type: 'function',
  function: { name: 'update_draft', arguments: JSON.stringify(args) } }] });

function run(agent, message, outputs, extra = {}) {
  const seen = { completions: 0 };
  const queue = [...outputs];
  return agent.turn({ key: 'k', now, message, nativeHistory: true, ...extra,
    lookup: async (path) => path === '/api/areas' ? { areas } : { available: true },
    complete: async (payload) => {
      seen.completions++;
      seen.payload = payload;
      const next = queue.shift();
      assert.ok(next, 'beklenmeyen model çağrısı');
      return next;
    } }).then((result) => ({ ...result, seen }));
}

test('Gündelik Türkçe saat yazımları', () => {
  const cases = {
    'yarın 3 kişi saat 10da gelicez 3 saat durucaz': '10:00',
    'saat 10\'da oradayız': '10:00',
    'yarın akşam 7 gibi arkadaşımla geleceğiz': '19:00',
    'cuma öğleden sonra 3te sessiz bi yer lazım': '15:00',
    'akşam 7de bahçe 2 kişi 2 saat': '19:00',
    'yarın 15.00te 2 saat': '15:00',
    'sabah 9 buçukta geliriz': '09:30',
    'saat on buçukta': '10:30',
    'saat üçte değil saat 16da': '16:00',
    'gece 11 gibi': '23:00',
    'öğlen 12de': '12:00',
    '14te buluşalım': '14:00',
  };
  for (const [text, time] of Object.entries(cases)) assert.equal(spokenTime(text)?.time, time, text);
});

test('Saat aralığı ve belirsiz saat', () => {
  assert.deepEqual(spokenTime('salı 3 kişi 14:00-16:00'), { time: '14:00', endTime: '16:00' });
  assert.deepEqual(spokenTime('saat 10dan 12ye kadar'), { time: '10:00', endTime: '12:00' });
  assert.deepEqual(spokenTime('yarin saat 3 de toplanti odasi 5 kisi'), { ambiguous: ['03:00', '15:00'] });
});

test('Süre, kişi ve kat numarası saat sanılmaz', () => {
  for (const text of ['3 saat kalacağız', '2 kişiyiz', '1. katta oturalım', 'saat ücreti ne kadar',
    'bir buçuk saat', 'akşam 2 saat çalışacağım', '23.12.2026 günü', '2 de olur 3 de olur'])
    assert.equal(spokenTime(text), null, text);
});

test('Tarih yazımları', () => {
  assert.equal(spokenDate('yarin geliriz', '2026-12-22'), '2026-12-23');
  assert.equal(spokenDate('yarın 23 aralık çarşamba', '2026-12-22'), '2026-12-23');
  assert.equal(spokenDate('bugün akşam', '2026-12-22'), '2026-12-22');
  assert.equal(spokenDate('2 ocak', '2026-12-22'), '2027-01-02');
  assert.equal(spokenDate('cuma günü', '2026-12-22'), null);
});

test('Model saati atlasa da mesajdaki saat taslağa geçer ve tek çağrı yeter', async () => {
  const result = await run(createAgent(),
    'yarın 23 aralık çarşamba günü 3 kişi saat 10da gelicez 3 saat durucaz ve toplantı odasını kullanmak istiyoruz',
    [call({ area: 'toplanti', party: 3 })]);
  assert.equal(result.draft.time, '10:00');
  assert.equal(result.draft.date, '2026-12-23');
  assert.equal(result.draft.minutes, 180);
  assert.equal(result.availability.available, true);
  assert.equal(result.seen.completions, 1);
  assert.match(result.reply, /onaylayabilirsin/);
});

test('Eksik bilgi sunucunun net sorusuyla istenir', async () => {
  const result = await run(createAgent(), 'yarın akşam 7 gibi arkadaşımla ders çalışmaya gelicez',
    [call({ area: 'bir', party: 2 })]);
  assert.equal(result.draft.time, '19:00');
  assert.equal(result.reply, 'Not aldım. Kaç saat kalacaksınız?');
});

test('Belirsiz saat sorulur, "öğleden sonra" yanıtı çözer', async () => {
  const agent = createAgent();
  const first = await run(agent, 'yarin saat 3 de toplanti odasi 5 kisi',
    [call({ area: 'toplanti', party: 5, time: '15:00', evidence: { time: 'saat 3' } })]);
  assert.equal(first.draft.time, null);
  assert.match(first.reply, /03\.00 olarak mı, 15\.00 olarak mı/);
  const second = await run(agent, 'öğleden sonra', [call({})], { clientDraft: first.draft });
  assert.equal(second.draft.time, '15:00');
});

test('Sunucu belleği boşsa tarayıcının taslağı ve önceki mesajlar kullanılır', async () => {
  const first = await run(createAgent(), 'yarın 14:00 bahçe 2 kişi', [call({ area: 'bahce', party: 2 })]);
  const second = await run(createAgent(), '2 saat', [call({})],
    { clientDraft: first.draft, earlier: ['yarın 14:00 bahçe 2 kişi'] });
  assert.equal(second.draft.area, 'bahce');
  assert.equal(second.draft.time, '14:00');
  assert.equal(second.draft.minutes, 120);
  assert.match(second.seen.payload.messages[0].content, /earlierVisitorMessages/);
});

test('Sıra sayısındaki nokta cümleyi bölmez, yarım yanıt çıkmaz', async () => {
  const result = await run(createAgent(), 'sessiz bir yer önerir misin?', [{
    content: 'Saat 15:00 için 2. kattaki sessiz alanı öneririm. İstersen 1. kattaki masalara da bakabilirsin.' }],
  { clientDraft: { area: null, date: '2026-12-25', time: '15:00', minutes: null, party: null,
    purpose: null, environment: null, later: null } });
  assert.doesNotMatch(result.reply, /^kattaki/);
  assert.match(result.reply, /1\. kattaki masalara/);
});

test('Ayrı yazılan "10 da" okunur; eksik planda onay istenmez', async () => {
  assert.equal(spokenTime('yarın sabah 10 da geleceğim 3 saat filan')?.time, '10:00');
  assert.equal(spokenTime('10 da geleceğim')?.time, '10:00');
  const result = await run(createAgent(), 'kafe alanı', [{ content: 'Lütfen sohbet kartındaki planı onaylar mısın?' }],
    { clientDraft: { area: 'zemin', date: '2026-12-23', time: null, minutes: 180, party: 1,
      purpose: null, environment: null, later: null } });
  assert.equal(result.reply, 'Not aldım. Saat kaçta?');
});

test('HTTP ucu tarayıcının taslağını ve eski mesajları kabul eder; eski istemci de çalışır', async () => {
  let system;
  const handler = assistantHandler({ origin: 'https://ornek.test', secret: 's'.repeat(32),
    booking: { query: async () => ({ rows: [] }) },
    visitor: async (request) => Response.json(new URL(request.url).pathname === '/api/areas' ? { areas } : { available: true }) },
  {}, { clock: () => now, provider: { mode: 'gemini', estimateAgent: () => 1,
    complete: async ({ messages }) => { system = messages[0].content; return call({}); } } });
  const send = (body) => handler(new Request('https://ornek.test/api/assistant/turn', { method: 'POST',
    headers: { Origin: 'https://ornek.test', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), '127.0.0.1');
  const draft = { area: 'bahce', date: '2026-12-23', time: '14:00', minutes: null, party: 2,
    purpose: null, environment: null, later: null };
  const base = { session: '11111111-1111-4111-8111-111111111111', message: '2 saat', draft, pending: 'minutes' };
  const response = await send({ ...base, earlier: ['yarın 14:00 bahçe 2 kişi', 'telefonum 0555 000 00 00'] });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.draft.minutes, 120);
  assert.equal(data.draft.area, 'bahce');
  assert.match(system, /earlierVisitorMessages/);
  assert.doesNotMatch(system, /0555/);
  assert.equal((await send({ ...base, session: '22222222-2222-4222-8222-222222222222' })).status, 200);
  assert.equal((await send({ ...base, extra: 1 })).status, 400);
});
