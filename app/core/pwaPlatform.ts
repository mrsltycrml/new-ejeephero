export type InstallPlatform =
  | 'installed'
  | 'ios-safari'
  | 'ios-other'
  | 'android'
  | 'windows'
  | 'desktop';

const IOS_DEVICE_RE = /iPad|iPhone|iPod/i;
const IOS_NON_SAFARI_RE =
  /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|Line\/|MicroMessenger|Twitter|TikTok/i;
const SAFARI_RE = /Safari/i;
const ANDROID_RE = /Android/i;
const WINDOWS_RE = /Windows NT/i;

export function detectInstallPlatform(
  userAgent: string,
  isStandalone: boolean,
): InstallPlatform {
  if (isStandalone) return 'installed';
  const ua = userAgent || '';

  if (IOS_DEVICE_RE.test(ua)) {
    if (IOS_NON_SAFARI_RE.test(ua) || !SAFARI_RE.test(ua)) {
      return 'ios-other';
    }
    return 'ios-safari';
  }

  if (ANDROID_RE.test(ua)) return 'android';
  if (WINDOWS_RE.test(ua)) return 'windows';
  return 'desktop';
}
