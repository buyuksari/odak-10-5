import NumberFlow from '@number-flow/react';
import { cn } from '@/lib/utils';

/**
 * NumberFlow'un ince sarmalayıcısı: tr-TR biçim, sabit genişlikli rakam.
 * value null/undefined/sayı değilse "—" yazılır. Hareket azaltma tercihinde geçiş oynamaz.
 * `format`, Intl.NumberFormat seçenekleridir (ör. { style: 'currency', currency: 'TRY' }).
 */
export default function AnimatedNumber({ value, format, className, ...props }) {
  if (!Number.isFinite(value)) return <span className={cn('tabular-nums', className)}>—</span>;
  return (
    <NumberFlow
      value={value}
      locales="tr-TR"
      format={format}
      respectMotionPreference
      className={cn('tabular-nums', className)}
      {...props}
    />
  );
}
