// Personalização pela URL: ?nome= e ?bairro=
// - Sempre texto puro (quem usa coloca com textContent).
// - Sanitizado, com limite de tamanho e valor padrão se vazio/inválido.
// - Guardado em sessionStorage; uma URL nova com parâmetros sobrescreve.
// Lógica pura: recebe `search` e um objeto de sessão (testável no Node).

import { CONFIG } from './config.js?v=12';
import { sanitizeText } from './utils.js?v=12';

export const SESSION_KEY = 'cadeiraum.marca';

export function resolveBranding({ search = '', session = null, config = CONFIG } = {}) {
  const params = new URLSearchParams(search);
  const hasParams = params.has('nome') || params.has('bairro');
  let custom = { nome: null, bairro: null };

  if (hasParams) {
    const nome = sanitizeText(params.get('nome') ?? '', config.limits.nameMax, '');
    const bairro = sanitizeText(params.get('bairro') ?? '', config.limits.neighborhoodMax, '');
    custom = { nome: nome || null, bairro: bairro || null };
    try {
      session?.setItem(SESSION_KEY, JSON.stringify(custom));
    } catch {
      /* sessão indisponível: vale só nesta página */
    }
  } else {
    try {
      const saved = JSON.parse(session?.getItem(SESSION_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        // Revalida o que veio do storage (nunca confiar no que está salvo).
        custom = {
          nome: sanitizeText(saved.nome ?? '', config.limits.nameMax, '') || null,
          bairro: sanitizeText(saved.bairro ?? '', config.limits.neighborhoodMax, '') || null,
        };
      }
    } catch {
      /* ignora sessão corrompida */
    }
  }

  const name = custom.nome || config.shop.name;
  const neighborhood = custom.bairro || config.shop.neighborhood;
  // Com bairro personalizado, a cidade do config não aparece (evita "Mooca · Rio de Janeiro").
  const place = custom.bairro ? neighborhood : `${neighborhood} · ${config.shop.city}`;
  return { name, neighborhood, place, custom, query: brandingQuery(custom) };
}

export function brandingQuery(custom) {
  const p = new URLSearchParams();
  if (custom?.nome) p.set('nome', custom.nome);
  if (custom?.bairro) p.set('bairro', custom.bairro);
  const s = p.toString();
  return s ? `?${s}` : '';
}

// Acrescenta nome/bairro a um link interno, preservando outros parâmetros.
export function withBranding(href, custom, extra = {}) {
  const [path, existing = ''] = href.split('?');
  const p = new URLSearchParams(existing);
  if (custom?.nome) p.set('nome', custom.nome);
  if (custom?.bairro) p.set('bairro', custom.bairro);
  for (const [k, v] of Object.entries(extra)) if (v != null) p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}
