import {
  CheckCircle2,
  Download,
  ExternalLink,
  Laptop,
  Share,
  Smartphone,
} from 'lucide-react';
import { useI18n } from './i18n';
import { usePwaInstall } from './usePwaInstall';

interface InstallAppCardProps {
  roleLabel?: 'Commuter' | 'Supervisor';
  compact?: boolean;
}

export function InstallAppCard({
  roleLabel = 'Commuter',
  compact = false,
}: InstallAppCardProps) {
  const { t } = useI18n();
  const { platform, canNativeInstall, installed, installing, promptInstall } = usePwaInstall();

  const appName = roleLabel === 'Supervisor' ? 'Supervisor App' : 'EjeepHero';

  if (installed) {
    return (
      <div
        className={`flex min-h-11 items-center gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/90 text-emerald-800 backdrop-blur-xl dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 ${
          compact ? 'px-2.5 text-[11px]' : 'px-3 text-xs'
        }`}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span className="truncate font-bold">{t('Installed', 'Naka-install')}</span>
      </div>
    );
  }

  const hint = canNativeInstall
    ? t('Full-screen access', 'Full-screen mode')
    : platform === 'ios-safari'
      ? t('Share → Home', 'Share → Home')
      : platform === 'ios-other'
        ? t('Open in Safari', 'Buksan sa Safari')
        : platform === 'android'
          ? t('Menu → Install', 'Menu → Install')
          : t('Address bar → Install', 'Browser → Install');

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-2xl border border-violet-200/80 bg-violet-50/80 text-slate-900 backdrop-blur-xl dark:border-violet-900/70 dark:bg-violet-950/45 dark:text-slate-100 ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-xs">
          {platform === 'windows' || platform === 'desktop' ? (
            <Laptop className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className={`truncate font-extrabold leading-tight ${compact ? 'text-[11px]' : 'text-xs'}`}>
            {appName}
          </p>
          <p className="truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
            {hint}
          </p>
        </div>
      </div>

      {canNativeInstall ? (
        <button
          type="button"
          disabled={installing}
          onClick={() => void promptInstall()}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 text-xs font-extrabold text-white shadow-xs transition active:scale-[0.97] hover:bg-violet-700 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{installing ? t('Wait…', 'Wait…') : t('Install', 'I-install')}</span>
        </button>
      ) : platform === 'ios-safari' ? (
        <span className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-violet-200 bg-white/90 px-2.5 text-[11px] font-bold text-violet-800 dark:border-violet-800 dark:bg-slate-900/90 dark:text-violet-300">
          <Share className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{t('Add', 'Add')}</span>
        </span>
      ) : platform === 'ios-other' ? (
        <span className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Safari</span>
        </span>
      ) : null}
    </div>
  );
}
