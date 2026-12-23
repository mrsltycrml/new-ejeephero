import { useTranslation } from 'react-i18next';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Linking, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';
import { searchLocalPassengerPlaces, searchPassengerPlaces, type PassengerPlaceSearchScope } from '../services/placeSearchService';
import type { PassengerPlace } from '../services/passengerPlaces';

type Props = {
  scope: PassengerPlaceSearchScope;
  online: boolean;
  selectedName: string;
  onSelect: (place: PassengerPlace) => void;
  floating?: boolean;
  liveCount?: number;
  onFocusChange?: (focused: boolean) => void;
};

export default function PassengerDestinationSearch({ scope, online, selectedName, onSelect, floating = false, liveCount = 0, onFocusChange }: Props) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const query = draft?.trim() ?? '';
  const local = useMemo(() => searchLocalPassengerPlaces(query, scope), [query, scope]);
  const [reply, setReply] = useState<{ scope: Props['scope']; query: string; places: PassengerPlace[]; error: boolean } | null>(null);
  useEffect(() => {
    if (!online || query.length < 3) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const places = await searchPassengerPlaces(query, scope, request.signal);
        if (!request.signal.aborted) setReply({ scope, query, places, error: false });
      } catch {
        if (!request.signal.aborted) setReply({ scope, query, places: [], error: true });
      }
    }, 350);
    return () => { clearTimeout(timer); request.abort(); };
  }, [online, query, scope]);

  const current = online && reply?.scope === scope && reply.query === query ? reply : null;
  const results = current && !current.error ? current.places : local;
  const close = () => { setDraft(null); setReply(null); input.current?.blur(); Keyboard.dismiss(); onFocusChange?.(false); };
  const choose = (place: PassengerPlace) => { close(); onSelect(place); };
  const status = !query ? t('passenger.search.hint')
    : current?.error ? t('passenger.search.addressUnavailable')
    : !results.length && online && query.length >= 3 && !current ? t('passenger.search.searching')
    : !results.length ? (online ? t('passenger.search.noMatches') : t('passenger.search.offlineEmpty')) : '';

  return (
    <View style={floating ? styles.floatingWrap : [styles.panel, { backgroundColor: colors.paper, borderBottomColor: colors.border }]}>
      {!floating && (
        <>
          <View style={styles.eyebrowRow}>
            <View style={[styles.routePill, { backgroundColor: colors.actionTint }]}>
              <View style={[styles.routeDot, { backgroundColor: colors.action }]} />
              <Text style={[styles.routePillText, { color: colors.action }]}>{t('passenger.home.routeBadge')}</Text>
            </View>
            <Text style={[styles.guideTag, { color: colors.tertiaryGray }]}>{t('passenger.home.guideOnly')}</Text>
          </View>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{t('passenger.search.heading')}</Text>
        </>
      )}
      <View style={floating ? [styles.floatingField, { backgroundColor: colors.segmentedTrack }] : [styles.field, { backgroundColor: colors.segmentedTrack }]}>
        <View pointerEvents="none" style={floating ? styles.floatingIconBox : styles.searchIcon}>
          <Ionicons name="search" size={floating ? 18 : 20} color={colors.action} />
        </View>
        <TextInput
          ref={input}
          accessibilityLabel={t('passenger.search.destination')}
          style={[floating ? styles.floatingInput : styles.input, { color: colors.ink }]}
          value={draft ?? selectedName}
          placeholder={floating ? t('passenger.search.heading') : t('passenger.search.placeholder')}
          placeholderTextColor={colors.subtleGray}
          selectTextOnFocus
          returnKeyType="search"
          enterKeyHint="search"
          onFocus={() => { setDraft(previous => previous ?? selectedName); onFocusChange?.(true); }}
          onChangeText={setDraft}
          onSubmitEditing={() => {
            const match = results.find(place => place.name.toLocaleLowerCase() === query.toLocaleLowerCase());
            if (match || results.length === 1) choose(match ?? results[0]);
            else Keyboard.dismiss();
          }}
        />
        {floating && draft === null && (
          <View style={[styles.floatingStatusPill, { backgroundColor: liveCount > 0 ? colors.paleGreen : colors.paper }]}>
            <View style={[styles.floatingStatusDot, { backgroundColor: liveCount > 0 ? colors.brandGreen : colors.tertiaryGray }]} />
            <Text style={[styles.floatingStatusText, { color: liveCount > 0 ? colors.brandGreen : colors.subtleGray }]}>
              {liveCount > 0
                ? t('passenger.home.liveUnitsBadge', { count: liveCount })
                : t('passenger.home.scheduleBadge')}
            </Text>
          </View>
        )}
        {draft !== null && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('passenger.search.close')} style={styles.close} onPress={close}>
            <Ionicons name="close" size={20} color={colors.ink} />
          </TouchableOpacity>
        )}
      </View>
      {draft !== null && (
        <View
          style={[styles.list, { backgroundColor: colors.paper, borderColor: colors.border }, floating && styles.floatingList]}
          {...(Platform.OS === 'web'
            ? ({ onMouseDown: (e: { preventDefault?: () => void }) => e?.preventDefault?.() } as Record<string, unknown>)
            : {})}
        >
          {!!status && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.subtleGray }]}>{status}</Text>}
          {results.map((place, index) => {
            const isStop = place.id.startsWith('stop:');
            return (
              <TouchableOpacity
                key={place.id}
                accessibilityRole="button"
                accessibilityLabel={place.name + ', ' + place.address}
                style={[styles.row, { borderColor: colors.border }, index === 0 && styles.firstRow]}
                onPress={() => choose(place)}
              >
                <View style={[styles.rowIconBox, { backgroundColor: isStop ? colors.paleGreen : colors.actionTint }]}>
                  <Ionicons
                    name={isStop ? 'bus-outline' : 'location-outline'}
                    size={18}
                    color={isStop ? colors.brandGreen : colors.action}
                  />
                </View>
                <View style={styles.label}>
                  <Text style={[styles.name, { color: colors.ink }]}>{place.name}</Text>
                  {!!place.address && <Text style={[styles.address, { color: colors.subtleGray }]}>{place.address}</Text>}
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.borderStrong} />
              </TouchableOpacity>
            );
          })}
          {results.some(p => !p.id.startsWith('stop:') && !p.id.startsWith('landmark:')) && (
            <Text
              accessibilityRole="link"
              style={[styles.note, { color: colors.subtleGray }]}
              onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}
            >
              {t('passenger.search.attribution')}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 10, backgroundColor: Colors.paper, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  routePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: Colors.actionTint,
  },
  routeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.action },
  routePillText: { fontSize: 11, fontWeight: '600', letterSpacing: 0.1, color: Colors.action },
  guideTag: { fontSize: 11, fontWeight: '500', color: Colors.tertiaryGray },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.7, color: Colors.ink },
  field: { minHeight: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.segmentedTrack },
  searchIcon: { position: 'absolute', left: 12 },
  input: { minWidth: 0, minHeight: 44, flex: 1, fontSize: 16, fontWeight: '400', color: Colors.ink, paddingVertical: 10, paddingLeft: 38, paddingRight: 12 },
  floatingWrap: { gap: 8 },
  floatingField: {
    minHeight: 44,
    borderRadius: 13,
    paddingLeft: 12,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.segmentedTrack,
  },
  floatingIconBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingInput: {
    minWidth: 0,
    minHeight: 44,
    flex: 1,
    fontSize: 16,
    fontWeight: '400',
    color: Colors.ink,
    paddingVertical: 9,
  },
  floatingStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: Colors.paper,
  },
  floatingStatusPillLive: {
    backgroundColor: Colors.paleGreen,
  },
  floatingStatusDot: { width: 6, height: 6, borderRadius: 3 },
  floatingStatusText: { fontSize: 11, fontWeight: '600', color: Colors.subtleGray, fontVariant: ['tabular-nums'] },
  floatingStatusTextLive: { color: Colors.brandGreen },
  floatingList: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  close: { width: 38, minHeight: 38, alignItems: 'center', justifyContent: 'center' },
  list: { backgroundColor: Colors.paper, paddingHorizontal: 12, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.border },
  note: { fontSize: 13, lineHeight: 19, color: Colors.subtleGray, paddingVertical: 10 },
  row: {
    minHeight: 52,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  firstRow: { borderTopWidth: 0 },
  rowIconBox: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  rowIconStop: { backgroundColor: Colors.paleGreen },
  rowIconPlace: { backgroundColor: Colors.actionTint },
  label: { flex: 1, gap: 1 },
  name: { color: Colors.ink, fontWeight: '600', fontSize: 15, letterSpacing: -0.1 },
  address: { color: Colors.subtleGray, fontSize: 13, lineHeight: 18 },
});
