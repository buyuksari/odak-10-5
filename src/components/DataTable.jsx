import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { EmptyState } from './EmptyState.jsx';

const PAGE_SIZE = 50;
/** Kimlik, tarih ve işlem sütunları satır içinde bölünmez. */
const NOWRAP = /^(id|actions|edit)$|(Id|At)$/;

/** columns: [{ key, label, align?, render?(row) }] */
export function DataTable({ columns, rows, rowKey, emptyTitle = 'Kayıt yok', emptyText, caption }) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const right = (c) => c.align === 'right' && 'text-right tabular-nums whitespace-nowrap';

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13.5px]">
        {caption && <caption className="ok-sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('h-9 whitespace-nowrap px-3 text-left align-middle text-xs font-medium text-muted-foreground', right(c))}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={row[rowKey]} className="border-b border-border/70 transition-colors last:border-b-0 hover:bg-accent/50">
              {columns.map((c) => (
                <td key={c.key} data-col={c.key} className={cn('px-3 py-2.5 text-left align-middle', NOWRAP.test(c.key) && 'whitespace-nowrap', right(c))}>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {pageCount > 1 && (
        <nav className="flex flex-wrap items-center justify-end gap-3 border-t border-border/70 pt-3 text-xs text-muted-foreground" aria-label="Sayfalama">
          <span className="mr-auto tabular-nums">{current + 1} / {pageCount} · {rows.length} kayıt</span>
          <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Önceki</Button>
          <Button variant="outline" size="sm" disabled={current === pageCount - 1} onClick={() => setPage(current + 1)}>Sonraki</Button>
        </nav>
      )}
      {!rows.length && <EmptyState title={emptyTitle} description={emptyText} />}
    </div>
  );
}
