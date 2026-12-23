import { CloudOff, Globe, Moon, Shield, Sun, Volume2, VolumeX } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { useTheme } from '../core/theme';
import { navigateTo } from '../core/transitStore';
import type { GpsFix } from '../core/types';
import type { ActiveDriverShift } from './driverTypes';

interface ActiveShiftHeaderProps {
  shift: ActiveDriverShift;
  routeName: string;
  isAdmin: boolean;
  wakeLockActive: boolean;
  gpsFix: GpsFix | null;
  publishAgeSeconds: number | null;
  queuedFixCount?: number;
  audioMuted?: boolean;
  onToggleAudioMuted?: () => void;
  onRefreshAwakeAndGps: () => void;
}

export function ActiveShiftHeader({
  shift,
  routeName,
  isAdmin,
  wakeLockActive,
  gpsFix,
  publishAgeSeconds,
  queuedFixCount = 0,
  audioMuted = false,
  onToggleAudioMuted,
  onRefreshAwakeAndGps,
}: ActiveShiftHeaderProps) {
  const { lang, setLang, t } = useI18n();
  const { isDark, setMode } = useTheme();

  const accuracyText =
    gpsFix && Number.isFinite(gpsFix.accuracy) ? `±${Math.round(gpsFix.accuracy)}m` : null;

  const ageText =
    publishAgeSeconds != null
      ? `${publishAgeSeconds}s`
      : gpsFix
        ? '…'
        : t('No GPS', 'GPS');

  const statusTitle = [
    `${shift.body_number} · ${shift.plate_number}`,
    routeName,
    wakeLockActive ? t('Screen awake', 'Gising screen') : t('Tap to keep awake', 'I-tap para gising'),
    accuracyText ? `GPS ${accuracyText}` : t('Waiting GPS', 'Walang GPS'),
  ].join(' · ');

  return (
    <header className="safe-pt sticky top-0 z-30 flex items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/90 px-2.5 py-2 backdrop-blur-xl sm:gap-2 sm:px-3 dark:border-slate-800/90 dark:bg-[#0B0914]/92">
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onRefreshAwakeAndGps}
          title={statusTitle}
          aria-label={statusTitle}
          className={`inline-flex min-h-11 min-w-0 touch-manipulation items-center gap-1.5 rounded-full border px-2.5 text-left transition active:scale-[0.97] sm:gap-2 sm:px-3 ${
            gpsFix
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-100'
              : 'border-amber-500/45 bg-amber-500/10 text-amber-800 dark:bg-amber-500/15 dark:text-amber-100'
          }`}
        >
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              gpsFix ? 'bg-emerald-500 animate-pulse dark:bg-emerald-400' : 'bg-amber-500 dark:bg-amber-400'
            }`}
            aria-hidden="true"
          />
          <span className="truncate text-sm font-black tracking-tight text-slate-900 dark:text-slate-50">
            {shift.body_number}
          </span>
          <span className="hidden truncate font-mono text-xs font-semibold text-slate-500 sm:inline dark:text-slate-400">
            {shift.plate_number}
          </span>
          <span className="shrink-0 text-[11px] font-bold tabular-nums opacity-85">
            {ageText}
          </span>
          {accuracyText && (
            <span className="hidden shrink-0 text-[11px] font-semibold tabular-nums text-slate-500 sm:inline dark:text-slate-400">
              {accuracyText}
            </span>
          )}
        </button>

        {queuedFixCount > 0 && (
          <span
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/15 px-2 text-xs font-bold tabular-nums text-amber-800 sm:px-2.5 dark:bg-amber-500/20 dark:text-amber-200"
            aria-label={t(`${queuedFixCount} queued GPS fixes`, `${queuedFixCount} naka-queue`)}
            title={t(`Queued: ${queuedFixCount}`, `Naka-queue: ${queuedFixCount}`)}
          >
            <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{queuedFixCount}</span>
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {onToggleAudioMuted && (
          <button
            type="button"
            aria-pressed={audioMuted}
            aria-label={
              audioMuted
                ? t('Unmute cockpit sounds', 'Buksan ang tunog')
                : t('Mute cockpit sounds', 'I-mute ang tunog')
            }
            onClick={onToggleAudioMuted}
            className={`inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border transition active:scale-[0.97] ${
              audioMuted
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-200'
                : 'border-slate-200 bg-slate-100/90 text-emerald-600 hover:bg-slate-200 dark:border-slate-700 dark:bg-[#131020] dark:text-emerald-400 dark:hover:bg-slate-800'
            }`}
          >
            {audioMuted ? (
              <VolumeX className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4.5 w-4.5" aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setMode(isDark ? 'light' : 'dark')}
          aria-label={isDark ? t('Light theme', 'Maliwanag') : t('Dark theme', 'Madilim')}
          title={isDark ? t('Light theme', 'Maliwanag') : t('Dark theme', 'Madilim')}
          className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-slate-100/90 text-slate-700 transition hover:bg-slate-200 active:scale-[0.97] dark:border-slate-700 dark:bg-[#131020] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}
          aria-label={t('Switch language', 'Palitan ang wika')}
          className="inline-flex min-h-11 touch-manipulation items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/90 px-2 text-xs font-bold text-slate-800 transition hover:bg-violet-50 hover:text-violet-700 active:scale-[0.97] dark:border-slate-700 dark:bg-[#131020] dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Globe className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
          <span>{lang === 'en' ? 'EN' : 'FIL'}</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => navigateTo('/supervisor')}
            aria-label={t('Supervisor', 'Ops')}
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl border border-violet-400/45 bg-violet-500/15 text-violet-700 transition hover:bg-violet-500/25 active:scale-[0.97] dark:text-violet-300"
          >
            <Shield className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
