import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Colors } from '../constants/theme';
import { useAppTheme } from '../contexts/ThemeContext';
import {
  ESAKAY_OPERATIONS,
  formatRelativeAge,
  speedGaugeRatio,
  speedPinColor,
  speedSeverity,
} from '../services/life360Telemetry';

type Props = {
  unitLabel: string;
  plateNumber?: string | null;
  routeLabel?: string | null;
  speedKph: number | null;
  peakSpeedKph?: number | null;
  isSpeeding?: boolean;
  occupancyText?: string | null;
  occupancyTone?: 'good' | 'warn' | 'full' | 'none';
  gpsLabel: string;
  gpsQuality: 'live' | 'weak' | 'unavailable';
  accuracyMeters?: number | null;
  recordedAtMs?: number | null;
  now: number;
  nearPlace?: { name: string; meters: number } | null;
  following?: boolean;
  linked?: boolean;
  trailCount?: number;
  onLocate?: () => void;
  onToggleFollow?: () => void;
  onShareSms?: () => void;
  onClose?: () => void;
};

/** Life360-inspired contextual vehicle speed and location telemetry card (Light & Dark aware). */
export default function Life360UnitCard({
  unitLabel,
  plateNumber,
  routeLabel,
  speedKph,
  peakSpeedKph,
  isSpeeding = false,
  occupancyText,
  occupancyTone = 'none',
  gpsLabel,
  gpsQuality,
  accuracyMeters,
  recordedAtMs,
  now,
  nearPlace,
  following = false,
  linked = false,
  trailCount = 0,
  onLocate,
  onToggleFollow,
  onShareSms,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const cap = ESAKAY_OPERATIONS.operatorSpeedCapKph;
  const isLive = gpsQuality === 'live';
  const liveSpeed = isLive && typeof speedKph === 'number' && Number.isFinite(speedKph) ? speedKph : null;
  const severity = isSpeeding ? 'over' : speedSeverity(liveSpeed, cap);
  const accent = isLive ? speedPinColor(severity) : colors.tertiaryGray;
  const pillBg =
    !isLive || severity === 'unknown' || severity === 'stopped'
      ? colors.sand
      : severity === 'over'
        ? colors.dangerBg
        : severity === 'caution'
          ? colors.warningBg
          : colors.paleGreen;
  const pillText =
    !isLive || severity === 'unknown' || severity === 'stopped'
      ? colors.subtleGray
      : severity === 'over'
        ? colors.primaryRed
        : severity === 'caution'
          ? colors.warning
          : colors.brandGreen;

  const age = formatRelativeAge(recordedAtMs, now);
  const ageText = age === 'now'
    ? t('passenger.life360.justNow')
    : age
      ? t('passenger.life360.ago', { age })
      : null;

  const statusVerb = !isLive
    ? t(gpsQuality === 'weak' ? 'passenger.life360.weakGps' : 'passenger.life360.noSignal')
    : severity === 'over'
      ? t('passenger.life360.overLimit')
      : severity === 'caution'
        ? t('passenger.life360.nearLimit')
        : severity === 'stopped'
          ? t('passenger.life360.stopped')
          : severity === 'normal'
            ? t('passenger.life360.driving')
            : t('passenger.life360.liveGps');

  const subtitleParts = [
    nearPlace ? t('passenger.life360.statusNear', { status: statusVerb, place: nearPlace.name }) : statusVerb,
    ageText,
  ].filter(Boolean);

  const shortCode = unitLabel.replace(/^(e-?jeep|unit|ej)\s*/i, '').slice(0, 5) || 'EJ';
  const fillPct = `${Math.round(speedGaugeRatio(liveSpeed, cap) * 100)}%` as `${number}%`;
  const capTickPct = `${Math.round((cap / (cap * 1.25)) * 100)}%` as `${number}%`;

  const seatValueColor =
    occupancyTone === 'full'
      ? colors.primaryRed
      : occupancyTone === 'warn'
        ? colors.warning
        : occupancyTone === 'good'
          ? colors.brandGreen
          : colors.subtleGray;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.paper,
          borderColor: severity === 'over' ? colors.primaryRed : following ? colors.action : colors.border,
          borderWidth: severity === 'over' || following ? 1.5 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.avatar, { backgroundColor: accent }]}>
          <Text style={styles.avatarCode} numberOfLines={1}>{shortCode}</Text>
          <View style={[styles.cornerBadge, { backgroundColor: isLive ? accent : colors.tertiaryGray, borderColor: colors.paper }]}>
            <Ionicons
              aria-hidden
              name={severity === 'stopped' ? 'pause' : isLive ? 'bus' : 'radio-outline'}
              size={9}
              color={Colors.white}
            />
          </View>
        </View>

        <View style={styles.identity}>
          <View style={styles.titleRow}>
            <Text style={[styles.unitName, { color: colors.ink }]} numberOfLines={1}>{unitLabel}</Text>
            {!!plateNumber && (
              <View style={[styles.platePill, { backgroundColor: colors.sand }]}>
                <Text style={[styles.plateText, { color: colors.subtleGray }]}>{plateNumber}</Text>
              </View>
            )}
            {linked && (
              <View style={[styles.linkedChip, { backgroundColor: colors.paleGreen }]}>
                <Text style={[styles.linkedText, { color: colors.brandGreen }]}>{t('passenger.life360.onboard')}</Text>
              </View>
            )}
          </View>
          <Text style={[styles.subtitle, { color: colors.subtleGray }]} numberOfLines={2}>
            {subtitleParts.join(' · ')}
          </Text>
          {!!routeLabel && (
            <Text style={[styles.routeMeta, { color: colors.tertiaryGray }]} numberOfLines={1}>{routeLabel}</Text>
          )}
        </View>

        <View style={[styles.speedBox, { backgroundColor: pillBg }]}>
          <Text style={[styles.speedBig, { color: pillText }]}>
            {liveSpeed == null ? '—' : `${Math.round(liveSpeed)}`}
          </Text>
          <Text style={[styles.speedUnit, { color: pillText }]}>km/h</Text>
        </View>

        {onClose && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.sand }]}
            hitSlop={{ top: 6, right: 6, bottom: 6, left: 6 }}
          >
            <Ionicons aria-hidden name="close" size={15} color={colors.subtleGray} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.gaugeWrap}>
        <View style={styles.gaugeLabels}>
          <View style={styles.gaugeLeft}>
            <View style={[styles.liveDot, { backgroundColor: accent }]} />
            <Text style={[styles.gaugeStatus, { color: severity === 'over' ? colors.primaryRed : colors.subtleGray }]}>
              {severity === 'over'
                ? t('passenger.life360.aboveCap', { cap })
                : severity === 'caution'
                  ? t('passenger.life360.nearCap', { cap })
                  : t('passenger.life360.speedLimit', { cap })}
            </Text>
          </View>
          {trailCount > 1 && (
            <Text style={[styles.trailHint, { color: colors.action }]}>
              {t('passenger.life360.trailActive')}
            </Text>
          )}
        </View>
        <View style={[styles.gaugeTrack, { backgroundColor: colors.segmentedTrack }]}>
          <View style={[styles.gaugeFill, { width: fillPct, backgroundColor: accent }]} />
          <View style={[styles.capTick, { left: capTickPct, backgroundColor: colors.ink }]} />
        </View>
      </View>

      <View style={styles.metricsRow}>
        <View style={[styles.metricTile, { backgroundColor: colors.surfaceSoft, borderColor: colors.border }]}>
          <Text style={[styles.metricLabel, { color: colors.subtleGray }]}>{t('passenger.life360.topSpeed')}</Text>
          <Text style={[styles.metricValue, { color: colors.ink }]} numberOfLines={1}>
            {peakSpeedKph != null ? `${Math.round(peakSpeedKph)} km/h` : '—'}
          </Text>
        </View>
        <View style={[styles.metricTile, { backgroundColor: colors.surfaceSoft, borderColor: colors.border }]}>
          <Text style={[styles.metricLabel, { color: colors.subtleGray }]}>{t('passenger.life360.seats')}</Text>
          <Text style={[styles.metricValue, { color: seatValueColor }]} numberOfLines={1}>
            {occupancyText || t('passenger.home.unavailable')}
          </Text>
        </View>
        <View style={[styles.metricTile, { backgroundColor: colors.surfaceSoft, borderColor: colors.border }]}>
          <Text style={[styles.metricLabel, { color: colors.subtleGray }]}>{t('passenger.life360.gpsSignal')}</Text>
          <Text style={[styles.metricValue, { color: isLive ? colors.brandGreen : colors.subtleGray }]} numberOfLines={1}>
            {isLive
              ? accuracyMeters != null ? `±${Math.round(accuracyMeters)} m` : t('passenger.life360.liveGps')
              : gpsQuality === 'weak' ? t('passenger.life360.weakGps') : '—'}
          </Text>
        </View>
      </View>

      <Text style={[styles.gpsFootnote, { color: colors.tertiaryGray }]} numberOfLines={1}>{gpsLabel}</Text>

      {(onToggleFollow || onLocate || onShareSms) && (
        <View style={[styles.actionsRow, { borderTopColor: colors.border }]}>
          {onToggleFollow && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ selected: following }}
              onPress={onToggleFollow}
              style={[
                styles.actionBtn,
                { backgroundColor: following ? colors.actionButton : colors.actionTint },
              ]}
            >
              <Ionicons
                aria-hidden
                name={following ? 'navigate' : 'navigate-outline'}
                size={15}
                color={following ? Colors.white : colors.action}
              />
              <Text style={[styles.actionBtnText, { color: following ? Colors.white : colors.action }]}>
                {t(following ? 'passenger.life360.following' : 'passenger.life360.follow')}
              </Text>
            </TouchableOpacity>
          )}
          {onLocate && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={onLocate}
              style={[styles.actionBtn, { backgroundColor: colors.sand }]}
            >
              <Ionicons aria-hidden name="locate-outline" size={15} color={colors.ink} />
              <Text style={[styles.actionBtnText, { color: colors.ink }]}>{t('passenger.life360.locate')}</Text>
            </TouchableOpacity>
          )}
          {onShareSms && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={onShareSms}
              style={[styles.actionBtn, { backgroundColor: colors.sand }]}
            >
              <Ionicons aria-hidden name="chatbox-ellipses-outline" size={15} color={colors.ink} />
              <Text style={[styles.actionBtnText, { color: colors.ink }]}>{t('passenger.life360.share')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    padding: 14,
    gap: 11,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarCode: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.2 },
  cornerBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identity: { flex: 1, minWidth: 0, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  unitName: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  platePill: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1.5 },
  plateText: { fontSize: 10.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  linkedChip: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1.5 },
  linkedText: { fontSize: 10, fontWeight: '700' },
  subtitle: { fontSize: 12.5, lineHeight: 17 },
  routeMeta: { fontSize: 11, fontWeight: '500' },
  speedBox: {
    minWidth: 58,
    borderRadius: 13,
    paddingHorizontal: 9,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedBig: { fontSize: 20, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  speedUnit: { fontSize: 9.5, fontWeight: '600', marginTop: 1 },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  gaugeWrap: { gap: 5 },
  gaugeLabels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  gaugeLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  gaugeStatus: { fontSize: 11.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  trailHint: { fontSize: 11, fontWeight: '600' },
  gaugeTrack: { height: 6, borderRadius: 999, overflow: 'hidden', position: 'relative' },
  gaugeFill: { height: '100%', borderRadius: 999 },
  capTick: { position: 'absolute', top: 0, bottom: 0, width: 1.5, opacity: 0.35 },
  metricsRow: { flexDirection: 'row', gap: 8 },
  metricTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 9,
    paddingVertical: 8,
    gap: 2,
  },
  metricLabel: { fontSize: 10, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.2 },
  metricValue: { fontSize: 12.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  gpsFootnote: { fontSize: 11, lineHeight: 15 },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  actionBtnText: { fontSize: 12.5, fontWeight: '600', letterSpacing: -0.1 },
});
