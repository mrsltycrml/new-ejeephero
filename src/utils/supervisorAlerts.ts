import { ESAKAY_OPERATIONS } from '../constants/esakayOperations.ts';
import type { FleetIncident } from '../services/fleetIncidents.ts';

export const PROLONGED_SIGNAL_LOSS_MS = 120_000;
export const RECENT_SPEEDING_WINDOW_MS = 30 * 60_000;

export type SupervisorAlertKind =
  | 'signal_loss'
  | 'speeding'
  | 'unacknowledged_incident';

export type SupervisorAlert = {
  id: string;
  kind: SupervisorAlertKind;
  severity: 'high' | 'medium';
  title: string;
  detail: string;
  targetView?: 'live' | 'speed';
};

export type LiveUnitSummary = {
  shift: {
    id: string;
    body_number?: string | null;
    plate_number?: string | null;
    created_at?: string | null;
  };
  quality: string;
  speed: number | null;
  lastSeen: string;
  isSpeeding: boolean;
};

export type SpeedEventSummary = {
  id: string;
  vehicle_id: string;
  body_number?: string | null;
  plate_number?: string | null;
  speed_kph: number;
  limit_kph: number;
  created_at: string;
};

export type SupervisorAlertsSummary = {
  total: number;
  signalLossCount: number;
  speedingCount: number;
  unacknowledgedIncidentCount: number;
  alerts: SupervisorAlert[];
};

function formatDuration(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60_000));
  return mins === 1 ? '1 min' : `${mins} mins`;
}

export function buildSupervisorAlerts(input: {
  liveUnits: LiveUnitSummary[];
  speedEvents: SpeedEventSummary[];
  incidents: Pick<FleetIncident, 'id' | 'incident_type' | 'status' | 'vehicle_body_number' | 'vehicle_plate' | 'captured_at'>[];
  speedCapKph?: number;
  now?: number;
}): SupervisorAlertsSummary {
  const now = input.now ?? Date.now();
  const speedCapKph = input.speedCapKph ?? ESAKAY_OPERATIONS.operatorSpeedCapKph;
  const alerts: SupervisorAlert[] = [];

  let signalLossCount = 0;
  let speedingCount = 0;
  let unacknowledgedIncidentCount = 0;

  for (const incident of input.incidents) {
    if (incident.status !== 'open') continue;
    unacknowledgedIncidentCount++;
    const unit =
      [incident.vehicle_body_number, incident.vehicle_plate].filter(Boolean).join(' · ') ||
      'Location-only report';
    alerts.push({
      id: `incident:${incident.id}`,
      kind: 'unacknowledged_incident',
      severity: 'high',
      title: 'Unacknowledged incident',
      detail: `${incident.incident_type === 'accident' ? 'Accident' : 'Breakdown'} · ${unit}`,
    });
  }

  for (const unit of input.liveUnits) {
    const unitLabel =
      [unit.shift.body_number, unit.shift.plate_number].filter(Boolean).join(' · ') ||
      unit.shift.id;

    if (unit.isSpeeding && unit.speed !== null) {
      speedingCount++;
      alerts.push({
        id: `live-speed:${unit.shift.id}`,
        kind: 'speeding',
        severity: 'high',
        title: 'Live speeding alert',
        detail: `${unitLabel} · ${Math.round(unit.speed)} km/h (cap ${speedCapKph} km/h)`,
        targetView: 'live',
      });
    }

    const lastSeenMs = unit.lastSeen ? Date.parse(unit.lastSeen) : NaN;
    const startedMs = unit.shift.created_at ? Date.parse(unit.shift.created_at) : NaN;
    const elapsedSinceSeen = Number.isFinite(lastSeenMs)
      ? now - lastSeenMs
      : Number.isFinite(startedMs)
        ? now - startedMs
        : PROLONGED_SIGNAL_LOSS_MS;

    if (elapsedSinceSeen >= PROLONGED_SIGNAL_LOSS_MS) {
      signalLossCount++;
      alerts.push({
        id: `signal-loss:${unit.shift.id}`,
        kind: 'signal_loss',
        severity: 'medium',
        title: 'Prolonged signal loss',
        detail: Number.isFinite(lastSeenMs)
          ? `${unitLabel} · no live GPS for ${formatDuration(elapsedSinceSeen)}`
          : `${unitLabel} · no GPS fix received since shift start`,
        targetView: 'live',
      });
    }
  }

  for (const event of input.speedEvents) {
    const createdMs = Date.parse(event.created_at);
    if (!Number.isFinite(createdMs) || now - createdMs > RECENT_SPEEDING_WINDOW_MS) continue;
    speedingCount++;
    const unitLabel =
      [event.body_number, event.plate_number].filter(Boolean).join(' · ') ||
      event.vehicle_id;
    alerts.push({
      id: `speed-event:${event.id}`,
      kind: 'speeding',
      severity: 'high',
      title: 'Recorded speeding',
      detail: `${unitLabel} · ${Math.round(Number(event.speed_kph))} km/h (limit ${Math.round(Number(event.limit_kph))} km/h)`,
      targetView: 'speed',
    });
  }

  return {
    total: alerts.length,
    signalLossCount,
    speedingCount,
    unacknowledgedIncidentCount,
    alerts,
  };
}
