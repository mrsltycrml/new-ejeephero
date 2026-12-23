import { useTranslation } from 'react-i18next';
import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocation } from '../contexts/LocationContext';
import { usePassengerJourney } from '../contexts/PassengerJourneyContext';
import { loadLoadingZones } from '../services/passengerDataService';
import { BOARDING_EDUCATION, evaluateBoardingLocation, type LoadingZone } from '../services/passengerSafety';
import { activeServiceNotices, loadActiveServiceNotices, type ServiceNotice } from '../services/serviceNotices';
import { passengerStyles as s } from './PassengerUI';
import { useAppTheme } from '../contexts/ThemeContext';

export default function PassengerNotices({ open, onClose, onGuide }: { open: boolean; onClose: () => void; onGuide: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions(); const { location, foreground, errorMsg } = useLocation();
  const insets = useSafeAreaInsets();
  const { transit, selectedRouteId } = usePassengerJourney();
  const [zones, setZones] = useState<LoadingZone[]>([]);
  const [serviceNotices, setServiceNotices] = useState<ServiceNotice[]>([]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!open) return;
    let active = true;
    loadLoadingZones().then(z => { if (active) setZones(z); }).catch(() => { if (active) setZones([]); });
    loadActiveServiceNotices().then(n => { if (active) setServiceNotices(n); }).catch(() => { if (active) setServiceNotices([]); });
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => { active = false; clearInterval(timer); };
  }, [open]);
  if (!open) return null;
  const stops = transit.terminals.filter(stop => !selectedRouteId || stop.route_id === selectedRouteId);
  const status = evaluateBoardingLocation(location && foreground && !errorMsg ? { ...location.coords, timestamp: location.timestamp } : null, zones, now, stops, t);
  const activeNotices = activeServiceNotices(serviceNotices, now, selectedRouteId);
  return <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 40 }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.notice.close')} onPress={onClose} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />
    <View style={[s.section, { position: 'absolute', top: 58 + insets.top, right: 12, width: Math.min(360, width - 24), gap: 12, backgroundColor: colors.paper, borderColor: colors.border, shadowColor: '#000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.22, shadowRadius: 22, elevation: 9 }]}>
      <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.notice.title')}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.notice.dismiss')} onPress={onClose} style={{ padding: 10 }}><Ionicons name="close" size={20} color={colors.ink} /></TouchableOpacity></View>
      <Text accessibilityLiveRegion="polite" style={[s.label, { color: colors.ink }]}>{status.title}</Text><Text style={[s.body, { color: colors.ink }]}>{status.detail}</Text><Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.guide.education', BOARDING_EDUCATION)}</Text>
      <View style={[s.divider, { backgroundColor: colors.border }]} />
      <Text style={[s.label, { color: colors.ink }]}>{t('passenger.notice.serviceTitle')}</Text>
      {activeNotices.length ? activeNotices.slice(0, 3).map(notice => (
        <View key={notice.id} style={{ gap: 2 }}>
          <Text style={[s.label, { color: colors.ink }]}>{t(`passenger.notice.${notice.notice_type}`)} · {notice.title}</Text>
          <Text style={[s.body, { color: colors.ink }]}>{notice.body}</Text>
          <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.notice.until', { time: new Date(notice.expires_at).toLocaleTimeString(i18n.language, { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' }) })}</Text>
        </View>
      )) : <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.notice.noServiceNotices')}</Text>}
      <TouchableOpacity accessibilityRole="button" onPress={() => { onClose(); onGuide(); }} style={[s.button, { backgroundColor: colors.actionButton }]}><Text style={s.buttonText}>{t('passenger.notice.guide')}</Text></TouchableOpacity>
    </View>
  </View>;
}
