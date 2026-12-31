import { createFixMyCityClient, type FixMyCityClient } from './supabase';

export const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ?? import.meta.env.SUPABASE_URL ?? '';

export const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.SUPABASE_PUBLISHABLE_KEY ??
  '';

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabasePublishableKey) &&
  !supabaseUrl.includes('YOUR_PROJECT_REF') &&
  !supabasePublishableKey.includes('YOUR_KEY');

export const supabase: FixMyCityClient | null = isSupabaseConfigured
  ? createFixMyCityClient(supabaseUrl, supabasePublishableKey)
  : null;
