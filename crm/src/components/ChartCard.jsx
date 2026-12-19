import { ResponsiveContainer } from 'recharts';
import { ChartColumn } from 'lucide-react';
import { EmptyState } from './EmptyState.jsx';

/** children: tek bir Recharts grafiği. data boşsa boş durum gösterilir. */
export function ChartCard({ title, data = [], emptyText, height = 260, children }) {
  return (
    <section className="ok-card">
      <h2>{title}</h2>
      {data.length && children ? (
        <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>
      ) : (
        <EmptyState icon={ChartColumn} title="Grafik için veri yok" description={emptyText} />
      )}
    </section>
  );
}
