// HANYA UNTUK E2E. Menggantikan src/database/supabaseClient.ts di server tes.
// Query diteruskan ke PostgreSQL lokal dengan role "authenticated" sehingga RLS asli berlaku.
export function createSupabase() {
  const listeners = new Set();
  const read = () => localStorage.getItem('e2e-session');
  const session = () => (read() ? { user: { id: read() }, access_token: read() } : null);
  const emit = (event) => listeners.forEach((l) => l(event, session()));
  window.addEventListener('storage', (e) => { if (e.key === 'e2e-session') emit(e.newValue ? 'SIGNED_IN' : 'SIGNED_OUT'); });
  const call = async (body) => (await fetch('/db', { method: 'POST', body: JSON.stringify({ uid: read(), ...body }) })).json();

  return {
    auth: {
      getSession: async () => ({ data: { session: session() }, error: null }),
      getUser: async () => ({ data: { user: session()?.user ?? null }, error: null }),
      async signInWithOAuth() {
        localStorage.setItem('e2e-session', localStorage.getItem('e2e-google-account'));
        location.reload();
        return { error: null };
      },
      async signOut() { localStorage.removeItem('e2e-session'); emit('SIGNED_OUT'); return { error: null }; },
      onAuthStateChange(listener) {
        listeners.add(listener);
        return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
      },
    },
    rpc: (name, args = {}) => call({ rpc: name, args }),
    from(table) {
      const query = { table, filters: [] };
      const run = async (mode) => {
        const result = await call({ query });
        if (result.error || !mode) return result;
        if (mode === 'single' && result.data.length !== 1) return { data: null, error: { message: 'expected one row' } };
        return { data: result.data[0] ?? null, error: null };
      };
      const builder = {
        select(columns) { query.columns = columns; return builder; },
        eq(column, value) { query.filters.push([column, value]); return builder; },
        single: () => run('single'),
        maybeSingle: () => run('maybe'),
        then: (ok, fail) => run().then(ok, fail),
      };
      return builder;
    },
  };
}
