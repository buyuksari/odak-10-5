import { cn } from '@/lib/utils';

const part = (base) => function Part({ className, ...props }) {
  return <div className={cn(base, className)} {...props} />;
};

const Card = part('flex flex-col gap-4 rounded-xl border border-border bg-card py-5 text-card-foreground shadow-sm');
const CardHeader = part('flex flex-col gap-1.5 px-5');
const CardTitle = part('font-semibold leading-none tracking-[-0.02em]');
const CardDescription = part('text-sm text-muted-foreground');
const CardContent = part('px-5');
const CardFooter = part('flex items-center px-5');

export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter };
