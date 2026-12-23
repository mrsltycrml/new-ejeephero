import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Linking, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EMERGENCY_HOTLINES } from '../services/passengerSafety';
import { passengerStyles as s } from './PassengerUI';
import { Colors } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';

export default function EmergencyHotlines() {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [error, setError] = useState('');
  return (
    <View>
      <Text accessibilityRole="header" style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.hotlines.heading')}</Text>
      {EMERGENCY_HOTLINES.map(h => (
        <TouchableOpacity key={h.dial} accessibilityRole="link" accessibilityLabel={t('passenger.hotlines.call', { name: h.name, number: h.number })}
          onPress={() => {
            setError('');
            void Linking.openURL(`tel:${h.dial}`).catch(() => setError(t('passenger.hotlines.failed', { number: h.number })));
          }} style={[styles.row, { borderColor: colors.border }]}>
          <View style={styles.details}>
            <Text style={[s.label, { color: colors.ink }]}>{h.name}</Text>
            <Text style={[styles.number, { color: colors.action }]}>{h.number}</Text>
          </View>
          <View style={[styles.callBadge, { backgroundColor: colors.actionTint }]}>
            <Ionicons aria-hidden name="call" size={18} color={colors.action} />
          </View>
        </TouchableOpacity>
      ))}
      {!!error && <Text accessibilityRole="alert" style={[s.body, { color: colors.ink }]}>{error}</Text>}
      <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL('https://barangaybelair.ph/emergency/')} style={styles.source}>
        <Text style={[s.link, { color: colors.action, flexShrink: 1 }]}>{t('passenger.hotlines.directory')}</Text>
        <Ionicons aria-hidden name="open-outline" size={16} color={colors.action} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 10, borderBottomWidth: 1, borderColor: Colors.border },
  details: { flex: 1, gap: 2 },
  number: { fontSize: 18, fontWeight: '800', color: Colors.action, fontVariant: ['tabular-nums'] },
  callBadge: { width: 42, height: 42, borderRadius: 12, backgroundColor: Colors.actionTint, alignItems: 'center', justifyContent: 'center' },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, marginTop: 4 },
});
