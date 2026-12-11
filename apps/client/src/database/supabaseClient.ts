import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SupabaseConfig } from '../config/env.ts';

export function createSupabase(config: SupabaseConfig): SupabaseClient {
  return createClient(config.url, config.publishableKey, {
    auth: {
      flowType: 'pkce',
      persistSession: true,       // sesi bertahan setelah browser ditutup
      autoRefreshToken: true,
      detectSessionInUrl: true,   // menukar ?code= menjadi sesi
    },
  });
}
