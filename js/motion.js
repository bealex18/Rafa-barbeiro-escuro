// Seção "Seu barbeiro": a foto reage ao mouse (parallax de poucos pixels + leve zoom) e o
// nome grande do fundo anda ao contrário. No celular, um toque dá um "pulo" na foto.
// Tudo desligado com prefers-reduced-motion. Só mexe em variáveis CSS; o resto é CSS.

export function setupBarberMotion(section) {
  if (!section) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const photo = section.querySelector('.pro__photo');
  if (!photo) return;

  let frame = 0;
  const set = (x, y) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      section.style.setProperty('--px', x.toFixed(3));
      section.style.setProperty('--py', y.toFixed(3));
    });
  };

  section.addEventListener('pointermove', (e) => {
    if (reduce.matches || !fine.matches || e.pointerType !== 'mouse') return;
    const r = section.getBoundingClientRect();
    // -1 a 1, a partir do centro da seção
    set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    section.classList.add('is-hover');
  });
  section.addEventListener('pointerleave', () => {
    section.classList.remove('is-hover');
    set(0, 0);
  });

  // Toque (sem hover): pulo curto na foto.
  photo.addEventListener('pointerdown', (e) => {
    if (reduce.matches || e.pointerType === 'mouse') return;
    photo.classList.remove('is-jump');
    void photo.offsetWidth;
    photo.classList.add('is-jump');
  });
  photo.addEventListener('animationend', () => photo.classList.remove('is-jump'));
}

// Painel: o avatar e o nome do barbeiro no topo da agenda reagem ao toque como no hover.
export function tapBounce(el) {
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.classList.remove('is-tap');
    void el.offsetWidth;
    el.classList.add('is-tap');
  });
  el.addEventListener('animationend', () => el.classList.remove('is-tap'));
}
