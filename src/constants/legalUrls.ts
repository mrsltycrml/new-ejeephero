const DEFAULT_BASE_URL = 'https://ejeephero.carlosbusuego15.workers.dev';

const baseUrl = (process.env.EXPO_PUBLIC_PWA_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');

export const PRIVACY_POLICY_URL =
  process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL?.trim() || `${baseUrl}/privacy`;

export const SUPPORT_URL =
  process.env.EXPO_PUBLIC_SUPPORT_URL?.trim() || `${baseUrl}/support`;
