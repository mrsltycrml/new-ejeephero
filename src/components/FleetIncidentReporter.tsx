import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from 'react-i18next';
import { BottomSheetModal } from './AppUI';
import { passengerStyles as s } from './PassengerUI';
import { requestEmergencyFix } from '../services/emergencyLocation';
import { loadMyFleetIncidents, reportFleetIncident, type FleetIncident, type FleetIncidentType } from '../services/fleetIncidents';
import type { PassengerFix } from '../services/passengerSafety';

type Draft = { kind: FleetIncidentType; requestId: string; vehicleId?: string };

type ReporterProps = {
  vehicleId?: string;
  cardStyle?: object;
  actionStyle?: object;
  textColor?: string;
  mutedColor?: string;
};

export default function FleetIncidentReporter({ vehicleId, cardStyle, actionStyle, textColor, mutedColor }: ReporterProps) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [lastRef, setLastRef] = useState('');
  const [myReports, setMyReports] = useState<FleetIncident[]>([]);
  const sending = useRef(false);
  const active = useRef(true);
  const sharedFix = useRef<PassengerFix | null>(null);

  const refreshMine = useCallback(async () => {
    try {
      const items = await loadMyFleetIncidents();
      if (active.current) setMyReports(items);
    } catch {
      // Offline or signed-out state keeps existing list intact.
    }
  }, []);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useFocusEffect(useCallback(() => {
    void refreshMine();
  }, [refreshMine]));

  const submit = async () => {
    if (!draft || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFeedback('');
    try {
      const fix = sharedFix.current ?? await requestEmergencyFix();
      if (!active.current) return;
      if (!fix) { setFeedback('locationUnavailable'); return; }
      sharedFix.current = fix;
      const result = await reportFleetIncident(draft.requestId, draft.kind, fix, draft.vehicleId);
      if (active.current) {
        sharedFix.current = null;
        if (result.status === 'locationRequired') { setFeedback('locationExpired'); return; }
        const refCode = draft.requestId.slice(0, 8).toUpperCase();
        setLastRef(refCode);
        setDraft(null);
        setFeedback(result.vehicleId ? 'submittedAck' : 'submittedWithoutUnit');
        void refreshMine();
      }
    } catch {
      if (active.current) setFeedback('submitUnconfirmed');
    } finally {
      sending.current = false;
      if (active.current) setBusy(false);
    }
  };
  const close = () => {
    if (!sending.current) { sharedFix.current = null; setDraft(null); setFeedback(''); }
  };
  const feedbackLine = feedback ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.body}>
    {t(`passenger.incident.${feedback}`, { ref: lastRef })}
  </Text> : null;

  return <View style={[s.section, cardStyle]}>
    <Text accessibilityRole="header" style={[s.sectionTitle, textColor ? { color: textColor } : null]}>{t('passenger.incident.reportTitle')}</Text>
    <Text style={[s.muted, mutedColor ? { color: mutedColor } : null]}>{t('passenger.incident.reportHint')}</Text>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(['accident', 'breakdown'] as const).map(kind => <TouchableOpacity key={kind} accessibilityRole="button"
        onPress={() => { setFeedback(''); setDraft({ kind, requestId: randomUUID(), vehicleId }); }}
        style={[s.button, s.secondary, { flex: 1, minHeight: 42, paddingHorizontal: 10 }, actionStyle]}>
        <Text style={[s.label, { fontSize: 13.5, textAlign: 'center' }, textColor ? { color: textColor } : null]}>{t(`passenger.incident.${kind}`)}</Text>
      </TouchableOpacity>)}
    </View>
    {!draft && feedbackLine}
    {myReports.length > 0 && (
      <View style={{ gap: 8, marginTop: 6 }}>
        <View style={s.divider} />
        <Text accessibilityRole="header" style={s.label}>{t('passenger.incident.myReportsTitle')}</Text>
        {myReports.slice(0, 3).map(item => {
          const refCode = item.id.slice(0, 8).toUpperCase();
          const when = new Date(item.captured_at).toLocaleString(i18n.language, { timeZone: 'Asia/Manila' });
          const steps = [
            item.acknowledged_at ? `${t('passenger.incident.acknowledged')} ${new Date(item.acknowledged_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })}` : null,
            item.dispatched_at ? `${t('passenger.incident.dispatched')} ${new Date(item.dispatched_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })}` : null,
            item.resolved_at ? `${t('passenger.incident.resolved')} ${new Date(item.resolved_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' })}` : null,
          ].filter(Boolean);
          return (
            <View key={item.id} style={{ gap: 2 }}>
              <Text style={s.label}>
                {t(`passenger.incident.${item.incident_type}`)} · {t(`passenger.incident.${item.status}`)}
              </Text>
              <Text style={s.muted}>{t('passenger.incident.myReportsRef', { ref: refCode })} · {when}</Text>
              {steps.length > 0 && <Text style={s.muted}>{steps.join(' → ')}</Text>}
            </View>
          );
        })}
      </View>
    )}
    <BottomSheetModal visible={draft !== null} onClose={close}>
      {draft && <>
        <Text accessibilityRole="header" style={s.sectionTitle}>{t(`passenger.incident.${draft.kind}`)}</Text>
        <Text style={s.body}>{t(draft.vehicleId ? 'passenger.incident.shareVehicle' : 'passenger.incident.shareLocation')}</Text>
        {feedbackLine}
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy}
          onPress={() => void submit()} style={s.button}>
          <Text style={s.buttonText}>{t(busy ? 'passenger.incident.sending' : 'passenger.incident.send')}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={close} style={[s.button, s.secondary]}>
          <Text style={s.label}>{t(sharedFix.current ? 'passenger.incident.close' : 'passenger.safety.cancel')}</Text>
        </TouchableOpacity>
      </>}
    </BottomSheetModal>
  </View>;
}
