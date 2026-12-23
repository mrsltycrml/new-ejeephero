import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, ScrollView, TouchableOpacity, RefreshControl, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { passengerStyles as s } from '../../components/PassengerUI';
import PassengerRouteRow from '../../components/PassengerRouteRow';
import { Colors } from '../../constants/theme';
import { useAppTheme } from '../../contexts/ThemeContext';
import { usePassengerJourney } from '../../contexts/PassengerJourneyContext';
import { confirmedPassengerUse, verifiedStop } from '../../services/routeMap';
import { passengerMapOverview } from '../../services/passengerMapOverview';

export default function DirectoryScreen() {
  const { transit, refreshTransit, selectedRouteId } = usePassengerJourney();
  const { colors } = useAppTheme();
  const { t, i18n } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const route = transit.routes.find(r => r.id === (selected ?? selectedRouteId)) ?? transit.routes[0];
  const stops = transit.terminals.filter(stop => stop.route_id === route?.id && verifiedStop(stop))
    .sort((a, b) => a.sequence_order - b.sequence_order);
  const overview = route && !stops.length ? passengerMapOverview(transit.routes, transit.terminals, route.id) : null;
  const refresh = async () => {
    setRefreshing(true);
    setFailed(false);
    try { await refreshTransit(); } catch { setFailed(true); } finally { setRefreshing(false); }
  };
  return (
    <ScrollView style={[s.screen, { backgroundColor: colors.canvas }]} contentContainerStyle={[s.content, { maxWidth: 640 }]} keyboardShouldPersistTaps="always"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {transit.routes.length > 1 && <View style={styles.choices}>
        <Text accessibilityRole="header" style={[s.label, { color: colors.ink }]}>{t('passenger.directory.routes')}</Text>
        {transit.routes.map(item => <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{ selected: item.id === route?.id }}
          onPress={() => setSelected(item.id)} style={[styles.choice, { backgroundColor: colors.paper, borderColor: colors.border }, item.id === route?.id && { backgroundColor: colors.actionTint, borderColor: colors.action, borderWidth: 1 }]}>
          <Text style={[s.label, { flex: 1, color: item.id === route?.id ? colors.action : colors.ink }, item.id === route?.id && styles.selectedLabel]}>{item.name}</Text>
          {item.id === route?.id && <Ionicons aria-hidden name="checkmark" size={19} color={colors.action} />}
        </TouchableOpacity>)}
      </View>}
      <View style={s.heroBanner}>
        <View style={[styles.schedulePill, { backgroundColor: colors.actionTint }]}>
          <Text style={[styles.scheduleText, { color: colors.action }]}>{t('passenger.home.routeBadge')}</Text>
        </View>
        <Text accessibilityRole="header" style={[s.heroTitle, { color: colors.ink }]}>{route?.name || t('passenger.nav.directory')}</Text>
        {!!route?.description && <Text style={[s.heroSubtitle, { color: colors.subtleGray }]}>{route.description}</Text>}
        {transit.status === 'ready' && !route && <Text style={[s.heroSubtitle, { color: colors.subtleGray }]}>{t('passenger.directory.empty')}</Text>}
      </View>
      <View style={[styles.directory, { backgroundColor: colors.paper, borderColor: colors.border }]}>
        {(failed || transit.status !== 'ready') && <Text accessibilityRole="alert" style={[styles.notice, { backgroundColor: colors.warningBg, color: colors.ink }]}>{transit.syncedAt
          ? t('passenger.directory.cached', { date: new Date(transit.syncedAt).toLocaleString(i18n.language) })
          : t('passenger.directory.unavailable')}</Text>}
        {route && <View style={styles.itinerary}>
          <Text accessibilityRole="header" style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.directory.stops')}</Text>
          {!stops.length && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.directory.none')}</Text>}
          <View>{stops.map((stop, index) => <PassengerRouteRow key={stop.id} first={index === 0} last={index === stops.length - 1} color={colors.action}>
            <Text style={[styles.stopName, { color: colors.ink }]}>{stop.name}</Text>
            <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.directory.' + (confirmedPassengerUse(stop) || 'unknown'))}</Text>
          </PassengerRouteRow>)}</View>
          {!!overview?.landmarks.length && <>
            <Text accessibilityRole="header" style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.directory.reference')}</Text>
            <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.directory.referenceHint', { source: overview.variant.label })}</Text>
            <View>{overview.landmarks.map((pin, index) => (
              <PassengerRouteRow key={pin.id} first={index === 0} last={index === overview.landmarks.length - 1} color={colors.brandGreen}>
                <Text style={[styles.stopName, { color: colors.ink }]}>{pin.name}</Text>
              </PassengerRouteRow>
            ))}</View>
          </>}
        </View>}
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: refreshing }} disabled={refreshing} onPress={refresh} style={[styles.refresh, { borderTopColor: colors.border }]}>
          <Ionicons aria-hidden name="refresh-outline" color={colors.action} size={18} />
          <Text style={[s.link, { color: colors.action }]}>{t(refreshing ? 'passenger.directory.refreshing' : 'passenger.directory.refresh')}</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  choices: { gap: 6 },
  choice: { minHeight: 48, flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, borderRadius: 12, backgroundColor: Colors.paper },
  selected: { backgroundColor: Colors.actionTint, borderColor: Colors.action, borderWidth: 1 },
  selectedLabel: { color: Colors.action, fontWeight: '600' },
  directory: { backgroundColor: Colors.paper, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, borderRadius: 18, overflow: 'hidden' },
  schedulePill: { alignSelf: 'flex-start', borderRadius: 999, backgroundColor: Colors.actionTint, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 4 },
  scheduleText: { fontSize: 11.5, fontWeight: '600', color: Colors.action },
  notice: { ...s.body, color: Colors.ink, backgroundColor: Colors.warningBg, padding: 16 },
  itinerary: { padding: 18, gap: 12 },
  stopName: { ...s.body, fontWeight: '600' },
  refresh: { minHeight: 50, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border, flexDirection: 'row', gap: 8, alignItems: 'center' },
});
