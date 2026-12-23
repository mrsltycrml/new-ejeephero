import React, { useState } from 'react';
import {
  ActivityIndicator, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View,
  useWindowDimensions, type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormScrollView } from '../../components/AppUI';
import ESakayLogo from '../../components/ESakayLogo';
import LanguageSwitch from '../../components/LanguageSwitch';
import { useTranslation } from 'react-i18next';
import { Colors } from '../../constants/theme';
import { useAppTheme } from '../../contexts/ThemeContext';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

type AuthPageProps = {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  children: React.ReactNode;
};

export function AuthPage({ title, subtitle, onBack, backLabel, children }: AuthPageProps) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 800 && width / Math.max(fontScale, 1) >= 660;
  const phoneWeb = Platform.OS === 'web' && !wide;
  const insets = useSafeAreaInsets();

  return (
    <FormScrollView
      containerStyle={[styles.screen, { backgroundColor: colors.canvas }]}
      keyboardVerticalOffset={0}
      contentContainerStyle={[
        styles.canvas, wide && styles.wideCanvas,
        { paddingTop: insets.top + (wide ? 32 : 0), paddingBottom: phoneWeb ? 0 : insets.bottom + (wide ? 32 : 16),
          paddingLeft: insets.left + (wide ? 32 : 0), paddingRight: insets.right + (wide ? 32 : 0) },
      ]}
    >
      <View style={[styles.page, { backgroundColor: colors.paper }, wide && [styles.widePage, { borderColor: colors.border, backgroundColor: colors.paper }], phoneWeb && styles.phonePage]}>
        <View style={[styles.masthead, { backgroundColor: colors.surfaceSoft, borderBottomColor: colors.border }, wide && [styles.wideMasthead, { borderRightColor: colors.border }]]}>
          <View style={styles.mastheadTop}>
            <ESakayLogo color={colors.ink} />
            <LanguageSwitch tone="light" />
          </View>
          {onBack && (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={backLabel || t('passenger.authLogin.back')}
              onPress={onBack} style={styles.back}>
              <Ionicons aria-hidden name="chevron-back" size={18} color={colors.action} />
              <Text style={[styles.backLabel, { color: colors.action }]}>{backLabel || t('passenger.authLogin.back')}</Text>
            </TouchableOpacity>
          )}
          <View style={[styles.heading, wide && styles.wideHeading]}>
            <View style={[styles.marker, { backgroundColor: colors.action }]} />
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }, wide && styles.wideTitle]}>{title}</Text>
            {subtitle && <Text style={[styles.subtitle, { color: colors.subtleGray }]}>{subtitle}</Text>}
          </View>
          {wide && (
            <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.diagram}>
              <View style={[styles.secondaryTrack, { backgroundColor: colors.brandGreen }]} />
              <View style={[styles.lowerTrack, { backgroundColor: colors.action }]} />
              <View style={[styles.turnUp, { borderColor: colors.action }]} />
              <View style={[styles.upperTrack, { borderColor: colors.action }]} />
              <View style={[styles.stop, styles.firstStop, { borderColor: colors.action, backgroundColor: colors.paper }]} />
              <View style={[styles.stop, styles.lastStop, { borderColor: colors.action, backgroundColor: colors.paper }]} />
            </View>
          )}
        </View>
        <View style={[styles.panel, { backgroundColor: colors.paper }, wide && styles.widePanel, phoneWeb && styles.phonePanel,
          phoneWeb && { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
          {children}
        </View>
      </View>
    </FormScrollView>
  );
}

type FieldProps = TextInputProps & { label: string; passwordToggle?: boolean };

export function AuthField({ label, passwordToggle, secureTextEntry, style, onFocus, onBlur, ...input }: FieldProps) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={[authStyles.label, { color: colors.ink }]}>{label}</Text>
      <View style={[styles.inputRow, { backgroundColor: colors.sand, borderColor: colors.border }, focused && { borderWidth: 1.5, borderColor: colors.action, backgroundColor: colors.paper }]}>
        <TextInput {...input} accessibilityLabel={label} placeholderTextColor={colors.subtleGray}
          secureTextEntry={passwordToggle ? !visible : secureTextEntry}
          style={[styles.input, { color: colors.ink }, style]}
          onFocus={event => { setFocused(true); onFocus?.(event); }}
          onBlur={event => { setFocused(false); onBlur?.(event); }} />
        {passwordToggle && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t(visible ? 'passenger.authLogin.hidePassword' : 'passenger.authLogin.showPassword')}
            onPress={() => setVisible(!visible)} style={styles.eye}>
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.subtleGray} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

export function AuthAction({ label, onPress, loading, icon = 'arrow-forward' }: {
  label: string; onPress: () => void; loading?: boolean; icon?: IconName;
}) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label}
      aria-busy={!!loading} disabled={loading}
      onPress={onPress} style={[styles.action, { backgroundColor: colors.actionButton }, loading && styles.busy]}>
      <Text style={styles.actionText}>{label}</Text>
      {loading ? <ActivityIndicator size="small" color={Colors.onDark} />
        : <Ionicons aria-hidden name={icon} size={20} color={Colors.onDark} />}
    </TouchableOpacity>
  );
}

export function AuthLink({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity accessibilityRole="button" disabled={disabled}
      onPress={onPress} style={styles.link}>
      <Text style={[styles.linkText, { color: colors.action }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function AuthNotice({ message, error = false }: { message: string; error?: boolean }) {
  const { colors } = useAppTheme();
  if (!message) return null;
  return (
    <View accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: error ? colors.dangerBg : colors.successBg }]}>
      <Ionicons aria-hidden name={error ? 'alert-circle-outline' : 'checkmark-circle-outline'}
        size={20} color={error ? colors.primaryRed : colors.success} />
      <Text style={[styles.noticeText, { color: colors.ink }]}>{message}</Text>
    </View>
  );
}

export const authStyles = StyleSheet.create({
  form: { gap: 16 },
  label: { color: Colors.ink, fontSize: 13.5, fontWeight: '600', letterSpacing: -0.1 },
  body: { color: Colors.subtleGray, fontSize: 15, lineHeight: 22 },
  links: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 16 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: Colors.border, paddingTop: 12, marginTop: 22 },
  code: { letterSpacing: 4, fontSize: 20, fontVariant: ['tabular-nums'] },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.canvas },
  canvas: { flexGrow: 1, alignItems: 'center' },
  wideCanvas: { justifyContent: 'center' },
  page: { width: '100%', maxWidth: 540, backgroundColor: Colors.paper },
  phonePage: { flexGrow: 1 },
  widePage: {
    flexDirection: 'row',
    maxWidth: 920,
    minHeight: 500,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.paper,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  masthead: {
    backgroundColor: Colors.surfaceSoft,
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 20,
    gap: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  wideMasthead: {
    flex: 4,
    minWidth: 0,
    paddingHorizontal: 34,
    paddingVertical: 34,
    justifyContent: 'space-between',
    borderBottomWidth: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: Colors.border,
  },
  mastheadTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  back: { minHeight: 38, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -4 },
  backLabel: { fontSize: 15, fontWeight: '500', color: Colors.action, letterSpacing: -0.1 },
  heading: { alignItems: 'flex-start', gap: 8 },
  wideHeading: { paddingVertical: 20, gap: 10 },
  marker: { width: 28, height: 3.5, borderRadius: 2, backgroundColor: Colors.action, marginBottom: 2 },
  title: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.7, color: Colors.ink },
  wideTitle: { fontSize: 38, lineHeight: 43, letterSpacing: -0.9 },
  subtitle: { color: Colors.subtleGray, fontSize: 15.5, lineHeight: 22, maxWidth: 300 },
  diagram: { height: 84, marginHorizontal: -34, overflow: 'hidden' },
  secondaryTrack: { position: 'absolute', bottom: 8, left: 0, right: 0, height: 3, backgroundColor: Colors.brandGreen, opacity: 0.35 },
  lowerTrack: { position: 'absolute', left: 0, width: '45%', bottom: 24, height: 3.5, backgroundColor: Colors.action, opacity: 0.85 },
  turnUp: {
    position: 'absolute',
    left: '44%',
    bottom: 24,
    height: 34,
    width: 40,
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: 22,
    borderColor: Colors.action,
    opacity: 0.85,
  },
  upperTrack: {
    position: 'absolute',
    left: '44%',
    marginLeft: 36,
    right: 0,
    top: 9,
    height: 23,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 16,
    borderColor: Colors.action,
    opacity: 0.85,
  },
  stop: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 3,
    borderColor: Colors.action,
    backgroundColor: Colors.paper,
  },
  firstStop: { left: '23%', bottom: 19 },
  lastStop: { right: '17%', top: 4 },
  panel: { paddingHorizontal: 24, paddingVertical: 26, minWidth: 0, backgroundColor: Colors.paper },
  phonePanel: { flexGrow: 1, justifyContent: 'space-between' },
  widePanel: { flex: 5, paddingHorizontal: 40, paddingVertical: 38, justifyContent: 'center' },
  field: { gap: 6 },
  inputRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.sand,
  },
  focused: {
    borderWidth: 1.5,
    borderColor: Colors.action,
    backgroundColor: Colors.paper,
  },
  input: { flex: 1, minWidth: 0, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: Colors.ink },
  eye: { width: 46, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  action: {
    minHeight: 50,
    paddingVertical: 13,
    paddingHorizontal: 18,
    gap: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: Colors.action,
  },
  actionText: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: Colors.white, letterSpacing: -0.1 },
  busy: { opacity: 0.72 },
  link: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  linkText: { color: Colors.action, fontSize: 15, fontWeight: '500' },
  notice: { padding: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  error: { backgroundColor: Colors.dangerBg },
  info: { backgroundColor: Colors.successBg },
  noticeText: { flex: 1, color: Colors.ink, fontSize: 14, lineHeight: 20 },
});
