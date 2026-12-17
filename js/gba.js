// Selo "Desenvolvido por GBA Systems" + link "Termos de serviço" no fim da página.
// Componente reaproveitável: qualquer página (ou outra demo) chama mountGbaFooter()
// e ganha o selo no canto inferior direito do rodapé, junto com css/gba.css.
// Não fica fixo na tela, para não disputar espaço com as barras fixas.

import { CONFIG } from './config.js?v=12';
import { withBranding } from './branding.js?v=12';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Logo da GBA Systems (a mesma de assets/brand/GBA_instagram.png) em SVG, para as barras
// poderem crescer na animação: quadrado preto, duas barras brancas e a terceira turquesa.
export function gbaLogo(size = 28) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'gba__logo');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const rect = (attrs) => {
    const r = document.createElementNS(SVG_NS, 'rect');
    for (const [k, v] of Object.entries(attrs)) r.setAttribute(k, String(v));
    svg.append(r);
    return r;
  };
  rect({ width: 64, height: 64, rx: 14, fill: '#111111' });
  rect({ class: 'gba__bar gba__bar--1', x: 16, y: 19, width: 9, height: 26, rx: 2.5, fill: '#ffffff' });
  rect({ class: 'gba__bar gba__bar--2', x: 29.5, y: 28.5, width: 7, height: 16.5, rx: 2.5, fill: '#ffffff' });
  rect({ class: 'gba__bar gba__bar--3', x: 41, y: 35, width: 7, height: 10, rx: 2.5, fill: '#2dd4bf' });
  return svg;
}

// Mensagem do WhatsApp comercial a partir do selo.
export function gbaSalesUrl(number, shopName) {
  const digits = String(number ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Vi a demo da ${shopName} e quero saber mais`)}`;
}

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, String(v));
  node.append(...kids);
  return node;
}

// target: elemento (ou seletor) do rodapé; por padrão [data-gba-footer].
export function mountGbaFooter({ branding, base = '/', config = CONFIG, target = '[data-gba-footer]' } = {}) {
  const box = typeof target === 'string' ? document.querySelector(target) : target;
  if (!box) return null;
  const shopName = branding?.name || config.shop.name;
  const sales = gbaSalesUrl(config.contact.salesWhatsapp, shopName);

  const text = el('span', { class: 'gba__text' }, 'Desenvolvido por ', el('strong', {}, 'GBA Systems'));
  const badge = sales
    ? el('a', { class: 'gba', href: sales, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Desenvolvido por GBA Systems: falar no WhatsApp (abre em nova aba)' }, gbaLogo(), text)
    : el('span', { class: 'gba', tabindex: '0' }, gbaLogo(), text);

  // No celular não existe hover: o toque dispara a mesma animação.
  const play = () => {
    badge.classList.remove('is-play');
    void badge.offsetWidth; // reinicia a animação
    badge.classList.add('is-play');
  };
  badge.addEventListener('touchstart', play, { passive: true });
  badge.addEventListener('animationend', (e) => {
    if (e.target.classList.contains('gba__bar--3')) badge.classList.remove('is-play');
  });

  const terms = el('a', { class: 'gba-foot__terms', href: withBranding(`${base}termos/`, branding?.custom || {}), target: '_blank', rel: 'noopener noreferrer' }, 'Termos de serviço');
  const row = el('div', { class: 'gba-foot' }, terms, badge);
  box.replaceChildren(row);
  return row;
}
