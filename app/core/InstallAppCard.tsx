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

  const appName =
    roleLabel === 'Supervisor' ? 'EjeepHero Supervisor' : 'EjeepHero';

  if (installed) {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300 ${
          compact ? 'px-2.5 py-2 text-[11px]' : 'px-3.5 py-2.5 text-xs'
        }`}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span className="font-semibold">
          {t(`${appName} is installed as an app`, `Naka-install na ang ${appName}`)}
        </span>
      </div>
    );
  }

  const paddingCls = compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5';

  return (
    <div
      className={`rounded-xl border border-blue-200/90 bg-blue-50/70 text-slate-900 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-slate-100 ${paddingCls}`}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0066CC] text-white">
          {platform === 'windows' || platform === 'desktop' ? (
            <Laptop className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className={`font-bold leading-tight ${compact ? 'text-xs' : 'text-sm'}`}>
            {t(`Install ${appName}`, `I-install ang ${appName}`)}
          </p>
          <p className={`mt-0.5 leading-snug text-slate-600 dark:text-slate-300 ${compact ? 'text-[11px]' : 'text-xs'}`}>
            {platform === 'ios-safari' &&
              t(
                '1. Tap Share in Safari · 2. Tap "Add to Home Screen".',
                '1. Pindutin ang Share sa Safari · 2. Piliin ang "Add to Home Screen".',
              )}
            {platform === 'ios-other' &&
              t(
                'Open this link in Safari first, then tap Share → "Add to Home Screen".',
                'Buksan muna sa Safari, tapos Share → "Add to Home Screen".',
              )}
            {platform === 'android' && !canNativeInstall &&
              t(
                'Tap Chrome menu (⋮) → "Install app" or "Add to Home screen".',
                'Pindutin ang menu (⋮) sa Chrome → "Install app" o "Add to Home screen".',
              )}
            {platform === 'windows' && !canNativeInstall &&
              t(
                'In Edge/Chrome, click the Install icon in the address bar (or Menu → Apps → Install).',
                'Sa Edge/Chrome, pindutin ang Install icon sa address bar (o Menu → Apps → Install).',
              )}
            {platform === 'desktop' && !canNativeInstall &&
              t(
                'Use your browser menu to install EjeepHero as a standalone desktop window.',
                'Gamitin ang browser menu para i-install ang EjeepHero bilang desktop app.',
              )}
            {canNativeInstall &&
              t(
                'Run full-screen on Android, iOS, or Windows for faster live GPS monitoring.',
                'Buksan nang full-screen sa Android, iOS, o Windows para sa mas mabilis na live monitoring.',
              )}
          </p>
        </div>
      </div>

      {canNativeInstall ? (
        <button
          type="button"
          disabled={installing}
          onClick={() => void promptInstall()}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0066CC] font-bold text-white shadow-xs transition hover:bg-[#0055ad] active:scale-[0.98] disabled:opacity-60 ${
            compact ? 'min-h-9 px-2.5 py-1.5 text-xs' : 'min-h-10 px-3 py-2 text-xs sm:text-sm'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{installing ? t('Installing…', 'Inii-install…') : t('Install App', 'I-install ang App')}</span>
        </button>
      ) : platform === 'ios-safari' ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white/90 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 dark:border-blue-800 dark:bg-slate-900/90 dark:text-blue-300">
          <Share className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('Share → Add to Home Screen', 'Share → Add to Home Screen')}</span>
        </div>
      ) : platform === 'ios-other' ? (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('Open in Safari to install', 'Buksan sa Safari para ma-install')}</span>
        </div>
      ) : null}
    </div>
  );
}
