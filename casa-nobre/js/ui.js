// Peças de interface compartilhadas (DOM): elementos, ícones, logo, identidade da casa,
// barra de demonstração e avisos. Nenhum acesso a dados aqui (isso é do js/repo.js).

import { CASA } from './casa.config.js';

// h('div', { class: 'x', onclick: fn }, 'texto', filho): texto sempre como textContent.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  whatsapp: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.3z',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  check: 'M4 12.5l5 5L20 6.5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  backspace: 'M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM12 9l6 6M18 9l-6 6',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  chart: 'M4 20h16M7 20v-6M12 20V6M17 20v-10',
  reset: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4',
  panel: 'M4 5h16v14H4zM4 10h16M10 10v9',
  plus: 'M12 5v14M5 12h14',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  swap: 'M7 7h12l-3-3M17 17H5l3 3',
};
export function icon(name, size = 20) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', ICONS[name]);
  if (name === 'whatsapp') p.setAttribute('fill', 'currentColor');
  else {
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2.4');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(p);
  return svg;
}

// ---------- Identidade da casa ----------
// Base do site ('/' na Vercel; funciona também numa subpasta).
export function siteBase() {
  const p = window.location.pathname;
  for (const sub of ['/painel/', '/termos/']) {
    const i = p.indexOf(sub);
    if (i >= 0) return p.slice(0, i + 1);
  }
  return p.endsWith('/') ? p : p.slice(0, p.lastIndexOf('/') + 1);
}

// Logo: o arquivo da config, ou o monograma provisório (iniciais num círculo escuro).
export function logo(size = 48, base = siteBase()) {
  if (CASA.logo.arquivo) return h('img', { class: 'casa-logo', src: `${base}${CASA.logo.arquivo}`, width: String(size), height: String(size), alt: CASA.logo.alt });
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'casa-logo');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', CASA.logo.alt);
  const add = (tag, attrs) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    svg.append(n);
    return n;
  };
  add('circle', { cx: 50, cy: 50, r: 49, fill: '#141414' });
  add('circle', { cx: 50, cy: 50, r: 44, fill: 'none', stroke: CASA.corMarca, 'stroke-width': 1.6 });
  const t = add('text', { x: 50, y: 50, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: CASA.corMarca, 'font-family': 'Anton, Impact, sans-serif', 'font-size': 40, 'letter-spacing': 2 });
  t.textContent = CASA.logo.monograma;
  return svg;
}

// Nome, cor de marca e logo em toda a página ([data-casa], [data-logo]). Só textContent.
export function aplicarIdentidade(base = siteBase()) {
  const r = document.documentElement.style;
  r.setProperty('--accent', CASA.corMarca);
  r.setProperty('--accent-ink', CASA.corMarcaTexto);
  const valores = {
    nome: CASA.nome,
    nomeCurto: CASA.nomeCurto,
    endereco: CASA.endereco,
    enderecoNota: CASA.enderecoNota,
    horario: CASA.horario.texto,
    fechado: CASA.horario.textoFechado,
    bairro: `${CASA.bairro} · ${CASA.cidade}`,
    whatsapp: CASA.whatsappExibicao,
  };
  for (const el of document.querySelectorAll('[data-casa]')) el.textContent = valores[el.dataset.casa] ?? el.textContent;
  for (const el of document.querySelectorAll('[data-logo]')) el.replaceChildren(logo(Number(el.dataset.logo) || 48, base));
  document.title = document.title.replace('{casa}', CASA.nome);
  const fav = document.querySelector('link[rel="icon"]');
  if (fav) fav.href = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" fill="#141414"/><text x="50" y="52" text-anchor="middle" dominant-baseline="central" fill="${CASA.corMarca}" font-family="Impact,sans-serif" font-size="44">${CASA.logo.monograma}</text></svg>`)}`;
}

// ---------- Barra de demonstração ----------
export function barraDemo({ atual, base = siteBase(), aoReiniciar = null }) {
  const reiniciar = aoReiniciar
    ? h(
        'button',
        {
          class: 'demo-banner__btn demo-banner__reset',
          type: 'button',
          id: 'reset-demo',
          'aria-label': 'Reiniciar demo',
          onclick: () => {
            if (window.confirm('Reiniciar a demonstração? A agenda e os clientes voltam ao cenário de exemplo neste aparelho.')) aoReiniciar();
          },
        },
        icon('reset', 16),
        h('span', { class: 'lg', text: 'Reiniciar demo' }),
        h('span', { class: 'sm', text: 'Reiniciar' }),
      )
    : null;
  const nav =
    atual === 'painel'
      ? h('a', { class: 'demo-banner__btn demo-banner__panel', href: base, 'aria-label': 'Ver o site do cliente' }, icon('back', 16), h('span', { class: 'lg', text: 'Site do cliente' }), h('span', { class: 'sm', text: 'Site' }))
      : h('a', { class: 'demo-banner__btn demo-banner__panel', href: `${base}painel/`, id: 'panel-link', 'aria-label': 'Painel da barbearia' }, icon('panel', 16), h('span', { class: 'lg', text: 'Painel da barbearia' }), h('span', { class: 'sm', text: 'Painel' }));
  const bar = h(
    'div',
    { class: 'demo-banner', role: 'region', 'aria-label': 'Aviso de demonstração' },
    h('p', { class: 'demo-banner__label' }, h('strong', { text: 'Demonstração' }), h('span', { class: 'demo-banner__sub', text: ' · Simulação local' })),
    h('div', { class: 'demo-banner__actions' }, reiniciar, nav),
  );
  document.body.prepend(bar);
  const setH = () => document.documentElement.style.setProperty('--banner-h', `${bar.offsetHeight}px`);
  setH();
  if ('ResizeObserver' in window) new ResizeObserver(setH).observe(bar);
  return bar;
}

// ---------- Avisos ----------
let caixa = null;
export function toast(msg, tipo = 'info', ms = 3400) {
  if (!caixa) {
    caixa = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(caixa);
  }
  const t = h('div', { class: `toast${tipo === 'error' ? ' toast--error' : tipo === 'new' ? ' toast--new' : ''}`, text: msg });
  caixa.append(t);
  setTimeout(() => t.remove(), ms);
}

// Seção que falhou mostra um aviso curto; o resto da página segue.
export async function seguro(alvo, fn) {
  try {
    await fn();
    return true;
  } catch (err) {
    console.error('[casa] seção não carregou:', err);
    const box = typeof alvo === 'string' ? document.querySelector(alvo) : alvo;
    if (box) {
      const msg = h('div', { class: 'load-error', role: 'alert' }, h('p', { text: 'Não foi possível carregar.' }), h('button', { class: 'btn btn--sm', type: 'button', onclick: () => location.reload() }, 'Recarregar'));
      if (box.tagName === 'UL' || box.tagName === 'OL') box.replaceChildren(h('li', {}, msg));
      else box.replaceChildren(msg);
    }
    return false;
  }
}

export function sessao() {
  try {
    const s = window.sessionStorage;
    s.setItem('__casa__', '1');
    s.removeItem('__casa__');
    return s;
  } catch {
    return null;
  }
}

export const prontoParaUso = () => {
  document.documentElement.dataset.ready = '1';
  document.getElementById('boot-error')?.remove();
};
