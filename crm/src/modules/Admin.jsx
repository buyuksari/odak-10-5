import { useMemo, useState } from 'react';
import { Check, Download, Minus, RotateCcw, ShieldCheck, TriangleAlert, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import AnimatedNumber from '../components/AnimatedNumber.jsx';
import { DataTable } from '../components/DataTable.jsx';
import { ErrorBanner } from '../components/ErrorBanner.jsx';
import { SearchFilterBar } from '../components/SearchFilterBar.jsx';
import { fmtDateTime, lower } from '../components/format.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { useStore } from '../services/useStore.js';
import { resetStore, store } from '../services/store.js';
import { exportBackupJson, validateAndParseBackup } from '../services/persistence.js';
import { PERMISSIONS, PERMISSION_LABELS, ROLE_LIST, can } from '../domain/roles.js';
import { buildDataProfile, runDataQuality } from '../domain/dataQuality.js';

const CARD = 'min-w-0 content-start gap-4 rounded-2xl p-4 shadow-xs sm:p-5';
const RBAC_COLUMNS = [
  { key: 'label', label: 'Yetki' },
  ...ROLE_LIST.map((role) => ({
    key: role, label: role, render: (row) => (can(role, row.id)
      ? <span className="ok-badge is-good gap-1"><Check className="size-3.5" aria-hidden="true" />Yetkili</span>
      : <span className="ok-badge gap-1 opacity-60"><Minus className="size-3.5" aria-hidden="true" />Kapalı</span>),
  })),
];
const RBAC_ROWS = Object.keys(PERMISSIONS).map((id) => ({ id, label: PERMISSION_LABELS[id] }));

const ACTION_LABELS = {
  create: 'Oluşturma', update: 'Güncelleme', consent_update: 'İzin güncelleme', anonymize: 'Anonimleştirme',
  cancel: 'İptal', refund: 'İade', renew: 'Yenileme', assign: 'Dolap atama', release: 'Dolap boşaltma',
  price_update: 'Fiyat güncelleme', completed: 'Tamamlandı', no_show: 'Gelmedi', cancelled: 'İptal edildi',
  in_progress: 'İşleme alındı', resolved: 'Çözüldü', closed: 'Kapatıldı', simulate: 'Kampanya oluşturma',
  launch: 'Kampanya başlatma', add_interaction: 'Etkileşim notu ekleme',
};
const ENTITY_LABELS = {
  Customers: 'Müşteri', Products: 'Ürün', Orders: 'Sipariş', Memberships: 'Abonelik', Reservations: 'Rezervasyon',
  LockerAssignments: 'Dolap ataması', Tickets: 'Destek kaydı', Campaigns: 'Kampanya', Consents: 'KVKK izni',
  Interactions: 'Etkileşim',
};
const actionLabel = (id) => ACTION_LABELS[id] ?? id;
const entityLabel = (id) => ENTITY_LABELS[id] ?? id;

const AUDIT = [
  { key: 'at', label: 'Zaman', render: (l) => fmtDateTime(l.at) },
  { key: 'actor', label: 'Aktör' },
  { key: 'action', label: 'İşlem', render: (l) => actionLabel(l.action) },
  { key: 'entity', label: 'Varlık', render: (l) => entityLabel(l.entity) },
  { key: 'entityId', label: 'Kayıt' },
];

function AuditLog() {
  const { AuditLogs } = useStore();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');
  const actions = useMemo(() => [...new Set(AuditLogs.map((l) => l.action))], [AuditLogs]);
  const q = lower(query);
  const rows = AuditLogs.filter((l) => (!action || actionLabel(l.action) === action)
    && lower(`${l.actor} ${actionLabel(l.action)} ${entityLabel(l.entity)} ${l.entityId}`).includes(q))
    .reverse();

  return (
    <Card className={CARD}>
      <div>
        <h2>Denetim Günlüğü ({rows.length.toLocaleString('tr-TR')})</h2>
        <p className="text-xs text-muted-foreground">En yeni işlem üstte. Kayıtlar yalnızca eklenir, değiştirilemez.</p>
      </div>
      <SearchFilterBar query={query} onQueryChange={setQuery} placeholder="Aktör, işlem, varlık veya kayıt no ara"
        filters={[{ id: 'action', label: 'İşlem', value: action, options: actions.map(actionLabel), onChange: setAction }]} />
      <DataTable columns={AUDIT} rows={rows} rowKey="logId" emptyTitle="Eşleşen işlem kaydı yok"
        emptyText="Her yazma işlemi buraya eklenir; kayıtlar değiştirilemez." />
    </Card>
  );
}

const RESULT_COLUMNS = [
  { key: 'id', label: '#' },
  { key: 'name', label: 'Test' },
  { key: 'status', label: 'Sonuç', render: (r) => <span className={`ok-badge is-${r.status === 'PASS' ? 'good' : 'warn'}`}>{r.status === 'PASS' ? 'Başarılı' : 'Hatalı'}</span> },
  { key: 'expected', label: 'Beklenen' },
  { key: 'actual', label: 'Gerçekleşen' },
  { key: 'sample', label: 'Örnek' },
];

const STATUS_LABEL = (r) => <StatusBadge status={r.label} />;

const TABLE_LABEL = {
  Customers: 'Müşteriler', Products: 'Ürünler', Orders: 'Siparişler', OrderItems: 'Sipariş Kalemleri', Memberships: 'Abonelikler',
  Reservations: 'Rezervasyonlar', LockerAssignments: 'Dolap Atamaları', Interactions: 'Etkileşimler', Tickets: 'Destek Kayıtları',
  Campaigns: 'Kampanyalar', CampaignEvents: 'Kampanya Olayları', Consents: 'KVKK İzinleri', ConsentHistory: 'İzin Geçmişi', AuditLogs: 'Denetim Günlüğü',
};

function ProfileCard({ title, label, rows, render }) {
  const columns = [
    { key: 'label', label, render },
    { key: 'count', label: 'Adet', align: 'right', render: (r) => r.count.toLocaleString('tr-TR') },
  ];
  return (
    <Card className={CARD}>
      <h2>{title}</h2>
      <DataTable caption={title} columns={columns} rows={rows} rowKey="label" />
    </Card>
  );
}

/** Canlı özet: test sonucu ve tablo/kayıt sayıları o anki veriden hesaplanır. */
function HealthBand({ passed, total, tables }) {
  const healthy = passed === total;
  const records = tables.reduce((sum, t) => sum + t.count, 0);
  const stats = [['Geçen test', passed], ['Toplam tablo', tables.length], ['Toplam kayıt', records]];
  const Icon = healthy ? ShieldCheck : TriangleAlert;
  return (
    <Card className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="flex items-center gap-3">
          <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${healthy ? 'bg-(--odak-vurgu-yesil)/12 text-(--odak-vurgu-yesil)' : 'bg-turuncu/12 text-(--odak-vurgu-turuncu)'}`}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="tabular-nums">{passed} / {total} Veri Sağlığı</h2>
            <p className="text-xs text-muted-foreground">{healthy ? 'Tüm kalite testleri geçiyor.' : `${total - passed} test başarısız; ayrıntı aşağıdaki tabloda.`}</p>
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="text-2xl font-bold leading-8 tracking-tight"><AnimatedNumber value={value} /></dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-foreground/10" role="progressbar" aria-label="Geçen veri kalitesi testleri"
        aria-valuemin={0} aria-valuemax={total} aria-valuenow={passed}>
        <div className={`h-full rounded-full transition-[width] duration-500 ${healthy ? 'bg-(--odak-vurgu-yesil)' : 'bg-turuncu'}`}
          style={{ width: `${total ? (passed / total) * 100 : 0}%` }} />
      </div>
    </Card>
  );
}

function DataQuality() {
  const data = useStore();
  const results = useMemo(() => runDataQuality(data), [data]);
  const profile = useMemo(() => buildDataProfile(data), [data]);
  const passed = results.filter((r) => r.status === 'PASS').length;

  return (
    <>
      <HealthBand passed={passed} total={results.length} tables={profile.tables} />
      <Card className={CARD}>
        <h2>Veri kalitesi testleri</h2>
        <DataTable caption="Veri kalitesi testleri" columns={RESULT_COLUMNS} rows={results} rowKey="id" />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        <ProfileCard title="Aylık sipariş" label="Ay" rows={profile.monthlyOrders} />
        <ProfileCard title="Kategori dağılımı (sipariş kalemi)" label="Kategori" rows={profile.categories} />
        <ProfileCard title="Sipariş durumu" label="Durum" rows={profile.orderStatus} render={STATUS_LABEL} />
        <ProfileCard title="Rezervasyon durumu" label="Durum" rows={profile.reservationStatus} render={STATUS_LABEL} />
        <ProfileCard title="Kayıt adetleri" label="Tablo" rows={profile.tables} render={(r) => TABLE_LABEL[r.label] ?? r.label} />
      </div>
    </>
  );
}

function Backup() {
  const [result, setResult] = useState(null); // { ok, message, errors? }
  const [confirming, setConfirming] = useState(false);

  const download = () => {
    const json = exportBackupJson(store.getState());
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'odak-crm-yedek.json';
    link.click();
    URL.revokeObjectURL(url);
    const check = validateAndParseBackup(json);
    setResult(check.ok
      ? { ok: true, message: 'Yedek indirildi ve geri yüklenebilirliği doğrulandı.' }
      : { ok: false, message: 'Yedek indirildi, ancak bu haliyle geri yüklenemez:', errors: check.errors });
  };

  const upload = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    setResult(null);
    const check = validateAndParseBackup(await file.text().catch(() => ''));
    if (!check.ok) {
      setResult({ ok: false, message: `${file.name} reddedildi; mevcut veri değişmedi.`, errors: check.errors });
      return;
    }
    store.replaceState(check.data);
    setResult({ ok: true, message: `${file.name} yüklendi: 16/16 test geçti, ${check.data.Customers.length} müşteri.` });
  };

  return (
    <Card className={CARD}>
      <h2>JSON Yedekleme</h2>
      <p className="max-w-[70ch] text-[13.5px] text-muted-foreground">Web rezervasyonları canlı sunucuyla senkronize olur; yerel çalışma kopyasını JSON olarak dışa aktarabilir veya geri yükleyebilirsiniz. Yedek dosyası maskesiz müşteri verisi içerir; güvenli yerde tutun.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={download}><Download className="size-3.5" aria-hidden="true" /> JSON Yedek İndir</Button>
        <Button asChild variant="outline" className="has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
          <label>
            <Upload className="size-3.5" aria-hidden="true" /> JSON Yedek Yükle
            <input type="file" accept="application/json,.json" className="sr-only" onChange={upload} />
          </label>
        </Button>
        <Button variant="outline" aria-expanded={confirming} onClick={() => setConfirming(true)}>
          <RotateCcw className="size-3.5" aria-hidden="true" /> Başlangıç Verisine Sıfırla
        </Button>
      </div>
      {confirming && (
        <div className="flex gap-3 rounded-lg border border-(--odak-bakir)/45 bg-(--odak-bakir)/8 p-4" role="alert">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-(--odak-vurgu-turuncu)" aria-hidden="true" />
          <div className="grid gap-3">
            <div className="grid gap-1">
              <h3>Başlangıç verisine dönülsün mü?</h3>
              <p>Bu tarayıcıdaki yerel değişiklikler başlangıç durumuna döndürülecek. Geri alınamaz.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="bg-(--odak-bakir) text-white hover:bg-(--odak-bakir)/90" onClick={() => {
                resetStore();
                setConfirming(false);
                setResult({ ok: true, message: 'Başlangıç verisine dönüldü.' });
              }}>Evet, sıfırla</Button>
              <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>Vazgeç</Button>
            </div>
          </div>
        </div>
      )}
      {result?.ok && <p className="ok-note is-success" role="status">{result.message}</p>}
      {result && !result.ok && <ErrorBanner title={result.message} message={result.errors.slice(0, 5).join(' | ')} />}
    </Card>
  );
}

export default function Admin() {
  return (
    <div className="ok-stack">
      <p className="text-sm text-muted-foreground">Rol yetkileri, denetim günlüğü, veri kalitesi ve yedekleme.</p>
      <Tabs label="Yönetim ve sistem" tabs={[
        {
          id: 'rbac', label: 'Rol ve Yetki Matrisi', content: (
            <Card className={CARD}>
              <h2>Rol ve Yetki Matrisi</h2>
              <DataTable columns={RBAC_COLUMNS} rows={RBAC_ROWS} rowKey="id" />
            </Card>
          ),
        },
        { id: 'audit', label: 'Denetim Günlüğü', content: <AuditLog /> },
        { id: 'quality', label: 'Veri Kalitesi', content: <DataQuality /> },
        { id: 'backup', label: 'JSON Yedekleme', content: <Backup /> },
      ]} />
    </div>
  );
}
