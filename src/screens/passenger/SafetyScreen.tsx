import React, { useCallback, useRef, useState } from 'react';
import { Linking, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { passengerStyles as s } from '../../components/PassengerUI';
import { BottomSheetModal, FormScrollView, triggerHaptic } from '../../components/AppUI';
import EmergencyHotlines from '../../components/EmergencyHotlines';
import SOSButton from '../../components/SOSButton';
import FleetIncidentReporter from '../../components/FleetIncidentReporter';
import { useAuth } from '../../contexts/AuthContext';
import { usePassengerJourney } from '../../contexts/PassengerJourneyContext';
import { readEmergencyContacts, saveEmergencyContact, removeEmergencyContact, type EmergencyContact } from '../../services/emergencyService';
import { Colors } from '../../constants/theme';
import { useAppTheme } from '../../contexts/ThemeContext';

function TrustedContacts({ userId }: { userId?: string }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [synced, setSynced] = useState(false);
  const [draft, setDraft] = useState<EmergencyContact | null>(null);
  const [toRemove, setToRemove] = useState<EmergencyContact | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    try {
      const result = await readEmergencyContacts(userId);
      if (request === generation.current) { setContacts(result.contacts); setSynced(result.synced); }
    } catch {
      if (request === generation.current) setSynced(false);
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [userId]);
  useFocusEffect(useCallback(() => {
    void load();
    return () => { generation.current++; };
  }, [load]));

  const save = async () => {
    if (!userId || !draft || busy) return;
    setBusy(true);
    setFeedback('');
    try {
      const saved = await saveEmergencyContact(userId, draft);
      setContacts(items => [...items.filter(c => c.phone_number !== saved.phone_number), saved]);
      setDraft(null);
      setFeedback(saved.localOnly ? 'savedLocal' : 'saved');
      triggerHaptic('success');
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      setFeedback(reason === 'invalid' || reason === 'limit' ? reason : 'saveError');
      triggerHaptic('error');
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!userId || !toRemove || busy) return;
    setBusy(true);
    setFeedback('');
    try {
      await removeEmergencyContact(userId, toRemove);
      setContacts(items => items.filter(item => item.phone_number !== toRemove.phone_number));
      if (draft?.phone_number === toRemove.phone_number) setDraft(null);
      triggerHaptic('medium');
    } catch { setFeedback('removeError'); } finally { setBusy(false); setToRemove(null); }
  };
  return <View style={[s.section, { backgroundColor: colors.paper, borderColor: colors.border }]}>
    <View style={styles.sectionHeader}>
      <Text accessibilityRole="header" style={[s.sectionTitle, styles.grow, { color: colors.ink }]}>{t('passenger.safety.contacts')}</Text>
      {userId && synced && !loading && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.safety.count', { count: contacts.length })}</Text>}
      {!draft && userId && contacts.length < 5 && (
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={() => {
            setEditing(false); setFeedback('');
            setDraft({ user_id: userId, contact_name: '', phone_number: '', preset_message: t('sos.emergencyText') });
          }}
          style={[styles.headerAddPill, { backgroundColor: colors.actionTint }]}
        >
          <Ionicons aria-hidden name="add" size={15} color={colors.action} />
          <Text style={[styles.headerAddText, { color: colors.action }]}>{t('passenger.safety.add')}</Text>
        </TouchableOpacity>
      )}
    </View>
    {!userId ? <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.safety.signIn')}</Text>
      : loading ? <Text accessibilityLiveRegion="polite" style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.safety.checking')}</Text>
      : !synced ? <View style={styles.offline}>
        <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.safety.offline')}</Text>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={load} style={styles.retry}><Text style={[s.link, { color: colors.action }]}>{t('passenger.safety.retry')}</Text></TouchableOpacity>
      </View> : !contacts.length && !draft && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.safety.empty')}</Text>}
    {contacts.map(c => <View key={c.phone_number} style={[styles.contactRow, { borderColor: colors.border }]}>
      <View style={styles.grow}>
        <Text style={[s.label, { color: colors.ink }]}>{c.contact_name}</Text>
        <Text style={[s.muted, { color: colors.subtleGray }]}>{c.phone_number}</Text>
        {c.localOnly && <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.safety.local')}</Text>}
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.safety.edit', { name: c.contact_name })}
        disabled={busy} onPress={() => { setDraft(c); setEditing(true); setFeedback(''); }} style={styles.iconBtn}>
        <Ionicons aria-hidden name="pencil-outline" size={20} color={colors.action} />
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.safety.removeName', { name: c.contact_name })}
        disabled={busy} onPress={() => setToRemove(c)} style={styles.iconBtn}>
        <Ionicons aria-hidden name="trash-outline" size={20} color={colors.subtleGray} />
      </TouchableOpacity>
    </View>)}
    {!!feedback && <Text accessibilityLiveRegion="polite" style={s.body}>{t('passenger.safety.' + feedback)}</Text>}
    {draft ? <View style={styles.formBox}>
      <Text style={s.label}>{t('passenger.safety.name')}</Text>
      <TextInput accessibilityLabel={t('passenger.safety.name')} style={s.input} editable={!busy} value={draft.contact_name}
        onChangeText={contact_name => setDraft({ ...draft, contact_name })} maxLength={80} />
      <Text style={s.label}>{t('passenger.safety.phone')}</Text>
      <TextInput accessibilityLabel={t('passenger.safety.phone')} style={s.input} editable={!busy && !editing} value={draft.phone_number}
        onChangeText={phone_number => setDraft({ ...draft, phone_number })} keyboardType="phone-pad" maxLength={20} placeholder="09XXXXXXXXX" />
      <Text style={s.label}>{t('passenger.safety.message')}</Text>
      <TextInput accessibilityLabel={t('passenger.safety.message')} style={[s.input, { minHeight: 76 }]} editable={!busy} value={draft.preset_message}
        onChangeText={preset_message => setDraft({ ...draft, preset_message })} maxLength={300} multiline />
      <View style={s.row}>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={save} style={s.button}>
          <Text style={s.buttonText}>{t('passenger.safety.save')}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => { setDraft(null); setFeedback(''); }} style={[s.button, s.secondary]}>
          <Text style={s.label}>{t('passenger.safety.cancel')}</Text>
        </TouchableOpacity>
      </View>
    </View> : null}
    {toRemove && <BottomSheetModal visible onClose={() => { if (!busy) setToRemove(null); }}>
      <Text accessibilityRole="header" style={s.sectionTitle}>{t('passenger.safety.removeTitle')}</Text>
      <Text style={s.body}>{t('passenger.safety.removeHint', { name: toRemove.contact_name })}</Text>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={remove} style={s.button}>
        <Text style={s.buttonText}>{t('passenger.safety.remove')}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => setToRemove(null)} style={[s.button, s.secondary]}>
        <Text style={s.label}>{t('passenger.safety.keep')}</Text>
      </TouchableOpacity>
    </BottomSheetModal>}
  </View>;
}

export default function SafetyScreen({ route, navigation }: { route?: { params?: { section?: string } }; navigation?: any }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const { unit } = usePassengerJourney();
  const contactsFirst = route?.params?.section === 'contacts';
  const scroll = useRef<React.ElementRef<typeof FormScrollView>>(null);
  useFocusEffect(useCallback(() => {
    if (contactsFirst) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [contactsFirst]));
  const shareRideViaSms = () => {
    const label = unit ? [unit.body_number, unit.plate_number].filter(Boolean).join(' · ') : t('passenger.safety.noUnit');
    const body = t('passenger.home.shareRideBody', { unit: label, route: 'Route 1' });
    void Linking.openURL(`sms:?body=${encodeURIComponent(body)}`);
  };
  const contacts = <TrustedContacts key={`contacts:${user?.id || 'signed-out'}`} userId={user?.id} />;
  return (
    <FormScrollView ref={scroll} style={[s.screen, { backgroundColor: colors.canvas }]} contentContainerStyle={[s.content, { maxWidth: 680 }]} keyboardShouldPersistTaps="always">
      {contactsFirst && contacts}
      <View style={s.heroBanner}>
        <Text accessibilityRole="header" style={[s.heroTitle, { color: colors.ink }]}>{t('passenger.safety.emergency')}</Text>
        <Text style={[s.heroSubtitle, { color: colors.subtleGray }]}>{t('passenger.safety.sosHint')}</Text>
      </View>
      <View style={[s.section, styles.sosCard, { backgroundColor: colors.paper, borderColor: colors.border }]}>
        <View style={[styles.unitRow, { backgroundColor: unit ? colors.paleGreen : colors.sand }]}>
          <Ionicons aria-hidden name="shield-checkmark" size={15} color={unit ? colors.brandGreen : colors.subtleGray} />
          <Text style={[styles.unitBadgeText, { color: unit ? colors.brandGreen : colors.subtleGray }]}>
            {unit
              ? [t('passenger.safety.linked', { unit: unit.body_number }), unit.plate_number && t('passenger.safety.plate', { plate: unit.plate_number })].filter(Boolean).join(' · ')
              : t('passenger.safety.noUnit')}
          </Text>
        </View>
        <SOSButton activeVehicleId={unit?.vehicle_id} activeVehicleBody={unit?.body_number} activeVehiclePlate={unit?.plate_number || undefined} />
        <TouchableOpacity accessibilityRole="button" onPress={shareRideViaSms} style={[styles.smsLinkRow, { borderTopColor: colors.border, borderBottomColor: colors.border }]}>
          <Ionicons aria-hidden name="chatbox-ellipses-outline" size={17} color={colors.action} />
          <Text style={[styles.smsLinkText, { color: colors.ink }]}>{t('passenger.safety.shareTripTitle')}</Text>
          <Ionicons aria-hidden name="chevron-forward" size={16} color={colors.borderStrong} />
        </TouchableOpacity>
        <Text style={[styles.disclaimer, { color: colors.subtleGray }]}>{t('passenger.safety.sosDisclaimer')}</Text>
      </View>
      {!user && (
        <View style={[s.section, { backgroundColor: colors.paper, borderColor: colors.border }]}>
          <View style={styles.guestHeader}>
            <View style={[styles.guestIconCircle, { backgroundColor: colors.actionTint }]}>
              <Ionicons aria-hidden name="person-outline" size={18} color={colors.action} />
            </View>
            <Text style={[s.sectionTitle, styles.grow, { color: colors.ink }]}>{t('passenger.safety.guestPromptTitle')}</Text>
          </View>
          <Text style={[s.muted, { color: colors.subtleGray }]}>{t('passenger.safety.guestPromptBody')}</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => navigation?.navigate?.('Login')} style={[s.button, { backgroundColor: colors.actionButton }]}>
            <Ionicons aria-hidden name="log-in-outline" size={18} color={Colors.white} />
            <Text style={s.buttonText}>{t('passenger.safety.signInCta')}</Text>
          </TouchableOpacity>
        </View>
      )}
      {user && (
        <FleetIncidentReporter
          key={`incidents:${user.id}`}
          vehicleId={unit?.vehicle_id}
          cardStyle={{ backgroundColor: colors.paper, borderColor: colors.border }}
          textColor={colors.ink}
          mutedColor={colors.subtleGray}
          actionStyle={{ backgroundColor: colors.sand, borderColor: colors.border }}
        />
      )}
      {!contactsFirst && contacts}
      <View style={[s.section, { backgroundColor: colors.paper, borderColor: colors.border }]}><EmergencyHotlines /></View>
    </FormScrollView>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.border },
  iconBtn: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
  offline: { gap: 4 },
  formBox: { gap: 8 },
  sosCard: { gap: 12, padding: 18, borderRadius: 20 },
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: Colors.sand,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  unitRowLinked: { backgroundColor: Colors.paleGreen },
  unitBadgeText: { fontSize: 12.5, fontWeight: '600', color: Colors.subtleGray },
  unitBadgeLinked: { color: Colors.brandGreen },
  headerAddPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 999,
  },
  headerAddText: { fontSize: 12.5, fontWeight: '600', letterSpacing: -0.1 },
  smsLinkRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  smsLinkText: { flex: 1, fontSize: 14.5, fontWeight: '500', letterSpacing: -0.1 },
  disclaimer: { fontSize: 12, lineHeight: 17, color: Colors.subtleGray },
  guestHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  guestIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.actionTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
