import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Yerel <dialog>: odak tuzağı ve Esc tarayıcıdan gelir; .odak-crm içinde kalır. */
export function Modal({ open, title, onClose, children, footer, wide }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}
      className={cn('odak-modal m-auto overscroll-contain rounded-2xl border border-border bg-popover p-0 text-left text-popover-foreground shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-[3px]',
        wide ? 'w-[min(820px,calc(100%-1.5rem))]' : 'w-[min(460px,calc(100%-2rem))]')}>
      <div className="odak-modal-cam grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
        <header className="flex items-center justify-between gap-3 border-b border-border/70 pb-3">
          <h2 id={titleId}>{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Kapat"><X className="size-4" aria-hidden="true" /></Button>
        </header>
        {children}
        {footer && <footer className="flex justify-end gap-2">{footer}</footer>}
      </div>
    </dialog>
  );
}
