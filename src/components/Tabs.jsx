import { useState } from 'react';
import { Tabs as TabsRoot, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/** tabs: [{ id, label, content }] */
export function Tabs({ tabs, label }) {
  const [active, setActive] = useState(tabs[0].id);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  return (
    <TabsRoot value={current.id} onValueChange={setActive} className="min-w-0 gap-4">
      <TabsList aria-label={label} className="h-auto max-w-full flex-wrap justify-start gap-1 border border-border/70">
        {tabs.map((t) => <TabsTrigger key={t.id} value={t.id} className="h-8">{t.label}</TabsTrigger>)}
      </TabsList>
      <TabsContent value={current.id} className="ok-stack">{current.content}</TabsContent>
    </TabsRoot>
  );
}
