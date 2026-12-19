const STATUS_META = {
  available: ['Müsait', 'good'],
  active: ['Aktif', 'good'],
  completed: ['Tamamlandı', 'good'],
  resolved: ['Çözüldü', 'good'],
  released: ['Boşaltıldı', 'neutral'],
  expired: ['Süresi doldu', 'neutral'],
  closed: ['Kapalı', 'neutral'],
  draft: ['Taslak', 'neutral'],
  low: ['Düşük', 'neutral'],
  normal: ['Normal', 'neutral'],
  confirmed: ['Onaylı', 'info'],
  open: ['Açık', 'info'],
  in_progress: ['İşlemde', 'info'],
  scheduled: ['Planlandı', 'info'],
  running: ['Yayında', 'info'],
  partial_refund: ['Kısmi iade', 'warn'],
  passive_risk: ['Pasifleşme riski', 'warn'],
  no_show: ['Gelmedi', 'warn'],
  urgent: ['Acil', 'warn'],
  high: ['Yüksek', 'warn'],
  refunded: ['İade edildi', 'bad'],
  cancelled: ['İptal', 'bad'],
  churned: ['Kayıp', 'bad'],
  anonymized: ['Anonim', 'neutral'],
};

export function StatusBadge({ status }) {
  const [label, tone] = STATUS_META[status] ?? [status, 'neutral'];
  return <span className={`ok-badge is-${tone}`}>{label}</span>;
}
