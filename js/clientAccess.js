// Acesso do cliente a "Meus cortes" neste aparelho.
// Guarda só um token aleatório devolvido pelo banco (nunca a senha nem o telefone).
//   lembrar = true  -> localStorage (fica até tocar em "Sair");
//   lembrar = false -> sessionStorage (some ao fechar o navegador).

export const CLIENT_ACCESS_KEY = 'barbeiro.cliente';

function storage(name) {
  try {
    return globalThis[name] || null;
  } catch {
    return null; // acesso bloqueado (modo anônimo de alguns navegadores)
  }
}
const stores = () => [storage('localStorage'), storage('sessionStorage')].filter(Boolean);

export function readClientToken() {
  for (const s of stores()) {
    try {
      const v = s.getItem(CLIENT_ACCESS_KEY);
      if (v) return v;
    } catch {
      /* ignora */
    }
  }
  return '';
}

export function saveClientToken(token, remember) {
  clearClientToken();
  try {
    storage(remember ? 'localStorage' : 'sessionStorage')?.setItem(CLIENT_ACCESS_KEY, token);
  } catch {
    /* sem storage: vale só nesta página */
  }
}

export function clearClientToken() {
  for (const s of stores()) {
    try {
      s.removeItem(CLIENT_ACCESS_KEY);
    } catch {
      /* ignora */
    }
  }
}
