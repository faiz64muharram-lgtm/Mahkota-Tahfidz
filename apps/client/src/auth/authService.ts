/** Logika autentikasi tanpa ketergantungan langsung ke SDK, agar bisa diuji. */
export interface AuthGateway {
  hasStoredSession(): Promise<{ hasSession: boolean; error: unknown }>;
  /** Wajib bertanya ke server Auth; data tersimpan di browser saja tidak dipercaya. */
  verifyUser(): Promise<{ userId: string | null; error: unknown }>;
  signInWithGoogle(redirectTo: string): Promise<{ error: unknown }>;
  signOut(): Promise<{ error: unknown }>;
  onSignedOut(listener: () => void): () => void;
  /** Dipanggil saat SDK melaporkan sesi login (termasuk dari tab lain). */
  onSignedIn(listener: (userId: string) => void): () => void;
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signed_out'; message?: string }
  | { status: 'signed_in'; userId: string }
  | { status: 'error'; error: unknown };

export function createAuthService(gateway: AuthGateway) {
  let state: AuthState = { status: 'loading' };
  const listeners = new Set<(s: AuthState) => void>();
  const set = (next: AuthState) => { state = next; listeners.forEach((l) => l(state)); };

  const unsubscribeOut = gateway.onSignedOut(() => set({ status: 'signed_out' }));

  const service = {
    getState: () => state,
    subscribe(listener: (s: AuthState) => void) {
      listeners.add(listener);
      listener(state);
      return () => { listeners.delete(listener); };
    },
    async restore(oauthError: string | null = null) {
      set({ status: 'loading' });
      try {
        const stored = await gateway.hasStoredSession();
        if (stored.error) return set({ status: 'error', error: stored.error });
        if (!stored.hasSession) {
          return set({ status: 'signed_out', message: oauthError ?? undefined });
        }
        const user = await gateway.verifyUser();
        if (user.error || !user.userId) {
          // Gagal verifikasi (offline, token dicabut, dll.): JANGAN dianggap login.
          return set({ status: 'error', error: user.error ?? new Error('not_authenticated') });
        }
        set({ status: 'signed_in', userId: user.userId });
      } catch (error) {
        set({ status: 'error', error });
      }
    },
    async signInWithGoogle(redirectTo: string) {
      set({ status: 'loading' });
      try {
        const { error } = await gateway.signInWithGoogle(redirectTo);
        if (error) set({ status: 'error', error });
        // Bila sukses, browser berpindah ke Google. Status signed_in hanya lewat restore().
      } catch (error) {
        set({ status: 'error', error });
      }
    },
    async signOut() {
      const { error } = await gateway.signOut();
      if (error) return set({ status: 'error', error });
      set({ status: 'signed_out' });
    },
    dispose() { unsubscribeOut(); unsubscribeIn(); listeners.clear(); },
  };

  // Akun diganti di tab lain: verifikasi ulang agar layar dan data mengikuti akun yang benar.
  // Event untuk akun yang sama (refresh token, tab kembali aktif) diabaikan agar draf tidak hilang.
  const unsubscribeIn = gateway.onSignedIn((userId) => {
    if (state.status === 'signed_out' || (state.status === 'signed_in' && state.userId !== userId)) {
      void service.restore();
    }
  });
  return service;
}
