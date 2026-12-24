import {
  Map, Route, ShieldAlert, Gauge, Award, Bus, FlaskConical,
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
  routesCount?: number;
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
  amber: 'bg-[#FACC15] text-[#0A2540]',
  blue: 'bg-[#0A2540] text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]',
  navy: 'bg-[#0A2540] text-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]',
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
    { id: 'map', label: t('Fleet Map', 'Mapa'), icon: Map, badge: counts.activeUnits || undefined, tone: 'navy' },
    { id: 'routes', label: t('Routes & Stops', 'Mga Ruta'), icon: Route, badge: counts.routesCount || undefined, tone: 'navy' },
    { id: 'incidents', label: t('SOS Inbox', 'SOS'), icon: ShieldAlert, badge: counts.openIncidents || undefined, tone: 'red' },
    { id: 'compliance', label: t('Speed & Cuts', 'Bilis & Putol'), icon: Gauge, badge: counts.pendingViolations || undefined, tone: 'amber' },
    { id: 'scorecards', label: t('Scorecards', 'Marka'), icon: Award },
    { id: 'roster', label: t('Fleet & Staff', 'Flota'), icon: Bus, badge: counts.pendingDrivers || undefined, tone: 'navy' },
    { id: 'qalab', label: t('Test Lab', 'Test Lab'), icon: FlaskConical, badge: 'LAB', tone: 'amber' },
  ];

  const themes: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
    { value: 'auto', label: 'Auto', icon: Monitor },
    { value: 'light', label: t('Light', 'Liwanag'), icon: Sun },
    { value: 'dark', label: t('Dark', 'Dilim'), icon: Moon },
  ];

  const sidebarBody = (
    <aside
      aria-label={t('Supervisor navigation', 'Nabigasyon ng superbisor')}
      className="apple-glass flex h-full w-[240px] shrink-0 flex-col border-r border-[#0A2540]/12 bg-white/88 shadow-[inset_-1px_0_0_rgba(255,255,255,0.65)] backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/88 dark:shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)]"
    >
      <div className="flex items-center justify-between border-b border-[#0A2540]/10 px-3.5 py-3.5 dark:border-[#1E3A5F]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0A2540] text-[#FACC15] shadow-sm shadow-[#0A2540]/30 dark:bg-[#FACC15] dark:text-[#0A2540]">
            <Compass className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="apple-display truncate text-sm font-bold tracking-tight text-[#0A2540] dark:text-slate-50">EjeepHero</p>
            <p className="truncate text-[11px] font-medium text-slate-500 dark:text-[#FACC15]/85">Makati R1</p>
          </div>
        </div>
        <button
          type="button"
          aria-label={t('Close sidebar', 'Isara ang sidebar')}
          onClick={onCloseDrawer}
          className="apple-press inline-flex h-10 w-10 touch-manipulation items-center justify-center rounded-xl text-slate-500 transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:text-slate-300 dark:hover:bg-[#102647] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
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
                'apple-press flex min-h-11 w-full touch-manipulation items-center justify-between gap-2 rounded-xl px-3 text-left text-sm font-semibold transition-transform duration-100 active:scale-[0.97]',
                active
                  ? 'bg-[#0A2540] text-white shadow-sm shadow-[#0A2540]/25 dark:bg-[#FACC15] dark:text-[#0A2540]'
                  : 'text-[#0A2540]/85 hover:bg-[#EBF2FF] dark:text-slate-200 dark:hover:bg-[#102647]',
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className={cx('h-4 w-4 shrink-0', active ? 'text-[#FACC15] dark:text-[#0A2540]' : 'text-slate-500 dark:text-blue-200/70')} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums', active ? 'bg-[#FACC15] text-[#0A2540] dark:bg-[#0A2540] dark:text-[#FACC15]' : BADGE_TONES[item.tone ?? 'navy'])}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-2.5 border-t border-[#0A2540]/10 px-2.5 py-3 dark:border-[#1E3A5F]">
        <InstallAppCard roleLabel="Supervisor" compact />

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F4F7FC] p-1 dark:bg-[#081529]">
          {themes.map(th => {
            const Icon = th.icon;
            return (
              <button
                key={th.value}
                type="button"
                onClick={() => setMode(th.value)}
                className={cx(
                  'apple-press inline-flex min-h-9 touch-manipulation items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold transition-transform duration-100 active:scale-[0.97]',
                  mode === th.value
                    ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'text-slate-600 hover:text-[#0A2540] dark:text-blue-200/70 dark:hover:text-white',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{th.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-[#F4F7FC] p-1 dark:bg-[#081529]">
            {(['en', 'fil'] as const).map(code => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={cx(
                  'apple-press min-h-8 touch-manipulation rounded-lg px-2.5 text-[11px] font-bold uppercase transition-transform duration-100 active:scale-[0.97]',
                  lang === code ? 'bg-[#0A2540] text-white shadow-sm dark:bg-[#FACC15] dark:text-[#0A2540]' : 'text-slate-600 dark:text-blue-200/70',
                )}
              >
                {code}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigateTo('/')}
            className="apple-press inline-flex min-h-10 touch-manipulation items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#0A2540] transition-transform duration-100 hover:bg-[#EBF2FF] active:scale-[0.97] dark:text-[#FACC15] dark:hover:bg-[#102647]"
          >
            <span>{t('Commuter', 'Pasahero')}</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] font-medium text-slate-500 dark:text-blue-200/70">
          <a href="/fare-matrix" className="hover:text-[#0A2540] dark:hover:text-[#FACC15]">{t('Fares', 'Taripa')}</a>
          <a href="/privacy" className="hover:text-[#0A2540] dark:hover:text-[#FACC15]">{t('Privacy', 'Privacy')}</a>
          <a href="/support" className="hover:text-[#0A2540] dark:hover:text-[#FACC15]">{t('Support', 'Suporta')}</a>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F7FC] px-3 py-2 dark:bg-[#081529]">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#0A2540] dark:text-slate-100">
              {profile?.full_name || t('Supervisor', 'Superbisor')}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-blue-200/70">
              {profile?.email || userEmail || 'admin@esakay'}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title={t('Sign out', 'Mag-sign out')}
            aria-label={t('Sign out', 'Mag-sign out')}
            className="apple-press inline-flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-xl text-slate-500 transition-transform duration-100 hover:bg-red-50 hover:text-red-600 active:scale-[0.97] dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400"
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
          <div className="fixed inset-0 bg-[#061121]/60 backdrop-blur-[2px]" onClick={onCloseDrawer} />
          <div
            className="apple-glass-thick relative z-10 h-full bg-white/95 dark:bg-[#0C1D36]/95"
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
