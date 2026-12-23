import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertOctagon, CarFront, PhoneCall, Wrench, X } from 'lucide-react';
import type { ActiveRideLink, GpsFix, TrustedContact } from '../core/types';
import { supabase } from '../core/supabase';
import { useI18n } from '../core/i18n';
import { MAKATI_HOTLINES, buildCellularSmsUri } from '../core/transitMath';
import { createUuid } from './commuterHelpers';
import { SosCountdownCard } from './SosCountdownCard';

interface SosModalProps {
  open: boolean;
  onClose: () => void;
  gps: GpsFix | null;
  activeRide: ActiveRideLink | null;
  contacts: TrustedContact[];
  onOpenSettings: () => void;
}

const COUNTDOWN_SECONDS = 5;
const FALLBACK_LAT = 14.5665;
const FALLBACK_LNG = 121.0298;

export function SosModal({
  open,
  onClose,
  gps,
  activeRide,
  contacts,
  onOpenSettings,
}: SosModalProps) {
  const { t } = useI18n();
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const [dispatched, setDispatched] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [supervisorStatus, setSupervisorStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [incidentFeedback, setIncidentFeedback] = useState<{
    tone: 'sending' | 'sent' | 'error';
    text: string;
  } | null>(null);
  const firedRef = useRef(false);

  const lat = gps?.latitude ?? FALLBACK_LAT;
  const lng = gps?.longitude ?? FALLBACK_LNG;

  const smsUri = useMemo(() => {
    const phones = contacts.map((c) => c.phone_number);
    const unitInfo = activeRide
      ? `${activeRide.bodyNumber} (Plate ${activeRide.plateNumber})`
      : 'Not recorded';
    const locationLine = gps
      ? `Location: https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`
      : `Location: GPS unavailable (Makati Route 1 ref: https://maps.google.com/?q=${FALLBACK_LAT.toFixed(6)},${FALLBACK_LNG.toFixed(6)})`;
    const body = [
      'EMERGENCY SOS via EjeepHero (e-Sakay Makati)',
      locationLine,
      `E-Jeep Unit: ${unitInfo}`,
      `Time: ${new Date().toLocaleString('en-PH')}`,
    ].join('\n');
    return buildCellularSmsUri(phones, body);
  }, [contacts, activeRide, gps, lat, lng]);

  const sendIncidentRpc = useCallback(
    async (incidentType: 'passenger_sos' | 'accident' | 'breakdown', notes: string) => {
      const { error } = await supabase.rpc('report_commuter_sos', {
        p_request_id: createUuid(),
        p_incident_type: incidentType,
        p_latitude: lat,
        p_longitude: lng,
        p_accuracy: gps?.accuracy ?? null,
        p_vehicle_body: activeRide?.bodyNumber ?? null,
        p_vehicle_plate: activeRide?.plateNumber ?? null,
        p_notes: notes,
      });
      return !error;
    },
    [lat, lng, gps?.accuracy, activeRide],
  );

  const fireSosAlert = useCallback(async () => {
    if (firedRef.current) return;
    firedRef.current = true;
    setDispatched(true);
    setCancelled(false);
    setSupervisorStatus('sending');

    const ok = await sendIncidentRpc(
      'passenger_sos',
      gps ? 'Commuter 5s panic SOS dispatched' : 'Commuter 5s panic SOS (GPS unavailable — Makati Route 1 ref)',
    );
    setSupervisorStatus(ok ? 'sent' : 'error');

    if (smsUri && contacts.length > 0 && typeof window !== 'undefined') {
      try {
        window.location.href = smsUri;
      } catch {
        // Explicit <a href={smsUri}> button in SosCountdownCard remains available for iOS Safari.
      }
    }
  }, [sendIncidentRpc, gps, smsUri, contacts.length]);

  const fireSosAlertRef = useRef(fireSosAlert);
  fireSosAlertRef.current = fireSosAlert;

  useEffect(() => {
    if (!open) return;
    firedRef.current = false;
    setSecondsLeft(COUNTDOWN_SECONDS);
    setDispatched(false);
    setCancelled(false);
    setSupervisorStatus('idle');
    setIncidentFeedback(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCancelled(true);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || dispatched || cancelled) return;
    if (secondsLeft <= 0) {
      void fireSosAlertRef.current();
      return;
    }
    const timer = window.setTimeout(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [open, secondsLeft, dispatched, cancelled]);

  async function handleFleetIncident(type: 'accident' | 'breakdown') {
    // Disarm the panic SOS countdown so non-panic breakdown/accident reports never double-fire SOS.
    setCancelled(true);
    setIncidentFeedback({ tone: 'sending', text: t('Sending…', 'Ipinapadala…') });
    const label = type === 'accident' ? 'Commuter vehicular accident report' : 'Commuter mechanical breakdown report';
    const ok = await sendIncidentRpc(type, label);
    setIncidentFeedback(
      ok
        ? {
            tone: 'sent',
            text:
              type === 'accident'
                ? t('Sent · Accident', 'Naipadala · Aksidente')
                : t('Sent · Breakdown', 'Naipadala · Sira'),
          }
        : {
            tone: 'error',
            text: t('Offline — Call hotline', 'Offline — Tumawag'),
          },
    );
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-md sm:items-center"
      role="alertdialog"
      aria-modal="true"
      aria-label={t('Emergency SOS', 'Emergency SOS')}
    >
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border border-red-200/80 bg-white/95 p-5 shadow-2xl backdrop-blur-xl dark:border-red-900/80 dark:bg-slate-950/95">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
            <AlertOctagon className="h-5 w-5" aria-hidden="true" />
            <h2 className="text-base font-extrabold tracking-tight uppercase">
              {t('Emergency SOS', 'Emergency SOS')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setCancelled(true);
              onClose();
            }}
            aria-label={t('Close SOS', 'Isara ang SOS')}
            className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-full text-slate-500 transition active:scale-[0.97] hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <SosCountdownCard
          countdownSeconds={COUNTDOWN_SECONDS}
          secondsLeft={secondsLeft}
          dispatched={dispatched}
          cancelled={cancelled}
          supervisorStatus={supervisorStatus}
          smsUri={smsUri}
          contactCount={contacts.length}
          activeRide={activeRide}
          onCancel={() => {
            setCancelled(true);
            onClose();
          }}
          onSendNow={() => {
            void fireSosAlertRef.current();
          }}
          onOpenSettings={() => {
            setCancelled(true);
            onClose();
            onOpenSettings();
          }}
        />

        <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
            {t('Report Incident', 'Mag-ulat')}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleFleetIncident('accident')}
              className="inline-flex min-h-12 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-bold text-amber-950 transition active:scale-[0.97] hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
            >
              <CarFront className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('Accident', 'Aksidente')}
            </button>
            <button
              type="button"
              onClick={() => void handleFleetIncident('breakdown')}
              className="inline-flex min-h-12 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-800 transition active:scale-[0.97] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('Breakdown', 'Nasiraan')}
            </button>
          </div>
          {incidentFeedback && (
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
                incidentFeedback.tone === 'sent'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : incidentFeedback.tone === 'error'
                    ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                    : 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
              }`}
            >
              {incidentFeedback.text}
            </span>
          )}
        </div>

        <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
            {t('Hotlines', 'Mga Hotline')}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MAKATI_HOTLINES.map((h) => (
              <a
                key={h.id}
                href={h.href}
                onClick={() => setCancelled(true)}
                className="flex min-h-12 touch-manipulation items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-900 transition active:scale-[0.97] hover:border-emerald-400 hover:bg-emerald-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-emerald-600"
              >
                <span className="truncate">{h.label}</span>
                <span className="inline-flex shrink-0 items-center gap-1 font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                  {h.number}
                </span>
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
