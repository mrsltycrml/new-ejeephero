import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { changeLanguage } from '../locales/i18n';
import { Colors, glassBackdrop } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';

type Props = {
  tone?: 'light' | 'glass' | 'dark';
  compact?: boolean;
};

export default function LanguageSwitch({ tone = 'light', compact = false }: Props) {
  const { i18n, t } = useTranslation();
  const { colors, isDark: themeDark } = useAppTheme();
  const next = i18n.language === 'fil' ? 'en' : 'fil';
  const isDark = tone === 'dark' || (themeDark && tone === 'light');
  const isGlass = tone === 'glass';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={next === 'fil' ? 'Gamitin ang Tagalog' : 'Use English'}
      onPress={() => void changeLanguage(next).catch(() => Alert.alert(t('passenger.profile.languageError')))}
      style={styles.button}
    >
      <View
        style={[
          styles.pill,
          { backgroundColor: colors.paper, borderColor: colors.border },
          compact && styles.pillCompact,
          isGlass && [styles.pillGlass, { backgroundColor: colors.glassBg, borderColor: colors.glassBorder }],
          isGlass && (glassBackdrop(18) as object),
          isDark && !isGlass && styles.pillDark,
        ]}
      >
        <Ionicons
          aria-hidden
          name="globe-outline"
          size={14}
          color={isDark || themeDark ? colors.onDarkMuted : colors.subtleGray}
        />
        <Text style={[styles.label, { color: isDark ? Colors.onDark : colors.ink }]}>
          {compact ? (next === 'fil' ? 'FIL' : 'EN') : next === 'fil' ? 'Tagalog' : 'English'}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 40, justifyContent: 'center' },
  pill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: Colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  pillCompact: {
    paddingHorizontal: 9,
    gap: 4,
  },
  pillGlass: {
    backgroundColor: Colors.glassBg,
    borderColor: Colors.glassBorder,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pillDark: {
    backgroundColor: Colors.navyElevated,
    borderColor: Colors.navyBorder,
  },
  label: { fontSize: 12, fontWeight: '600', color: Colors.ink, letterSpacing: -0.1 },
  labelDark: { color: Colors.onDark },
});
