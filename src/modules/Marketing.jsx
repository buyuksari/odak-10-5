import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { DataTable } from '../components/DataTable.jsx';
import { Modal } from '../components/Modal.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { fmtDate, parseTL } from '../components/format.js';
import { useAction } from '../components/useAction.jsx';
import { useStore } from '../services/useStore.js';
import { createCampaignSimulation, newIdempotencyKey } from '../services/crmActions.js';
import {
  AUDIENCE_SEGMENTS, campaignAudience, COHORT_MONTHS, computeCampaigns, computeCohorts, computeRfm,
  F_RULE_LABEL, M_RULES, R_RULES, RFM_PERIODS,
} from '../domain/analytics.js';
import { can, screenAccess } from '../domain/roles.js';
import { formatTL, maskCustomerForRole } from '../domain/rules.js';
import { CONSENT_CHANNELS } from '../domain/constants.js';

const CHANNEL_LABELS = { sms: 'SMS', email: 'E-posta', phone: 'Telefon' };
const one = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const percent = (v) => (v === null || v === undefined ? '—' : `%${one.format(v * 100)}`);
const count = (n) => n.toLocaleString('tr-TR');

const strategy = (goal, actions, channel, metric, tone) => ({ goal, actions, channel, metric, tone });
const STRATEGIES = {
  'Şampiyonlar': strategy('Bağlılığı ödüllendirip tavsiye kaynağına dönüştürmek',
    ['Sınav haftasında öncelikli grup odası hakkı', 'Arkadaşını getirene günlük geçiş', 'Yeni dolap ve oturma düzeni için erken görüş alma'],
    'E-posta', 'Yenileme oranı ve getirilen yeni üye', 'is-strong'),
  'Sadık müşteriler': strategy('Ziyaret düzenini aylık üyeliğe bağlamak',
    ['Aylık üyelik + şifreli dolap paketi önerisi', '10. ziyarette ücretsiz filtre kahve', '3. Kat sessiz masada sınav dönemi ön rezervasyon'],
    'SMS', 'Aylık üyeliğe geçiş ve MRR', 'is-strong'),
  'Potansiyel sadıklar': strategy('Alışkanlık oluşturup sıklığı artırmak',
    ['Haftalık pakete yükseltme teklifi', 'Hafta içi akşam için kafe + geçiş ikilisi', 'Deneme oturumu davetiyle 2. Katı tanıtma'],
    'E-posta', '30 gün içinde ikinci ve üçüncü ziyaret', 'is-mid'),
  'Yeni müşteriler': strategy('İlk deneyimi ikinci ziyarete çevirmek',
    ['İlk hafta ücretsiz filtre kahve', 'Üç katı anlatan karşılama turu', 'Gürültü veya Wi-Fi sorunu yaşayıp yaşamadığını sorma'],
    'SMS', '14 gün içinde geri dönüş oranı', 'is-new'),
  'Umut vadeden': strategy('Doğru katı ve saati bulmasına yardım etmek',
    ['Gece 23.00–07.00 geçişini tanıtma', 'Grup odası ilk saat indirimi', '4’lü deneme paketi önerisi'],
    'E-posta', 'İkinci alışveriş oranı', 'is-new'),
  'İlgi bekliyor': strategy('Seyrelen ziyareti yeniden canlandırmak',
    ['Sınav takvimine göre hatırlatma', 'Ücretsiz büyük demleme çay', 'Açık destek veya gürültü şikâyeti varsa önce onu kapatma'],
    'E-posta', '30 gün içinde tekrar ziyaret', 'is-mid'),
  'Uyumak üzere': strategy('Pasifleşmeden önce geri çağırmak',
    ['Bir sonraki günlük geçişte indirim', 'Hafta sonu deneme oturumu daveti', 'Açık gürültü şikâyeti kontrolü'],
    'SMS', '21 gün içinde geri dönüş', 'is-risk'),
  'Risk altında': strategy('Sık gelen ama kaybolmaya başlayan öğrenciyi geri kazanmak',
    ['Ayrılma nedenini soran kısa arama', 'Gençlik Merkezi’ne karşı sessiz kat + dolap avantajlı geri kazanım teklifi', 'Açık gürültü şikâyeti kontrolü'],
    'Telefon', 'Geri kazanılan müşteri sayısı', 'is-risk'),
  'Kaybetmemeliyiz': strategy('En sık gelmiş ama uzaklaşan müşteriyi kaybetmemek',
    ['Resepsiyondan kişisel arama', '1 haftalık ücretsiz dolap', 'Gençlik Merkezi rekabetine karşı 7/24 erişim vurgulu geri dönüş paketi'],
    'Telefon', '30 gün içinde geri dönüş ve yenileme', 'is-risk'),
  'Uykuda': strategy('Düşük maliyetle yeniden hatırlatmak',
    ['Sınav dönemi açılışında tek hatırlatma', 'Dönüşte ücretsiz kahve', 'İzin yoksa hiç iletişim kurmama'],
    'SMS', 'Geri dönüş başına maliyet', 'is-mid'),
};

const CARD = 'min-w-0 gap-4 p-4 shadow-xs sm:p-5';
const Stat = ({ label, value, hint }) => (
  <Card className="min-w-0 gap-1 p-3 shadow-xs sm:p-4">
    <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
    <p className="break-words text-[15px] font-bold leading-7 tracking-tight tabular-nums sm:text-xl">{value}</p>
    {hint && <p className="text-xs leading-4 text-muted-foreground">{hint}</p>}
  </Card>
);
const Bar = ({ ratio, color, className }) => (
  <span className={cn('block overflow-hidden rounded-full bg-foreground/10', className)} aria-hidden="true">
    <i className={cn('block h-full rounded-full', color)} style={{ width: `${ratio * 100}%` }} />
  </span>
);

function RfmTab({ role, onNavigate }) {
  const data = useStore();
  const [periodId, setPeriodId] = useState(RFM_PERIODS[0].id);
  const [selected, setSelected] = useState('Şampiyonlar');
  const period = RFM_PERIODS.find((p) => p.id === periodId);
  const rfm = computeRfm(data, period);
  const finance = can(role, 'viewFinance');
  const customers = useMemo(() => new Map(data.Customers.map((c) => [c.customerId, c])), [data.Customers]);
  const members = rfm.customers.filter((c) => c.segment === selected)
    .sort((a, b) => a.days - b.days)
    .map((c) => ({ ...maskCustomerForRole(customers.get(c.customerId), role), r: c.r, f: c.f, m: c.m }));
  const plan = STRATEGIES[selected];
  const label = `RFM ${selected} (${period.label})`;
  const openProfile = onNavigate && screenAccess(role, 'customers')
    ? (customerId) => onNavigate('customers', { customerId, at: Date.now() })
    : null;

  return (
    <>
      <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border border-border bg-card p-1" role="group" aria-label="RFM dönemi">
        {RFM_PERIODS.map((p) => (
          <Button key={p.id} variant="ghost" size="sm" aria-pressed={p.id === periodId} onClick={() => setPeriodId(p.id)}
            className="h-auto min-h-8 whitespace-normal py-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
            {p.label} ({fmtDate(`${p.from}T12:00:00+03:00`)} – {fmtDate(`${p.to}T12:00:00+03:00`)})
          </Button>
        ))}
      </div>
      <div className={cn('grid gap-3', finance
        ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 max-lg:[&>*:last-child]:col-span-2'
        : 'grid-cols-1 sm:grid-cols-3')}>
        <Stat label="Puanlanan alıcı" value={count(rfm.customers.length)} />
        <Stat label="Dönemde alım yok" value={count(rfm.noPurchaseCustomers.length)} hint="Haritaya girmez" />
        {finance && <Stat label="Dönem net satışı" value={formatTL(rfm.netKurus)} hint="Puanlanan alıcılar; kayıtsız satış hariç" />}
        {finance && <Stat label="Alıcı başı net" value={rfm.customers.length ? formatTL(Math.round(rfm.netKurus / rfm.customers.length)) : '—'} />}
        <Stat label="Referans tarihi" value={fmtDate(rfm.reference)} hint="23:59:59 (+03:00)" />
      </div>

      <div className="ok-rfm-layout">
        <Card className={CARD}>
          <h2>10 bölgeli R × F haritası</h2>
          <div className="ok-rfm">
            {[5, 4, 3, 2, 1].map((f) => <span key={f} className="ok-rfm-axis" style={{ gridArea: `${6 - f} / 1` }}>F{f}</span>)}
            {[1, 2, 3, 4, 5].map((r) => <span key={r} className="ok-rfm-axis" style={{ gridArea: `6 / ${r + 1}` }}>R{r}</span>)}
            {rfm.segments.map((s) => (
              <button key={s.name} type="button" className={`ok-rfm-region ${STRATEGIES[s.name].tone}`}
                style={{ gridArea: `${6 - s.f[1]} / ${s.r[0] + 1} / ${7 - s.f[0]} / ${s.r[1] + 2}` }}
                aria-pressed={s.name === selected} onClick={() => setSelected(s.name)}>
                <span>{s.name}</span>
                <strong>{count(s.count)}</strong>
              </button>
            ))}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            R (1→5): {[...R_RULES].reverse().map((x) => `${x.score} = ${x.label}`).join(' · ')}<br />
            {F_RULE_LABEL}<br />
            M: {M_RULES.map((x) => `${x.score} = ${x.label}`).join(' · ')}
          </p>
        </Card>
        <Card className={CARD}>
          <h2>{selected} · Strateji kartı</h2>
          <dl className="grid gap-4 text-[13.5px]">
            {[
              ['Hedef', plan.goal],
              ['Aksiyonlar', <ul key="a" className="grid list-disc! gap-1 pl-4!">{plan.actions.map((a) => <li key={a}>{a}</li>)}</ul>],
              ['İzinli kanal', `${plan.channel} (yalnız izni açık olanlara)`],
              ['Ölçüt', plan.metric],
            ].map(([term, detail]) => (
              <div key={term} className="grid gap-1 border-t border-border pt-3">
                <dt className="text-xs font-medium text-muted-foreground">{term}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>{selected} ({members.length})</h2>
          <Button variant="outline" size="sm" disabled={!members.length}
            onClick={() => onNavigate('customers', { ids: members.map((c) => c.customerId), label })}>
            Müşteriler ekranında gör
          </Button>
        </div>
        <DataTable key={`${periodId}-${selected}`} caption={label} rows={members} rowKey="customerId"
          emptyTitle="Bu segmentte müşteri yok" emptyText="Dönemi veya segmenti değiştirin."
          columns={[
            { key: 'fullName', label: 'Müşteri', render: (c) => (openProfile
              ? <button type="button" className="ok-link" onClick={() => openProfile(c.customerId)}>{c.fullName}</button>
              : c.fullName) },
            { key: 'phone', label: 'Telefon', render: (c) => c.phone || '—' },
            { key: 'r', label: 'R', align: 'right' },
            { key: 'f', label: 'F', align: 'right' },
            { key: 'm', label: 'M', align: 'right' },
            { key: 'go', label: 'Profil', render: (c) => <button type="button" className="ok-link whitespace-nowrap" disabled={!openProfile} onClick={() => openProfile(c.customerId)}>Müşteri 360° aç</button> },
          ]} />
      </Card>
      <p className="text-xs text-muted-foreground">Kural tabanlı davranışsal segmentasyondur; makine öğrenmesi tahmini değildir.</p>
    </>
  );
}

function CohortTab() {
  const data = useStore();
  const cohorts = useMemo(() => computeCohorts(data), [data]);
  return (
    <Card className={CARD}>
      <h2>Kohort ve elde tutma</h2>
      <p className="text-xs leading-5 text-muted-foreground">Kohort: ilk geçerli siparişin ayı. M0 sabit paydadır; hücre, o ayda en az bir geçerli siparişi olan kohort üyesidir.</p>
      <div className="overflow-x-auto">
        <table className="ok-heat">
          <thead>
            <tr><th scope="col">Kohort</th>{COHORT_MONTHS.map((_, i) => <th key={i} scope="col">M{i}</th>)}</tr>
          </thead>
          <tbody>
            {cohorts.map((row) => (
              <tr key={row.month}>
                <th scope="row">{row.month}</th>
                {row.cells.map((cell) => (cell.state === 'unobserved' ? <td key={cell.offset} title="Henüz gözlenmedi">—</td> : (
                  <td key={cell.offset} className="is-observed" style={{ '--oran': cell.rate }}>
                    <strong>{percent(cell.rate)}</strong>
                    <small>{cell.count}/{row.size}</small>
                  </td>
                )))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function CampaignForm({ role, onDone }) {
  const data = useStore();
  const { run, notice, clear } = useAction(role);
  const [key] = useState(newIdempotencyKey);
  const [form, setForm] = useState({ name: '', consentChannel: 'sms', segment: AUDIENCE_SEGMENTS[0], budget: '0' });
  const set = (patch) => { clear(); setForm({ ...form, ...patch }); };
  const audience = useMemo(() => campaignAudience(data, form), [data, form]);

  const submit = (e) => {
    e.preventDefault();
    const { budget, ...rest } = form;
    const response = run(createCampaignSimulation, { ...rest, budgetKurus: parseTL(budget) ?? -1 }, 'Simülasyon oluşturuldu', key);
    if (response.ok) {
      const { campaignId, targeted, excludedNoConsent } = response.data;
      onDone(`${campaignId}: ${targeted} izinli müşteri hedeflendi, ${excludedNoConsent} izinsiz müşteri elendi. Gerçek mesaj gönderilmedi.`);
    }
  };

  return (
    <form className="ok-form" onSubmit={submit}>
      <label className="ok-field">Kampanya adı<input required value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <div className="ok-field-pair">
        <label className="ok-field">İzin kanalı
          <select value={form.consentChannel} onChange={(e) => set({ consentChannel: e.target.value })}>
            {CONSENT_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABELS[c]}</option>)}
          </select>
        </label>
        <label className="ok-field">Hedef segment
          <select value={form.segment} onChange={(e) => set({ segment: e.target.value })}>
            {AUDIENCE_SEGMENTS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="ok-field">Bütçe (TL)<input inputMode="decimal" required value={form.budget} onChange={(e) => set({ budget: e.target.value })} /></label>
      </div>
      <p className="ok-note" role="status">
        KVKK izni açık: <strong>{audience.eligible.length}</strong> · İzinsiz olduğu için elenen: <strong>{audience.excludedNoConsent}</strong>
      </p>
      <p className="ok-muted">Bu bir simülasyondur; gerçek SMS veya e-posta gönderilmez. RFM segmentleri yılbaşından dönemiyle hesaplanır.</p>
      {notice}
      <div><Button type="submit" disabled={!audience.eligible.length}>Simülasyonu oluştur</Button></div>
    </form>
  );
}

function CampaignTab({ role }) {
  const data = useStore();
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState('');
  const { campaigns, channels, totals } = useMemo(() => computeCampaigns(data), [data]);
  const maxMoney = Math.max(1, ...campaigns.map((c) => Math.max(c.totalCostKurus, c.netKurus)));
  const cost = (v) => (v === null ? 'Hesaplanamaz' : formatTL(v));
  const ratioText = (c) => `${c.converted} / ${c.sent}`;
  const channelColumns = [
    { key: 'channel', label: 'Kanal', render: (c) => CHANNEL_LABELS[c.channel] },
    { key: 'campaignCount', label: 'Kampanya', align: 'right' },
    { key: 'sent', label: 'Ulaşılan', align: 'right' },
    { key: 'converted', label: 'Dönüşen', align: 'right' },
    { key: 'conversion', label: 'Oran', align: 'right', render: (c) => percent(c.conversion.value) },
    { key: 'netKurus', label: 'Net satış', align: 'right', render: (c) => formatTL(c.netKurus) },
    { key: 'totalCostKurus', label: 'Maliyet', align: 'right', render: (c) => formatTL(c.totalCostKurus) },
  ];

  return (
    <>
      <div>
        <Button onClick={() => { setMessage(''); setCreating(true); }}>
          <Plus className="size-3.5" aria-hidden="true" /> Yeni kampanya simülasyonu
        </Button>
      </div>
      {message && <p className="ok-note is-success" role="status">{message}</p>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Kampanya" value={count(totals.campaignCount)} />
        <Stat label="Ulaşılan" value={count(totals.sent)} hint="Kampanya başına benzersiz müşteri toplamı" />
        <Stat label="Etkileşen" value={count(totals.engaged)} />
        <Stat label="Dönüşen" value={count(totals.converted)} />
        <Stat label="Dönüşüm oranı" value={percent(totals.conversion.value)} hint={ratioText(totals)} />
        <Stat label="Atfedilen net satış" value={formatTL(totals.netKurus)} />
        <Stat label="Toplam maliyet" value={formatTL(totals.totalCostKurus)} hint={`Bütçe ${formatTL(totals.budgetKurus)} + indirim ${formatTL(totals.discountKurus)}`} />
        <Stat label="Dönüşüm başı maliyet" value={cost(totals.costPerConversion)} />
      </div>

      <Card className={CARD}>
        <h2>Kanal karşılaştırması</h2>
        <DataTable caption="Kanal karşılaştırması" columns={channelColumns} rows={channels} rowKey="channel" />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className={CARD}>
          <h2>Kampanya dönüşümü</h2>
          <ul className="grid gap-4">
            {campaigns.map((c) => (
              <li key={c.campaignId} className="grid gap-1">
                <div className="flex justify-between gap-3 text-[13px]">
                  <strong className="min-w-0">{c.name}</strong>
                  <span className="whitespace-nowrap tabular-nums">{percent(c.conversion.value)} ({ratioText(c)})</span>
                </div>
                <Bar ratio={c.conversion.value ?? 0} color="bg-(--odak-grafik)" className="h-2" />
                <span className="text-xs leading-4 text-muted-foreground">{CHANNEL_LABELS[c.consentChannel]} · {c.segment} · etkileşen {c.engaged} · vazgeçen {c.optedOut} · dönüşüm başı {cost(c.costPerConversion)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className={CARD}>
          <h2>Maliyet ve atfedilen net satış</h2>
          <ul className="ok-legend">
            <li><i className="bg-turuncu" aria-hidden="true" />Toplam maliyet</li>
            <li><i className="bg-(--odak-vurgu-yesil)" aria-hidden="true" />Atfedilen net satış</li>
          </ul>
          <ul className="grid gap-4">
            {campaigns.map((c) => (
              <li key={c.campaignId} className="grid gap-1">
                <strong className="text-[13px]">{c.name}</strong>
                <Bar ratio={c.totalCostKurus / maxMoney} color="bg-turuncu" className="h-2" />
                <Bar ratio={c.netKurus / maxMoney} color="bg-(--odak-vurgu-yesil)" className="h-2" />
                <span className="text-xs tabular-nums text-muted-foreground">Maliyet {formatTL(c.totalCostKurus)} · Net satış {formatTL(c.netKurus)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-auto text-xs text-muted-foreground">Gözlenen sonuçlar; kârlılık hesaplanmıyor.</p>
        </Card>
      </div>

      <Modal wide open={creating} title="Yeni kampanya simülasyonu" onClose={() => setCreating(false)}>
        {creating && <CampaignForm role={role} onDone={(text) => { setCreating(false); setMessage(text); }} />}
      </Modal>
    </>
  );
}

export default function Marketing({ role, onNavigate }) {
  return (
    <div className="ok-stack">
      <p className="text-sm text-muted-foreground">RFM segmentleri, kohort elde tutma ve KVKK izinli kampanya simülasyonları.</p>
      <Tabs label="Pazarlama analizleri" tabs={[
        { id: 'rfm', label: 'RFM Segmentleri', content: <RfmTab role={role} onNavigate={onNavigate} /> },
        { id: 'cohort', label: 'Kohort ve Elde Tutma', content: <CohortTab /> },
        { id: 'campaigns', label: 'KVKK İzinli Kampanyalar', content: <CampaignTab role={role} /> },
      ]} />
    </div>
  );
}
