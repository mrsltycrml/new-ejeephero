import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from '../lib/supabase';
import { isValidExpoPushToken } from './pushNotificationLogic';

export async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const Notifications = require('expo-notifications');
    Notifications.setNotificationHandler?.({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync?.('service-alerts', {
        name: 'Service & safety alerts',
        importance: Notifications.AndroidImportance?.HIGH ?? 4,
        sound: 'default',
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    const status =
      existing.status === 'granted'
        ? existing.status
        : (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return null;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId;
    const tokenResult = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    const token = tokenResult?.data;
    if (!isValidExpoPushToken(token)) return null;

    await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    return token;
  } catch {
    return null;
  }
}

export async function triggerServiceNoticePush(notice: {
  noticeType: string;
  title: string;
  body: string;
  routeId?: string | null;
}): Promise<void> {
  try {
    await supabase.functions.invoke('send-push-notification', {
      body: { action: 'service_notice', ...notice },
    });
  } catch {
    // Notice is already saved in Supabase; push is best-effort.
  }
}

export async function triggerIncidentUpdatePush(
  incidentId: string,
  status: string,
): Promise<void> {
  try {
    await supabase.functions.invoke('send-push-notification', {
      body: { action: 'incident_update', incidentId, status },
    });
  } catch {
    // Incident status is already saved; push is best-effort.
  }
}
