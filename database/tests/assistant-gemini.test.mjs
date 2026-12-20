import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiProvider } from '../../backend/assistant-gemini.mjs';
import { providerFor } from '../../backend/assistant-provider.mjs';

test('Gemini transport correlates tool responses, preserves signatures, and reports input separately', async () => {
  const calls = [];
  const nativeParts = [{ functionCall: { name: 'update_draft', id: 'call-1', args: { party: '3' } }, thoughtSignature: 'opaque' }];
  const p = geminiProvider('synthetic-secret', async (url, request) => {
    assert.ok(url.endsWith('/gemini-3.5-flash-lite:generateContent'));
    assert.equal(request.headers['x-goog-api-key'], 'synthetic-secret');
    calls.push(JSON.parse(request.body));
    return Response.json({ usageMetadata: { promptTokenCount: 35, totalTokenCount: 59 },
      candidates: [{ finishReason: 'STOP', content: { parts: calls.length === 1 ? nativeParts : [{ text: 'Taslak güncellendi.' }] } }] });
  });
  const messages = [{ role: 'system', content: 'Kural' }, { role: 'user', content: 'Üç kişiyiz' }];
  const tools = [{ function: { name: 'update_draft', parameters: { type: 'object' } } }];
  const first = await p.complete({ messages, tools });
  assert.deepEqual(JSON.parse(first.tool_calls[0].function.arguments), { party: 3 });
  const reply = await p.complete({ messages: [...messages, { role: 'assistant', nativeParts: first.nativeParts },
    { role: 'tool', name: 'update_draft', tool_call_id: 'call-1', nativeId: 'call-1', content: '{"party":3}' }], tools },
    (input, total) => assert.deepEqual([input, total], [35, 59]));
  assert.equal(reply.content, 'Taslak güncellendi.');
  assert.deepEqual(calls[1].contents[1].parts, nativeParts);
  assert.equal(calls[1].contents[2].parts[0].functionResponse.id, 'call-1');
});

test('Hosted use is disabled; retry information is safe', async () => {
  const env = { ODAK_AI_MODE: 'gemini', ODAK_AI_PILOT: 'true', ODAK_API_MODE: 'local', GEMINI_API_KEY: 'test' };
  assert.equal(providerFor(env, { hosted: true }), null);
  const p = geminiProvider('test', async () => Response.json({ error: { details: [
    { violations: [{ quotaId: 'GenerateRequestsPerDayPerProject' }] }, { retryDelay: '30s' },
  ] } }, { status: 429 }));
  await assert.rejects(p.complete({ messages: [{ content: 'test' }], tools: [] }),
    (error) => error.code === 'gemini_day' && error.retryAfter === 30);
});

test('A 503 uses a second budget ticket; a daily 429 is returned with no retry', async () => {
  const { assistantHandler } = await import('../../backend/assistant.mjs');
  const { blank } = await import('../../backend/assistant-plan.mjs');
  const { ApiError } = await import('../../backend/api.mjs');
  const origin = 'http://127.0.0.1:8810';
  for (const code of ['gemini_busy', 'gemini_day']) {
    const calls = [];
    const provider = { mode: 'gemini', estimateAgent: () => 150, complete: async (_payload, usage) => {
      calls.push('provider');
      if (calls.filter((call) => call === 'provider').length === 1) {
        const error = new ApiError(code === 'gemini_busy' ? 503 : 429, code);
        error.retryAfter = 1;
        throw error;
      }
      usage(30, 45);
      return { content: 'Grup masalarında tek başına da çalışabilirsin.' };
    } };
    const handler = assistantHandler({ origin, secret: Buffer.alloc(32), booking: { query: async (sql) => {
      if (sql.includes('_gemini_budget')) calls.push('ticket');
      return { rows: [] };
    } }, visitor: async () => Response.json({ areas: [] }) }, {}, { provider });
    const request = new Request(origin + '/api/assistant/turn', { method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ session: 'd47cbff4-7001-4de5-b902-5ccb363e94ce', message: 'Grup masası ortak mı?', draft: blank(), pending: null }) });
    const response = await handler(request, '127.0.0.1');
    assert.equal(response.status, code === 'gemini_busy' ? 200 : 429);
    assert.deepEqual(calls, code === 'gemini_busy' ? ['ticket', 'provider', 'ticket', 'provider'] : ['ticket', 'provider']);
    assert.equal((await response.json()).metrics.unreported, 1);
  }
});
