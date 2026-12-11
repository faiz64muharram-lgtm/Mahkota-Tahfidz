import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthGateway } from './authService.ts';

export function createSupabaseAuthGateway(db: SupabaseClient): AuthGateway {
  return {
    async hasStoredSession() {
      const { data, error } = await db.auth.getSession();
      return { hasSession: data.session !== null, error };
    },
    async verifyUser() {
      const { data, error } = await db.auth.getUser();
      return { userId: data.user?.id ?? null, error };
    },
    async signInWithGoogle(redirectTo) {
      const { error } = await db.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, queryParams: { prompt: 'select_account' } },
      });
      return { error };
    },
    async signOut() {
      // 'local': keluar di perangkat ini saja.
      const { error } = await db.auth.signOut({ scope: 'local' });
      return { error };
    },
    onSignedOut(listener) {
      const { data } = db.auth.onAuthStateChange((event) => {
        // Ditunda: jangan memanggil Supabase lagi secara sinkron di dalam callback ini.
        if (event === 'SIGNED_OUT') setTimeout(listener, 0);
      });
      return () => data.subscription.unsubscribe();
    },
    onSignedIn(listener) {
      const { data } = db.auth.onAuthStateChange((event, session) => {
        const userId = session?.user.id;
        if (event === 'SIGNED_IN' && userId) setTimeout(() => listener(userId), 0);
      });
      return () => data.subscription.unsubscribe();
    },
  };
}
