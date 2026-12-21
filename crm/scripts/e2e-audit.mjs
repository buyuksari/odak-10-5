/**
 * Uçtan uca denetim: `npm run test:audit`. Tarayıcı gerektirmez, veriyi bellekte üretir.
 * Herhangi bir senaryo FAIL ise çıkış kodu 1 olur.
 */
import assert from 'node:assert/strict';
import { generateDataset } from '../src/data/generator.js';
import { createStore } from '../src/services/store.js';
import { createCrmAdapter } from '../src/services/crmAdapter.js';
import * as A from '../src/services/crmActions.js';
import { exportBackupJson, loadState, saveState, STORAGE_KEY, validateAndParseBackup } from '../src/services/persistence.js';
import { SCHEMA } from '../src/domain/schema.js';
import { runDataQuality } from '../src/domain/dataQuality.js';
import { computeDashboard } from '../src/domain/kpis.js';
import { ROLES } from '../src/domain/roles.js';
import { maskCustomerForRole } from '../src/domain/rules.js';
import { buildCustomersCsv, buildCustomerTimeline, customerOrders } from '../src/domain/customer360.js';
import * as N from '../src/domain/analytics.js';

const fresh = () => createStore(generateDataset());
const at = (time) => () => `2026-12-31T${time}:00+03:00`;
const ctx = (store, role = ROLES.ADMIN, time = '12:00', idempotencyKey) => ({ store, role, now: at(time), idempotencyKey });
const ok = (r) => { assert.ok(r.ok, JSON.stringify(r)); return r.data; };
const no = (r, code) => { assert.equal(r.ok, false, `beklenen hata: ${code}`); assert.equal(r.error.code, code, r.error.message); };
const quality = (store) => assert.deepEqual(runDataQuality(store.getState()).filter((r) => r.status !== 'PASS'), []);
const newCustomer = { fullName: 'Müşteri 0801', phone: '5000000801', email: 'musteri0801@ornek.invalid', channel: 'Resepsiyon' };
const netOf = (store) => computeDashboard(store.getState(), { from: '2026-12-01', to: '2026-12-31' }).current.netSalesKurus;

/** Ders testi için izole mini veri seti. */
function miniDataset() {
  const data = Object.fromEntries(Object.keys(SCHEMA).map((t) => [t, []]));
  data.Products = [{ id: 'P', name: 'Ürün', category: 'Kafe', priceKurus: 100, revenueType: 'sale', active: true }];
  data.Customers = ['C1', 'C2', 'C3'].map((id) => ({
    customerId: id, fullName: id, phone: '', channel: 'Web', status: 'active', createdAt: '2026-01-01T09:00:00+03:00',
  }));
  [['O1', 'C1', '10-05', 20000, 'completed'], ['O2', 'C1', '10-12', 30000, 'completed'],
    ['O3', 'C2', '10-08', 10000, 'cancelled'], ['O4', 'C3', '09-15', 15000, 'completed']].forEach(([orderId, customerId, day, price, status]) => {
    data.Orders.push({ orderId, customerId, status, channel: 'Web', createdAt: `2026-${day}T12:00:00+03:00`, idempotencyKey: `IDM-${orderId}-mini` });
    data.OrderItems.push({ orderItemId: `I-${orderId}`, orderId, productId: 'P', quantity: 1, unitPriceKurus: price, discountKurus: 0 });
  });
  return data;
}

const SCENARIOS = [
  ['16/16 veri kalitesi', () => {
    const results = runDataQuality(fresh().getState());
    assert.equal(results.length, 16);
    quality(fresh());
  }],
  ['Ekim çekirdek KPI (ders testi)', () => {
    const { current } = computeDashboard(miniDataset(), { from: '2026-10-01', to: '2026-10-31' });
    assert.deepEqual(
      [current.netSalesKurus, current.validOrderCount, current.aovKurus, current.activeCustomers, current.repeatRate.value],
      [50000, 2, 25000, 1, 1],
    );
  }],
  ['RBAC ve maskeleme', () => {
    const s = fresh();
    const rows = s.getState().Customers;
    const target = rows[0];
    const orderId = s.getState().Orders[0].orderId;
    for (const role of [ROLES.OPS, ROLES.SUPPORT, ROLES.MARKETING]) {
      const csv = buildCustomersCsv(rows, role);
      assert.ok(!csv.includes(target.phone) && !csv.includes(target.email), `${role} CSV maskesiz`);
      assert.notEqual(maskCustomerForRole(target, role).phone, target.phone);
      no(A.anonymizeCustomerAction(ctx(s, role), { customerId: target.customerId }), 'FORBIDDEN');
      no(A.updateProductPrice(ctx(s, role), { productId: 'PRD-KAF-01', priceKurus: 1 }), 'FORBIDDEN');
      no(A.refundOrder(ctx(s, role), { orderId, refundKey: 'audit-rbac-refund' }), 'FORBIDDEN');
    }
    for (const [fn, payload] of [
      [A.addCustomer, newCustomer],
      [A.createOrder, { items: [{ productId: 'PRD-KAF-01', quantity: 1 }] }],
      [A.createReservation, { customerId: 'CUS-0001' }],
      [A.assignLocker, { customerId: 'CUS-0001', lockerNo: 'D-01' }],
      [A.createCampaignSimulation, { name: 'x', consentChannel: 'sms', segment: 'Aktif', budgetKurus: 0 }],
    ]) no(fn(ctx(s, ROLES.SUPPORT), payload), 'FORBIDDEN');
    for (const [fn, payload] of [
      [A.transitionTicket, { ticketId: 'TCK-0001', status: 'in_progress' }],
      [A.createCampaignSimulation, { name: 'x', consentChannel: 'sms', segment: 'Aktif', budgetKurus: 0 }],
    ]) no(fn(ctx(s, ROLES.OPS), payload), 'FORBIDDEN');
    no(A.createTicket(ctx(s, ROLES.MARKETING), { customerId: 'CUS-0001', subject: 'x', priority: 'low' }), 'FORBIDDEN');
    no(A.addCustomer(ctx(s, ROLES.MARKETING), newCustomer), 'FORBIDDEN');
    no(A.createOrder(ctx(s, ROLES.MARKETING), { items: [{ productId: 'PRD-KAF-01', quantity: 1 }] }), 'FORBIDDEN');
    no(A.createCampaignSimulation(ctx(s, ROLES.OPS), { name: 'x', consentChannel: 'sms', segment: 'Aktif', budgetKurus: 0 }), 'FORBIDDEN');
    assert.ok(buildCustomersCsv(rows, ROLES.ADMIN).includes(target.phone));
    assert.equal(maskCustomerForRole(target, ROLES.ADMIN).email, target.email);
    assert.equal(s.getState().AuditLogs.length, fresh().getState().AuditLogs.length, 'reddedilen işlem iz bırakmamalı');
    // İzinli roller: Resepsiyon yazar ama çözmez/iade etmez; Destek çözer; Yönetici iade eder.
    const p = fresh();
    ok(A.createTicket(ctx(p, ROLES.OPS), { customerId: 'CUS-0001', subject: 'Genel: rbac', priority: 'low' }));
    const { ticketId } = ok(A.createTicket(ctx(p, ROLES.SUPPORT), { customerId: 'CUS-0001', subject: 'Genel: rbac 2', priority: 'low' }));
    ok(A.transitionTicket(ctx(p, ROLES.SUPPORT, '13:00'), { ticketId, status: 'in_progress' }));
    no(A.transitionTicket(ctx(p, ROLES.OPS, '14:00'), { ticketId, status: 'resolved' }), 'FORBIDDEN');
    ok(A.addCustomer(ctx(p, ROLES.OPS), newCustomer));
    const sale = ok(A.createOrder(ctx(p, ROLES.OPS), { customerId: 'CUS-0001', items: [{ productId: 'PRD-KAF-01', quantity: 1 }] }));
    ok(A.createReservation(ctx(p, ROLES.OPS), { customerId: 'CUS-0001', floor: 3, resourceType: 'masa', resourceId: 'K2-M01', startsAt: '2026-12-31T00:00:00+03:00', endsAt: '2026-12-31T00:30:00+03:00' }));
    no(A.refundOrder(ctx(p, ROLES.OPS), { orderId: sale.orderId, refundKey: 'audit-ops-refund' }), 'FORBIDDEN');
    ok(A.refundOrder(ctx(p), { orderId: sale.orderId, refundKey: 'audit-admin-refund' }));
  }],
  ['Müşteri 360° izolasyonu', () => {
    const s = fresh();
    const [a, b] = ['CUS-0001', 'CUS-0002'].map((id) => buildCustomerTimeline(s.getState(), id));
    assert.ok(a.length && b.length);
    const ids = new Set(a.map((e) => `${e.type}|${e.id}`));
    assert.ok(b.every((e) => !ids.has(`${e.type}|${e.id}`)));
    for (const table of ['Orders', 'Reservations', 'Tickets']) {
      const key = SCHEMA[table].pk;
      const owner = new Map(s.getState()[table].map((r) => [r[key], r.customerId]));
      a.filter((e) => owner.has(e.id)).forEach((e) => assert.equal(owner.get(e.id), 'CUS-0001'));
    }
    const { customerId } = ok(A.addCustomer(ctx(s), newCustomer));
    assert.equal(buildCustomerTimeline(s.getState(), customerId).length, 0);
    assert.equal(customerOrders(s.getState(), customerId).reduce((sum, o) => sum + o.net, 0), 0);
  }],
  ['Dedup, idempotency, KVKK', () => {
    const s = fresh();
    const first = ok(A.addCustomer(ctx(s, ROLES.OPS, '12:00', 'audit-add-0001'), newCustomer));
    assert.deepEqual(ok(A.addCustomer(ctx(s, ROLES.OPS, '12:00', 'audit-add-0001'), newCustomer)), first);
    assert.equal(s.getState().Customers.length, 801);
    no(A.addCustomer(ctx(s), { ...newCustomer, email: 'musteri0802@ornek.invalid' }), 'DUPLICATE');
    const history = s.getState().ConsentHistory.length;
    ok(A.updateCustomerConsent(ctx(s), { customerId: first.customerId, consentChannel: 'sms', granted: true }));
    assert.equal(s.getState().ConsentHistory.length, history + 1);
    const links = () => ['Orders', 'Reservations', 'Memberships'].map((t) => s.getState()[t].filter((r) => r.customerId === 'CUS-0001').length);
    const before = links();
    ok(A.anonymizeCustomerAction(ctx(s), { customerId: 'CUS-0001' }));
    assert.deepEqual(links(), before);
    assert.equal(s.getState().Customers[0].phone, '');
    quality(s);
  }],
  ['Rezervasyon ve dolap çakışması', () => {
    const s = fresh();
    const slot = { floor: 3, resourceType: 'masa', resourceId: 'K2-M01', startsAt: '2026-12-31T00:00:00+03:00', endsAt: '2026-12-31T00:30:00+03:00' };
    const busy = s.getState().Reservations.filter((r) => r.resourceId === 'K2-M01' && Date.parse(r.startsAt) < Date.parse(slot.endsAt) && Date.parse(r.endsAt) > Date.parse(slot.startsAt));
    assert.equal(busy.length, 0, 'test saati seed verisinde dolu');
    const { reservationId } = ok(A.createReservation(ctx(s), { ...slot, customerId: 'CUS-0001' }));
    no(A.createReservation(ctx(s), { ...slot, customerId: 'CUS-0002' }), 'CONFLICT');
    ok(A.transitionReservation(ctx(s), { reservationId, status: 'no_show' }));
    assert.equal(s.getState().Reservations.at(-1).status, 'no_show');
    const lockerNo = A_freeLocker(s);
    ok(A.assignLocker(ctx(s), { customerId: 'CUS-0001', lockerNo }));
    no(A.assignLocker(ctx(s), { customerId: 'CUS-0002', lockerNo }), 'CONFLICT');
    quality(s);
  }],
  ['Sipariş, iade, fiyat sabitliği', () => {
    const s = fresh();
    const start = netOf(s);
    const { orderId, totalKurus } = ok(A.createOrder(ctx(s), {
      customerId: 'CUS-0001', items: [{ productId: 'PRD-KAF-01', quantity: 2 }, { productId: 'PRD-GIR-01', quantity: 1 }],
    }));
    const refund = { orderId, amountKurus: 5000, refundKey: 'audit-refund-0001' };
    ok(A.refundOrder(ctx(s), refund));
    no(A.refundOrder(ctx(s), refund), 'DUPLICATE');
    assert.equal(netOf(s), start + totalKurus - 5000);
    const lines = JSON.stringify(s.getState().OrderItems);
    ok(A.updateProductPrice(ctx(s), { productId: 'PRD-KAF-01', priceKurus: 99900 }));
    assert.equal(JSON.stringify(s.getState().OrderItems), lines);
    assert.equal(netOf(s), start + totalKurus - 5000);
    quality(s);
  }],
  ['Destek SLA ve izinli kampanya', () => {
    const s = fresh();
    const { ticketId } = ok(A.createTicket(ctx(s), { customerId: 'CUS-0001', subject: 'Gürültü: denetim', priority: 'urgent' }));
    ['in_progress', 'resolved', 'closed'].forEach((status, i) => ok(A.transitionTicket(ctx(s, ROLES.SUPPORT, `1${3 + i}:00`), { ticketId, status })));
    const ticket = s.getState().Tickets.at(-1);
    assert.equal(ticket.satisfactionScore, undefined);
    const sla = N.ticketSla(ticket, at('18:00')());
    assert.deepEqual([sla.responseHours, sla.resolutionHours, sla.breached], [1, 2, false]);
    const { campaignId } = ok(A.createCampaignSimulation(ctx(s, ROLES.MARKETING), {
      name: 'Denetim', consentChannel: 'email', segment: 'Tüm müşteriler', budgetKurus: 1000,
    }));
    const granted = new Set(s.getState().Consents.filter((c) => c.consentChannel === 'email' && c.granted).map((c) => c.customerId));
    const sent = s.getState().CampaignEvents.filter((e) => e.campaignId === campaignId && e.type === 'sent');
    assert.ok(sent.length > 0);
    assert.equal(sent.filter((e) => !granted.has(e.customerId)).length, 0);
    quality(s);
  }],
  ['RFM ve kohort', () => {
    const data = fresh().getState();
    const rfm = N.computeRfm(data);
    assert.equal(rfm.segments.length, 10);
    assert.equal(rfm.segments.reduce((sum, x) => sum + x.count, 0) + rfm.noPurchaseCustomers.length, 800);
    assert.deepEqual([...new Set(rfm.customers.map((c) => c.f))].sort(), [1, 2, 3, 4, 5]);
    assert.equal(N.COHORT_MONTHS.length, 12);
    N.computeCohorts(data).forEach((row, i) => {
      assert.equal(row.cells[0].count, row.size);
      row.cells.forEach((c) => assert.equal(c.state, i + c.offset >= N.COHORT_MONTHS.length ? 'unobserved' : 'observed'));
    });
  }],
  ['Yedekleme, kalıcılık, web adaptörü', async () => {
    const source = fresh();
    ok(A.addCustomer(ctx(source), newCustomer));
    const json = exportBackupJson(source.getState());
    const restored = validateAndParseBackup(json);
    assert.ok(restored.ok, restored.errors?.join(' | '));
    const target = fresh();
    target.replaceState(restored.data);
    assert.equal(target.getState().Customers.length, 801);
    assert.equal(validateAndParseBackup('{bozuk').ok, false);
    const broken = JSON.parse(json);
    broken.data.Orders[0].customerId = 'CUS-YOK';
    assert.equal(validateAndParseBackup(JSON.stringify(broken)).ok, false, 'kopuk FK reddedilmeli');
    delete broken.data.AuditLogs;
    assert.equal(validateAndParseBackup(JSON.stringify(broken)).ok, false, 'eksik tablo reddedilmeli');

    const memory = new Map();
    const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
    assert.equal(loadState(storage), null);
    assert.ok(saveState(source.getState(), storage));
    assert.equal(loadState(storage).Customers.length, 801);
    storage.setItem(STORAGE_KEY, '{"format":"eski"}');
    assert.equal(loadState(storage), null);

    const web = fresh();
    const crm = createCrmAdapter(web, { now: at('12:00') });
    const person = { fullName: 'Müşteri 0802', phone: '5000000802', email: 'musteri0802@ornek.invalid' };
    const created = ok(await crm.createCustomer(person, { idempotencyKey: 'web-musteri-0001' }));
    ok(await crm.createCustomer(person, { idempotencyKey: 'web-musteri-0001' }));
    assert.equal(web.getState().Customers.length, 801);
    no(await createCrmAdapter(web, { now: at('12:00') }).createCustomer(person, { idempotencyKey: 'web-musteri-0001' }), 'IDEMPOTENCY_KEY_REUSED');
    ok(await crm.createReservation({
      customerId: created.customerId, floor: 2, resourceType: 'grup_odasi', resourceId: 'K1-O01',
      startsAt: '2026-12-31T23:00:00+03:00', endsAt: '2026-12-31T23:30:00+03:00',
    }, { idempotencyKey: 'web-rezervasyon-0001' }));
    ok(await crm.updateConsent({ customerId: created.customerId, consentChannel: 'sms', granted: true }, { idempotencyKey: 'web-izin-0001' }));
    assert.equal(web.getState().Reservations.at(-1).channel, 'Web');
    quality(web);
  }],
];

function A_freeLocker(store) {
  const taken = new Set(store.getState().LockerAssignments.filter((a) => a.status === 'active').map((a) => a.lockerNo));
  return Array.from({ length: 60 }, (_, i) => `D-${String(i + 1).padStart(2, '0')}`).find((no_) => !taken.has(no_));
}

let failed = 0;
const rows = [];
for (const [index, [name, run]] of SCENARIOS.entries()) {
  try {
    await run();
    rows.push([index + 1, name, 'PASS']);
  } catch (error) {
    failed += 1;
    rows.push([index + 1, name, `FAIL: ${error.message.split('\n')[0]}`]);
  }
}
console.log('\n #  | Senaryo                              | Sonuç');
console.log('----+--------------------------------------+------');
for (const [no_, name, result] of rows) console.log(`${String(no_).padStart(2)}  | ${name.padEnd(36)} | ${result}`);
console.log(`\n${rows.length - failed}/${rows.length} PASS`);
process.exitCode = failed ? 1 : 0;
