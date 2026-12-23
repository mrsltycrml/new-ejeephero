import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';

export default function PassengerRouteRow({
  first,
  last,
  color = Colors.brandGreen,
  active = false,
  terminus = false,
  badge,
  children,
}: {
  first: boolean;
  last: boolean;
  color?: string;
  active?: boolean;
  terminus?: boolean;
  badge?: string;
  children: React.ReactNode;
}) {
  const { colors } = useAppTheme();
  const isEnd = first || last || terminus;
  return (
    <View style={styles.row}>
      <View aria-hidden style={styles.axis}>
        {!first && <View style={[styles.line, { top: 0, height: 18, backgroundColor: color }]} />}
        {!last && <View style={[styles.line, { top: 18, bottom: 0, backgroundColor: color }]} />}
        <View
          style={[
            styles.dot,
            { borderColor: color, backgroundColor: colors.paper },
            isEnd && [styles.terminus, { backgroundColor: color, borderColor: colors.paper }],
            active && [styles.activeDot, { backgroundColor: color, borderColor: color }],
          ]}
        />
      </View>
      <View style={styles.content}>
        {children}
        {!!badge && (
          <View style={[styles.badge, { backgroundColor: colors.paleGreen }]}>
            <Text style={[styles.badgeText, { color: colors.brandGreen }]}>{badge}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  axis: { width: 18, alignItems: 'center' },
  line: { position: 'absolute', width: 3, backgroundColor: Colors.brandGreen },
  dot: {
    marginTop: 12,
    height: 13,
    width: 13,
    borderRadius: 7,
    borderWidth: 2.5,
    borderColor: Colors.brandGreen,
    backgroundColor: Colors.paper,
  },
  terminus: {
    height: 14,
    width: 14,
    borderRadius: 7,
    marginTop: 11,
    backgroundColor: Colors.action,
    borderColor: Colors.paper,
    borderWidth: 2,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  activeDot: { borderColor: Colors.action, borderWidth: 3 },
  content: { flex: 1, minWidth: 0, gap: 4, paddingTop: 6, paddingBottom: 14 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.paleGreen,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginTop: 2,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: Colors.brandGreen },
});
