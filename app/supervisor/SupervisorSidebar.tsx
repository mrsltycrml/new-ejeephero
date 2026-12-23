import {
  Map, ShieldAlert, Gauge, Award, Bus, FlaskConical,
  Sun, Moon, Monitor, LogOut, X, ExternalLink, Compass,
} from 'lucide-react';
import { InstallAppCard } from '../core/InstallAppCard';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import { navigateTo } from '../core/transitStore';
import type { ThemeMode, UserProfile } from '../core/types';
import type { SupervisorPageId } from './supervisorConstants';
import { cx } from './ui';

export interface SidebarCounts {
  activeUnits: number;
  openIncidents: number;
  pendingViolations: number;
  pendingDrivers: number;
}

interface SupervisorSidebarProps {
  activePage: SupervisorPageId;
  onSelectPage: (page: SupervisorPageId) => void;
  counts: SidebarCounts;
  profile: UserProfile | null;
  userEmail?: string | null;
  onSignOut: () => void;
  drawerOpen: boolean;
  onCloseDrawer: () => void;
}

const BADGE_TONES = {
  red: 'bg-red-600 text-white',
  amber: 'bg-amber-500 text-slate-950',
  blue: 'bg-[#0066CC] text-white',
  violet: 'bg-violet-600 text-white',
} as const;

export function SupervisorSidebar({
  activePage, onSelectPage, counts, profile, userEmail, onSignOut, drawerOpen, onCloseDrawer,
}: SupervisorSidebarProps) {
  const { mode, setMode } = useTheme();
  const { lang, setLang, t } = useI18n();

  const navItems: Array<{
    id: SupervisorPageId;
    label: string;
    icon: typeof Map;
    badge?: number | string;
    tone?: keyof typeof BADGE_TONES;
  }> = [
    { id: 'map', label: t('Live Fleet Map', 'Live na Mapa ng Flota'), icon: Map, badge: counts.activeUnits || undefined, tone: 'blue' },
    { id: 'incidents', label: t('SOS & Incidents', 'SOS at Insidente'), icon: ShieldAlert, badge: counts.openIncidents || undefined, tone: 'red' },
    { id: 'compliance', label: t('Trip-Cutting & Speed Log', 'Log ng Bilis at Ruta'), icon: Gauge, badge: counts.pendingViolations || undefined, tone: 'amber' },
    { id: 'scorecards', label: t('Safety Scorecards', 'Marka sa Kaligtasan'), icon: Award },
    { id: 'roster', label: t('Units & Drivers', 'Mga Yunit at Drayber'), icon: Bus, badge: counts.pendingDrivers || undefined, tone: 'blue' },
    { id: 'qalab', label: t('QA & Defense Lab', 'QA at Defense Lab'), icon: FlaskConical, badge: 'LAB', tone: 'violet' },
  ];

  const themes: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
    { value: 'auto', label: 'Auto', icon: Monitor },
    { value: 'light', label: t('Light', 'Liwanag'), icon: Sun },
    { value: 'dark', label: t('Dark', 'Dilim'), icon: Moon },
  ];

  const sidebarBody = (
    <aside
      aria-label={t('Supervisor navigation', 'Nabigasyon ng superbisor')}
      className="flex h-full w-[248px] shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0066CC] text-white shadow-sm">
            <Compass className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">EjeepHero Ops</p>
            <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">e-Sakay · Makati Route 1</p>
          </div>
        </div>
        <button
          type="button"
          aria-label={t('Close sidebar', 'Isara ang sidebar')}
          onClick={onCloseDrawer}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {navItems.map(item => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => { onSelectPage(item.id); onCloseDrawer(); }}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors',
                active
                  ? 'bg-[#0066CC] text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80',
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className={cx('h-4 w-4 shrink-0', active ? 'text-white' : 'text-slate-500 dark:text-slate-400')} />
                <span className="leading-snug">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums', active ? 'bg-white/20 text-white' : BADGE_TONES[item.tone ?? 'blue'])}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-slate-100 px-3 py-3 dark:border-slate-800">
        <InstallAppCard roleLabel="Supervisor" compact />

        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
          {themes.map(th => {
            const Icon = th.icon;
            return (
              <button
                key={th.value}
                type="button"
                onClick={() => setMode(th.value)}
                className={cx(
                  'inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors',
                  mode === th.value
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-50'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                )}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span>{th.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(['en', 'fil'] as const).map(code => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={cx(
                  'rounded-md px-2.5 py-1 text-[11px] font-bold uppercase transition-colors',
                  lang === code ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-50' : 'text-slate-500 dark:text-slate-400',
                )}
              >
                {code}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0066CC] hover:underline dark:text-blue-400"
          >
            <span>{t('Commuter', 'Pasahero')}</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">
          <a href="/fare-matrix" className="hover:text-[#0066CC]">{t('Fare Matrix', 'Taripa')}</a>
          <a href="/privacy" className="hover:text-[#0066CC]">{t('Privacy', 'Privacy')}</a>
          <a href="/support" className="hover:text-[#0066CC]">{t('Support', 'Suporta')}</a>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {profile?.full_name || t('Supervisor', 'Superbisor')}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {profile?.email || userEmail || 'admin@esakay'}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title={t('Sign out', 'Mag-sign out')}
            aria-label={t('Sign out', 'Mag-sign out')}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-red-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:sticky lg:top-0 lg:block lg:h-screen">{sidebarBody}</div>
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]" onClick={onCloseDrawer} />
          <div
            className="relative z-10 h-full bg-white dark:bg-slate-900"
            style={{
              paddingTop: 'env(safe-area-inset-top, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            }}
          >
            {sidebarBody}
          </div>
        </div>
      )}
    </>
  );
}
