import { useMemo, useState } from 'react';
import { Download, RotateCcw, TriangleAlert, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

const CARD = 'min-w-0 content-start gap-4 p-4 shadow-xs sm:p-5';
const RBAC_COLUMNS = [
  { key: 'label', label: 'Yetki' },
  ...ROLE_LIST.map((role) => ({ key: role, label: role, render: (row) => (can(role, row.id) ? 'Var' : '—') })),
];
const RBAC_ROWS = Object.keys(PERMISSIONS).map((id) => ({ id, label: PERMISSION_LABELS[id] }));

const ACTION_LABELS = {
  create: 'Oluşturma', update: 'Güncelleme', consent_update: 'İzin güncelleme', anonymize: 'Anonimleştirme',
  cancel: 'İptal', refund: 'İade', renew: 'Yenileme', assign: 'Dolap atama', release: 'Dolap boşaltma',
  price_update: 'Fiyat güncelleme', completed: 'Tamamlandı', no_show: 'Gelmedi', cancelled: 'İptal edildi',
  in_progress: 'İşleme alındı', resolved: 'Çözüldü', closed: 'Kapatıldı', simulate: 'Kampanya simülasyonu',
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
      <h2>Denetim Günlüğü ({rows.length.toLocaleString('tr-TR')})</h2>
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
  { key: 'status', label: 'Sonuç', render: (r) => <span className={`ok-badge is-${r.status === 'PASS' ? 'good' : 'warn'}`}>{r.status}</span> },
  { key: 'expected', label: 'Beklenen' },
  { key: 'actual', label: 'Gerçekleşen' },
  { key: 'sample', label: 'Örnek' },
];

const STATUS_LABEL = (r) => <StatusBadge status={r.label} />;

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

function DataQuality() {
  const data = useStore();
  const results = useMemo(() => runDataQuality(data), [data]);
  const profile = useMemo(() => buildDataProfile(data), [data]);
  const passed = results.filter((r) => r.status === 'PASS').length;

  return (
    <>
      <Card className={CARD}>
        <h2>Veri Kalitesi: {passed}/{results.length} test geçti</h2>
        <DataTable caption="Veri kalitesi testleri" columns={RESULT_COLUMNS} rows={results} rowKey="id" />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
        <ProfileCard title="Aylık sipariş" label="Ay" rows={profile.monthlyOrders} />
        <ProfileCard title="Kategori dağılımı (sipariş kalemi)" label="Kategori" rows={profile.categories} />
        <ProfileCard title="Sipariş durumu" label="Durum" rows={profile.orderStatus} render={STATUS_LABEL} />
        <ProfileCard title="Rezervasyon durumu" label="Durum" rows={profile.reservationStatus} render={STATUS_LABEL} />
        <ProfileCard title="Kayıt adetleri" label="Tablo" rows={profile.tables} />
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
      <p className="max-w-[70ch] text-[13.5px] text-muted-foreground">Veri yalnızca bu tarayıcıda saklanır. Yedek dosyası maskesiz müşteri verisi içerir; güvenli yerde tutun.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={download}><Download className="size-3.5" aria-hidden="true" /> JSON Yedek İndir</Button>
        <Button asChild variant="outline" className="has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
          <label>
            <Upload className="size-3.5" aria-hidden="true" /> JSON Yedek Yükle
            <input type="file" accept="application/json,.json" className="sr-only" onChange={upload} />
          </label>
        </Button>
        <Button variant="outline" aria-expanded={confirming} onClick={() => setConfirming(true)}>
          <RotateCcw className="size-3.5" aria-hidden="true" /> Sentetik Veriye Sıfırla
        </Button>
      </div>
      {confirming && (
        <div className="flex gap-3 rounded-lg border border-(--odak-bakir)/45 bg-(--odak-bakir)/8 p-4" role="alert">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-(--odak-vurgu-turuncu)" aria-hidden="true" />
          <div className="grid gap-3">
            <div className="grid gap-1">
              <h3>Başlangıç verisine dönülsün mü?</h3>
              <p>Bu tarayıcıdaki tüm değişiklikler silinecek (seed 20261120). Geri alınamaz.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="bg-(--odak-bakir) text-white hover:bg-(--odak-bakir)/90" onClick={() => {
                resetStore();
                setConfirming(false);
                setResult({ ok: true, message: 'Başlangıç sentetik verisine dönüldü.' });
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
          id: 'rbac', label: 'RBAC matrisi', content: (
            <Card className={CARD}>
              <h2>RBAC matrisi</h2>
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
