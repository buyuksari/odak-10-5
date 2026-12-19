import http from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ApiError, createApi, errorResponse } from './api.mjs';
import { createAdmin, localProvider } from './admin.mjs';
import { preview } from './preview.mjs';
import { environment } from './config.mjs';
import { sharedRateLimit } from './rate-limit.mjs';
import { assistantHandler } from './assistant.mjs';

export function localServer(handler) {
  return http.createServer(async (incoming, outgoing) => {
    let response;
    try {
      if (!incoming.url?.startsWith('/') || incoming.url.startsWith('//')) throw new ApiError(400, 'bad_request');
      const body = !['GET', 'HEAD'].includes(incoming.method);
      const req = new Request('http://127.0.0.1' + incoming.url, {
        method: incoming.method, headers: incoming.headers,
        ...(body && { body: Readable.toWeb(incoming), duplex: 'half' }),
      });
      response = await handler(req, incoming.socket.remoteAddress);
    } catch (error) { response = errorResponse(error); }
    const headers = Object.fromEntries(response.headers);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies;
    outgoing.writeHead(response.status, headers);
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing).catch(() => outgoing.destroy());
    else outgoing.end();
  });
}

export function demoServer(config, provider, assistantEnv = {}) {
  const visitor = createApi({ ...config, rateLimit: sharedRateLimit(config.booking, config.secret) });
  const admin = createAdmin({ ...config, db: config.admin, local: true, provider,
    rateLimit: sharedRateLimit(config.admin, config.secret) });
  const assistant = assistantHandler({ ...config, visitor }, assistantEnv);
  return localServer(preview((request, ip) => {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/assistant/')) return assistant(request, ip);
    return path.startsWith('/api/manage/') ? admin(request, ip) : visitor(request, ip);
  }, config.origin, { databaseMode: true, assistant: Boolean(assistantEnv.ODAK_AI_MODE) }));
}

if (import.meta.main) {
  if (process.env.ODAK_API_MODE !== 'local') throw new Error('local_mode_required');
  const config = environment(process.env);
  demoServer(config, localProvider(process.env), process.env).listen(Number(process.env.ODAK_LOCAL_PORT || 8787), '127.0.0.1');
}
