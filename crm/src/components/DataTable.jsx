import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { EmptyState } from './EmptyState.jsx';

const PAGE_SIZES = [15, 25, 50];
/** Bu sayıya kadar olan tablolarda sayfalama ve iç kaydırma çıkmaz. */
const COMPACT_LIMIT = PAGE_SIZES[0];
/** Kimlik, tarih ve işlem sütunları satır içinde bölünmez. */
const NOWRAP = /^(id|actions|edit)$|(Id|At)$/;
const collator = new Intl.Collator('tr', { numeric: true });
const isBlank = (v) => v === null || v === undefined || v === '' || Number.isNaN(v);
const sortableColumn = (c) => Boolean(c.sortable || c.sortValue);

/** Boş değerler yönden bağımsız olarak sonda kalır. */
function sortRows(rows, column, direction) {
  const value = column.sortValue ?? ((row) => row[column.key]);
  const sign = direction === 'asc' ? 1 : -1;
  return rows.map((row) => [value(row), row]).sort(([a], [b]) => {
    if (isBlank(a) || isBlank(b)) return isBlank(a) - isBlank(b);
    return sign * (typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b)));
  }).map(([, row]) => row);
}

/**
 * columns: [{ key, label, align?, render?(row), sortable?, sortValue?(row) }]
 * resetKey değiştiğinde ilk sayfaya dönülür; sıralama ve sayfa boyutu korunur.
 */
export function DataTable({ columns, rows, rowKey, emptyTitle = 'Kayıt yok', emptyText, caption, defaultPageSize = 15, resetKey }) {
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState(null);
  const [seenKey, setSeenKey] = useState(resetKey);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = seenKey === resetKey ? Math.min(page, pageCount - 1) : 0;
  // Liste kısaldığında sayfa kalıcı olarak güvenli sınıra çekilir (render sırasında state düzeltme).
  if (seenKey !== resetKey) setSeenKey(resetKey);
  if (page !== current) setPage(current);

  const sortColumn = sort && columns.find((c) => c.key === sort.key);
  const ordered = sortColumn ? sortRows(rows, sortColumn, sort.direction) : rows;
  const first = current * pageSize;
  const visible = ordered.slice(first, first + pageSize);
  const long = rows.length > COMPACT_LIMIT;
  const right = (c) => c.align === 'right' && 'text-right tabular-nums whitespace-nowrap';

  /** Artan → azalan → varsayılan. */
  const toggleSort = (key) => {
    setPage(0);
    setSort((s) => (s?.key !== key ? { key, direction: 'asc' } : s.direction === 'asc' ? { key, direction: 'desc' } : null));
  };
  const changeSize = (size) => {
    setPageSize(size);
    setPage(Math.floor(first / size));
  };

  const header = (c) => {
    if (!sortableColumn(c)) return c.label;
    const active = sort?.key === c.key;
    const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <button type="button" onClick={() => toggleSort(c.key)}
        className={cn('-mx-1 inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1 hover:bg-accent hover:text-foreground', active && 'font-bold text-foreground')}>
        {c.label}
        <Icon className={cn('size-3 shrink-0', active ? 'opacity-100' : 'opacity-35')} strokeWidth={active ? 2.5 : 1.75} aria-hidden="true" />
      </button>
    );
  };

  return (
    <div className="ok-table min-w-0 rounded-xl border border-border/70">
      {/* Kaydırılan bölge klavyeyle de erişilebilir olsun diye uzun tablolarda odaklanabilir. */}
      <div className={cn('ok-table-scroll relative', long ? 'max-h-[600px] overflow-auto [scrollbar-gutter:stable]' : 'overflow-x-auto')}
        {...(long && { tabIndex: 0, role: 'region', 'aria-label': caption ?? 'Tablo' })}>
        <table className="w-full border-collapse text-[13.5px] tabular-nums">
          {caption && <caption className="ok-sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col"
                  aria-sort={sortableColumn(c) ? (sort?.key === c.key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                  className={cn('h-9 whitespace-nowrap px-3 last:pr-5 text-left align-middle text-xs font-medium text-muted-foreground', long && 'sticky top-0 z-[1]', right(c))}>
                  {header(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row[rowKey]} className="border-b border-border/70 transition-colors duration-150 last:border-b-0 hover:bg-accent/50">
                {columns.map((c) => (
                  <td key={c.key} data-col={c.key} className={cn('px-3 py-2.5 last:pr-5 text-left align-middle', NOWRAP.test(c.key) && 'whitespace-nowrap', right(c))}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {long && (
        <nav className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/70 px-3 py-2 text-xs text-muted-foreground print:hidden" aria-label="Sayfalama">
          <span className="tabular-nums" role="status">{first + 1}–{first + visible.length} / {rows.length.toLocaleString('tr-TR')} kayıt</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex gap-0.5 rounded-lg bg-foreground/6 p-0.5" role="group" aria-label="Sayfa başına satır">
              {PAGE_SIZES.map((size) => (
                <button key={size} type="button" aria-pressed={pageSize === size} onClick={() => changeSize(size)}
                  className="h-7 min-w-8 cursor-pointer rounded-md px-2 font-semibold tabular-nums aria-pressed:bg-card aria-pressed:font-bold aria-pressed:text-foreground aria-pressed:shadow-sm dark:aria-pressed:bg-white/12">
                  {size}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" disabled={current === 0} onClick={() => setPage(current - 1)}>Önceki</Button>
              <span className="tabular-nums">{current + 1} / {pageCount}</span>
              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" disabled={current === pageCount - 1} onClick={() => setPage(current + 1)}>Sonraki</Button>
            </div>
          </div>
        </nav>
      )}
      {!rows.length && <div className="px-3"><EmptyState title={emptyTitle} description={emptyText} /></div>}
    </div>
  );
}
