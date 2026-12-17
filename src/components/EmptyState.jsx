import { Inbox } from 'lucide-react';

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return (
    <div className="ok-empty rounded-2xl border border-dashed border-foreground/20 bg-foreground/[0.025]">
      <span className="ok-empty-icon" aria-hidden="true"><Icon size={22} /></span>
      <h3>{title}</h3>
      {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
