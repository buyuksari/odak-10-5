import { cn } from '@/lib/utils';

const TONES = ['yesil', 'mavi', 'bakir', 'notr'];
const SIZES = { sm: '', md: 'size-9! text-[13px]!', lg: 'size-11! text-[15px]!' };

/** Renkli baş harf avatarı: renk müşteri ID'sinden türetilir, her ekranda aynı kalır. `.odak-crm` içinde kullanılır. */
export function CustomerAvatar({ id, name, size = 'sm', className }) {
  const initials = name.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toLocaleUpperCase('tr');
  const hash = [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
  return <span className={cn('ok-avatar', `is-${TONES[hash % TONES.length]}`, SIZES[size], className)} aria-hidden="true">{initials}</span>;
}
