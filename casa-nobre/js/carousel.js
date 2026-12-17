// Carrossel comum do site (avaliações e galeria). Sem biblioteca: scroll-snap no CSS (css/carousel.css),
// aqui as setas (desabilitadas no início e no fim), teclado e arrastar com o mouse. Dedo: scroll nativo.
// Marcação: [data-carousel] > [data-carousel-prev], [data-carousel-track], [data-carousel-next].

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Setas, estado desabilitado e arrastar com o mouse. Dedo: o scroll nativo já resolve.
export function setupCarousel(root) {
  if (!root || root.dataset.carouselReady) return;
  root.dataset.carouselReady = '1';
  const track = root.querySelector('[data-carousel-track]');
  const prev = root.querySelector('[data-carousel-prev]');
  const next = root.querySelector('[data-carousel-next]');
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
  // Conteúdo trocado depois (render de novo, imagens carregando): recalcula as setas.
  new MutationObserver(update).observe(track, { childList: true });
  if ('ResizeObserver' in window) new ResizeObserver(update).observe(track);
  update();
  requestAnimationFrame(update);
}
