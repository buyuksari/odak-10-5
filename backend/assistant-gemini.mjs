import { ApiError } from './api.mjs';

const model = process.env.ODAK_GEMINI_MODEL || 'gemini-3.5-flash-lite';

function prepare({ messages, tools, tool_choice }) {
  const contents = [];
  for (const message of messages.slice(1)) {
    if (message.role === 'tool') {
      const functionResponse = { name: message.name, ...(message.nativeId && { id: message.nativeId }), response: JSON.parse(message.content) };
      const last = contents.at(-1);
      if (last?.parts[0]?.functionResponse) last.parts.push({ functionResponse });
      else contents.push({ role: 'user', parts: [{ functionResponse }] });
    } else {
      contents.push({ role: message.role === 'assistant' ? 'model' : 'user',
        parts: message.nativeParts || [{ text: message.content }] });
    }
  }
  const functionDeclarations = tools.map(({ function: { name, description, parameters } }) =>
    ({ name, description, parametersJsonSchema: parameters }));
  return {
    systemInstruction: { parts: [{ text: messages[0].content }] }, contents,
    tools: [{ functionDeclarations }],
    ...(tool_choice === 'none' && { toolConfig: { functionCallingConfig: { mode: 'NONE' } } }), generationConfig: { maxOutputTokens: 768 },
  };
}

function limitError(metadata, headers) {
  const details = metadata?.error?.details || [];
  const violations = details.flatMap(({ violations }) => violations || []);
  const quota = violations.map(({ quotaId, quotaMetric }) => [quotaId, quotaMetric].join(' ')).join(' ');
  const error = new ApiError(429, /perday|per_day/i.test(quota) ? 'gemini_day' :
    /token/i.test(quota) ? 'gemini_tokens' : /perminute|per_minute/i.test(quota) ? 'gemini_minute' : 'gemini_quota');
  const delay = Number(headers.get('retry-after')) || parseFloat(details.find(({ retryDelay }) => retryDelay)?.retryDelay);
  if (delay > 0) error.retryAfter = Math.min(86400, Math.ceil(delay));
  return error;
}

export function geminiProvider(key, fetcher = fetch) {
  return {
    model, mode: 'gemini',
    estimateAgent(input) {
      return Buffer.byteLength(JSON.stringify(prepare(input))) + 256;
    },
    async complete(input, onUsage) {
      let response;
      try {
        response = await fetcher('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
          headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(prepare(input)),
        });
      } catch { throw new ApiError(503, 'gemini_connection'); }
      const data = await response.json().catch(() => null);
      if (response.status === 429) throw limitError(data, response.headers);
      if (response.status === 503) {
        const error = new ApiError(503, 'gemini_busy');
        const seconds = Number(response.headers.get('retry-after'));
        if (seconds > 0) error.retryAfter = Math.min(86400, Math.ceil(seconds));
        throw error;
      }
      if (!response.ok) {
        console.error('gemini_http_error', { model, status: response.status, errorStatus: data?.error?.status || null, message: typeof data?.error?.message === 'string' ? data.error.message.slice(0, 240) : null });
        throw new ApiError(503, 'assistant_unavailable');
      }
      const usage = data?.usageMetadata;
      if (Number.isSafeInteger(usage?.promptTokenCount))
        onUsage?.(usage.promptTokenCount, usage.totalTokenCount);
      const candidate = data?.candidates?.[0];
      const parts = candidate?.content?.parts;
      if (candidate?.finishReason !== 'STOP' || !parts?.length) throw new ApiError(502, 'assistant_output');
      const tool_calls = parts.flatMap(({ functionCall }, index) => {
        if (!functionCall) return [];
        const args = { ...functionCall.args };
        if (functionCall.name === 'update_draft') {
          for (const field of ['party', 'minutes'])
            if (typeof args[field] === 'string' && /^\d{1,3}$/.test(args[field])) args[field] = Number(args[field]);
        }
        return [{ id: functionCall.id || 'gemini-' + index, type: 'function', nativeId: functionCall.id,
          function: { name: functionCall.name, arguments: JSON.stringify(args) } }];
      });
      return { content: parts.filter(({ thought }) => !thought).map(({ text }) => text || '').join(''),
        tool_calls, nativeParts: parts };
    },
  };
}
