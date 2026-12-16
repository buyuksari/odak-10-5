import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

/** filters: [{ id, label, value, options: [string], onChange }] */
export function SearchFilterBar({ query, onQueryChange, placeholder = 'Ara', filters = [] }) {
  return (
    <div className="flex flex-wrap gap-2">
      <label className="relative block min-w-52 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <span className="ok-sr-only">{placeholder}</span>
        <Input type="search" className="h-9 rounded-md border border-input bg-card py-0 pl-9" value={query} placeholder={placeholder}
          onChange={(e) => onQueryChange(e.target.value)} />
      </label>
      {filters.map((f) => (
        <label key={f.id} className="block max-w-full">
          <span className="ok-sr-only">{f.label}</span>
          <select className="h-9 max-w-full cursor-pointer rounded-md border border-input bg-card py-0 pl-3 pr-2 text-sm" value={f.value}
            onChange={(e) => f.onChange(e.target.value)}>
            <option value="">{f.label}: tümü</option>
            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
}
