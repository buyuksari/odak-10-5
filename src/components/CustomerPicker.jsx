import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { lower } from './format.js';
import { StatusBadge } from './StatusBadge.jsx';

const LIMIT = 15;

/** En yeni kayıt üstte; aynı andaysa büyük ID üstte. */
const newestFirst = (a, b) =>
  Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.customerId.localeCompare(a.customerId);

/**
 * Ad veya ID ile arayıp aktif (anonim olmayan) müşteri seçtiren combobox.
 * Liste portal açmaz, kutunun altında akışta durur: <dialog> içinde kesilmez.
 * Telefon/e-posta aranmaz (maskeli rollerde veri sızmasın).
 */
export function CustomerPicker({ customers, value, onChange, emptyLabel = 'Müşteri seçin' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const id = useId();
  const inputId = `${id}-input`;
  const listId = `${id}-list`;
  const optionId = (index) => `${id}-option-${index}`;

  const pool = useMemo(() => customers.filter((c) => c.status !== 'anonymized').sort(newestFirst), [customers]);
  const q = lower(query);
  const matches = pool.filter((c) => lower(c.fullName).includes(q) || lower(c.customerId).includes(q));
  const shown = matches.slice(0, LIMIT);
  const selected = pool.find((c) => c.customerId === value);
  const selectedText = selected ? `${selected.fullName} · ${selected.customerId}` : '';

  const show = () => {
    if (open) return;
    setActive(Math.max(0, shown.findIndex((c) => c.customerId === value)));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (customer) => {
    onChange(customer.customerId);
    close();
  };
  const clearSelection = () => {
    onChange('');
    close();
    inputRef.current.focus();
  };

  // Dışarı tıklayınca kapat. Blur yerine click: liste akışta olduğundan mousedown'da
  // kapanırsa alttaki düğmeler kayar ve tıklama boşa gider.
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (!rootRef.current.contains(e.target)) close();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [open]);

  // Seçimden sonra yazmaya devam edilirse eski adın üzerine yazılsın.
  useEffect(() => {
    if (!open && document.activeElement === inputRef.current) inputRef.current.select();
  }, [open, value]);

  useEffect(() => {
    if (open) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e) => {
    if (e.key === 'Tab') {
      close();
    } else if (e.key === 'Escape' && open) {
      // preventDefault <dialog>'un kapanmasını, stopPropagation üst dinleyicileri engeller.
      e.preventDefault();
      e.stopPropagation();
      close();
      inputRef.current.focus();
    } else if (e.target === e.currentTarget.querySelector('button')) {
      // Temizle düğmesi kendi Enter/ok davranışını korur.
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) show();
      else if (shown.length) {
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setActive((active + step + shown.length) % shown.length);
      }
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault(); // form yanlışlıkla gönderilmesin
      if (!open) show();
      else if (shown[active]) choose(shown[active]);
    }
  };

  return (
    <div ref={rootRef} className="grid min-w-0 gap-1" onKeyDown={onKeyDown}>
      <label htmlFor={inputId} className="text-xs font-bold">Müşteri</label>
      <div className="flex min-w-0 items-center gap-2 rounded-md border border-input bg-card pl-3 pr-1 focus-within:ring-2 focus-within:ring-ring">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <Input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? optionId(active) : undefined}
          autoComplete="off"
          className="flex-1 truncate border-0 bg-transparent px-0 font-medium focus-visible:ring-0"
          value={open ? query : selectedText}
          placeholder={open ? 'Ad veya ID yazın' : emptyLabel}
          onClick={show}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
        />
        {selected && !open && <StatusBadge status={selected.status} />}
        {selected && (
          <button type="button" onClick={clearSelection} aria-label="Müşteri seçimini temizle"
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <div ref={listRef} tabIndex={-1} className="max-h-56 overflow-y-auto rounded-lg border border-border bg-card shadow-md">
          <ul id={listId} role="listbox" aria-label="Müşteriler" className="m-0 list-none p-0">
            {shown.map((c, index) => (
              <li key={c.customerId} id={optionId(index)} role="option" aria-selected={index === active}
                className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${index === active ? 'bg-accent text-accent-foreground' : ''}`}
                onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setActive(index)} onClick={() => choose(c)}>
                <span className="min-w-0 truncate font-semibold">{c.fullName}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{c.customerId}</span>
                <span className="ml-auto shrink-0"><StatusBadge status={c.status} /></span>
              </li>
            ))}
          </ul>
          <div role="status">
            {matches.length > LIMIT && <p className="m-0 px-3 py-2 text-xs text-muted-foreground">İlk {LIMIT} gösteriliyor (toplam {matches.length}) — diğerleri için ad veya ID yazın.</p>}
            {matches.length === 0 && <p className="m-0 px-3 py-2 text-xs text-muted-foreground">Eşleşen müşteri yok.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
