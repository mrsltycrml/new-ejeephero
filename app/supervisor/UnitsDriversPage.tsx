import { useMemo, useState } from 'react';
import { UserCheck, UserX } from 'lucide-react';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import type { RouteRecord, UserProfile } from '../core/types';
import { FleetRegistrySection } from './FleetRegistrySection';
import { Badge, Button, Card, EmptyState, errorText, Notice, PageHeader, Segmented, tdClass, thClass } from './ui';

interface UnitsDriversPageProps {
  drivers: UserProfile[];
  routes?: RouteRecord[];
  onDriversChanged: () => Promise<void> | void;
}

type DriverFilter = 'all' | 'pending' | 'approved' | 'suspended';

export function UnitsDriversPage({ drivers, routes = [], onDriversChanged }: UnitsDriversPageProps) {
  const { t } = useI18n();
  const [driverFilter, setDriverFilter] = useState<DriverFilter>('all');
  const [driverBusyId, setDriverBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

  const filteredDrivers = useMemo(
    () => drivers.filter(d => (driverFilter === 'all' ? true : d.status === driverFilter)),
    [drivers, driverFilter],
  );

  const handleDriverStatus = async (driver: UserProfile, approve: boolean) => {
    setDriverBusyId(driver.id);
    setNotice(null);
    try {
      const payload = approve
        ? { status: 'approved', is_approved: true }
        : { status: 'suspended', is_approved: false };
      const { error } = await supabase.from('profiles').update(payload).eq('id', driver.id);
      if (error) throw error;
      setNotice({
        tone: 'green',
        text: approve
          ? t(`Approved driver ${driver.full_name || driver.email}.`, `Inaprubahan si ${driver.full_name || driver.email}.`)
          : t(`Suspended driver ${driver.full_name || driver.email}.`, `Sinuspinde si ${driver.full_name || driver.email}.`),
      });
      await onDriversChanged();
    } catch (err) {
      setNotice({ tone: 'red', text: errorText(err, t('Unable to update driver status.', 'Hindi na-update ang drayber.')) });
    } finally {
      setDriverBusyId(null);
    }
  };

  const statusTone = (status: string) => (status === 'approved' ? 'green' : status === 'pending' ? 'amber' : 'red');

  return (
    <div className="space-y-4">
      <PageHeader title={t('Fleet & Staff', 'Flota at Tauhan')} />

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      <Card
        title={t('Drivers', 'Mga Drayber')}
        actions={
          <div className="no-scrollbar max-w-full overflow-x-auto">
            <Segmented<DriverFilter>
              label={t('Filter drivers', 'Salain ang drayber')}
              value={driverFilter}
              onChange={setDriverFilter}
              options={[
                { value: 'all', label: `${t('All', 'Lahat')} (${drivers.length})` },
                { value: 'pending', label: t('Pending', 'Review') },
                { value: 'approved', label: t('Approved', 'Aprubado') },
                { value: 'suspended', label: t('Suspended', 'Suspendido') },
              ]}
            />
          </div>
        }
        className="overflow-hidden [&>div:last-child]:p-0"
      >
        {filteredDrivers.length === 0 ? (
          <EmptyState>{t('No drivers', 'Walang drayber')}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead className="border-b border-[#0A2540]/12 bg-[#F4F7FC] dark:border-[#1E3A5F] dark:bg-[#081529]">
                <tr>
                  <th className={thClass}>{t('Driver', 'Drayber')}</th>
                  <th className={thClass}>{t('Email', 'Email')}</th>
                  <th className={thClass}>{t('Status', 'Estado')}</th>
                  <th className={thClass}>{t('Action', 'Aksyon')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0A2540]/10 dark:divide-[#1E3A5F]/70">
                {filteredDrivers.map(d => (
                  <tr key={d.id} className="hover:bg-[#EBF2FF]/50 dark:hover:bg-[#102647]/45">
                    <td className={`${tdClass} font-semibold text-[#0A2540] dark:text-slate-50`}>
                      {d.full_name || t('Unnamed', 'Walang Pangalan')}
                    </td>
                    <td className={tdClass}>{d.email || '—'}</td>
                    <td className={tdClass}><Badge tone={statusTone(d.status)}>{d.status}</Badge></td>
                    <td className={tdClass}>
                      <div className="flex flex-wrap gap-1.5">
                        {d.status !== 'approved' && (
                          <Button
                            variant="success"
                            size="sm"
                            disabled={driverBusyId === d.id}
                            onClick={() => void handleDriverStatus(d, true)}
                            className="min-h-10 touch-manipulation active:scale-[0.97]"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>{t('Approve', 'Aprubahan')}</span>
                          </Button>
                        )}
                        {d.status !== 'suspended' && (
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={driverBusyId === d.id}
                            onClick={() => void handleDriverStatus(d, false)}
                            className="min-h-10 touch-manipulation active:scale-[0.97]"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            <span>{t('Suspend', 'Suspendihin')}</span>
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <FleetRegistrySection routes={routes} onNotice={setNotice} />
    </div>
  );
}
