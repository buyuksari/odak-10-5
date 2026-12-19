import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { ApiError, createApi } from '../../backend/api.mjs';
import { databasePool } from '../../backend/config.mjs';
import { localServer } from '../../backend/local.mjs';

const { PGHOST, PGPORT, PGDATABASE } = process.env;
const options = { skip: !PGHOST || !PGDATABASE };
const idempotency = () => randomBytes(32).toString('base64url');

test('API HTTP integration with isolated PostgreSQL and simulated Auth', options, async (t) => {
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(PGHOST));
  assert.ok(/^odak_test_[a-z0-9_]+$/.test(PGDATABASE));
  const owner = new pg.Pool();
  const origin = 'http://127.0.0.1:8787';
  const password = randomBytes(24).toString('hex');
  const user = randomUUID();
  const actor = randomUUID();
  const host = PGHOST.includes(':') ? '[' + PGHOST + ']' : PGHOST;
  const uri = (role) => 'postgresql://' + role + ':' + password + '@' + host + ':' + PGPORT + '/' + PGDATABASE;
  const booking = databasePool(uri('odak_api_test_booking'), 'local');
  const admin = databasePool(uri('odak_api_test_admin'), 'local');
  const config = { origin, secret: randomBytes(32), booking, admin, verifyAdmin: async (token) => {
    if (!['staff', 'observer', 'no-mfa'].includes(token)) throw new Error('invalid fake credential');
    return { sub: token === 'observer' ? user : actor, role: 'authenticated', aal: token === 'no-mfa' ? 'aal1' : 'aal2' };
  } };
  const servers = [];
  t.after(async () => {
    await Promise.all(servers.map((server) => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    })));
    await Promise.all([booking.end(), admin.end(), owner.end()]);
  });
  await owner.query("create role odak_api_test_booking login password '" + password + "'; " +
    "create role odak_api_test_admin login password '" + password + "';" +
    'grant odak_booking_writer to odak_api_test_booking; grant odak_admin_bridge to odak_api_test_admin');
  await owner.query('insert into auth.users(id) values ($1),($2)', [user, actor]);
  await owner.query('insert into odak.admin_memberships(user_id) values ($1)', [actor]);

  async function open(apiConfig = config) {
    const handler = createApi(apiConfig);
    // İki cihazı temsil eden IP yalnızca bu yerel test sunucusunda taklit edilir.
    const server = localServer((req) => handler(req, req.headers.get('x-test-client') || 'base'));
    servers.push(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    return async (path, { method = 'GET', data, token, key, client, extra } = {}) => {
      const res = await fetch(base + '/api/' + path, {
        method, headers: { ...(data !== undefined && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: 'Bearer ' + token }), ...(key && { 'Idempotency-Key': key }),
          ...(client && { 'X-Test-Client': client }), ...extra },
        ...(data !== undefined && { body: JSON.stringify(data) }),
      });
      assert.equal(res.headers.get('cache-control'), 'no-store');
      return { code: res.status, data: await res.json() };
    };
  }
  const request = await open();
  const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const plan = { area: 'bahce', date, time: '23:30', minutes: 120, party: 15 };
  const contact = { name: 'Sentetik Kişi', channel: 'email', value: 'test@example.invalid' };
  const hold = (data, key = idempotency(), client = 'base') =>
    request('holds', { method: 'POST', data, key, client });
  const submit = (record, body = contact) =>
    request('reservations/' + record.reference + '/submit', { method: 'POST', token: record.accessToken, data: { participants: [body, ...Array.from({length:14}, (_,i) => ({ ...contact, value:'test'+i+'@example.invalid' }))] } });
  const status = (record, token = record.accessToken) =>
    request('reservations/' + record.reference, { token });
  const staff = (record, action, token) =>
    request('admin/reservations/' + record.reference + '/' + action, { method: 'POST', token });

  const areas = await request('areas');
  assert.equal(areas.code, 200);
  assert.equal(areas.data.areas.length, 5);
  assert.equal((await request('areas', { method: 'POST' })).code, 405);
  assert.equal((await request('areas', { extra: { Origin: 'https://unapproved.example' } })).code, 403);
  assert.equal((await hold({ ...plan, party: '6' }, idempotency(), 'validation')).code, 400);
  assert.equal((await hold({ ...plan, date: '2099-02-30' }, idempotency(), 'validation')).code, 400);
  assert.equal((await hold({ date }, idempotency(), 'validation')).code, 400);
  assert.equal((await hold({ ...plan, date: '2020-01-01' }, idempotency(), 'validation')).data.error.code, 'past_start');
  assert.equal((await hold({ ...plan, party: 16 }, idempotency(), 'validation')).data.error.code, 'insufficient_capacity');
  assert.equal((await hold({ ...plan, area: 'x'.repeat(3000) }, idempotency(), 'validation')).code, 413);

  const key = idempotency();
  const availability = () => request('availability', { method: 'POST', data: plan });
  assert.deepEqual(await availability(), { code: 200, data: { available: true } });
  const [first, second] = await Promise.all([hold(plan, key, 'device-a'), hold(plan, idempotency(), 'device-b')]);
  const success = [first, second].find((item) => item.code === 200);
  const conflict = [first, second].find((item) => item.code === 409);
  assert.ok(success);
  assert.equal(conflict?.data.error.code, 'no_available_place');
  const record = success.data;
  const retryKey = first.code === 200 ? key : null;
  assert.equal(record.status, 'held');
  assert.equal(record.starts_at.slice(11, 16), '20:30');
  assert.equal(record.ends_at.slice(11, 16), '22:30');
  assert.equal(new Date(record.ends_at) - new Date(record.starts_at), 7200000);
  assert.deepEqual(await availability(), { code: 200, data: { available: false } });
  assert.equal((await status(record, idempotency())).code, 404);
  assert.equal((await request('reservations/' + record.reference)).code, 401);
  if (retryKey) assert.deepEqual((await hold(plan, retryKey, 'device-a')).data, record);

  assert.equal((await submit(record, { ...contact, value: 'broken' })).code, 400);
  const pending = await submit(record);
  assert.equal(pending.data.status, 'pending');
  assert.deepEqual(await submit(record), pending);
  assert.equal((await submit(record, { ...contact, name: 'Farklı' })).code, 409);
  assert.ok(!JSON.stringify(await status(record)).includes(contact.value));
  assert.ok(!('accessToken' in (await status(record)).data));
  assert.equal((await staff(record, 'confirm', null)).code, 401);
  assert.equal((await staff(record, 'cancel', 'bad')).code, 401);
  assert.equal((await staff(record, 'confirm', 'no-mfa')).code, 403);
  assert.equal((await staff(record, 'cancel', 'observer')).code, 403);
  assert.equal((await staff(record, 'confirm', 'staff')).data.status, 'confirmed');
  assert.equal((await staff(record, 'cancel', 'staff')).data.status, 'cancelled');
  assert.equal((await availability()).data.available, true);

  const repeatKey = idempotency();
  const next = (await hold(plan, repeatKey, 'next')).data;
  assert.deepEqual((await hold(plan, repeatKey, 'next')).data, next);
  assert.equal((await hold({ ...plan, minutes: 90 }, repeatKey, 'next')).code, 409);
  const deleteHold = (entry) => request('reservations/' + entry.reference, { method: 'DELETE', token: entry.accessToken });
  assert.equal((await deleteHold(next)).data.status, 'cancelled');
  assert.equal((await deleteHold(next)).data.status, 'cancelled');

  const expiredHold = (await hold(plan, idempotency(), 'expiry')).data;
  await owner.query("update odak.reservations set created_at=now()-interval '20 minutes', hold_until=now()-interval '5 minutes' where id=$1",
    [expiredHold.reference]);
  assert.equal((await status(expiredHold)).data.status, 'expired');
  assert.equal((await submit(expiredHold)).data.status, 'expired');
  const expiredApproval = (await hold(plan, idempotency(), 'expiry')).data;
  assert.equal((await submit(expiredApproval)).data.status, 'pending');
  await owner.query("update odak.reservations set created_at=now()-interval '30 minutes', submitted_at=now()-interval '25 minutes', hold_until=now()-interval '5 minutes' where id=$1",
    [expiredApproval.reference]);
  assert.equal((await staff(expiredApproval, 'confirm', 'staff')).data.status, 'expired');
  assert.equal((await availability()).data.available, true);

  const broken = databasePool(uri('odak_nonexistent_test_role'), 'local');
  t.after(() => broken.end());
  const closedHost = new URL(uri('odak_api_test_booking'));
  const temp = localServer(() => { throw new ApiError(500, 'internal'); });
  await new Promise((resolve) => temp.listen(0, '127.0.0.1', resolve));
  const unusedPort = temp.address().port;
  await new Promise((resolve) => temp.close(resolve));
  closedHost.port = String(unusedPort);
  const offlinePool = databasePool(closedHost.href, 'local');
  t.after(() => offlinePool.end());
  const offline = await open({ ...config, booking: offlinePool });
  assert.equal((await offline('areas')).data.error.code, 'unavailable');
  assert.equal((await offline('areas')).code, 503);
  const serverError = await open({ ...config, booking: broken });
  const failure = await serverError('areas');
  assert.equal(failure.code, 500);
  assert.equal(failure.data.error.code, 'internal');
  assert.ok(!JSON.stringify(failure).includes('odak_nonexistent_test_role'));
});
