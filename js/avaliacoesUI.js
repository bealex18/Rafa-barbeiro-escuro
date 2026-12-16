// Seção de avaliações (estilo Google) do site do cliente: resumo + carrossel + botão "Avalie a gente no Google".
// Só lê os dados de js/avaliacoes.js. Sem biblioteca: scroll-snap no CSS, setas e arrastar com o mouse aqui.

import { AVALIACOES } from './avaliacoes.js?v=10';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STAR = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z';
// Logo "G" do Google (cores oficiais, não mudam).
const G_PATHS = [
  ['#EA4335', 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z'],
  ['#4285F4', 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z'],
  ['#FBBC05', 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z'],
  ['#34A853', 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z'],
];
// Letras do logotipo "Google" (cores oficiais).
const WORDMARK = [['G', '#4285F4'], ['o', '#EA4335'], ['o', '#FBBC05'], ['g', '#4285F4'], ['l', '#34A853'], ['e', '#EA4335']];
// Cores sólidas dos avatares: nenhuma é cor de status (verde, cinza, vermelho, amarelo).
const AVATAR_COLORS = ['#1a5fb4', '#6d4c9f', '#00796b', '#8d5a3b', '#3f51b5', '#5d6b2f', '#ad3f78', '#2c6e8f'];
const MSG_DEMO = 'Demonstração: na versão real, este botão abre a página de avaliação do Google da barbearia.';

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  node.append(...kids.filter(Boolean));
  return node;
}

function svg(viewBox, size, paths, label) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', viewBox);
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('focusable', 'false');
  if (label) {
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', label);
  } else s.setAttribute('aria-hidden', 'true');
  for (const [fill, d, extra] of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    if (extra) for (const [k, v] of Object.entries(extra)) p.setAttribute(k, v);
    s.append(p);
  }
  return s;
}

const googleG = (size, label) => svg('0 0 48 48', size, G_PATHS, label);

function stars(nota, size) {
  const n = Math.max(0, Math.min(5, Math.round(Number(nota) || 0)));
  const wrap = el('span', { class: 'rv-stars', role: 'img', 'aria-label': `Nota ${n} de 5` });
  for (let i = 0; i < 5; i++) {
    const s = svg('0 0 24 24', size, [[i < n ? '#FBBC04' : '#3a3a3a', STAR]]);
    wrap.append(s);
  }
  return wrap;
}

const verified = () =>
  svg('0 0 24 24', 16, [
    ['#4285F4', 'M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3L2.6 15.8l1-3.1-1-3.1 2.6-1.9 1-3 3.2.1z'],
    ['none', 'M7.8 12.2l2.8 2.8 5.6-5.8', { stroke: '#fff', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
  ], 'Avaliação verificada');

// 'AAAA-MM-DD' (ou data ISO completa) para dd/mm/aaaa, sem depender do fuso.
export function formatDataBR(data) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(data || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

function avatarColor(nome) {
  let h = 0;
  for (const ch of String(nome)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

function avatar(nome, fotoUrl) {
  if (fotoUrl) return el('img', { class: 'rv-avatar', src: fotoUrl, alt: '', width: 44, height: 44, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  const a = el('span', { class: 'rv-avatar', 'aria-hidden': 'true', text: (String(nome).trim()[0] || '?').toUpperCase() });
  a.style.backgroundColor = avatarColor(nome);
  return a;
}

function card(r) {
  const data = formatDataBR(r.data);
  return el(
    'li',
    { class: 'rv-card' },
    el(
      'div',
      { class: 'rv-card__head' },
      avatar(r.nome, r.fotoUrl),
      el('div', { class: 'rv-card__who' }, el('p', { class: 'rv-card__name', text: r.nome, title: r.nome }), data && el('time', { class: 'rv-card__date', datetime: String(r.data).slice(0, 10), text: data })),
      el('span', { class: 'rv-card__g' }, googleG(22, 'Avaliação no Google'))
    ),
    el('div', { class: 'rv-card__rating' }, stars(r.nota, 18), verified()),
    el('p', { class: 'rv-card__text', text: r.texto })
  );
}

function summary({ nota, total }) {
  const word = nota >= 4.5 ? 'EXCELENTE' : nota >= 4 ? 'MUITO BOM' : nota >= 3 ? 'BOM' : 'REGULAR';
  const mark = el('span', { class: 'rv-wordmark', role: 'img', 'aria-label': 'Google' });
  for (const [ch, color] of WORDMARK) {
    const s = el('span', { 'aria-hidden': 'true', text: ch });
    s.style.color = color;
    mark.append(s);
  }
  const count = el('p', { class: 'rv-summary__count' }, 'Com base em ', el('strong', { text: `${total} avaliações` }));
  return el('div', { class: 'rv-summary' }, el('p', { class: 'rv-summary__word', text: word }), stars(nota, 30), count, mark);
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Setas, estado desabilitado e arrastar com o mouse. Dedo: o scroll nativo já resolve.
function setupCarousel(track, prev, next) {
  const step = () => {
    const first = track.firstElementChild;
    if (!first) return track.clientWidth;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return first.getBoundingClientRect().width + gap;
  };
  const go = (dir) => track.scrollBy({ left: dir * step(), behavior: reduceMotion() ? 'auto' : 'smooth' });
  const update = () => {
    const max = track.scrollWidth - track.clientWidth;
    prev.disabled = track.scrollLeft <= 1;
    next.disabled = track.scrollLeft >= max - 1;
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  track.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      go(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  let drag = null;
  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    e.preventDefault(); // sem seleção de texto ao arrastar
    drag = { x: e.clientX, left: track.scrollLeft, moved: false, id: e.pointerId };
  });
  track.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 4) {
      drag.moved = true;
      track.setPointerCapture(e.pointerId);
      track.classList.add('is-dragging'); // desliga o snap enquanto arrasta
    }
    if (drag.moved) track.scrollLeft = drag.left - dx;
  });
  const end = () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) return;
    track.classList.remove('is-dragging');
    // Encaixa no card mais próximo.
    const s = step();
    track.scrollTo({ left: Math.round(track.scrollLeft / s) * s, behavior: reduceMotion() ? 'auto' : 'smooth' });
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  track.addEventListener('lostpointercapture', end);
  update();
  requestAnimationFrame(update);
}

function setupRateButton(btn, msg, url) {
  if (url) {
    btn.setAttribute('href', url);
    btn.setAttribute('target', '_blank');
    btn.setAttribute('rel', 'noopener noreferrer');
    return;
  }
  let timer = 0;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    msg.textContent = MSG_DEMO;
    msg.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      msg.hidden = true;
      msg.textContent = '';
    }, 5000);
  });
}

export function mountAvaliacoes(root = document.getElementById('avaliacoes'), dados = AVALIACOES) {
  if (!root) return;
  const { resumo, lista = [], urlAvaliar = '' } = dados;
  const tag = root.querySelector('[data-rv-exemplo]');
  if (tag) tag.hidden = !resumo.ehExemplo;
  root.querySelector('[data-rv-summary]').replaceChildren(summary(resumo));
  const track = root.querySelector('[data-rv-track]');
  track.replaceChildren(...lista.map(card));
  setupCarousel(track, root.querySelector('[data-rv-prev]'), root.querySelector('[data-rv-next]'));
  setupRateButton(root.querySelector('[data-rv-rate]'), root.querySelector('[data-rv-msg]'), urlAvaliar);
}

if (typeof document !== 'undefined') mountAvaliacoes();
