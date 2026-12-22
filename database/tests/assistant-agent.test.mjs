import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from '../../backend/assistant-agent.mjs';
import { safeForProvider, screenMessage } from '../../backend/assistant-provider.mjs';

const now = new Date('2026-12-14T19:00:00+03:00');
const areas = [{ code: 'iki', max_party: 1 }, { code: 'bahce', max_party: 15 }];
const functionCall = (name, args) => ({ tool_calls: [{ id: 'tc_1', type: 'function',
  function: { name, arguments: JSON.stringify(args) } }] });
const fixture = (agent, key, reply, seen = []) => agent.turn({
  key, now, message: 'Yarın 23:00 dışarıda üç saat çalışalım; önce bugün 18:00 demiştim.',
  lookup: async (path, plan) => {
    seen.push({ path, plan });
    return path === '/api/areas' ? { areas } : { available: true };
  },
  complete: (() => {
    const calls = [...reply];
    return async ({ messages }) => {
      const generate = calls.shift();
      assert.ok(generate, 'bounded model call');
      return typeof generate === 'function' ? generate(messages) : generate;
    };
  })(),
});

test('Partial draft, timezone and read-only availability; independent sessions and clear', async () => {
  const agent = createAgent();
  const seen = [];
  const first = await fixture(agent, 'one', [
    functionCall('update_draft', { area: 'bahce', party: 3, date: '2026-12-15', time: '23:00', minutes: 180, evidence: { date: 'Yarın', time: '23:00', minutes: 'üç saat' } }),
    { content: 'Bu plan bahçede uygun görünüyor.' },
  ], seen);
  assert.equal(first.end.date, '2026-12-16');
  assert.equal(first.end.time, '02:00');
  assert.equal(first.availability.available, true);
  assert.deepEqual(seen.map(({ path }) => path), ['/api/areas', '/api/availability']);
  const changed = await fixture(agent, 'one', [
    (messages) => {
      assert.ok(messages.some(({ role, content }) => role === 'assistant' && content.includes('bahçede')));
      return functionCall('update_draft', { party: 4 });
    },
    { content: 'Planı dört kişi olarak güncelledim.' },
  ]);
  assert.equal(changed.draft.area, 'bahce');
  assert.equal(changed.draft.minutes, 180);
  assert.equal(changed.draft.party, 4);
  assert.equal((await fixture(agent, 'two', [{ content: 'Merhaba!' }])).draft.area, null);
  agent.clear('one');
  assert.equal((await fixture(agent, 'one', [{ content: 'Merhaba!' }])).draft.area, null);
});

test('Tool allowlist, critical plan validation and rejected prose recovery', async () => {
  const cases = [
    ['create_reservation', {}, 'unauthorized_or_invalid_tool'],
    ['update_draft', { area: 'iki', party: 2 }, 'area_capacity'],
    ['update_draft', { minutes: 300, evidence: { minutes: 'üç saat' } }, 'invalid_fields'],
    ['update_draft', { date: '2026-12-14', time: '18:00', evidence: { date: 'bugün', time: '18:00' } }, 'date_range'],
    ['update_draft', { admin: true }, 'unauthorized_or_invalid_tool'],
  ];
  for (const [name, args, error] of cases) {
    const seen = [];
    const result = await fixture(createAgent(), 'visitor', [functionCall(name, args),
      (messages) => {
        assert.equal(JSON.parse(messages.at(-1).content).error, error);
        return { content: 'Bu planı değiştirebiliriz.' };
      }], seen);
    assert.equal(result.draft.area, null);
    assert.deepEqual(seen.map(({ path }) => path), ['/api/areas']);
  }
  const result = await fixture(createAgent(), 'visitor', [
    { content: 'Rezervasyon onaylandı.' }, { content: 'İstersen planı klasik forma aktarabilirsin.' },
  ]);
  assert.doesNotMatch(result.reply, /onaylandı/);
});

test('Normal Turkish and misspellings survive while clear contact and identity data are rejected', () => {
  for (const raw of ['önce tke olucam sonra arkadaşlarım gekecek','bahçe4','Harika Güzel Bir Gün','İletişim sayfası nerede?'])
    assert.ok(safeForProvider(screenMessage(raw)));
  for (const raw of ['Adım Örnek Katılımcı','ornek@example.invalid','+90 555 123 45 67','11111111111'])
    assert.equal(screenMessage(raw), null);
});

test('Unmentioned date and time cannot be silently committed by the model', async () => {
  const result = await fixture(createAgent(), 'visitor', [
    functionCall('update_draft', { area: 'bahce', party: 3, date: '2026-12-16', time: '10:00', minutes: 180,
      evidence: { date: 'Çarşamba', time: '10:00', minutes: 'üç saat' } }),
    (messages) => {
      assert.deepEqual(JSON.parse(messages.at(-1).content).needsConfirmation, ['date', 'time']);
      return { content: 'Hangi gün ve saat size uygun?' };
    },
  ]);
  assert.equal(result.draft.date, null);
  assert.equal(result.draft.time, null);
  assert.equal(result.draft.party, 3);
  assert.equal(result.availability, null);
});

test('Gemini resumes a signed tool exchange after a failed completion and retains full turns', async () => {
  const agent = createAgent();
  const message = 'Bahçede yarın 23.00 üç saat bir kişi olur mu?';
  const call = functionCall('update_draft', {
    area: 'bahce', date: '2026-12-15', time: '23:00', minutes: 180, party: 1,
    evidence: { date: 'yarın', time: '23.00', minutes: 'üç saat' },
  });
  call.tool_calls[0].nativeId = 'tc_1';
  call.nativeParts = [{ functionCall: { name: 'update_draft', id: 'tc_1' }, thoughtSignature: 'opaque-token' }];
  const run = (message, complete) => agent.turn({ key: 'test', message, now, nativeHistory: true,
    lookup: async (path) => path === '/api/areas' ? { areas } : { available: true }, complete });
  let count = 0;
  await assert.rejects(run(message, async () => {
    if (count++ === 0) return call;
    throw new Error('temporary');
  }), /temporary/);
  const result = await run(message, async (payload) => {
    assert.equal(payload.tool_choice, 'none');
    assert.equal(payload.messages.filter((item) => item.content === message).length, 1);
    assert.equal(payload.messages.at(-2).nativeParts[0].thoughtSignature, 'opaque-token');
    assert.equal(payload.messages.at(-1).nativeId, 'tc_1');
    return { content: 'Bahçedeki plan uygun görünüyor.', nativeParts: [{ text: 'Bahçedeki plan uygun görünüyor.' }] };
  });
  assert.equal(result.draft.minutes, 180);
  let next = 0;
  const changed = await run('Sadece kişi sayısını iki yapalım.', async ({ messages }) => {
    assert.ok(messages.some(({ nativeParts }) => nativeParts?.[0]?.thoughtSignature === 'opaque-token'));
    if (next++ === 0) return functionCall('update_draft', { party: 2, area: null, minutes: null });
    return { content: 'Kişi sayısını ikiye çıkardım.' };
  });
  assert.equal(changed.draft.area, 'bahce');
  assert.equal(changed.draft.party, 2);
  assert.equal(changed.draft.minutes, 180);
});

test('Midnight end time derives the exact plan and contradictory prose is regenerated', async () => {
  const calls = [];
  const message = 'Yarın 23.00’de bahçede başlayayım, ertesi gün 02.00’de biter. Yalnızım.';
  const output = [
    functionCall('update_draft', { date: '2026-12-15', time: '23:00', endTime: '02:00', area: 'bahce', party: 1,
      evidence: { date: 'Yarın', time: '23.00', endTime: '02.00' } }),
    { content: 'Bahçede iki kişilik yer ayarladım.' },
    { content: 'Bahçedeki planın uygun görünüyor. Taslağı kontrol edebilirsin.' },
  ];
  const result = await createAgent().turn({ key: 'test', now, message, nativeHistory: true,
    lookup: async (path, plan) => {
      if (path === '/api/areas') return { areas };
      calls.push(plan);
      return { available: true };
    },
    complete: async ({ messages }) => {
      if (output.length === 2) assert.match(messages[0].content, /"minutes":180/);
      return output.shift();
    },
  });
  assert.deepEqual(calls, [{ area: 'bahce', date: '2026-12-15', time: '23:00', minutes: 180, party: 1 }]);
  assert.deepEqual(result.end, { date: '2026-12-16', time: '02:00' });
  assert.doesNotMatch(result.reply, /iki kişilik|ayarladım/);
});

test('Only a staggered draft exposes the participation rule and safe prose survives a wrong quantity', async () => {
  const agent = createAgent();
  const outputs = [
    functionCall('update_draft', { later: true, party: 3 }),
    { content: 'Beş kişilik bir plan kaydettim. Ortak bir aralık belirleyebiliriz.' },
  ];
  const result = await agent.turn({ key: 'test', now, message: 'Önce ben gelirim, sonra iki arkadaşım katılır.', nativeHistory: true,
    lookup: async () => ({ areas }), complete: async ({ messages }) => {
      assert.equal(messages[0].content.includes('participationPolicy'), outputs.length === 1);
      return outputs.shift();
    } });
  assert.equal(result.reply, 'Ortak bir aralık belirleyebiliriz.');
  assert.equal(result.draft.party, 3);
  assert.ok(result.missing.includes('participation'));
  assert.match(result.participationNote, /ortak aralı/);
  assert.equal(result.availability, null);
});
