import * as SheetPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;
const SheetTitle = SheetPrimitive.Title;
const SheetDescription = SheetPrimitive.Description;

// sm ve üstünde yan çekmeceler sol panelle aynı dilde yüzer; hareket odak-theme.css içindedir.
const SIDES = {
  left: 'inset-y-0 left-0 h-full w-[min(280px,85vw)] border-r sm:inset-y-3 sm:left-3 sm:h-[calc(100dvh-24px)] sm:overflow-hidden sm:rounded-2xl sm:border',
  right: 'inset-y-0 right-0 h-full w-[min(380px,90vw)] border-l sm:inset-y-3 sm:right-3 sm:h-[calc(100dvh-24px)] sm:overflow-hidden sm:rounded-2xl sm:border',
  top: 'inset-x-0 top-0 border-b',
  bottom: 'inset-x-0 bottom-0 border-t',
};

function SheetContent({ className, children, side = 'right', ...props }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="odak-overlay fixed inset-0 z-50 bg-black/45 backdrop-blur-[3px]" />
      <SheetPrimitive.Content data-side={side} className={cn('odak-sheet fixed z-50 flex flex-col border-border bg-popover font-odak text-popover-foreground shadow-2xl outline-none', SIDES[side], className)} {...props}>
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetTitle, SheetDescription };
