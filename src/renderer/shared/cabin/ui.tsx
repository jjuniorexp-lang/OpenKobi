/** Peças básicas do visual Cabin (as próximas telas redesenhadas usam as mesmas). */
import type { ButtonHTMLAttributes } from 'react';

const BTN = {
  primary:
    'bg-ember text-ember-ink shadow-[0_6px_20px_-8px_var(--color-ember)] hover:bg-ember-hi disabled:opacity-55 disabled:hover:bg-ember',
  ghost: 'bg-timber text-linen ring-1 ring-grain hover:bg-timber-hi',
};

export function Button({
  variant = 'primary',
  className = '',
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BTN }) {
  return (
    <button
      type="button"
      {...p}
      className={`h-11 cursor-pointer rounded-xl px-4 text-[14.5px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ember/70 disabled:cursor-default ${BTN[variant]} ${className}`}
    />
  );
}
