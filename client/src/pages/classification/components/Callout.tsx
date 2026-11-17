import type { LucideIcon } from 'lucide-react';
import { AlertTriangle, Info, OctagonAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'info' | 'warning' | 'danger';

const TONE: Record<Tone, { box: string; icon: LucideIcon; iconClass: string }> = {
  info: {
    box: 'border-sky-500/30 bg-sky-500/5',
    icon: Info,
    iconClass: 'text-sky-600 dark:text-sky-400',
  },
  warning: {
    box: 'border-amber-500/40 bg-amber-500/10',
    icon: AlertTriangle,
    iconClass: 'text-amber-600 dark:text-amber-400',
  },
  danger: {
    box: 'border-destructive/40 bg-destructive/10',
    icon: OctagonAlert,
    iconClass: 'text-destructive',
  },
};

interface CalloutProps {
  tone?: Tone;
  title?: string;
  icon?: LucideIcon;
  children: React.ReactNode;
  className?: string;
}

/** The prototype's coloured info banners, in theme tokens. */
export function Callout({ tone = 'info', title, icon, children, className }: CalloutProps) {
  const t = TONE[tone];
  const Icon = icon ?? t.icon;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'note'}
      className={cn('flex gap-3 rounded-lg border px-4 py-3 text-sm', t.box, className)}
    >
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', t.iconClass)} aria-hidden />
      <div className="min-w-0 space-y-0.5 text-foreground/90">
        {title && <p className="font-medium text-foreground">{title}</p>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
