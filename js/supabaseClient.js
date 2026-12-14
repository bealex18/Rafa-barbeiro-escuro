// Carrega o supabase-js (única dependência externa) só no modo online.
// Versão FIXA, do jsDelivr, com integridade (SRI): se o arquivo do CDN mudar, o navegador recusa.
// Para atualizar: troque version, src e integrity juntos (SETUP.md explica como gerar o hash).

export const SUPABASE_JS = Object.freeze({
  version: '2.120.0',
  src: 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js',
  integrity: 'sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV',
});

let loading = null;

export function loadSupabaseLib(doc = globalThis.document) {
  if (globalThis.supabase?.createClient) return Promise.resolve(globalThis.supabase);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = doc.createElement('script');
    s.src = SUPABASE_JS.src;
    s.integrity = SUPABASE_JS.integrity;
    s.crossOrigin = 'anonymous';
    s.referrerPolicy = 'no-referrer';
    s.onload = () => (globalThis.supabase?.createClient ? resolve(globalThis.supabase) : reject(new Error('supabase-js carregou sem createClient')));
    s.onerror = () => {
      loading = null; // deixa tentar de novo
      s.remove();
      reject(new Error('Não deu para carregar o supabase-js (sem internet ou CDN fora do ar).'));
    };
    doc.head.append(s);
  });
  return loading;
}

// Cliente do Supabase com a chave anon (pública por natureza; a proteção está no RLS do banco).
//   site: sem sessão nenhuma (o visitante é sempre anônimo, mesmo se o barbeiro estiver logado no mesmo aparelho);
//   painel: sessão do barbeiro no localStorage ("Manter conectado") ou no sessionStorage (fecha com a aba).
export async function createSupabase(config, { panel = false, keep = false } = {}) {
  const lib = await loadSupabaseLib();
  const { supabaseUrl, supabaseAnonKey } = config.backend;
  const auth = panel
    ? { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'barbeiro.painel.auth', storage: panelAuthStorage(keep) }
    : { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'barbeiro.site.auth' };
  return lib.createClient(supabaseUrl, supabaseAnonKey, { auth });
}

const KEEP_KEY = 'barbeiro.painel.manter';

// Lembra a escolha "Manter conectado" (a sessão em si fica com o supabase-js).
export function panelKeepChoice() {
  try {
    return globalThis.localStorage?.getItem(KEEP_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPanelKeepChoice(keep) {
  try {
    if (keep) globalThis.localStorage?.setItem(KEEP_KEY, '1');
    else globalThis.localStorage?.removeItem(KEEP_KEY);
  } catch {
    /* sem storage: vale só nesta aba */
  }
}

function panelAuthStorage(keep) {
  try {
    return keep ? globalThis.localStorage : globalThis.sessionStorage;
  } catch {
    return undefined; // supabase-js cai para memória
  }
}
