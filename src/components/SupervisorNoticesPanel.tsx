import React, { useCallback, useEffect, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/theme';
import type { RouteData } from '../services/offlineTransitService';
import {
  cancelServiceNotice,
  loadActiveServiceNotices,
  publishServiceNotice,
  type ServiceNotice,
  type ServiceNoticeType,
} from '../services/serviceNotices';
import { triggerServiceNoticePush } from '../services/pushNotifications';
import { PassengerSelect, passengerStyles as s } from './PassengerUI';

const NOTICE_TYPES: Array<{ value: ServiceNoticeType; label: string }> = [
  { value: 'delay', label: 'Delay' },
  { value: 'detour', label: 'Detour' },
  { value: 'closure', label: 'Closure' },
];

const DURATIONS = [
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hr' },
  { value: 120, label: '2 hr' },
  { value: 240, label: '4 hr' },
];

export default function SupervisorNoticesPanel({ routes }: { routes: RouteData[] }) {
  const [notices, setNotices] = useState<ServiceNotice[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [noticeType, setNoticeType] = useState<ServiceNoticeType>('delay');
  const [routeId, setRouteId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const refresh = useCallback(async () => {
    try {
      setNotices(await loadActiveServiceNotices());
      setError('');
    } catch {
      setError('Service notices could not be loaded.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await publishServiceNotice({
        routeId: routeId || null,
        noticeType,
        title,
        body,
        durationMinutes,
      });
      void triggerServiceNoticePush({
        routeId: routeId || null,
        noticeType,
        title,
        body,
      });
      setTitle('');
      setBody('');
      setComposerOpen(false);
      setFeedback('Time-limited notice published.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notice could not be published.');
    } finally {
      setBusy(false);
    }
  };

  const endNotice = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await cancelServiceNotice(id);
      setFeedback('Notice ended.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notice could not be ended.');
    } finally {
      setBusy(false);
    }
  };

  const routeName = (id: string | null) =>
    !id ? 'All routes' : routes.find(r => r.id === id)?.name || 'Selected route';

  return (
    <View style={s.section}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text accessibilityRole="header" style={s.sectionTitle}>Service notices</Text>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => { setComposerOpen(v => !v); setError(''); setFeedback(''); }}
          style={[s.button, s.secondary, { minHeight: 38, paddingHorizontal: 12 }]}
        >
          <Ionicons name={composerOpen ? 'close' : 'megaphone-outline'} size={16} color={Colors.ink} />
          <Text style={s.label}>{composerOpen ? 'Close' : 'Publish notice'}</Text>
        </TouchableOpacity>
      </View>

      {composerOpen && (
        <View style={{ gap: 10 }}>
          <View style={s.row}>
            {NOTICE_TYPES.map(item => (
              <TouchableOpacity
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{ selected: noticeType === item.value }}
                onPress={() => setNoticeType(item.value)}
                style={[
                  s.button,
                  noticeType === item.value ? undefined : s.secondary,
                  { minHeight: 38, paddingHorizontal: 12 },
                ]}
              >
                <Text style={noticeType === item.value ? s.buttonText : s.label}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <PassengerSelect
            label="Applies to"
            value={routeId}
            disabled={busy}
            options={[{ value: '', label: 'All routes' }, ...routes.map(r => ({ value: r.id, label: r.name }))]}
            onSelect={setRouteId}
          />

          <View style={s.row}>
            {DURATIONS.map(item => (
              <TouchableOpacity
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{ selected: durationMinutes === item.value }}
                onPress={() => setDurationMinutes(item.value)}
                style={[
                  s.button,
                  durationMinutes === item.value ? undefined : s.secondary,
                  { minHeight: 36, paddingHorizontal: 10 },
                ]}
              >
                <Text style={durationMinutes === item.value ? s.buttonText : s.label}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.label}>Notice title</Text>
          <TextInput
            accessibilityLabel="Notice title"
            style={s.input}
            editable={!busy}
            value={title}
            onChangeText={setTitle}
            maxLength={120}
            placeholder="e.g. Kalayaan Ave road detour"
          />

          <Text style={s.label}>Details for passengers</Text>
          <TextInput
            accessibilityLabel="Details for passengers"
            style={[s.input, { minHeight: 72 }]}
            editable={!busy}
            value={body}
            onChangeText={setBody}
            maxLength={500}
            multiline
            placeholder="Describe the delay, detour, or stop closure."
          />

          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy || !title.trim() || !body.trim()}
            accessibilityState={{ busy, disabled: busy || !title.trim() || !body.trim() }}
            onPress={() => void submit()}
            style={[s.button, (busy || !title.trim() || !body.trim()) && { opacity: 0.55 }]}
          >
            <Text style={s.buttonText}>{busy ? 'Publishing…' : 'Publish time-limited notice'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {!!error && <Text accessibilityRole="alert" style={s.body}>{error}</Text>}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={s.body}>{feedback}</Text>}

      {!notices.length ? (
        <Text style={s.muted}>No active delay, detour, or closure notices.</Text>
      ) : (
        notices.map(notice => (
          <View key={notice.id} style={[s.section, { padding: 12, gap: 6 }]}>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={s.label}>
                {notice.notice_type.toUpperCase()} · {notice.title}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void endNotice(notice.id)}
              >
                <Text style={s.link}>End notice</Text>
              </TouchableOpacity>
            </View>
            <Text style={s.body}>{notice.body}</Text>
            <Text style={s.muted}>
              {routeName(notice.route_id)} · Expires {new Date(notice.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}
