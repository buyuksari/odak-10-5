import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/**
 * Tek satır araç çubuğu; dar ekranda alta sarar.
 * filters: [{ id, label, value, options: string[] | [value, label][], onChange }]
 * onReset verildiğinde "Temizle" görünür; compactReset kalabalık çubuklarda orta genişlikte yalnız ikon gösterir.
 */
export function SearchFilterBar({
  query, onQueryChange, placeholder = 'Ara', filters = [], showSearch = true, count, extra, actions, onReset, compactReset = false,
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {showSearch && (
        <label className="relative block min-w-0 flex-[1_1_100%] sm:max-w-xs sm:flex-[1_1_10rem]">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <span className="ok-sr-only">{placeholder}</span>
          <Input type="search" className="h-9 rounded-lg border border-input bg-card py-0 pl-9" value={query} placeholder={placeholder}
            onChange={(e) => onQueryChange(e.target.value)} />
        </label>
      )}
      {filters.map((f) => (
        <label key={f.id} className="block max-w-full">
          <span className="ok-sr-only">{f.label}</span>
          <select className="h-9 max-w-full cursor-pointer text-ellipsis rounded-lg border border-input bg-card py-0 pl-3 pr-1 text-[13px] sm:max-w-40" value={f.value}
            onChange={(e) => f.onChange(e.target.value)}>
            <option value="">{f.label}: tümü</option>
            {f.options.map((o) => {
              const [value, label] = Array.isArray(o) ? o : [o, o];
              return <option key={value} value={value}>{label}</option>;
            })}
          </select>
        </label>
      ))}
      {extra && <div className="flex h-9 items-center text-[13px]">{extra}</div>}
      {onReset && (
        <Button variant="ghost" className="h-9 gap-1.5 rounded-lg px-2.5 text-[13px] text-muted-foreground" title="Temizle" onClick={onReset}>
          <X className="size-3.5" aria-hidden="true" />
          <span className={compactReset ? 'min-[960px]:max-[1439px]:sr-only' : undefined}>Temizle</span>
        </Button>
      )}
      {count && <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground" role="status">{count}</span>}
      {actions && <div className="ml-auto flex items-center gap-2 [&>button]:rounded-lg">{actions}</div>}
    </div>
  );
}
