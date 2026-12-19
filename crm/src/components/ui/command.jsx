import { Command as CommandPrimitive } from 'cmdk';
import { Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

function Command({ className, ...props }) {
  return <CommandPrimitive className={cn('flex h-full w-full flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground', className)} {...props} />;
}

function CommandDialog({ title = 'Komut paleti', description = 'Aramak için yazın.', children, className, container, commandProps, ...props }) {
  return (
    <Dialog {...props}>
      <DialogContent container={container} showCloseButton={false} className={cn('top-[12vh] max-w-xl translate-y-0 gap-0 overflow-hidden p-0', className)}>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <Command label={title} {...commandProps}>{children}</Command>
      </DialogContent>
    </Dialog>
  );
}

function CommandInput({ className, ...props }) {
  return (
    <div className="flex h-12 items-center gap-2 border-b border-border px-4">
      <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <CommandPrimitive.Input className={cn('h-full w-full border-0 bg-transparent text-sm outline-none focus-visible:outline-none placeholder:text-muted-foreground', className)} {...props} />
    </div>
  );
}

function CommandList({ className, ...props }) {
  return <CommandPrimitive.List className={cn('max-h-[min(420px,60vh)] overflow-y-auto overflow-x-hidden p-2', className)} {...props} />;
}

function CommandEmpty({ className, ...props }) {
  return <CommandPrimitive.Empty className={cn('py-6 text-center text-sm text-muted-foreground', className)} {...props} />;
}

function CommandGroup({ className, ...props }) {
  return <CommandPrimitive.Group className={cn('[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:text-muted-foreground', className)} {...props} />;
}

function CommandSeparator({ className, ...props }) {
  return <CommandPrimitive.Separator className={cn('-mx-2 my-1 h-px bg-border', className)} {...props} />;
}

function CommandItem({ className, ...props }) {
  return (
    <CommandPrimitive.Item
      className={cn('flex cursor-pointer select-none items-center gap-2.5 rounded-md px-2 py-2 text-sm outline-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-muted [&_svg]:size-4 [&_svg]:shrink-0', className)}
      {...props}
    />
  );
}

function CommandShortcut({ className, ...props }) {
  return <span className={cn('ml-auto text-xs text-muted-foreground', className)} {...props} />;
}

export { Command, CommandDialog, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem, CommandShortcut, CommandSeparator };
