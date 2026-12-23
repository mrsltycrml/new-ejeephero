import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/theme';

type Props = {
  width?: number;
  compact?: boolean;
  roleLabel?: string;
  roleSeparator?: '|' | '/';
  showIcon?: boolean;
  color?: string;
};

/** Clean transparent typographic wordmark + Cobalt squircle badge — blends on light, glass, or dark surfaces. */
export default function ESakayLogo({ compact, roleLabel, color = Colors.ink }: Props) {
  const isLightText = color === Colors.onDark || color === '#FFFFFF' || color === '#fff';
  return (
    <View accessible accessibilityLabel={roleLabel ? `eSAKAY, ${roleLabel}` : 'eSAKAY'} style={styles.identity}>
      <View style={[styles.badge, compact && styles.badgeCompact]}>
        <Ionicons aria-hidden name="bus" size={compact ? 14 : 17} color={Colors.white} />
      </View>
      <View style={styles.wordRow}>
        <Text style={[styles.prefix, compact && styles.prefixCompact, { color: isLightText ? '#5A92FF' : Colors.action }]}>e</Text>
        <Text style={[styles.word, compact && styles.wordCompact, { color }]}>SAKAY</Text>
      </View>
      {roleLabel && (
        <View style={[styles.rolePill, isLightText && styles.rolePillDark]}>
          <Text style={[styles.role, isLightText && { color: Colors.onDarkMuted }]}>{roleLabel}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: Colors.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCompact: {
    width: 26,
    height: 26,
    borderRadius: 7.5,
  },
  wordRow: { flexDirection: 'row', alignItems: 'baseline' },
  prefix: { fontSize: 20, fontWeight: '700', letterSpacing: -0.6 },
  prefixCompact: { fontSize: 17 },
  word: { fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  wordCompact: { fontSize: 16 },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: Colors.segmentedTrack,
  },
  rolePillDark: {
    backgroundColor: Colors.navyElevated,
  },
  role: { fontSize: 11, fontWeight: '600', letterSpacing: 0.1, color: Colors.subtleGray, flexShrink: 1 },
});
