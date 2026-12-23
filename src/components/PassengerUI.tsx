import { useTranslation } from 'react-i18next';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';
import { transitStyles } from '../constants/transitStyles';

export function PassengerSelect({
  label,
  value,
  options,
  onSelect,
  disabled = false,
  inline = false,
  emptyLabel,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onSelect: (id: string) => void;
  disabled?: boolean;
  inline?: boolean;
  emptyLabel?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [open, setOpen] = React.useState(false);
  const selectedLabel = options.find((o) => o.value === value)?.label;
  const choices = (inline || open) && options.map((o, idx) => {
    const selected = o.value === value;
    return <TouchableOpacity key={o.value} accessibilityRole="button" accessibilityLabel={o.label}
      accessibilityState={{ selected, disabled: disabled || !!o.disabled }} disabled={disabled || o.disabled}
      onPress={() => { onSelect(o.value); setOpen(false); }}
      style={[
        inline ? [passengerStyles.chip, { backgroundColor: colors.paper, borderColor: colors.border }] : [passengerStyles.dropdownOption, { backgroundColor: colors.paper }],
        !inline && idx > 0 && [passengerStyles.dropdownDivider, { borderTopColor: colors.border }],
        { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, flexShrink: 1 },
        selected && (inline
          ? [passengerStyles.chipSelected, { backgroundColor: colors.actionTint, borderColor: colors.action }]
          : [passengerStyles.dropdownSelected, { backgroundColor: colors.actionTint }]),
        (disabled || o.disabled) && { opacity: 0.55 },
      ]}>
      <Text style={[passengerStyles.label, { color: colors.ink, flexShrink: 1 }, selected && { color: colors.action, fontWeight: '600' }]}>{o.label}</Text>
      {selected && <Ionicons aria-hidden name="checkmark" size={16} color={colors.action} />}
    </TouchableOpacity>;
  });
  return (
    <View style={{ gap: 6, flexShrink: 1, minWidth: 0, width: '100%' }}>
      {!!label && <Text style={[passengerStyles.label, { color: colors.ink }]}>{label}</Text>}
      {!options.length ? <Text accessibilityLiveRegion="polite" style={[passengerStyles.muted, { color: colors.subtleGray }]}>{emptyLabel ?? t('passenger.select.noOptions')}</Text>
        : inline ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{choices}</View> : <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={label || t('passenger.select.select')}
        accessibilityValue={{ text: selectedLabel || t('passenger.select.choose') }}
        accessibilityState={{ expanded: open && !disabled, disabled }}
        disabled={disabled}
        onPress={() => setOpen(!open)}
        style={[
          passengerStyles.input,
          { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.sand, borderColor: colors.border },
          open && { borderColor: colors.action, borderWidth: 1.5 },
          disabled && { opacity: 0.6 },
        ]}
      >
        <Text
          style={[
            passengerStyles.body,
            { flex: 1, minWidth: 0, fontWeight: '600', color: selectedLabel ? colors.ink : colors.subtleGray },
          ]}
        >
          {selectedLabel || t('passenger.select.choose')}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.subtleGray} />
      </TouchableOpacity>
      {open && !disabled && (
        <ScrollView
          style={{
            maxHeight: 240,
            borderWidth: 1,
            borderColor: colors.borderStrong,
            borderRadius: 14,
            backgroundColor: colors.paper,
            shadowColor: '#000',
            shadowOpacity: 0.14,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 4 },
            elevation: 2,
          }}
          nestedScrollEnabled
          keyboardShouldPersistTaps="always"
        >
          {choices}
        </ScrollView>
      )}
      </>}
    </View>
  );
}

export const passengerStyles = StyleSheet.create({
  screen: transitStyles.page,
  content: { ...transitStyles.content, maxWidth: 960 },
  heroBanner: {
    backgroundColor: 'transparent',
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 2,
    gap: 4,
  },
  eyebrow: { fontSize: 12, fontWeight: '600', letterSpacing: 0.3, textTransform: 'uppercase', color: Colors.subtleGray },
  title: { fontSize: 32, fontWeight: '700', letterSpacing: -0.8, color: Colors.ink },
  heroTitle: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.9, color: Colors.ink },
  subtitle: { fontSize: 15, lineHeight: 21, fontWeight: '400', color: Colors.subtleGray, marginTop: 1 },
  heroSubtitle: { fontSize: 15, lineHeight: 21, fontWeight: '400', color: Colors.subtleGray },
  section: {
    ...transitStyles.panel,
    padding: 18,
    gap: 14,
  },
  sectionTitle: { fontSize: 18, fontWeight: '600', letterSpacing: -0.35, color: Colors.ink },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400', color: Colors.ink },
  muted: { fontSize: 14, lineHeight: 20, fontWeight: '400', color: Colors.subtleGray },
  label: { fontSize: 14, fontWeight: '600', letterSpacing: -0.1, color: Colors.ink },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    backgroundColor: Colors.sand,
    fontSize: 16,
    fontWeight: '400',
    color: Colors.ink,
  },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: Colors.paper,
  },
  chipSelected: {
    backgroundColor: Colors.actionTint,
    borderColor: Colors.action,
  },
  dropdownOption: {
    paddingHorizontal: 15,
    paddingVertical: 13,
    justifyContent: 'space-between',
    backgroundColor: Colors.paper,
  },
  dropdownDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  dropdownSelected: {
    backgroundColor: Colors.actionTint,
  },
  button: transitStyles.primaryButton,
  buttonMint: transitStyles.primaryButton,
  buttonText: transitStyles.primaryText,
  selected: transitStyles.selected,
  selectedText: transitStyles.selectedText,
  secondary: { backgroundColor: Colors.paper, borderWidth: 1, borderColor: Colors.border },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.actionTint,
  },
  pillDark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.actionTint,
  },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', flexWrap: 'wrap' },
  divider: { height: 1, backgroundColor: Colors.border },
  editorMap: { height: 310, overflow: 'hidden', borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  link: { fontSize: 14, fontWeight: '700', color: Colors.brandGreen },
});
