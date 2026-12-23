import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { passengerStyles as s } from '../../components/PassengerUI';
import SegmentedControl from '../../components/SegmentedControl';
import { Colors } from '../../constants/theme';
import { useAuth } from '../../contexts/AuthContext';
import { useAppTheme, type ThemeMode } from '../../contexts/ThemeContext';

export default function MoreScreen({ navigation }: any) {
  const [signOutFailed, setSignOutFailed] = useState(false);
  const { user, signOut } = useAuth();
  const { mode, setMode, colors } = useAppTheme();
  const { t } = useTranslation();
  const groups = [
    { title: 'trip', items: [
      { name: 'passenger.nav.directory', screen: 'PassengerDirectory', icon: 'git-branch-outline', badgeBg: '#164BB6' },
      { name: 'passenger.nav.weather', screen: 'PassengerWeather', icon: 'partly-sunny-outline', badgeBg: '#0A84FF' },
      { name: 'passenger.nav.assistant', screen: 'PassengerAssistant', icon: 'chatbubble-ellipses-outline', badgeBg: '#5856D6' },
    ] },
    { title: 'help', items: [
      { name: 'passenger.more.contacts', screen: 'Safety', icon: 'people-outline', badgeBg: '#067652' },
      { name: 'passenger.nav.about', screen: 'PassengerAbout', icon: 'information-circle-outline', badgeBg: '#636366' },
    ] },
  ] as const;

  const cardSurface = { backgroundColor: colors.paper, borderColor: colors.border };

  return (
    <ScrollView style={[s.screen, { backgroundColor: colors.canvas }]} contentContainerStyle={[s.content, { maxWidth: 680 }]} keyboardShouldPersistTaps="always">
      <View style={s.heroBanner}>
        <Text accessibilityRole="header" style={[s.heroTitle, { color: colors.ink }]}>{t('passenger.nav.more')}</Text>
        <Text style={[s.heroSubtitle, { color: colors.subtleGray }]}>{t('passenger.home.guideOnly')}</Text>
      </View>

      {groups.map(group => <View key={group.title} style={styles.group}>
        <Text accessibilityRole="header" style={[styles.groupHeading, { color: colors.subtleGray }]}>{t('passenger.more.' + group.title)}</Text>
        <View style={[s.section, styles.list, cardSurface]}>
          {group.items.map((item, index) => <React.Fragment key={item.screen}>
            {index > 0 && <View style={[styles.insetRule, { backgroundColor: colors.border }]} />}
            <TouchableOpacity accessibilityRole="button"
              onPress={() => item.screen === 'Safety' ? navigation.navigate('Safety', { section: 'contacts' }) : navigation.navigate(item.screen)}
              style={styles.row}>
              <View style={[styles.iconBox, { backgroundColor: item.badgeBg }]}>
                <Ionicons aria-hidden name={item.icon} size={17} color={Colors.white} />
              </View>
              <Text style={[styles.rowLabel, { color: colors.ink }]}>{t(item.name)}</Text>
              <Ionicons aria-hidden name="chevron-forward" size={17} color={colors.borderStrong} />
            </TouchableOpacity>
          </React.Fragment>)}
          {group.title === 'help' && (
            <>
              <View style={[styles.insetRule, { backgroundColor: colors.border }]} />
              <View style={styles.appearanceRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.borderStrong === '#48484A' ? '#48484A' : '#1C1C1E' }]}>
                  <Ionicons aria-hidden name="contrast-outline" size={17} color={Colors.white} />
                </View>
                <Text style={[styles.rowLabel, { color: colors.ink }]}>{t('passenger.more.appearance')}</Text>
                <View style={styles.appearanceSeg}>
                  <SegmentedControl<ThemeMode>
                    size="sm"
                    options={[
                      { value: 'system', label: t('passenger.more.themeSystem') },
                      { value: 'light', label: t('passenger.more.themeLight') },
                      { value: 'dark', label: t('passenger.more.themeDark') },
                    ]}
                    value={mode}
                    onChange={setMode}
                  />
                </View>
              </View>
            </>
          )}
        </View>
      </View>)}

      <View style={styles.group}>
        <Text accessibilityRole="header" style={[styles.groupHeading, { color: colors.subtleGray }]}>{t('passenger.more.account')}</Text>
        {!user ? (
          <View style={[s.section, cardSurface]}>
            <Text style={[s.sectionTitle, { color: colors.ink }]}>{t('passenger.more.guestTitle')}</Text>
            <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.more.guestSubtitle')}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('Login')} style={[s.button, { backgroundColor: colors.actionButton }]}>
              <Ionicons aria-hidden name="log-in-outline" size={18} color={Colors.white} />
              <Text style={s.buttonText}>{t('passenger.more.signInSwitch')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={[s.section, styles.list, cardSurface]}>
            <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('PassengerProfile')} style={styles.row}>
              <View style={[styles.iconBox, { backgroundColor: Colors.action }]}>
                <Ionicons aria-hidden name="person-outline" size={17} color={Colors.white} />
              </View>
              <Text style={[styles.rowLabel, { color: colors.ink }]}>{t('passenger.nav.profile')}</Text>
              <Ionicons aria-hidden name="chevron-forward" size={17} color={colors.borderStrong} />
            </TouchableOpacity>
            <View style={[styles.insetRule, { backgroundColor: colors.border }]} />
            <TouchableOpacity accessibilityRole="button" onPress={() => { setSignOutFailed(false); void signOut().catch(() => setSignOutFailed(true)); }} style={styles.row}>
              <View style={[styles.iconBox, { backgroundColor: Colors.tertiaryGray }]}>
                <Ionicons aria-hidden name="log-out-outline" size={17} color={Colors.white} />
              </View>
              <Text style={[styles.rowLabel, { color: colors.ink }]}>{t('passenger.more.signOut')}</Text>
            </TouchableOpacity>
          </View>
        )}
        {signOutFailed && <Text accessibilityRole="alert" style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.more.signOutError')}</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  group: { gap: 7 },
  groupHeading: { fontSize: 12, fontWeight: '500', letterSpacing: 0.4, textTransform: 'uppercase', color: Colors.subtleGray, paddingHorizontal: 14 },
  list: { paddingVertical: 0, paddingHorizontal: 0, gap: 0, overflow: 'hidden' },
  appearanceRow: { flexDirection: 'row', alignItems: 'center', minHeight: 54, gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  appearanceSeg: { width: 178, flexShrink: 0 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 14, paddingHorizontal: 16, paddingVertical: 10 },
  rowLabel: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '400', color: Colors.ink, letterSpacing: -0.15 },
  iconBox: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  insetRule: { height: StyleSheet.hairlineWidth, backgroundColor: Colors.border, marginLeft: 60 },
});
