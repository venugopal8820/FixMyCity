import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

export type FixMyCityClient = SupabaseClient<Database>;

/**
 * Creates a typed Supabase client for FixMyCity.
 *
 * Only pass the public Supabase URL and publishable key (`sb_publishable_...`)
 * in frontend code. Never expose secret/service_role keys in browser bundles.
 */
export function createFixMyCityClient(
  supabaseUrl: string,
  supabasePublishableKey: string
): FixMyCityClient {
  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
      'Missing Supabase configuration. Provide both supabaseUrl and supabasePublishableKey.'
    );
  }

  return createClient<Database>(supabaseUrl, supabasePublishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}
