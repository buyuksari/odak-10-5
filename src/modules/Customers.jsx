import { useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { DataTable } from '../components/DataTable.jsx';
import { Modal } from '../components/Modal.jsx';
import { SearchFilterBar } from '../components/SearchFilterBar.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { fmtDate, fmtDateTime, lower } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { INTERACTION_TYPES, LOCKER_PRODUCT_ID, addCustomer, addInteraction, anonymizeCustomerAction, editCustomer, newIdempotencyKey, updateCustomerConsent } from '../services/crmActions.js';
import { appNow } from '../services/clock.js';
import { buildCustomerTimeline, buildCustomersCsv, customerOrders } from '../domain/customer360.js';
import { can } from '../domain/roles.js';
import { computeRfm } from '../domain/analytics.js';
import { formatTL, maskCustomerForRole } from '../domain/rules.js';
import { CHANNELS, CONSENT_CHANNELS } from '../domain/constants.js';

const CONSENT_LABELS = { sms: 'SMS', email: 'E-posta', phone: 'Telefon' };
const ACCENT = 'bg-(--odak-bakir) text-white hover:bg-(--odak-bakir)/90';
const SECTION = 'grid grid-cols-[minmax(0,1fr)] gap-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5';
const CARDS = [
  { id: '', label: 'Tümü', test: () => true },
  { id: 'active', label: 'Aktif', test: (c) => c.status === 'active' },
  { id: 'passive_risk', label: 'Pasifleşme riski', test: (c) => c.status === 'passive_risk' },
  { id: 'churned', label: 'Abonelik kaybı', test: (c) => c.status === 'churned' },
  { id: 'anonymized', label: 'Anonimleştirilmiş', test: (c) => c.status === 'anonymized' },
  { id: 'none', label: 'Henüz işlem yok', test: (c, busy) => !busy.has(c.customerId) },
];

/** Sentetik veri kuralı: yeni kayıt için kurgusal değerler önerilir. */
function suggestion(customers) {
  const next = String(Math.max(0, ...customers.map((c) => Number(/^CUS-(\d+)$/.exec(c.customerId)?.[1] ?? 0))) + 1).padStart(4, '0');
  return { fullName: `Müşteri ${next}`, phone: `500000${next}`, email: `musteri${next}@ornek.invalid`, channel: 'Resepsiyon' };
}

function CustomerForm({ initial, role, onDone, onCancel }) {
  const [form, setForm] = useState(initial);
  const [key] = useState(newIdempotencyKey);
  const { run, notice } = useAction(role);
  const editing = Boolean(initial.customerId);
  // Maskeli rollerde boş bırakılan telefon/e-posta mevcut değeri korur.
  const masked = editing && !can(role, 'viewUnmaskedPii');
  const set = (name) => (e) => setForm({ ...form, [name]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const payload = masked
      ? { ...form, phone: form.phone || initial.current.phone, email: form.email || initial.current.email }
      : form;
    const { current, ...clean } = payload;
    // Anahtar form açılışında üretilir: çift gönderim ikinci kayıt açmaz, reddedilen istek düzeltilip yeniden gönderilebilir.
    const response = run(editing ? editCustomer : addCustomer, clean, 'Kaydedildi', key);
    if (response.ok) onDone(response.data.customerId, editing ? 'Müşteri güncellendi' : 'Müşteri eklendi');
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      {!editing && <p className="ok-muted">Alanlar kurgusal örnekle dolu gelir; gerçek kişisel veri girmeyin.</p>}
      <label className="ok-field">Ad<input required value={form.fullName} onChange={set('fullName')} /></label>
      <label className="ok-field">Telefon
        <input required={!masked} value={form.phone} onChange={set('phone')} placeholder={masked ? 'Değiştirmemek için boş bırakın' : ''} />
      </label>
      <label className="ok-field">E-posta
        <input value={form.email} onChange={set('email')} placeholder={masked ? 'Değiştirmemek için boş bırakın' : ''} />
      </label>
      <label className="ok-field">Kanal
        <select value={form.channel} onChange={set('channel')}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      {notice}
      <div className="ok-actions">
        <Button type="submit">Kaydet</Button>
        <Button variant="outline" onClick={onCancel}>Vazgeç</Button>
      </div>
    </form>
  );
}

function InteractionForm({ customerId, role, onSaved }) {
  const empty = { type: INTERACTION_TYPES[0], channel: 'Resepsiyon', note: '' };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [key, setKey] = useState(newIdempotencyKey);
  const { run, notice, clear } = useAction(role);
  const set = (name) => (e) => { clear(); setForm({ ...form, [name]: e.target.value }); };

  const submit = (e) => {
    e.preventDefault();
    const response = run(addInteraction, { customerId, ...form }, 'Not zaman çizelgesine eklendi', key);
    if (!response.ok) return;
    setForm(empty);
    setKey(newIdempotencyKey());
    setOpen(false);
    onSaved(response.data.interactionId);
  };

  return (
    <div className="ok-form">
      <div>
        <Button variant="outline" size="sm" aria-expanded={open}
          onClick={() => { clear(); setOpen((v) => !v); }}><Plus className="size-3.5" aria-hidden="true" /> Etkileşim / Not Ekle</Button>
      </div>
      {open && (
        <form className="ok-form rounded-lg border border-border/70 bg-background/50 p-3" onSubmit={submit}>
          <div className="ok-field-pair">
            <label className="ok-field">Tür
              <select value={form.type} onChange={set('type')}>{INTERACTION_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            </label>
            <label className="ok-field">Kanal
              <select value={form.channel} onChange={set('channel')}>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
          </div>
          <label className="ok-field">Not
            <textarea required minLength={3} maxLength={500} rows={3} value={form.note} onChange={set('note')}
              placeholder="Kişisel veri yazmayın" />
          </label>
          <div><Button type="submit" size="sm">Notu kaydet</Button></div>
        </form>
      )}
      {notice}
    </div>
  );
}

function Profile({ customerId, role, readOnly, onEdit }) {
  const data = useStore();
  const { run, notice } = useAction(role);
  const [confirming, setConfirming] = useState(false);
  const [addedId, setAddedId] = useState(null);
  const raw = data.Customers.find((c) => c.customerId === customerId);
  const timeline = useMemo(() => buildCustomerTimeline(data, customerId), [data, customerId]);
  if (!raw) return null;

  const customer = maskCustomerForRole(raw, role);
  const rfm = computeRfm(data).byId.get(customerId);
  const anonymized = raw.status === 'anonymized';
  const finance = can(role, 'viewFinance');
  const canWrite = !readOnly && can(role, 'writeOperations') && !anonymized;
  const orders = customerOrders(data, customerId);
  const valid = orders.filter((o) => ['completed', 'partial_refund'].includes(o.order.status));
  const now = Date.parse(appNow());
  const active = data.Memberships.filter((m) => m.customerId === customerId && m.status === 'active' && Date.parse(m.endsAt) > now);
  const locker = data.LockerAssignments.find((a) => a.customerId === customerId && a.status === 'active' && Date.parse(a.endsAt) > now);
  const last = timeline.find((e) => Date.parse(e.at) <= now);
  const names = active.map((m) => data.Products.find((p) => p.id === m.productId)?.name)
    .filter((_, i) => active[i].productId !== LOCKER_PRODUCT_ID);
  const history = data.ConsentHistory.filter((h) => h.customerId === customerId)
    .sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt));
  // Yeni eklenen not, ileri tarihli kayıtlar olsa da en üstte görünür.
  const ordered = [...timeline].sort((a, b) => (b.id === addedId) - (a.id === addedId));
  // Serbest metin not yalnız operasyon yetkisi olan rollere gösterilir.
  const notes = new Map(can(role, 'writeOperations') ? data.Interactions.map((x) => [x.interactionId, x.note]) : []);
  const granted = (channel) => data.Consents.some((c) => c.customerId === customerId && c.consentChannel === channel && c.granted);

  const stats = [
    ['Geçerli sipariş', valid.length],
    ...(finance ? [['Net harcama', formatTL(orders.reduce((s, o) => s + o.net, 0))]] : []),
    ['Aktif abonelik', names.length, names.join(', ') || 'Yok'],
    ['Dolap', locker?.lockerNo ?? '—'],
    ['Son işlem', fmtDate(last?.at)],
  ];

  return (
    <div className="ok-stack content-start p-4 sm:p-6">
      <header className="grid gap-3 border-b border-border pb-4">
        <div className="pr-10">
          <SheetTitle asChild><h2 className="text-xl!">{raw.fullName}</h2></SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">360° Profil · {customer.customerId} · {customer.channel}</SheetDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={raw.status} />
          {!anonymized && (
            <span className="ok-badge is-info" title="Yılbaşından 31.10.2026'ya kural tabanlı RFM">
              {rfm ? `${rfm.segment} · R${rfm.r} F${rfm.f} M${rfm.m}` : 'RFM: dönemde alım yok'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
            <div className="flex gap-1.5"><dt className="text-muted-foreground">Telefon</dt><dd className="tabular-nums">{customer.phone || '—'}</dd></div>
            <div className="flex min-w-0 gap-1.5"><dt className="text-muted-foreground">E-posta</dt><dd className="break-all">{customer.email || '—'}</dd></div>
          </dl>
          {canWrite && <Button variant="outline" size="sm" onClick={() => onEdit(raw)}><Pencil className="size-3.5" aria-hidden="true" /> Düzenle</Button>}
        </div>
      </header>

      <div className={cn('grid grid-cols-2 gap-2', stats.length === 5 ? 'sm:grid-cols-5' : 'sm:grid-cols-4')}>
        {stats.map(([label, value, hint]) => (
          <div key={label} className="grid min-w-0 content-start gap-0.5 rounded-lg border border-border bg-card px-3 py-2.5">
            <span className="text-[11.5px] font-medium leading-4 text-muted-foreground">{label}</span>
            <strong className="break-words text-[15px] tabular-nums">{value}</strong>
            {hint && <small className="leading-4 text-muted-foreground">{hint}</small>}
          </div>
        ))}
      </div>

      <section className={SECTION}>
        <h3>KVKK izin yönetimi</h3>
        <div className="ok-switches">
          {CONSENT_CHANNELS.map((channel) => (
            <label key={channel} className="ok-switch">
              <input type="checkbox" role="switch" checked={granted(channel)} disabled={!canWrite}
                onChange={(e) => run(updateCustomerConsent, { customerId, consentChannel: channel, granted: e.target.checked },
                  `${CONSENT_LABELS[channel]} izni güncellendi`)}
                className="peer relative h-5! w-9! shrink-0 cursor-pointer appearance-none rounded-full bg-foreground/20 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform checked:bg-(--odak-vurgu-yesil) checked:after:translate-x-4 disabled:cursor-default disabled:opacity-50" />
              {CONSENT_LABELS[channel]}
            </label>
          ))}
        </div>
        {notice}
        <ol className="ok-timeline max-h-52!" aria-label="İzin tarihçesi">
          {history.map((h) => (
            <li key={h.historyId}>
              <span>{fmtDateTime(h.changedAt)}</span>
              <span>{CONSENT_LABELS[h.consentChannel]} · {h.source}</span>
              <span className={`ok-badge is-${h.granted ? 'good' : 'neutral'}`}>{h.granted ? 'İzin verildi' : 'İzin yok'}</span>
            </li>
          ))}
        </ol>
        {can(role, 'deleteRecords') && !anonymized && (confirming ? (
          <div className="ok-actions" role="alert">
            <strong>Kişisel veriler kalıcı olarak maskelenecek. Bu işlem geri alınamaz.</strong>
            <Button size="sm" className={ACCENT} onClick={() => {
              run(anonymizeCustomerAction, { customerId }, 'Müşteri anonimleştirildi');
              setConfirming(false);
            }}>Evet, anonimleştir</Button>
            <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>Vazgeç</Button>
          </div>
        ) : (
          <div><Button variant="outline" size="sm" onClick={() => setConfirming(true)}>KVKK Anonimleştir</Button></div>
        ))}
      </section>

      <section className={SECTION}>
        <h3>360° zaman çizelgesi ({timeline.length})</h3>
        {canWrite && <InteractionForm customerId={customerId} role={role} onSaved={setAddedId} />}
        {timeline.length ? (
          <ol className="ok-timeline max-h-none! overflow-visible!">
            {ordered.map((e) => (
              <li key={`${e.type}-${e.id}`}>
                <span className="text-xs tabular-nums text-muted-foreground">{fmtDateTime(e.at)}</span>
                <span><strong>{e.type}</strong> · {e.title}{finance && e.amountKurus !== undefined ? ` · ${formatTL(e.amountKurus)}` : ''}
                  {notes.get(e.id) && <small className="ok-note-text">{notes.get(e.id)}</small>}
                </span>
                {e.status ? <StatusBadge status={e.status} /> : <span />}
              </li>
            ))}
          </ol>
        ) : <p className="ok-muted">Henüz işlem yok.</p>}
      </section>
    </div>
  );
}

export default function Customers({ role, readOnly, focus }) {
  const data = useStore();
  const { Customers: customers } = data;
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState('');
  const [card, setCard] = useState('');
  const [selected, setSelected] = useState(focus?.customerId ?? null);
  const [group, setGroup] = useState(focus?.ids ? { label: focus.label, ids: new Set(focus.ids) } : null);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState('');
  const canWrite = !readOnly && can(role, 'writeOperations');

  // Ekran açıkken hızlı aramadan gelen yeni hedef.
  useEffect(() => {
    if (!focus?.customerId) return;
    setForm(null);
    setSelected(focus.customerId);
  }, [focus]);

  const busy = useMemo(
    () => new Set([...data.Orders, ...data.Memberships, ...data.Reservations].map((r) => r.customerId)),
    [data],
  );
  const q = lower(query);
  const test = CARDS.find((c) => c.id === card).test;
  const filtered = customers.filter((c) => test(c, busy) && (!group || group.ids.has(c.customerId)) && (!channel || c.channel === channel)
    && (lower(c.fullName).includes(q) || lower(c.customerId).includes(q)));
  const rows = filtered.map((c) => maskCustomerForRole(c, role));

  const columns = [
    { key: 'fullName', label: 'Müşteri', render: (r) => <button type="button" className="ok-link" onClick={() => setSelected(r.customerId)}>{r.fullName}</button> },
    { key: 'customerId', label: 'ID' },
    { key: 'phone', label: 'Telefon', render: (r) => r.phone || '—' },
    { key: 'email', label: 'E-posta', render: (r) => r.email || '—' },
    { key: 'channel', label: 'Kanal' },
    { key: 'status', label: 'Durum', render: (r) => <StatusBadge status={r.status} /> },
  ];

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([`\uFEFF${buildCustomersCsv(filtered, role)}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'odak-musteriler.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const openEdit = (raw) => {
    const masked = !can(role, 'viewUnmaskedPii');
    setSelected(null);
    setForm({
      customerId: raw.customerId, fullName: raw.fullName, channel: raw.channel,
      phone: masked ? '' : raw.phone, email: masked ? '' : raw.email ?? '',
      ...(masked && { current: { phone: raw.phone, email: raw.email ?? '' } }),
    });
  };

  return (
    <div className="ok-stack">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Üye ve ziyaretçi listesi, durum filtreleri ve 360° profil.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportCsv}><Download className="size-3.5" aria-hidden="true" /> CSV dışa aktar ({filtered.length})</Button>
          {canWrite && (
            <Button onClick={() => setForm(suggestion(customers))}><Plus className="size-3.5" aria-hidden="true" /> Yeni müşteri</Button>
          )}
        </div>
      </div>
      {readOnly && <p className="ok-note">Salt okunur görünüm: telefon ve e-posta maskelidir.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {CARDS.map((c) => (
          <button key={c.id} type="button" aria-pressed={card === c.id} onClick={() => setCard(c.id)}
            className="grid min-w-0 content-between gap-0.5 rounded-lg border border-border bg-card px-3 py-2 text-left shadow-xs transition-colors hover:border-foreground/30 aria-pressed:border-turuncu aria-pressed:bg-turuncu/8 aria-pressed:ring-1 aria-pressed:ring-turuncu">
            <span className="truncate text-xs font-medium text-muted-foreground" title={c.label}>{c.label}</span>
            <strong className="text-lg leading-6 tabular-nums">{customers.filter((x) => c.test(x, busy)).length.toLocaleString('tr-TR')}</strong>
          </button>
        ))}
      </div>
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      {group && (
        <div className="ok-actions">
          <span className="ok-badge is-info">{group.label} · {group.ids.size} müşteri</span>
          <Button variant="outline" size="sm" onClick={() => setGroup(null)}>Segment filtresini kaldır</Button>
        </div>
      )}
      <section className="ok-card">
        <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="Ad veya müşteri ID ara"
          filters={[
            { id: 'channel', label: 'Kanal', value: channel, options: CHANNELS, onChange: setChannel },
          ]} />
        <DataTable caption="Müşteri listesi" columns={columns} rows={rows} rowKey="customerId"
          emptyTitle="Eşleşen müşteri yok" emptyText="Aramayı veya filtreleri değiştirin." />
      </section>

      <Sheet open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto overscroll-contain sm:max-w-2xl">
          {/* Portal body altında açılır; .odak-crm stilleri ve tema için sarmalanır. */}
          {selected && (
            <div className="odak-crm odak-inline" data-theme={document.documentElement.dataset.odakTheme}>
              <div>
                <Profile key={selected} customerId={selected} role={role} readOnly={readOnly} onEdit={openEdit} />
                <SheetClose className="absolute right-4 top-4 cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Kapat">
                  <X className="size-4" aria-hidden="true" />
                </SheetClose>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      <Modal open={Boolean(form)} title={form?.customerId ? 'Müşteriyi düzenle' : 'Yeni müşteri'} onClose={() => setForm(null)}>
        {form && canWrite && (
          <CustomerForm initial={form} role={role} onCancel={() => setForm(null)}
            onDone={(id, text) => { setForm(null); setMessage(`${text}: ${id}`); setSelected(id); }} />
        )}
      </Modal>
    </div>
  );
}
