import { setTimeout as wait } from 'node:timers/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { ApiError, body } from './api.mjs';
import { uuid } from './config.mjs';
import { istanbul, readModel, resolveTurn, validDraft } from './assistant-plan.mjs';
import { filterMessage, providerFor, screenMessage, safeForProvider } from './assistant-provider.mjs';
import { createAgent } from './assistant-agent.mjs';
import { localTurn } from './assistant-evidence.mjs';

const replies = {
  assistant_disabled: 'Yapay zekâ bağlantısı bu ortamda kapalı. Klasik formdan devam edebilirsin.',
  assistant_unavailable: 'Asistana şu anda ulaşılamıyor. Taslağın duruyor, klasik formdan devam edebilirsin.',
  assistant_quota: 'Asistanın istek sınırına ulaşıldı. Taslağın duruyor, klasik formdan devam edebilirsin.',
  assistant_output: 'Bu mesajı şu anda işleyemedim. Biraz sonra yeniden deneyebilir veya taslağınla klasik formdan devam edebilirsin.',
  assistant_privacy: 'Kişisel bilgileri sohbetten çıkarıp yeniden yaz. İletişim bilgileri klasik formda alınır.',
  assistant_input: 'Mesajı kontrol et ve çalışma planını daha açık yaz.',
  assistant_connection: 'Groq bağlantısı kurulamadı. Mesajın ve taslağın duruyor.',
  local_ip: 'Bu bağlantıdan kısa sürede çok mesaj geldi.',
  local_session_minute: 'Bu sohbetin bir dakikalık mesaj sınırına ulaşıldı.',
  local_session_day: 'Bu sohbetin günlük mesaj sınırına ulaşıldı.',
  local_model_minute: 'Yerel pilotun dakikalık yapay zekâ çağrı sınırına ulaşıldı.',
  local_model_day: 'Yerel pilotun günlük yapay zekâ çağrı sınırına ulaşıldı.',
  local_tokens_minute: 'Yerel pilotun dakikalık token bütçesi dolu.',
  local_tokens_day: 'Yerel pilotun günlük token bütçesi dolu.',
  gemini_minute: 'Gemini dakikalık istek sınırına ulaşıldı.',
  gemini_day: 'Gemini günlük istek kotası dolu.',
  gemini_tokens: 'Gemini giriş tokenı sınırına ulaşıldı.',
  gemini_quota: 'Gemini bir kullanım sınırı bildirdi.',
  gemini_busy: 'Gemini şu anda yoğun. Mesajın duruyor. Biraz sonra yeniden deneyebilirsin.',
  gemini_connection: 'Gemini bağlantısı kurulamadı. Mesajın ve taslağın duruyor.',
  groq_minute: 'Groq dakikalık istek sınırına ulaşıldı.',
  groq_day: 'Groq günlük istek kotası dolu.',
  groq_tokens: 'Groq token sınırına ulaşıldı.',
  groq_quota: 'Groq bir kullanım sınırı bildirdi. Sınırın türü belirlenemedi.',
};
const json = (value, status = 200) => Response.json(value, { status, headers: {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
} });

function limit(env, key, fallback, ceiling) {
  const value = Number(env[key] ?? fallback);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, ceiling) : fallback;
}

export function assistantHandler({ origin, booking, secret, visitor }, env, {
  hosted = false, provider = providerFor(env, { hosted }), clock = () => new Date(),
} = {}) {
  const gemini = provider?.mode === 'gemini';
  const limits = gemini ? [15, 500, 250000, 10000000] : [
    limit(env, 'ODAK_AI_MINUTE_CALLS', 8, 10), limit(env, 'ODAK_AI_DAY_CALLS', 80, 100),
    limit(env, 'ODAK_AI_MINUTE_TOKENS', 6500, 8000), limit(env, 'ODAK_AI_DAY_TOKENS', 120000, 200000),
  ];
  const hash = (scope, value) => createHmac('sha256', secret).update('odak-assistant:' + scope + ':' + value).digest('hex');
  const active = new Set();
  const agent = createAgent();
  const quotaError = ({ reason, seconds }) => Object.assign(new ApiError(429, reason), { retryAfter: seconds });
  async function lookup(path, plan, ip) {
    const request = new Request(origin + path, plan && {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(plan),
    });
    const response = await visitor(request, ip);
    if (!response.ok) throw new ApiError(503, 'assistant_unavailable');
    return response.json();
  }
  return async (request, ip) => {
    const url = new URL(request.url);
    if (url.search) return json({ error: { code: 'assistant_input', message: replies.assistant_input } }, 400);
    if (url.pathname === '/api/assistant/status' && request.method === 'GET')
      return json({ mode: provider?.mode || 'off' });
    if (url.pathname === '/api/assistant/clear' && request.method === 'POST') {
      if (request.headers.get('origin') !== origin || !isIP(ip || '')) return json({}, 403);
      try {
        const { session } = await body(request, ['session'], 256);
        if (typeof session !== 'string' || !uuid.test(session)) return json({}, 400);
        const key = hash('session', ip + ':' + session);
        if (active.has(key)) return json({}, 409);
        agent.clear(key);
        return json({});
      } catch { return json({}, 400); }
    }
    if (url.pathname !== '/api/assistant/turn' || request.method !== 'POST') return json({}, 405);
    if (request.headers.get('origin') !== origin) return json({}, 403);
    let lock;
    const metrics = { calls: 0, tokens: 0, reserved: 0, unreported: 0 };
    try {
      if (!provider) throw new ApiError(503, 'assistant_disabled');
      const { session, message, draft, pending, earlier = [] } = await body(request, ['session', 'message', 'draft', 'pending'], 12288, ['earlier']);
      if (typeof session !== 'string' || !uuid.test(session) || typeof message !== 'string' || message.length > 600 ||
          !validDraft(draft) ||
          !Array.isArray(earlier) || earlier.length > 4 || !earlier.every((text) => typeof text === 'string' && text.length <= 600) || !([null, 'area', 'date', 'time', 'minutes', 'party', 'participation'].includes(pending) ||
            typeof pending === 'string' && /^party:(?:[1-9]|[12]\d|30)$/.test(pending)))
        throw new ApiError(400, 'assistant_input');
      const screened = screenMessage(message);
      if (!screened) throw new ApiError(422, 'assistant_privacy');
      if (!screened.message) throw new ApiError(422, 'assistant_input');
      if (!isIP(ip || '')) throw new ApiError(503, 'assistant_unavailable');
      const key = hash('session', ip + ':' + session);
      if (active.has(key)) throw new ApiError(429, 'assistant_quota');
      active.add(key);
      lock = key;
      const turn = await booking.query('select * from odak.assistant_turn_budget($1,$2)', [hash('ip', ip), key]);
      if (turn.rows[0]?.reason) throw quotaError(turn.rows[0]);
      const now = clock();
      if (provider.mode === 'groq' || gemini) {
        if (!safeForProvider(screened)) throw new ApiError(422, 'assistant_privacy');
        let retried = false;
        const perform = async (payload) => {
            const ticket = randomUUID();
            const reserve = provider.estimateAgent(payload);
            const { rows } = await booking.query(gemini ? 'select * from odak.assistant_gemini_budget($1,$2,$3,$4,$5,$6)' :
              'select * from odak.assistant_model_budget($1,$2,$3,$4,$5,$6)',
              [ticket, reserve, ...limits]);
            if (rows[0]?.reason) throw quotaError(rows[0]);
            metrics.calls++;
            metrics.reserved += reserve;
            let tokens = null;
            let total = null;
            let failure;
            try {
              return await provider.complete(payload, (usage, totalUsage) => { tokens = usage; total = totalUsage ?? usage; });
            } catch (error) {
              failure = error;
              throw error;
            } finally {
              if (total === null) metrics.unreported++;
              else metrics.tokens += total;
              await booking.query(gemini ? 'select odak.assistant_gemini_finish($1,$2,$3,$4)' :
                'select odak.assistant_model_finish($1,$2,$3,$4)',
                [ticket, tokens, failure?.status === 429 ? failure.code : null,
                  failure?.status === 429 ? failure.retryAfter || 30 : null]);
            }
        };
        const result = await agent.turn({ key, message: screened.text, now, nativeHistory: gemini, clientDraft: draft,
          earlier: earlier.map((text) => screenMessage(text)).filter((item) => item?.message && safeForProvider(item)).map(({ text }) => text),
          lookup: (path, plan) => lookup(path, plan, ip),
          complete: async (payload) => {
            try { return await perform(payload); }
            catch (error) {
              if (!gemini || retried || error.code !== 'gemini_busy' || (error.retryAfter ?? 0) > 3) throw error;
              retried = true;
              await wait((error.retryAfter || 2) * 1000);
              return perform(payload);
            }
          },
        });
        return json({ ...result, mode: provider.mode, metrics });
      }
      const candidate = Number(/^party:(\d{1,2})$/.exec(pending || '')?.[1]) || null;
      const input = { message: screened.message, today: istanbul(now), draft, pending: candidate ? 'party' : pending };
      const decision = localTurn(input, candidate) ||
        readModel(await provider.generate({ ...input, message: filterMessage(message) || input.message }));
      const inference = 'local';
      if (!decision) throw new ApiError(502, 'assistant_output');
      const { areas } = await lookup('/api/areas', undefined, ip);
      const result = await resolveTurn(draft, decision, areas,
        async (plan) => (await lookup('/api/availability', plan, ip)).available === true, now);
      if (decision.candidate != null) {
        result.reply = 'Alan tercihini not ettim. ' + decision.candidate + ' kişi mi olacaksınız?';
        result.availability = null;
      }
      return json({ ...result, mode: provider.mode, inference, metrics,
        ...(decision.candidate != null && { pending: 'party:' + decision.candidate }),
        changed: Object.keys(result.draft).filter((key) => result.draft[key] !== draft[key]),
        ...(result.draft.date && result.draft.time && result.draft.minutes && {
        end: istanbul(new Date(Date.parse(result.draft.date + 'T' + result.draft.time + ':00+03:00') +
          result.draft.minutes * 60000)),
      }) });
    } catch (error) {
      const code = replies[error.code] ? error.code : error.status && error.status < 500 ? 'assistant_input' : 'assistant_unavailable';
      return json({ error: { code, message: replies[code],
        ...(error.retryAfter && { retryAfter: error.retryAfter }) }, metrics }, error instanceof ApiError ? error.status : 503);
    } finally {
      if (lock) active.delete(lock);
    }
  };
}
