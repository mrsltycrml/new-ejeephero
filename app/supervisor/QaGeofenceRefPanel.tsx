import { useState } from 'react';
import { Copy, MapPin } from 'lucide-react';
import { useI18n } from '../core/i18n';
import { GEOFENCE_REFERENCE_POINTS } from './supervisorConstants';
import { Badge, Button } from './ui';

export function QaGeofenceRefPanel() {
  const { t } = useI18n();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyCoords = async (id: string, lat: number, lng: number) => {
    try {
      await navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(prev => (prev === id ? null : prev)), 1600);
    } catch {
      // Ignore clipboard failures in restricted frames.
    }
  };

  return (
    <div className="rounded-xl border border-[#0A2540]/12 p-3.5 dark:border-[#1E3A5F]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0A2540] dark:text-slate-50">
          <MapPin className="h-4 w-4 text-[#0A2540] dark:text-[#FACC15]" />
          <span>{t('4. Commuter Geofence Reference Coordinates (Chrome DevTools Sensors)', '4. Sangguniang Koordinado para sa Geofence Demo')}</span>
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-blue-200/70">
          DevTools → More Tools → Sensors → Location
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {GEOFENCE_REFERENCE_POINTS.map(pt => (
          <div key={pt.id} className="flex items-start justify-between gap-2 rounded-lg bg-[#F4F7FC] px-3 py-2 text-xs dark:bg-[#081529]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={pt.zone === 'authorized' ? 'green' : 'yellow'}>
                  {pt.zone === 'authorized' ? t('Authorized Stop', 'Opisyal na Hintuan') : t('Unauthorized Zone', 'Bawal na Sona')}
                </Badge>
                <span className="font-semibold text-[#0A2540] dark:text-slate-100">{pt.label}</span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-blue-100/80">
                {pt.latitude.toFixed(6)}, {pt.longitude.toFixed(6)}
                {pt.radiusMeters ? ` (r = ${pt.radiusMeters} m)` : ''}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-blue-200/70">{pt.note}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => void copyCoords(pt.id, pt.latitude, pt.longitude)}>
              <Copy className="h-3.5 w-3.5" />
              <span>{copiedId === pt.id ? t('Copied', 'Ok') : t('Copy', 'Kopya')}</span>
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
