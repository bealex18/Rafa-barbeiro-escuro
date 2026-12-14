// Site do cliente (/): seções, prévia de horários, agendamento em 3 passos, "Meus cortes" e "Como chegar".
// Modo demo (sem Supabase no config.js): dados só no aparelho, horário simulado, "Reiniciar demo".
// Modo online: agenda real no banco, data e hora reais (America/Sao_Paulo), sem nada fictício de demo.

import { CONFIG, getBarber, normalizeServiceIds, servicesSummary } from './config.js?v=10';
import { ONLINE, openStore } from './dataSource.js?v=10';
import { resolveBranding } from './branding.js?v=10';
import { h, icon, mountDemoBanner, toast, setupSync, safeSession, applyBranding, siteBase, safeRender, markReady, termsHref, applyMode } from './ui.js?v=10';
import { mountGbaFooter } from './gba.js?v=10';
import { setupBarberMotion } from './motion.js?v=10';
import { clearClientToken, readClientToken, saveClientToken } from './clientAccess.js?v=10';
import { bookingWindow, inBookingWindow, monthGrid, monthLabel, monthOf, windowMonths, MONTHS } from './availability.js?v=10';
import { relativeDayLabel, shortDate, formatPhone, normalizePhone, waShareUrl, minToTime, timeToMin, sanitizeNotes, charCount, isValidPin, mapLinks, parseDateKey, WEEKDAYS, pad2, barberNoticeText } from './utils.js?v=10';

const branding = resolveBranding({ search: window.location.search, session: safeSession() });
const base = siteBase();
let store = null; // abre em init(): LocalDataStore (demo) ou ApiDataStore (online)

applyBranding(branding);
applyMode(ONLINE);
// A logo é do Rafa: com outro nome (?nome=), mostra o espaço "Sua logo" no lugar.
if (branding.custom.nome) {
  document.querySelectorAll('[data-brand-logo]').forEach((el) => (el.hidden = true));
  document.querySelectorAll('[data-brand-placeholder]').forEach((el) => (el.hidden = false));
}
if (!ONLINE) mountDemoBanner({ current: 'site', branding, base, onReset: () => resetAndRender() });

const $ = (sel) => document.querySelector(sel);
// replaceChildren escreveria "null" como texto: filtra os vazios.
const fill = (el, ...kids) => el.replaceChildren(...kids.filter((k) => k != null && k !== false));
const barberName = (id) => getBarber(id)?.name ?? '';
// Barbeiro autônomo: com um profissional só, não existe "escolher barbeiro".
const SOLO = CONFIG.barbers.length === 1;
const solo = CONFIG.barbers[0];
const dayLabel = (key) => `${relativeDayLabel(key, store.todayKey)}, ${shortDate(key)}`;
const endTime = (time, duration) => minToTime(timeToMin(time) + duration);
const NOTES_MAX = CONFIG.notesMax;
const PIN = CONFIG.clientPin;

// ---------- Acesso do cliente ("Meus cortes") ----------
// O aparelho guarda só um token aleatório (nunca a senha): ver js/clientAccess.js. "Sair" apaga.
let me = null; // { token, client: { name, phone }, appointments, todayKey }

async function loadMe(token = me?.token || readClientToken()) {
  if (!token) {
    me = null;
    return null;
  }
  const r = await store.clientHistory(token);
  if (r.ok) me = { token, client: r.client, appointments: r.appointments, todayKey: r.todayKey || store.todayKey };
  else if (r.reason === 'sessao') {
    clearClientToken();
    me = null;
  }
  return me;
}

function lastAttended(list) {
  return [...(list || [])].filter((a) => a.status === 'atendido').sort((a, b) => (a.dateKey + a.time < b.dateKey + b.time ? 1 : -1))[0] || null;
}

// ---------- Seções estáticas a partir da configuração ----------
function renderServices() {
  const list = $('#service-list');
  list.replaceChildren(
    ...CONFIG.services.map((s) =>
      h(
        'li',
        // Linha inteira clicável (mesma ação do botão; o botão continua para teclado e leitor de tela).
        { class: 'service-row', onclick: (e) => { if (!e.target.closest('button')) openBooking({ services: [s.id] }); } },
        h(
          'div',
          { class: 'service-row__info' },
          h('h3', { class: 'service-row__name' }, s.name, h('span', { class: 'service-row__dur', text: `${s.duration} min` })),
          h('p', { class: 'service-row__desc', text: s.description }),
        ),
        h('button', { class: 'btn btn--sm service-row__btn', type: 'button', onclick: () => openBooking({ services: [s.id] }), 'aria-label': `Agendar ${s.name}` }, 'Agendar'),
      ),
    ),
  );
}

const photoUrl = (b) => `${base}${b.photo}`;

// Fotos de "Modelos de corte": vêm da configuração (cada demo tem as suas).
function renderGallery() {
  const list = $('#gallery');
  if (!list) return;
  if (!CONFIG.gallery.length) {
    list.replaceChildren(h('li', { class: 'gallery__empty', text: 'Sem fotos cadastradas.' }));
    return;
  }
  list.replaceChildren(
    ...CONFIG.gallery.map((g) =>
      h('li', {}, h('img', { src: `${base}${g.src}`, width: String(g.width || 600), height: String(g.height || 800), loading: 'lazy', decoding: 'async', alt: g.alt }), h('span', { text: g.label })),
    ),
  );
}

function renderTeam() {
  // Barbeiro autônomo: em vez de "equipe", a foto dele e o slogan embaixo.
  const b = solo;
  $('#barber-name').textContent = b.name;
  $('#barber-bg-name').textContent = b.name;
  $('#barber-slogan').textContent = b.slogan;
  const img = $('#barber-photo');
  img.src = `${base}${b.cutout || b.photo}`;
  img.alt = b.photoAlt;
}

const shopAddress = () => (branding.custom.bairro ? `${branding.neighborhood} · seu endereço aqui` : CONFIG.shop.address);

function renderFooter() {
  $('#footer-address').textContent = shopAddress();
  $('#footer-address-note').textContent = CONFIG.shop.addressNote;
  const wa = $('#footer-wa');
  const number = String(solo.whatsapp || '').replace(/\D/g, '');
  const text = `Olá, ${branding.name}! Quero marcar um horário.`;
  wa.href = number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : waShareUrl(text);
  wa.replaceChildren(icon('whatsapp', 20), ONLINE ? CONFIG.shop.whatsappDisplay : `${CONFIG.shop.whatsappDisplay} (fictício)`);
}

// ---------- Como chegar: mapa + botões ----------
function renderMap() {
  const links = mapLinks({ address: CONFIG.shop.address, lat: CONFIG.shop.lat, lng: CONFIG.shop.lng });
  $('#map-address').textContent = shopAddress();
  $('#map-note').textContent = CONFIG.shop.addressNote;
  const frame = $('#map-frame');
  if (frame.getAttribute('src') !== links.embed) frame.setAttribute('src', links.embed);
  frame.title = `Mapa: ${CONFIG.shop.address}`;
  const go = (href, label, extra = {}) =>
    h('a', { class: 'btn btn--block route__btn', href, target: '_blank', rel: 'noopener noreferrer', ...extra }, h('span', { text: label }), icon('arrow', 18));
  $('#route-list').replaceChildren(
    h('li', {}, go(links.google, 'Google Maps')),
    h('li', {}, go(links.waze, 'Waze')),
    h('li', {}, go(links.apple, 'Mapas do iPhone')),
    h('li', {}, go(links.uber, 'Uber')),
    // 99: sem link público que abra o app com o destino. Copia o endereço e abre o site da 99.
    h('li', {}, go(links.ninetyNine, '99', { onclick: () => copyAddress(CONFIG.shop.address), 'aria-label': '99: copia o endereço e abre a 99' })),
  );
}

async function copyAddress(text) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const area = h('textarea', { class: 'visually-hidden', readonly: true });
    area.value = text;
    document.body.append(area);
    area.select();
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
  }
  toast(ok ? 'Endereço copiado, cole no destino' : `Copie o endereço: ${text}`, ok ? 'info' : 'error', 5000);
}

// ---------- Prévia: 3 próximos horários livres ----------
function nextSlots(count = 3) {
  const out = [];
  for (const key of store.getBookingDays()) {
    for (const s of store.getAvailableSlots({ dateKey: key, serviceIds: ['corte'], barberId: 'any' })) {
      out.push({ ...s, dateKey: key });
      if (out.length >= count) return out;
    }
  }
  return out;
}

function renderHeroSlots() {
  const box = $('#hero-slots');
  const slots = nextSlots();
  if (!slots.length) {
    box.replaceChildren(h('p', { class: 'slot-chips__empty', text: 'Agenda cheia nos próximos dias.' }));
    return;
  }
  box.replaceChildren(
    ...slots.map((s) =>
      h(
        'button',
        {
          class: 'slot-chip',
          type: 'button',
          'aria-label': `${relativeDayLabel(s.dateKey, store.todayKey)}, ${shortDate(s.dateKey)}, às ${s.time}${SOLO ? '' : ` com ${barberName(s.barberId)}`}. Agendar corte.`,
          onclick: () => openBooking({ services: ['corte'], barberId: s.barberId, dateKey: s.dateKey, time: s.time }),
        },
        h('span', { class: 'slot-chip__day', text: relativeDayLabel(s.dateKey, store.todayKey) }),
        h('span', { class: 'slot-chip__time', text: s.time }),
        h('span', { class: 'slot-chip__who', text: SOLO ? shortDate(s.dateKey) : `com ${barberName(s.barberId)}` }),
      ),
    ),
  );
}

// Carregando / erro com "Tentar de novo" (modo online: sem internet, banco fora do ar).
function loadingBox(text) {
  return h('p', { class: 'loading-line', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), text);
}
function errorBox(text, retry) {
  return h('div', { class: 'load-error', role: 'alert' }, h('p', { text }), h('button', { class: 'btn btn--sm', type: 'button', onclick: retry }, 'Tentar de novo'));
}

// ---------- Agendamento ----------
const dialog = $('#booking');
const body = $('#booking-body');
const foot = $('#booking-foot');
let state = null;

function initialState(preset = {}) {
  return {
    step: 1, // sempre começa pelo WhatsApp (obrigatório); dia e horário escolhidos antes ficam guardados
    lookup: me?.client?.phone ? formatPhone(me.client.phone) : '',
    repeating: false,
    services: normalizeServiceIds(preset.services, CONFIG) || ['corte'],
    barberId: SOLO ? solo.id : preset.barberId || 'any',
    dateKey: preset.dateKey || null,
    time: preset.time || null,
    month: preset.dateKey ? monthOf(preset.dateKey) : null,
    name: me?.client?.name || '',
    phone: '',
    phoneTouched: false,
    notes: '',
    pin: '',
    remember: false,
    acceptTerms: false,
    consentWhatsapp: false,
    errors: {},
    busy: false,
    result: null,
  };
}

function openBooking(preset) {
  state = initialState(preset);
  if (!dialog.open) dialog.showModal();
  if (!store) {
    fill(body, loadingBox('Carregando a agenda…'));
    foot.replaceChildren();
    ready.then(() => render()).catch(() => fill(body, errorBox('Não deu para carregar a agenda.', () => (init(), openBooking(preset)))));
    return;
  }
  render();
  body.scrollTop = 0;
}

dialog.querySelector('[data-close]').append(icon('close', 22));
dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
dialog.querySelector('form').addEventListener('submit', (e) => {
  e.preventDefault(); // Enter num campo nunca fecha o modal: executa a ação principal
  primaryAction();
});

function goTo(step) {
  state.step = step;
  render();
  body.scrollTop = 0;
  const heading = body.querySelector('h3');
  if (heading) heading.focus({ preventScroll: true });
}

// Passo 1 só avança com WhatsApp válido e ao menos 1 serviço.
const step1Ready = () => Boolean(normalizePhone(state.lookup)) && state.services.length > 0;

async function primaryAction() {
  if (!state || state.busy) return;
  if (state.step === 1) {
    if (step1Ready()) {
      if (!state.phone) state.phone = formatPhone(state.lookup);
      await toStep2();
    } else {
      state.phoneTouched = true;
      body.querySelector('#lookup')?.dispatchEvent(new Event('blur'));
      body.querySelector('#lookup')?.focus();
    }
  } else if (state.step === 2) {
    ensureSelection();
    if (state.time) goTo(3);
  } else if (state.step === 3) await confirmBooking();
  else dialog.close();
}

// Online: atualiza os horários ocupados antes de mostrar o calendário.
async function toStep2() {
  if (store.mode === 'online') {
    state.busy = true;
    fill(body, loadingBox('Buscando horários livres…'));
    try {
      await store.refresh();
    } catch {
      state.busy = false;
      fill(body, errorBox('Não deu para buscar os horários. Confira a internet.', () => toStep2()));
      footButtons(backBtn(1), h('span'));
      return;
    }
    state.busy = false;
  }
  goTo(2);
}

function render() {
  for (const dot of dialog.querySelectorAll('[data-step-dot]')) {
    const n = Number(dot.dataset.stepDot);
    const step = state.step === 'done' ? 4 : state.step;
    dot.classList.toggle('is-active', n === step);
    dot.classList.toggle('is-done', n < step);
    if (n === step) dot.setAttribute('aria-current', 'step');
    else dot.removeAttribute('aria-current');
  }
  if (state.step === 1) renderStep1();
  else if (state.step === 2) renderStep2();
  else if (state.step === 3) renderStep3();
  else renderDone();
}

function footButtons(...buttons) {
  foot.replaceChildren(...buttons);
}

function backBtn(to) {
  return h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => goTo(to) }, icon('back', 18), 'Voltar');
}

function continueBtn(label = 'Continuar') {
  return h('button', { class: 'btn btn--primary booking__next', type: 'submit' }, label, icon('arrow', 18));
}

// Mensagem de erro do WhatsApp (só depois de sair do campo ou de digitar o número inteiro).
function phoneError() {
  const raw = String(state.lookup || '');
  if (normalizePhone(raw)) return '';
  const digits = raw.replace(/\D/g, '').length;
  if (!digits) return state.phoneTouched ? 'Informe seu WhatsApp com DDD para continuar.' : '';
  if (state.phoneTouched || digits >= 11) return 'Número inválido. Use DDD + número, por exemplo (21) 99999-0000.';
  return '';
}

// O aparelho está identificado (entrou em "Meus cortes" ou acabou de marcar) com este WhatsApp?
const identifiedFor = (phone) => Boolean(me && normalizePhone(phone) && normalizePhone(phone) === me.client.phone);

// Passo 1: WhatsApp (obrigatório) + serviço. O "Bem-vindo de volta" só aparece para quem já
// está identificado com senha: só o número não mostra nada de ninguém.
function renderStep1() {
  const result = h('div', { class: 'recog__result', 'aria-live': 'polite' });
  const error = h('p', { class: 'field-error', id: 'err-lookup', 'aria-live': 'polite' });
  const input = h('input', {
    class: 'input',
    id: 'lookup',
    type: 'tel',
    inputmode: 'tel',
    autocomplete: 'tel',
    required: true,
    'aria-required': 'true',
    'aria-describedby': 'err-lookup lookup-help',
    placeholder: '(21) 99999-0000',
    value: state.lookup,
    oninput: (e) => {
      state.lookup = e.target.value;
      state.phone = '';
      updateRecognition(result);
      updateGate();
    },
    onblur: () => {
      if (state.lookup.trim()) state.phoneTouched = true;
      updateGate();
    },
  });
  // Demo: entra como o cliente de exemplo (WhatsApp e senha da demo) para ver o "Bem-vindo de volta".
  const sample = ONLINE
    ? null
    : h('button', {
        class: 'linklike',
        type: 'button',
        onclick: async () => {
          const r = await store.clientLogin(CONFIG.demo.sampleClientPhone, CONFIG.demo.sampleClientPin);
          if (!r.ok) return toast(r.message, 'error');
          saveClientToken(r.token, false);
          await loadMe(r.token);
          renderMyCuts();
          state.lookup = formatPhone(me.client.phone);
          state.name = me.client.name;
          state.phone = '';
          renderStep1();
        },
      }, `Testar com ${CONFIG.demo.sampleClientPhone} (cliente de exemplo, senha ${CONFIG.demo.sampleClientPin})`);

  const recog = h(
    'div',
    { class: 'recog' },
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'lookup' }, 'Seu WhatsApp ', h('span', { class: 'req', 'aria-hidden': 'true', text: '*' })),
      input,
      error,
      h('small', { id: 'lookup-help', text: ONLINE ? 'Com DDD. É por ele que o barbeiro fala com você.' : 'Com DDD. Na demo, os dados ficam só neste aparelho.' }),
    ),
    sample,
    result,
  );
  // Mostra o erro e libera "Continuar" só com número válido e pelo menos 1 serviço.
  function updateGate() {
    const msg = phoneError();
    error.textContent = msg;
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    const next = foot.querySelector('.booking__next');
    if (next) next.disabled = !step1Ready();
  }

  // Serviços: cartões que ligam e desligam (dá para juntar, até o limite da config).
  const max = CONFIG.maxServicesPerBooking;
  const counter = h('p', { class: 'svc-pick__count', 'aria-live': 'polite' });
  const updateCounter = () => {
    const sum = servicesSummary(state.services);
    counter.replaceChildren(
      h('span', { text: `${state.services.length} de ${Math.min(max, CONFIG.services.length)} selecionados` }),
      state.services.length ? h('strong', { text: `Total: ${sum.duration} min` }) : h('span', { class: 'svc-pick__need', text: 'Escolha pelo menos 1 serviço' }),
    );
    const next = foot.querySelector('.booking__next');
    if (next) next.disabled = !step1Ready();
    for (const box of services.querySelectorAll('input')) box.disabled = !box.checked && state.services.length >= max;
  };
  const services = h(
    'fieldset',
    { class: 'choice-group svc-pick' },
    h('legend', { text: 'Serviços (pode marcar mais de um)' }),
    ...CONFIG.services.map((s) =>
      h(
        'label',
        { class: 'choice choice--toggle', for: `service-${s.id}` },
        h('input', {
          type: 'checkbox',
          name: 'service',
          id: `service-${s.id}`,
          value: s.id,
          checked: state.services.includes(s.id),
          onchange: (e) => {
            const on = new Set(state.services);
            if (e.target.checked) on.add(s.id);
            else on.delete(s.id);
            state.services = normalizeServiceIds([...on]) || [];
            state.repeating = false;
            updateCounter();
          },
        }),
        h('span', { class: 'choice__box' }, h('span', { class: 'choice__check', 'aria-hidden': 'true' }), h('span', { class: 'choice__name', text: s.name }), h('span', { class: 'choice__meta', text: `${s.duration} min` })),
      ),
    ),
    counter,
  );

  const barbers = h(
    'fieldset',
    { class: 'choice-group choice-group--barbers' },
    h('legend', { text: 'Barbeiro' }),
    choice('barber', 'any', state.barberId === 'any', [h('span', { class: 'choice__avatar choice__avatar--any', 'aria-hidden': 'true', text: '?' }), h('span', { class: 'choice__name', text: 'Qualquer barbeiro' }), h('span', { class: 'choice__meta', text: 'o primeiro livre' })], () => (state.barberId = 'any'), true),
    ...CONFIG.barbers.map((b) =>
      choice('barber', b.id, state.barberId === b.id, [h('img', { class: 'choice__avatar', src: photoUrl(b), width: '40', height: '40', alt: '' }), h('span', { class: 'choice__name', text: b.name }), h('span', { class: 'choice__meta', text: b.specialty })], () => (state.barberId = b.id), true),
    ),
  );

  fill(body, h('h3', { class: 'booking__h', tabindex: '-1', text: SOLO ? 'Escolha o serviço' : 'Escolha o serviço e o barbeiro' }), recog, services, SOLO ? null : barbers);
  updateRecognition(result);
  footButtons(h('span'), continueBtn());
  updateCounter();
  updateGate();
}

function choice(name, value, checked, content, onchange, withPhoto = false) {
  const id = `${name}-${value}`;
  return h(
    'label',
    { class: 'choice', for: id },
    h('input', { type: 'radio', name, id, value, checked, onchange }),
    h('span', { class: `choice__box${withPhoto ? ' choice__box--photo' : ''}` }, ...content),
  );
}

function updateRecognition(box) {
  if (!identifiedFor(state.lookup)) {
    if (me && normalizePhone(state.lookup)) return box.replaceChildren(h('p', { class: 'recog__hint', text: 'Outro número? Tudo bem: é só seguir.' }));
    return box.replaceChildren(normalizePhone(state.lookup) ? h('p', { class: 'recog__hint', text: 'Já marcou antes? Na hora de confirmar, use a mesma senha.' }) : null);
  }
  const first = firstName(me.client.name);
  const last = lastAttended(me.appointments);
  if (!last) return box.replaceChildren(h('div', { class: 'welcome' }, h('p', { class: 'welcome__title', text: `Bem-vindo de volta, ${first}!` })));
  const label = servicesSummary(last.services).label;
  box.replaceChildren(
    h(
      'div',
      { class: 'welcome' },
      h('p', { class: 'welcome__title', text: `Bem-vindo de volta, ${first}!` }),
      h('p', { text: `Seu último serviço foi ${label}${SOLO ? '' : ` com ${barberName(solo.id)}`}. Quer repetir?` }),
      h(
        'div',
        { class: 'welcome__actions' },
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', onclick: () => repeatLast(last.services) }, `Repetir ${label}`),
        h('button', { class: 'btn btn--sm', type: 'button', onclick: () => box.replaceChildren(h('p', { class: 'recog__hint', text: `Beleza, ${first}. Escolha abaixo.` })) }, 'Escolher outro'),
      ),
    ),
  );
}

function firstName(name) {
  return String(name).split(' ')[0];
}

function repeatLast(services) {
  state.services = normalizeServiceIds(services) || ['corte'];
  state.repeating = true;
  state.dateKey = null;
  state.time = null;
  state.name = me.client.name;
  state.phone = formatPhone(me.client.phone);
  toStep2(); // a disponibilidade é recalculada ao montar o passo 2
}

// Garante dia e horário válidos (recalcula sempre a partir do DataStore).
function ensureSelection() {
  const days = store.getBookingDays();
  const slotsOf = (key) => store.getAvailableSlots({ dateKey: key, serviceIds: state.services, barberId: state.barberId });
  if (!state.dateKey || !days.includes(state.dateKey) || !slotsOf(state.dateKey).length) {
    state.dateKey = days.find((k) => slotsOf(k).length) || days[0];
    state.time = null;
    state.month = null;
  }
  const slots = state.dateKey ? slotsOf(state.dateKey) : [];
  if (!slots.some((s) => s.time === state.time)) state.time = slots[0]?.time ?? null;
  state.slotBarberId = slots.find((s) => s.time === state.time)?.barberId ?? null;
  return { days, slots, slotsOf };
}

// Calendário em grade, por mês: só os 30 dias corridos a partir de hoje.
// Fechado, lotado ou fora da janela = desativado.
const WEEK_HEAD = [['D', 'Domingo'], ['S', 'Segunda'], ['T', 'Terça'], ['Q', 'Quarta'], ['Q', 'Quinta'], ['S', 'Sexta'], ['S', 'Sábado']];
function calendar(days, slotsOf) {
  const today = store.todayKey;
  const months = windowMonths(today);
  if (!state.month || !months.includes(state.month)) state.month = monthOf(state.dateKey || today);
  const idx = months.indexOf(state.month);
  const openSet = new Set(days);
  const goMonth = (n) => {
    state.month = months[idx + n];
    render();
    body.querySelector('.cal__nav [data-dir="' + (n > 0 ? 'next' : 'prev') + '"]')?.focus();
  };
  const m = Number(state.month.slice(5, 7));
  const head = h(
    'div',
    { class: 'cal__nav' },
    h('button', { class: 'cal__arrow', type: 'button', 'data-dir': 'prev', disabled: idx <= 0, 'aria-label': idx > 0 ? `Mês anterior, ${monthLabel(months[idx - 1])}` : 'Mês anterior', onclick: () => goMonth(-1) }, icon('back', 20)),
    h('p', { class: 'cal__title', 'aria-live': 'polite', text: monthLabel(state.month) }),
    h('button', { class: 'cal__arrow', type: 'button', 'data-dir': 'next', disabled: idx >= months.length - 1, 'aria-label': idx < months.length - 1 ? `Próximo mês, ${monthLabel(months[idx + 1])}` : 'Próximo mês', onclick: () => goMonth(1) }, icon('arrow', 20)),
  );
  const cells = [];
  for (const week of monthGrid(state.month)) {
    for (const key of week) {
      if (!key) {
        cells.push(h('span', { class: 'cal__blank', 'aria-hidden': 'true' }));
        continue;
      }
      const d = Number(key.slice(8));
      const inWindow = inBookingWindow(key, today);
      const open = openSet.has(key);
      const n = open ? slotsOf(key).length : 0;
      const status = !inWindow ? (key < today ? 'já passou' : 'ainda não abriu') : !open ? 'fechado' : n ? `${n} ${n === 1 ? 'horário livre' : 'horários livres'}` : 'lotado';
      cells.push(
        h(
          'button',
          {
            class: `cal__day${key === today ? ' is-today' : ''}${inWindow && open && !n ? ' is-full' : ''}`,
            type: 'button',
            disabled: !n,
            'aria-pressed': String(state.dateKey === key),
            'aria-label': `${WEEKDAYS[parseDateKey(key).getDay()]}, ${d} de ${MONTHS[m - 1].toLowerCase()}${key === today ? ', hoje' : ''}: ${status}`,
            onclick: () => {
              state.dateKey = key;
              state.time = null;
              render();
              body.querySelector('.time-grid')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            },
          },
          h('span', { text: String(d) }),
        ),
      );
    }
  }
  const { last } = bookingWindow(today);
  const lastLabel = `${shortDate(last)}${last.slice(0, 4) !== today.slice(0, 4) ? `/${last.slice(0, 4)}` : ''}`;
  return h(
    'div',
    { class: 'cal', role: 'group', 'aria-label': `Dia, ${monthLabel(state.month)}` },
    head,
    h('div', { class: 'cal__week', 'aria-hidden': 'true' }, ...WEEK_HEAD.map(([s, t]) => h('span', { title: t, text: s }))),
    h('div', { class: 'cal__grid' }, ...cells),
    h('p', { class: 'cal__legend', text: `Dá para marcar até ${lastLabel}. Dias apagados: fechado, lotado ou fora do prazo.` }),
  );
}

// Passo 2: calendário do mês + horário
function renderStep2() {
  const { days, slots, slotsOf } = ensureSelection();
  const service = servicesSummary(state.services);

  const head = h(
    'div',
    { class: 'pick-summary' },
    h('p', {}, h('strong', { text: service.label }), ` · ${service.duration} min`),
    h('button', { class: 'linklike', type: 'button', onclick: () => goTo(1) }, state.services.length > 1 ? 'Trocar serviços' : 'Trocar serviço'),
  );
  const repeatNote = state.repeating ? h('p', { class: 'note-strong', text: `Repetindo ${service.label}.` }) : null;

  const barberRow = h(
    'div',
    { class: 'chip-row', role: 'group', 'aria-label': 'Profissional' },
    ...[{ id: 'any', name: 'Qualquer' }, ...CONFIG.barbers].map((b) =>
      h(
        'button',
        {
          class: `chip${b.photo ? '' : ' chip--text'}`,
          type: 'button',
          'aria-pressed': String(state.barberId === b.id),
          onclick: () => {
            state.barberId = b.id;
            state.time = null;
            render();
          },
        },
        b.photo ? h('img', { class: 'chip__avatar', src: photoUrl(b), width: '34', height: '34', alt: '' }) : null,
        b.name,
      ),
    ),
  );

  const grid = slots.length
    ? h(
        'div',
        { class: 'time-grid', role: 'group', 'aria-label': `Horários livres, ${dayLabel(state.dateKey)}` },
        ...slots.map((s) =>
          h(
            'button',
            {
              class: 'time',
              type: 'button',
              'aria-pressed': String(state.time === s.time),
              onclick: () => {
                state.time = s.time;
                render();
              },
            },
            h('span', { class: 'time__t', text: s.time }),
            state.barberId === 'any' ? h('span', { class: 'time__who', text: barberName(s.barberId) }) : null,
          ),
        ),
      )
    : h('p', { class: 'recog__hint', text: SOLO ? 'Sem horário livre nos próximos 30 dias para esse serviço. Tente um serviço mais curto.' : 'Sem horário livre nos próximos dias para essa escolha. Tente outro barbeiro.' });

  const isToday = state.dateKey === store.todayKey;
  const clock = store.getClock();
  fill(
    body,
    h('h3', { class: 'booking__h', tabindex: '-1', text: 'Escolha o dia e o horário' }),
    head,
    repeatNote,
    SOLO ? null : h('p', { class: 'mini-label', text: 'Profissional' }),
    SOLO ? null : barberRow,
    h('p', { class: 'mini-label', text: 'Dia' }),
    calendar(days, slotsOf),
    h('p', { class: 'mini-label' }, state.dateKey ? `Horário · ${dayLabel(state.dateKey)} ` : 'Horário ', clock.simulated ? h('span', { class: 'tag tag--sim', text: 'agenda simulada' }) : null),
    isToday && clock.simulated ? h('p', { class: 'note', text: `Hoje a demo considera que agora são ${CONFIG.demo.virtualTime} (horário simulado).` }) : null,
    grid,
    state.time ? h('p', { class: 'selected-line' }, 'Selecionado: ', h('strong', { text: `${dayLabel(state.dateKey)} às ${state.time}` }), state.barberId === 'any' && state.slotBarberId ? ` com ${barberName(state.slotBarberId)}` : '') : null,
  );
  const next = continueBtn();
  if (!state.time) next.disabled = true;
  footButtons(backBtn(1), next);
}

// Passo 3: dados + observações + senha + resumo + confirmação
function renderStep3() {
  ensureSelection();
  const service = servicesSummary(state.services);
  if (!state.phone && normalizePhone(state.lookup)) state.phone = formatPhone(state.lookup);
  const who = state.barberId === 'any' ? `${barberName(state.slotBarberId)} (escolhido automaticamente)` : barberName(state.barberId);

  const err = (k) => (state.errors[k] ? h('p', { class: 'field-error', id: `err-${k}`, text: state.errors[k] }) : null);
  const described = (k, ...ids) => [state.errors[k] ? `err-${k}` : null, ...ids].filter(Boolean).join(' ') || null;
  const nameInput = h('input', { class: 'input', id: 'bk-name', type: 'text', autocomplete: 'name', maxlength: '40', value: state.name, 'aria-invalid': state.errors.name ? 'true' : null, 'aria-describedby': described('name'), oninput: (e) => (state.name = e.target.value) });
  const phoneInput = h('input', { class: 'input', id: 'bk-phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '(21) 99999-0000', value: state.phone, 'aria-invalid': state.errors.phone ? 'true' : null, 'aria-describedby': described('phone'), oninput: (e) => ((state.phone = e.target.value), updatePinField()) });

  // Observações (opcional, até NOTES_MAX caracteres, com contador).
  const count = h('small', { class: 'notes__count', id: 'bk-notes-count', 'aria-live': 'polite' });
  const notes = h('textarea', {
    class: 'input notes__input',
    id: 'bk-notes',
    rows: '3',
    maxlength: String(NOTES_MAX),
    placeholder: 'Digite aqui...',
    'aria-invalid': state.errors.notes ? 'true' : null,
    'aria-describedby': described('notes', 'bk-notes-count'),
    oninput: (e) => {
      // Corta no limite de caracteres reais (emoji conta 1).
      const chars = Array.from(e.target.value);
      if (chars.length > NOTES_MAX) e.target.value = chars.slice(0, NOTES_MAX).join('');
      state.notes = e.target.value;
      updateCount();
    },
  });
  notes.value = state.notes;
  const updateCount = () => {
    const n = charCount(state.notes);
    count.textContent = `${n}/${NOTES_MAX}`;
    count.classList.toggle('is-full', n >= NOTES_MAX);
  };
  updateCount();

  // Senha de 4 a 6 números: some se o aparelho já está identificado com este WhatsApp.
  const pinBox = h('div', { class: 'pin-box' });
  function updatePinField() {
    if (identifiedFor(state.phone)) {
      pinBox.replaceChildren(
        h('p', { class: 'pin-box__ok' }, icon('check', 18), h('span', { text: `Você está identificado como ${firstName(me.client.name)}. Não precisa de senha.` })),
      );
      return;
    }
    const pin = h('input', {
      class: 'input pin-box__input',
      id: 'bk-pin',
      type: 'password',
      inputmode: 'numeric',
      autocomplete: 'off',
      pattern: '[0-9]*',
      maxlength: String(PIN.max),
      value: state.pin,
      'aria-invalid': state.errors.pin ? 'true' : null,
      'aria-describedby': described('pin', 'bk-pin-help'),
      oninput: (e) => {
        e.target.value = e.target.value.replace(/\D/g, '').slice(0, PIN.max);
        state.pin = e.target.value;
      },
    });
    pinBox.replaceChildren(
      h('div', { class: 'field' },
        h('label', { for: 'bk-pin' }, `Senha (${PIN.min} a ${PIN.max} números) `, h('span', { class: 'req', 'aria-hidden': 'true', text: '*' })),
        pin,
        err('pin'),
        h('small', { id: 'bk-pin-help', text: 'Primeira vez? Crie uma senha agora. Já marcou antes? Use a mesma. Ela abre "Meus cortes", com seus horários e histórico. Esqueceu? Peça ao barbeiro para redefinir.' }),
      ),
    );
  }
  updatePinField();

  const terms = h(
    'div',
    { class: 'consent' },
    h(
      'label',
      { class: 'check', for: 'bk-terms' },
      h('input', { type: 'checkbox', id: 'bk-terms', required: true, checked: state.acceptTerms, 'aria-invalid': state.errors.terms ? 'true' : null, 'aria-describedby': state.errors.terms ? 'err-terms' : null, onchange: (e) => (state.acceptTerms = e.target.checked) }),
      h('span', {}, 'Li e aceito os ', h('a', { href: termsHref(base, branding), target: '_blank', rel: 'noopener noreferrer', text: 'Termos de Serviço' }), ' (abre em nova aba)'),
    ),
    err('terms'),
    h(
      'label',
      { class: 'check', for: 'bk-consent' },
      h('input', { type: 'checkbox', id: 'bk-consent', checked: state.consentWhatsapp, onchange: (e) => (state.consentWhatsapp = e.target.checked) }),
      h('span', { text: 'Aceito receber avisos desta barbearia pelo WhatsApp (opcional, dá para sair quando quiser)' }),
    ),
    h(
      'label',
      { class: 'check', for: 'bk-remember' },
      h('input', { type: 'checkbox', id: 'bk-remember', checked: state.remember, onchange: (e) => (state.remember = e.target.checked) }),
      h('span', { text: 'Lembrar meu acesso neste aparelho (não marque em celular emprestado)' }),
    ),
  );

  fill(
    body,
    h('h3', { class: 'booking__h', tabindex: '-1', text: 'Seus dados' }),
    h('div', { class: 'field' }, h('label', { for: 'bk-name', text: 'Nome' }), nameInput, err('name')),
    h('div', { class: 'field' }, h('label', { for: 'bk-phone', text: 'WhatsApp' }), phoneInput, err('phone'), ONLINE ? null : h('small', { text: 'Na demo, os dados ficam salvos só neste aparelho. Nenhuma mensagem é enviada.' })),
    h('div', { class: 'field notes' }, h('div', { class: 'notes__head' }, h('label', { for: 'bk-notes', text: 'Observações (opcional)' }), count), notes, err('notes')),
    pinBox,
    h(
      'dl',
      { class: 'summary' },
      h('dt', { text: state.services.length > 1 ? 'Serviços' : 'Serviço' }), h('dd', { text: service.label }),
      h('dt', { text: 'Profissional' }), h('dd', { text: who }),
      h('dt', { text: 'Dia e horário' }), h('dd', { text: `${dayLabel(state.dateKey)} às ${state.time}` }),
      h('dt', { text: 'Duração' }), h('dd', { text: `${service.duration} min (até ${endTime(state.time, service.duration)})` }),
    ),
    terms,
  );
  footButtons(backBtn(2), continueBtn('Confirmar agendamento'));
}

const PIN_FIELD_REASONS = new Set(['senha-nova', 'senha-errada', 'bloqueado']);
const SLOT_REASONS = new Set(['ocupado', 'passou', 'fora-da-janela', 'bloqueio', 'fechado', 'fora-do-expediente']);

async function confirmBooking() {
  const errors = {};
  if (String(state.name).trim().length < 2) errors.name = 'Informe seu nome.';
  if (!normalizePhone(state.phone)) errors.phone = 'Informe um WhatsApp válido com DDD.';
  if (charCount(sanitizeNotes(state.notes, Infinity)) > NOTES_MAX) errors.notes = `As observações podem ter até ${NOTES_MAX} caracteres.`;
  const useToken = identifiedFor(state.phone);
  if (!useToken && !isValidPin(state.pin, PIN)) errors.pin = `Digite uma senha de ${PIN.min} a ${PIN.max} números.`;
  if (!state.acceptTerms) errors.terms = 'Para marcar, marque que leu e aceita os Termos de Serviço.';
  state.errors = errors;
  if (Object.keys(errors).length) {
    renderStep3();
    body.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }
  const btn = foot.querySelector('.booking__next');
  state.busy = true;
  if (btn) {
    btn.disabled = true;
    btn.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Confirmando…');
  }
  let r;
  try {
    r = await store.createAppointment({
      serviceIds: state.services,
      barberId: state.barberId,
      dateKey: state.dateKey,
      time: state.time,
      clientName: state.name,
      phone: state.phone,
      requirePhone: true,
      acceptTerms: state.acceptTerms,
      consentWhatsapp: state.consentWhatsapp,
      notes: state.notes,
      pin: useToken ? undefined : state.pin,
      clientToken: useToken ? me.token : undefined,
      source: 'site',
    });
  } catch {
    r = { ok: false, reason: 'rede', message: 'Sem conexão com a agenda. Confira a internet e tente de novo.' };
  }
  state.busy = false;
  if (!r.ok) {
    if (PIN_FIELD_REASONS.has(r.reason)) {
      state.errors = { pin: r.message };
      state.pin = '';
      renderStep3();
      body.querySelector('#bk-pin')?.focus();
      return;
    }
    if (r.reason === 'observacoes') {
      state.errors = { notes: r.message };
      renderStep3();
      return;
    }
    toast(r.message || 'Não deu para marcar. Escolha outro horário.', 'error');
    if (SLOT_REASONS.has(r.reason)) {
      state.time = null;
      await toStep2();
    } else renderStep3();
    return;
  }
  state.result = { ...r.appointment, notes: sanitizeNotes(state.notes, NOTES_MAX) };
  // O aparelho fica identificado: "Meus cortes" abre sem senha (lembrado só se marcou "Lembrar").
  if (r.token) {
    saveClientToken(r.token, state.remember);
    loadMe(r.token).then(renderMyCuts).catch(() => {});
  }
  goTo('done');
}

function renderDone() {
  const a = state.result;
  const service = servicesSummary(a.services);
  fill(
    body,
    h(
      'div',
      { class: 'done' },
      h('span', { class: 'done__icon' }, icon('check', 36)),
      h('h3', { class: 'booking__h done__title', tabindex: '-1', text: 'Horário marcado!' }),
      h('p', { class: 'done__line' }, h('strong', { text: `${dayLabel(a.dateKey)} às ${a.time}` })),
      h('p', { class: 'done__line', text: `${service.label} com ${barberName(a.barberId)} · ${service.duration} min` }),
      a.notes ? h('p', { class: 'done__notes' }, h('strong', { text: 'Observações: ' }), h('span', { text: a.notes })) : null,
      h('p', { class: 'note' }, `Pronto, ${firstName(a.clientName || state.name)}. Seus horários ficam em `, h('button', { class: 'linklike', type: 'button', onclick: () => (dialog.close(), openMyCuts()) }, 'Meus cortes'), '.'),
      notifyBarber(a, service),
    ),
  );
  footButtons(h('span'), h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Fechar'));
}

// Aviso ao barbeiro: abre o WhatsApp com a mensagem pronta. Nada é enviado sozinho.
// Com barbers[].whatsapp preenchido, abre a conversa com ele; vazio (demo), abre sem destinatário.
function notifyBarber(a, service) {
  const barber = getBarber(a.barberId) || solo;
  const number = String(barber.whatsapp || '').replace(/\D/g, '');
  const text = barberNoticeText({ clientName: a.clientName || state.name, services: service.label, day: dayLabel(a.dateKey), time: a.time, phone: formatPhone(a.phone || state.phone), notes: a.notes });
  const href = number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : waShareUrl(text);
  return h(
    'div',
    { class: 'notify' },
    h('a', { class: 'btn btn--primary btn--block notify__btn', id: 'notify-barber', href, target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 20), 'Avisar o barbeiro no WhatsApp'),
    number
      ? h('p', { class: 'note', text: 'Abre a conversa com o barbeiro com a mensagem pronta. Você só toca em enviar.' })
      : h('p', { class: 'note notify__sim' }, h('span', { class: 'tag tag--sim', text: ONLINE ? 'Sem número' : 'Simulação' }), ONLINE ? ' O WhatsApp do barbeiro não está cadastrado: escolha o contato ao abrir.' : ' Na versão real abre a conversa com o WhatsApp do barbeiro. Nada é enviado automaticamente.'),
  );
}

// ---------- Meus cortes (janela) ----------
// A página não mostra "Meus cortes": os botões [data-mycuts] abrem a janela #mycuts,
// com o login (WhatsApp + senha) e, depois de entrar, os próximos horários e o histórico.
const cutsDialog = $('#mycuts');
const cutsBody = $('#my-cuts');

function openMyCuts() {
  if (dialog.open) dialog.close();
  safeRender('#my-cuts', renderMyCuts, ONLINE ? retryInit : resetAndRender, ONLINE ? 'Tentar de novo' : undefined);
  if (!cutsDialog.open) cutsDialog.showModal();
  cutsBody.scrollTop = 0;
  focusMyCuts();
}

// Foco no primeiro campo do login; logado, no título da janela (sem abrir o teclado no celular).
function focusMyCuts() {
  const field = cutsBody.querySelector('#mc-phone');
  if (field) field.focus({ preventScroll: true });
  else cutsDialog.querySelector('.booking__close')?.focus({ preventScroll: true });
}

cutsDialog.querySelector('[data-close]').append(icon('close', 22));
cutsDialog.querySelector('[data-close]').addEventListener('click', () => cutsDialog.close());
// Clique no fundo escuro fecha (como Esc).
cutsDialog.addEventListener('click', (e) => {
  if (e.target === cutsDialog) cutsDialog.close();
});
for (const btn of document.querySelectorAll('[data-mycuts]')) btn.addEventListener('click', openMyCuts);

const CLIENT_STATUS = { marcado: 'Marcado', atendido: 'Atendido', cancelado: 'Cancelado', faltou: 'Falta' };
const fullDate = (key) => {
  const d = parseDateKey(key);
  return `${WEEKDAYS[d.getDay()]}, ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};

function cutItem(a) {
  const sum = servicesSummary(a.services);
  return h(
    'li',
    { class: `cut cut--${a.status}` },
    h('div', { class: 'cut__when' }, h('strong', { text: fullDate(a.dateKey) }), h('span', { text: `${a.time} às ${endTime(a.time, a.duration)}` })),
    h('p', { class: 'cut__what', text: sum.label }),
    h('span', { class: `tag cut__status cut__status--${a.status}`, text: CLIENT_STATUS[a.status] || a.status }),
    a.notes ? h('p', { class: 'cut__notes' }, h('span', { class: 'cut__notes-label', text: 'Observações: ' }), h('span', { text: a.notes })) : null,
  );
}

function renderMyCuts() {
  const box = $('#my-cuts');
  if (!box) return;
  if (!store) return fill(box, loadingBox('Carregando…'));
  // O texto "Entre com o WhatsApp e a senha" só aparece antes de entrar.
  const lead = $('.mycuts-dlg__lead');
  if (lead) lead.hidden = Boolean(me);
  if (!me) return renderMyCutsLogin(box);
  const today = me.todayKey || store.todayKey;
  const list = me.appointments || [];
  const upcoming = list.filter((a) => a.status === 'marcado' && a.dateKey >= today).sort((a, b) => (a.dateKey + a.time).localeCompare(b.dateKey + b.time));
  const past = list.filter((a) => !(a.status === 'marcado' && a.dateKey >= today)).sort((a, b) => (b.dateKey + b.time).localeCompare(a.dateKey + a.time));
  fill(
    box,
    h(
      'div',
      { class: 'mycuts__who' },
      h('p', {}, 'Olá, ', h('strong', { text: firstName(me.client.name) }), '!'),
      h('button', { class: 'btn btn--sm mycuts__logout', type: 'button', onclick: logoutClient }, 'Sair'),
    ),
    h('h3', { class: 'mycuts__h', text: `Próximos (${upcoming.length})` }),
    upcoming.length ? h('ul', { class: 'cuts' }, ...upcoming.map(cutItem)) : h('p', { class: 'mycuts__empty' }, 'Nenhum horário marcado. ', h('button', { class: 'linklike', type: 'button', onclick: () => (cutsDialog.close(), openBooking({})) }, 'Agendar agora')),
    h('h3', { class: 'mycuts__h', text: `Anteriores (${past.length})` }),
    past.length ? h('ul', { class: 'cuts' }, ...past.map(cutItem)) : h('p', { class: 'mycuts__empty', text: 'Nada por aqui ainda.' }),
  );
}

function renderMyCutsLogin(box) {
  const err = h('p', { class: 'field-error', id: 'mc-error', role: 'alert' });
  const phone = h('input', { class: 'input', id: 'mc-phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '(21) 99999-0000', required: true, 'aria-describedby': 'mc-error' });
  const pin = h('input', { class: 'input', id: 'mc-pin', type: 'password', inputmode: 'numeric', autocomplete: 'current-password', pattern: '[0-9]*', maxlength: String(PIN.max), required: true, 'aria-describedby': 'mc-error mc-help', oninput: (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, PIN.max)) });
  const remember = h('input', { type: 'checkbox', id: 'mc-remember' });
  const submit = h('button', { class: 'btn btn--block mycuts__submit', type: 'submit' }, 'Ver meus cortes');
  const form = h(
    'form',
    {
      class: 'mycuts__form',
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        err.textContent = '';
        if (!normalizePhone(phone.value)) return ((err.textContent = 'Informe seu WhatsApp com DDD.'), phone.focus());
        if (!isValidPin(pin.value, PIN)) return ((err.textContent = `A senha tem de ${PIN.min} a ${PIN.max} números.`), pin.focus());
        submit.disabled = true;
        submit.replaceChildren(h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Entrando…');
        let r;
        try {
          r = await store.clientLogin(phone.value, pin.value);
          if (r.ok) {
            saveClientToken(r.token, remember.checked);
            await loadMe(r.token);
          }
        } catch {
          r = { ok: false, message: 'Sem conexão. Confira a internet e tente de novo.' };
        }
        if (!r.ok || !me) {
          submit.disabled = false;
          submit.textContent = 'Ver meus cortes';
          err.textContent = r.message || 'Não deu para entrar agora.';
          pin.value = '';
          pin.focus();
          return;
        }
        renderMyCuts();
        cutsBody.scrollTop = 0;
        focusMyCuts();
      },
    },
    h('div', { class: 'field' }, h('label', { for: 'mc-phone', text: 'Seu WhatsApp' }), phone),
    h('div', { class: 'field' }, h('label', { for: 'mc-pin', text: 'Senha' }), pin, h('small', { id: 'mc-help', text: `A senha de ${PIN.min} a ${PIN.max} números que você criou no primeiro agendamento. Esqueceu? Peça ao barbeiro para redefinir.` })),
    h('label', { class: 'check', for: 'mc-remember' }, remember, h('span', { text: 'Lembrar neste aparelho' })),
    err,
    submit,
    ONLINE ? null : h('p', { class: 'note', text: `Na demo: ${CONFIG.demo.sampleClientPhone}, senha ${CONFIG.demo.sampleClientPin}.` }),
  );
  fill(box, form);
}

async function logoutClient() {
  const token = me?.token;
  me = null;
  clearClientToken();
  renderMyCuts();
  focusMyCuts();
  try {
    if (token) await store.clientLogout(token);
  } catch {
    /* o aparelho já esqueceu o acesso */
  }
  toast('Você saiu de "Meus cortes" neste aparelho.');
}

// ---------- Inicialização ----------
for (const btn of document.querySelectorAll('[data-book]')) btn.addEventListener('click', () => openBooking({}));

// Demo: "Reiniciar demo". Online não existe.
function resetAndRender() {
  try {
    store.resetDemo();
  } catch (err) {
    console.error(err);
  }
  me = null;
  clearClientToken();
  renderPage();
  toast('Demo reiniciada.');
}

function renderPage() {
  safeRender('#service-list', renderServices, ONLINE ? null : resetAndRender);
  safeRender('#gallery', renderGallery, ONLINE ? null : resetAndRender);
  safeRender('#barbeiro .pro__info', renderTeam, ONLINE ? null : resetAndRender);
  if (store) safeRender('#hero-slots', renderHeroSlots, ONLINE ? retryInit : resetAndRender, ONLINE ? 'Tentar de novo' : undefined);
  safeRender('#my-cuts', renderMyCuts, ONLINE ? retryInit : resetAndRender, ONLINE ? 'Tentar de novo' : undefined);
}

let ready = null;
function retryInit() {
  init();
}

// Abre a fonte de dados (online: baixa o supabase-js e os horários ocupados) e desenha o que depende dela.
function init() {
  fill($('#hero-slots'), loadingBox('Carregando horários…'));
  ready = (async () => {
    store ||= await openStore({ role: 'site' });
    await store.ready();
    return store;
  })();
  ready
    .then(async () => {
      startSync();
      if (!store.persistent) toast('Este navegador não deixou salvar dados: a demo funciona, mas reinicia ao recarregar.', 'error', 6000);
      safeRender('#hero-slots', renderHeroSlots, ONLINE ? retryInit : resetAndRender, ONLINE ? 'Tentar de novo' : undefined);
      try {
        await loadMe();
      } catch {
        /* sem conexão: "Meus cortes" mostra o formulário */
      }
      safeRender('#my-cuts', renderMyCuts, ONLINE ? retryInit : resetAndRender, ONLINE ? 'Tentar de novo' : undefined);
    })
    .catch((err) => {
      console.error('[site] agenda não carregou:', err);
      fill($('#hero-slots'), errorBox('Não deu para carregar os horários.', retryInit));
      fill($('#my-cuts'), errorBox('Não deu para carregar.', retryInit));
    });
  return ready;
}

renderPage();
safeRender('#footer-address', renderFooter);
safeRender('#map-address', renderMap);
mountGbaFooter({ branding, base });
setupBarberMotion(document.querySelector('#barbeiro'));
init();
markReady();
// Links antigos para /#meus-cortes abrem a janela de "Meus cortes".
if (window.location.hash === '#meus-cortes') openMyCuts();

// Outra aba (demo) ou volta para a página (online): relê a agenda e redesenha.
let syncing = false;
function startSync() {
  if (syncing) return;
  syncing = true;
  setupSync(store, () => {
    safeRender('#hero-slots', renderHeroSlots, ONLINE ? retryInit : resetAndRender, ONLINE ? 'Tentar de novo' : undefined);
    if (dialog.open && state && state.step === 2 && !state.busy) render();
  });
}
