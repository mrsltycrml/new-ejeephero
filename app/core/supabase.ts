import { createClient } from '@supabase/supabase-js';

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const SUPABASE_URL: string = (
  env.VITE_SUPABASE_URL ||
  env.EXPO_PUBLIC_SUPABASE_URL ||
  ''
).trim();

export const SUPABASE_ANON_KEY: string = (
  env.VITE_SUPABASE_ANON_KEY ||
  env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  ''
).trim();

export const supabase = createClient(
  SUPABASE_URL || 'https://placeholder.supabase.co',
  SUPABASE_ANON_KEY || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'ejeephero_supabase_auth',
    },
  },
);
