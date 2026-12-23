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
      className={`flex items-center justify-between gap-2 rounded-2xl border border-[#0A2540]/12 bg-[#EBF2FF] text-[#0A2540] backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36] dark:text-slate-100 ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0A2540] text-[#FACC15] shadow-xs dark:bg-[#FACC15] dark:text-[#0A2540]">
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
          <p className="truncate text-[10px] font-medium text-slate-600 dark:text-blue-100/75">
            {hint}
          </p>
        </div>
      </div>

      {canNativeInstall ? (
        <button
          type="button"
          disabled={installing}
          onClick={() => void promptInstall()}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0A2540] px-3 text-xs font-extrabold text-white shadow-xs transition active:scale-[0.97] hover:bg-[#103466] disabled:opacity-60 dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{installing ? t('Wait…', 'Wait…') : t('Install', 'I-install')}</span>
        </button>
      ) : platform === 'ios-safari' ? (
        <span className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-[#0A2540]/15 bg-white/95 px-2.5 text-[11px] font-bold text-[#0A2540] dark:border-[#FACC15]/40 dark:bg-[#102647] dark:text-[#FACC15]">
          <Share className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{t('Add', 'Add')}</span>
        </span>
      ) : platform === 'ios-other' ? (
        <span className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-[#FACC15]/70 bg-[#FEF9C3] px-2.5 text-[11px] font-bold text-[#0A2540] dark:border-[#FACC15]/50 dark:bg-[#1C2A3F] dark:text-[#FACC15]">
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Safari</span>
        </span>
      ) : null}
    </div>
  );
}
