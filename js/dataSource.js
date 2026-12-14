// Escolhe a fonte de dados: demo local (LocalDataStore) ou banco online (Supabase).
// O supabase-js e o ApiDataStore só são baixados no modo online.

import { CONFIG, isOnline } from './config.js?v=10';
import { LocalDataStore } from './store.js?v=10';

export const ONLINE = isOnline(CONFIG);

// role: 'site' (visitante anônimo) ou 'painel' (barbeiro). keep: "Manter conectado" do painel.
export async function openStore({ role = 'site', keep = false } = {}) {
  if (!ONLINE) return new LocalDataStore();
  const [{ createSupabase }, { ApiDataStore }] = await Promise.all([import('./supabaseClient.js?v=10'), import('./apiStore.js?v=10')]);
  const client = await createSupabase(CONFIG, { panel: role === 'painel', keep });
  return new ApiDataStore({ client, role, config: CONFIG });
}
