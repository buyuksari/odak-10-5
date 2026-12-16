import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CustomerPicker } from '../components/CustomerPicker.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { Modal } from '../components/Modal.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { fmtDateTime } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { createTicket, newIdempotencyKey, transitionTicket } from '../services/crmActions.js';
import { appNow } from '../services/clock.js';
import { computeSupport, TICKET_CATEGORIES, ticketCategory, ticketSla } from '../domain/analytics.js';
import { SLA_POLICY } from '../domain/constants.js';
import { screenAccess } from '../domain/roles.js';
import { STATUS } from '../domain/schema.js';

const PRIORITY_LABELS = { urgent: 'Acil', high: 'Yüksek', normal: 'Normal', low: 'Düşük' };
const PRIORITIES = Object.keys(PRIORITY_LABELS);
const STATUS_LABELS = { open: 'Açık', in_progress: 'İşlemde', resolved: 'Çözüldü', closed: 'Kapalı' };
const NEXT = { open: ['in_progress', 'İşleme Al'], in_progress: ['resolved', 'Çözüldü'], resolved: ['closed', 'Kapat'] };
const one = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const percent = (v) => (v === null ? '—' : `%${one.format(v * 100)}`);
const hours = (v) => (v === null ? '—' : `${one.format(v)} sa`);
const CARD = 'min-w-0 gap-4 p-4 shadow-xs sm:p-5';
const SLA_COLUMNS = [
  { key: 'priority', label: 'Öncelik' },
  { key: 'response', label: 'İlk yanıt', align: 'right' },
  { key: 'resolution', label: 'Çözüm', align: 'right' },
];
const SLA_ROWS = PRIORITIES.map((p) => ({
  id: p, priority: PRIORITY_LABELS[p], response: `${SLA_POLICY[p].response} sa`, resolution: `${SLA_POLICY[p].resolution} sa`,
}));

function Metric({ label, value, hint }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-bold leading-8 tracking-tight tabular-nums">{value}</dd>
      <dd className="text-xs leading-4 text-muted-foreground">{hint}</dd>
    </div>
  );
}

function TicketForm({ role, onDone }) {
  const { Customers } = useStore();
  const { run, notice, clear } = useAction(role);
  const [key] = useState(newIdempotencyKey);
  const [form, setForm] = useState({ customerId: '', category: TICKET_CATEGORIES[0].name, detail: '', priority: 'normal' });
  const set = (patch) => { clear(); setForm({ ...form, ...patch }); };

  const submit = (e) => {
    e.preventDefault();
    const { prefix } = TICKET_CATEGORIES.find((c) => c.name === form.category);
    const detail = form.detail.trim();
    const subject = detail && prefix ? `${prefix}: ${detail}` : detail;
    const response = run(createTicket, { customerId: form.customerId, subject, priority: form.priority }, 'Talep açıldı', key);
    if (response.ok) onDone(`Talep açıldı: ${response.data.ticketId}`);
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      <CustomerPicker customers={Customers} value={form.customerId} onChange={(customerId) => set({ customerId })} />
      <div className="ok-field-pair">
        <label className="ok-field">Kategori
          <select value={form.category} onChange={(e) => set({ category: e.target.value })}>
            {TICKET_CATEGORIES.map((c) => <option key={c.name}>{c.name}</option>)}
          </select>
        </label>
        <label className="ok-field">Öncelik
          <select value={form.priority} onChange={(e) => set({ priority: e.target.value })}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
          </select>
        </label>
      </div>
      <label className="ok-field">Konu<input required value={form.detail} onChange={(e) => set({ detail: e.target.value })} placeholder="Örn. sessiz katta konuşma" /></label>
      <p className="ok-muted">Konuya kişisel veri yazmayın.</p>
      {notice}
      <div><Button type="submit" disabled={!form.customerId}>Talebi kaydet</Button></div>
    </form>
  );
}

export default function Support({ role, onNavigate }) {
  const data = useStore();
  const { run, notice } = useAction(role);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [category, setCategory] = useState('');
  const [onlyBreached, setOnlyBreached] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState('');
  const now = appNow();
  const stats = useMemo(() => computeSupport(data, appNow()), [data]);
  const names = useMemo(() => new Map(data.Customers.map((c) => [c.customerId, c.fullName])), [data.Customers]);

  const rows = data.Tickets
    .map((t) => ({ ...t, category: ticketCategory(t.subject), sla: ticketSla(t, now) }))
    .filter((t) => (!status || t.status === status) && (!priority || t.priority === priority)
      && (!category || t.category === category) && (!onlyBreached || t.sla.breached))
    .sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));

  const select = (label, value, onChange, options) => (
    <label className="ok-field">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Tümü</option>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
    </label>
  );

  const columns = [
    { key: 'ticketId', label: 'No' },
    { key: 'subject', label: 'Konu' },
    {
      key: 'customerId', label: 'Müşteri', render: (t) => {
        const name = names.get(t.customerId);
        if (!name || !onNavigate || !screenAccess(role, 'customers')) return name ?? '—';
        return (
          <button type="button" className="ok-link" onClick={() => onNavigate('customers', { customerId: t.customerId, at: Date.now() })}>{name}</button>
        );
      },
    },
    { key: 'priority', label: 'Öncelik', render: (t) => <StatusBadge status={t.priority} /> },
    { key: 'status', label: 'Durum', render: (t) => <StatusBadge status={t.status} /> },
    { key: 'openedAt', label: 'Açılış', render: (t) => fmtDateTime(t.openedAt) },
    {
      key: 'sla', label: 'SLA', render: (t) => (
        <>
          {t.sla.breached
            ? <span className="ok-badge is-warn">{t.sla.responseBreached ? 'Yanıt ihlali' : 'Çözüm ihlali'}</span>
            : <span className="ok-badge">Süresinde</span>}
          <br /><small>Yanıt {hours(t.sla.responseHours)} · Çözüm {hours(t.sla.resolutionHours)}</small>
        </>
      ),
    },
    { key: 'satisfactionScore', label: 'Memnuniyet', render: (t) => (t.satisfactionScore ? `${t.satisfactionScore}/5` : 'Ölçülmedi') },
    {
      key: 'actions', label: 'İşlem', render: (t) => (NEXT[t.status] ? (
        <Button size="sm" className="h-7 px-2.5 text-xs" onClick={() => {
          setMessage('');
          run(transitionTicket, { ticketId: t.ticketId, status: NEXT[t.status][0] }, `${t.ticketId}: ${STATUS_LABELS[NEXT[t.status][0]]}`);
        }}>{NEXT[t.status][1]}</Button>
      ) : '—'),
    },
  ];

  return (
    <div className="ok-stack">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Destek talepleri, SLA süreleri ve şikâyet yoğunluğu.</p>
        <Button onClick={() => { setMessage(''); setCreating(true); }}><Plus className="size-3.5" aria-hidden="true" /> Yeni talep</Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>SLA politikası</h2>
            <span className="ok-badge">Örnek işletme politikası</span>
          </div>
          <DataTable caption="SLA politikası" columns={SLA_COLUMNS} rows={SLA_ROWS} rowKey="id" />
          <dl className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <Metric label="Acil SLA uyum oranı" value={percent(stats.urgentCompliance.value)}
              hint={`${stats.urgentCompliance.numerator} / ${stats.urgentCompliance.denominator} acil kayıtta ilk yanıt ≤ ${SLA_POLICY.urgent.response} sa`} />
            <Metric label="Gürültü şikâyeti / 1.000 ziyaret"
              value={stats.noisePerThousand.value === null ? '—' : one.format(stats.noisePerThousand.value)}
              hint={`Fizibilite göstergesi · ${stats.noisePerThousand.numerator} şikâyet / ${stats.noisePerThousand.denominator.toLocaleString('tr-TR')} ziyaret (müşteri-günü)`} />
          </dl>
        </Card>
        <Card className={CARD}>
          <h2>Kategori dağılımı</h2>
          <ul className="grid gap-3.5">
            {stats.categories.map((c) => (
              <li key={c.name} className="grid gap-1">
                <div className="flex justify-between gap-3 text-[13px]">
                  <strong className="min-w-0">{c.name}</strong>
                  <span className="whitespace-nowrap tabular-nums">{c.count} · {percent(c.share)}</span>
                </div>
                <span className="block h-2 overflow-hidden rounded-full bg-foreground/10" aria-hidden="true">
                  <i className="block h-full rounded-full bg-(--odak-grafik)" style={{ width: `${(c.share ?? 0) * 100}%` }} />
                </span>
                <span className="text-xs text-muted-foreground">{c.open} açık kayıt</span>
              </li>
            ))}
          </ul>
          <p className="mt-auto text-xs text-muted-foreground">Kategori konu ön ekinden türetilir. Destek kaydında kat bilgisi tutulmaz.</p>
        </Card>
      </div>

      <Card className={CARD}>
        <h2>Destek kayıtları ({rows.length.toLocaleString('tr-TR')})</h2>
        <div className="grid items-end gap-2.5 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          {select('Durum', status, setStatus, STATUS.ticket.map((s) => [s, STATUS_LABELS[s]]))}
          {select('Öncelik', priority, setPriority, PRIORITIES.map((p) => [p, PRIORITY_LABELS[p]]))}
          {select('Kategori', category, setCategory, TICKET_CATEGORIES.map((c) => [c.name, c.name]))}
          <label className="ok-switch h-9"><input type="checkbox" checked={onlyBreached} onChange={(e) => setOnlyBreached(e.target.checked)} />Yalnız SLA ihlali</label>
        </div>
        {message && <p className="ok-note is-success" role="status">{message}</p>}
        {notice}
        <DataTable caption="Destek kayıtları" columns={columns} rows={rows} rowKey="ticketId"
          emptyTitle="Eşleşen destek kaydı yok" emptyText="Filtreleri değiştirin." />
      </Card>

      <Modal wide open={creating} title="Yeni talep" onClose={() => setCreating(false)}>
        {creating && <TicketForm role={role} onDone={(text) => { setCreating(false); setMessage(text); }} />}
      </Modal>
    </div>
  );
}
