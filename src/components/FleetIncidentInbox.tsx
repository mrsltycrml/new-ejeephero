import React, { useCallback, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { passengerStyles as s } from './PassengerUI';
import { advanceFleetIncident, loadFleetIncidents, type FleetIncident, type FleetIncidentStatus } from '../services/fleetIncidents';
import { triggerIncidentUpdatePush } from '../services/pushNotifications';

const nextStatus = { open: 'acknowledged', acknowledged: 'dispatched', dispatched: 'resolved' } as const;

export default function FleetIncidentInbox({
  onIncidentsChange,
}: {
  onIncidentsChange?: (incidents: FleetIncident[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [incidents, setIncidents] = useState<FleetIncident[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const [updating, setUpdating] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const writing = useRef(false);
  const onIncidentsRef = useRef(onIncidentsChange);
  onIncidentsRef.current = onIncidentsChange;

  useFocusEffect(useCallback(() => {
    let active = true;
    let pending = false;
    const read = async () => {
      if (pending) return;
      pending = true;
      try {
        const next = await loadFleetIncidents();
        if (active) {
          setIncidents(next);
          setLoadFailed(false);
          onIncidentsRef.current?.(next);
        }
      } catch {
        if (active) setLoadFailed(true);
      } finally { pending = false; }
    };
    void read();
    const timer = setInterval(() => void read(), 10_000);
    return () => { active = false; clearInterval(timer); };
  }, [refresh]));

  const update = async (id: string, status: Exclude<FleetIncidentStatus, 'open'>) => {
    if (writing.current) return;
    writing.current = true;
    setUpdating(id);
    setActionFailed(false);
    try {
      await advanceFleetIncident(id, status);
      void triggerIncidentUpdatePush(id, status);
    }
    catch { setActionFailed(true); }
    finally { writing.current = false; setUpdating(null); setRefresh(n => n + 1); }
  };

  return <View style={s.section}>
    <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.incident.inboxTitle')}</Text>
    {loadFailed ? <Text accessibilityRole="alert" style={s.body}>{t('passenger.incident.inboxUnavailable')}</Text>
      : !incidents?.length && <Text style={s.muted}>{t(incidents ? 'passenger.incident.inboxEmpty' : 'passenger.incident.inboxLoading')}</Text>}
    {actionFailed && <Text accessibilityRole="alert" style={s.body}>{t('passenger.incident.updateUnconfirmed')}</Text>}
    {incidents?.map(incident => {
      const next = incident.status === 'resolved' ? undefined : nextStatus[incident.status];
      const unit = [incident.vehicle_body_number, incident.vehicle_plate].filter(Boolean).join(' · ') || incident.vehicle_id;
      const captured = new Date(incident.captured_at).toLocaleString(i18n.language, { timeZone: 'Asia/Manila' });
      const historyParts = [
        incident.acknowledged_at ? `${t('passenger.incident.acknowledged')} ${new Date(incident.acknowledged_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })}` : null,
        incident.dispatched_at ? `${t('passenger.incident.dispatched')} ${new Date(incident.dispatched_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })}` : null,
        incident.resolved_at ? `${t('passenger.incident.resolved')} ${new Date(incident.resolved_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })}` : null,
      ].filter(Boolean);
      return <View key={incident.id} style={s.section}>
        <Text style={s.label}>{t(`passenger.incident.${incident.incident_type}`)} · {t(`passenger.incident.${incident.status}`)}</Text>
        <Text style={s.body}>{unit ?? t('passenger.incident.locationOnly')}</Text>
        <Text selectable style={s.body}>{incident.latitude.toFixed(6)}, {incident.longitude.toFixed(6)}
          {incident.gps_accuracy_meters === null ? '' : ` · ±${Math.round(incident.gps_accuracy_meters)} m`}</Text>
        <Text style={s.muted}>{t('passenger.incident.reportedAt', { time: captured })} · #{incident.id.slice(0, 8).toUpperCase()}</Text>
        {historyParts.length > 0 && <Text style={s.muted}>{historyParts.join(' → ')}</Text>}
        {next && <TouchableOpacity accessibilityRole="button" accessibilityState={{ busy: updating === incident.id, disabled: updating !== null || loadFailed }}
          disabled={updating !== null || loadFailed} onPress={() => void update(incident.id, next)} style={[s.button, s.secondary]}>
          <Text style={s.label}>{t(`passenger.incident.action_${next}`)}</Text>
        </TouchableOpacity>}
      </View>;
    })}
  </View>;
}
