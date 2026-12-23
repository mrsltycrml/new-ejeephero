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
        <EmptyState>{t('No overspeed events recorded.', 'Walang naitalang sobrang bilis.')}</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50">
              <tr>
                <th className={thClass}>{t('Time / Unit', 'Oras / Yunit')}</th>
                <th className={thClass}>{t('Driver', 'Drayber')}</th>
                <th className={thClass}>{t('Speed vs Cap', 'Bilis vs Limit')}</th>
                <th className={thClass}>{t('Policy / Zone', 'Patakaran / Sona')}</th>
                <th className={thClass}>{t('Deduction', 'Bawas')}</th>
                <th className={thClass}>{t('Location', 'Lokasyon')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {events.map(e => {
                const cap = Number(e.limit_kph ?? OPERATOR_SPEED_CAP_KPH);
                const speed = Number(e.speed_kph ?? 0);
                const over = Math.max(0, speed - cap);
                return (
                  <tr key={e.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className={tdClass}>
                      <p className="font-bold text-slate-900 dark:text-slate-50">{e.body_number || '—'}</p>
                      <p className="font-mono text-xs text-slate-500">{e.plate_number || '—'}</p>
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
                        <Badge tone="red">+{over.toFixed(1)} / {cap} cap</Badge>
                      </div>
                    </td>
                    <td className={tdClass}>
                      <span className="text-xs font-medium">{e.zone_label || 'eSAKAY 20 km/h Operator Cap'}</span>
                    </td>
                    <td className={tdClass}>
                      <Badge tone="amber">-{e.score_deduction ?? 5} pts</Badge>
                    </td>
                    <td className={tdClass}>
                      {e.latitude != null && e.longitude != null ? (
                        <a
                          href={`https://www.google.com/maps?q=${e.latitude},${e.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-[#0066CC] hover:underline dark:text-blue-400"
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
