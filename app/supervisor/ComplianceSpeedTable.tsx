import { ExternalLink } from 'lucide-react';
import { OPERATOR_SPEED_CAP_KPH } from '../core/transitMath';
import { useI18n } from '../core/i18n';
import type { SpeedEventRecord } from '../core/types';
import { Badge, Card, EmptyState, formatTime, tdClass, thClass } from './ui';

interface ComplianceSpeedTableProps {
  events: SpeedEventRecord[];
  driverNames: Map<string, string>;
}

export function ComplianceSpeedTable({ events, driverNames }: ComplianceSpeedTableProps) {
  const { t } = useI18n();

  return (
    <Card className="overflow-hidden [&>div]:p-0">
      {events.length === 0 ? (
        <EmptyState>{t('No overspeed logs', 'Walang overspeed log')}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="border-b border-[#0A2540]/12 bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529]">
              <tr>
                <th className={thClass}>{t('Unit', 'Yunit')}</th>
                <th className={thClass}>{t('Driver', 'Drayber')}</th>
                <th className={thClass}>{t('Speed', 'Bilis')}</th>
                <th className={thClass}>{t('Zone', 'Sona')}</th>
                <th className={thClass}>{t('Penalty', 'Bawas')}</th>
                <th className={thClass}>{t('Map', 'Mapa')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0A2540]/10 dark:divide-[#1E3A5F]/70">
              {events.map(e => {
                const cap = Number(e.limit_kph ?? OPERATOR_SPEED_CAP_KPH);
                const speed = Number(e.speed_kph ?? 0);
                const over = Math.max(0, speed - cap);
                return (
                  <tr key={e.id} className="hover:bg-[#EBF2FF]/50 dark:hover:bg-[#102647]/45">
                    <td className={tdClass}>
                      <p className="font-bold text-[#0A2540] dark:text-slate-50">{e.body_number || '—'}</p>
                      <p className="font-mono text-xs text-slate-500 dark:text-blue-200/70">{e.plate_number || '—'}</p>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">{formatTime(e.created_at)}</p>
                    </td>
                    <td className={tdClass}>
                      <span className="font-medium">
                        {(e.driver_id && driverNames.get(e.driver_id)) || t('Driver', 'Drayber')}
                      </span>
                    </td>
                    <td className={tdClass}>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-red-600 tabular-nums dark:text-red-400">
                          {speed.toFixed(1)} km/h
                        </span>
                        <Badge tone="red" className="tabular-nums">+{over.toFixed(1)}</Badge>
                      </div>
                    </td>
                    <td className={tdClass}>
                      <span className="text-xs font-medium">{e.zone_label || `${cap} km/h cap`}</span>
                    </td>
                    <td className={tdClass}>
                      <Badge tone="amber" className="tabular-nums">-{e.score_deduction ?? 5} pts</Badge>
                    </td>
                    <td className={tdClass}>
                      {e.latitude != null && e.longitude != null ? (
                        <a
                          href={`https://www.google.com/maps?q=${e.latitude},${e.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-9 touch-manipulation items-center gap-1 rounded-lg px-2 font-mono text-xs tabular-nums text-[#1E3A8A] hover:bg-[#EBF2FF] hover:underline dark:text-[#FACC15] dark:hover:bg-[#102647]"
                        >
                          <span>{e.latitude.toFixed(4)}, {e.longitude.toFixed(4)}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
