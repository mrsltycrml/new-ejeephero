import type { ButtonHTMLAttributes, ReactNode } from 'react';

// Small shared presentational primitives for the Supervisor portal.

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="apple-display text-xl font-bold tracking-tight text-[#0A2540] dark:text-slate-50">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-blue-200/75">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={cx('rounded-2xl border border-[#0A2540]/12 bg-white/95 shadow-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0A2540]/10 px-5 py-3 dark:border-[#1E3A5F]">
          <h2 className="text-sm font-semibold tracking-tight text-[#0A2540] dark:text-slate-100">{title}</h2>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

type Tone = 'neutral' | 'blue' | 'navy' | 'yellow' | 'green' | 'amber' | 'red';
const toneClass: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 dark:bg-[#081529] dark:text-slate-200',
  blue: 'bg-[#EBF2FF] text-[#0A2540] dark:bg-[#102647] dark:text-blue-200',
  navy: 'bg-[#0A2540] text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]',
  yellow: 'bg-[#FEF9C3] text-[#854D0E] dark:bg-[#FACC15]/20 dark:text-[#FACC15]',
  green: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold', toneClass[tone], className)}>
      {children}
    </span>
  );
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
const variantClass: Record<Variant, string> = {
  primary: 'bg-[#0A2540] text-white hover:bg-[#103466] disabled:bg-slate-300 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047] dark:disabled:bg-[#102647] dark:disabled:text-slate-400',
  secondary: 'border border-[#0A2540]/15 bg-white text-[#0A2540] hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:hover:bg-[#102647]',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300 dark:disabled:bg-red-900',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-300 dark:disabled:bg-emerald-900',
  ghost: 'text-slate-600 hover:bg-[#EBF2FF] hover:text-[#0A2540] dark:text-slate-300 dark:hover:bg-[#102647]',
};

export function Button({ variant = 'secondary', size = 'md', className, children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'apple-press inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-transform duration-100 active:scale-[0.97] disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A2540] dark:focus-visible:outline-[#FACC15]',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
        variantClass[variant],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Notice({ tone = 'neutral', children }: { tone?: 'neutral' | 'red' | 'green' | 'amber'; children: ReactNode }) {
  const cls = {
    neutral: 'border-[#0A2540]/12 bg-[#F4F7FC] text-[#0A2540] dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-200',
    red: 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300',
    green: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300',
    amber: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  }[tone];
  return <div role={tone === 'red' ? 'alert' : 'status'} className={cx('rounded-xl border px-4 py-3 text-sm', cls)}>{children}</div>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-slate-500 dark:text-blue-200/70">{children}</p>;
}

export const inputClass =
  'w-full rounded-lg border border-[#0A2540]/15 bg-white px-3 py-2 text-sm text-[#0A2540] placeholder:text-slate-400 focus:border-[#0A2540] focus:outline-none focus:ring-2 focus:ring-[#0A2540]/20 dark:border-[#1E3A5F] dark:bg-[#081529] dark:text-slate-100 dark:placeholder:text-blue-200/40 dark:focus:border-[#FACC15] dark:focus:ring-[#FACC15]/25';

export const thClass = 'whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-blue-200/70';
export const tdClass = 'px-3 py-2.5 align-top text-sm text-[#0A2540] dark:text-slate-200';

export function Segmented<T extends string>({ value, options, onChange, label }:
  { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-[#EBF2FF] p-0.5 dark:bg-[#081529]">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'apple-press whitespace-nowrap rounded-md px-3 py-1 text-xs font-semibold transition-transform duration-100 active:scale-[0.97]',
            value === o.value
              ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
              : 'text-[#0A2540]/70 hover:text-[#0A2540] dark:text-blue-200/75 dark:hover:text-white',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function errorText(cause: unknown, fallback: string): string {
  if (cause instanceof Error && cause.message) return cause.message;
  if (cause && typeof cause === 'object' && 'message' in cause && typeof (cause as { message: unknown }).message === 'string') {
    return (cause as { message: string }).message;
  }
  return fallback;
}

export function formatTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatAge(value?: string | null): string {
  if (!value) return '—';
  const s = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (!Number.isFinite(s)) return '—';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
}
