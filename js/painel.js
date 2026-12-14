// Painel do barbeiro (/painel/): PIN, janela Valores, busca por cliente, KPIs do dia,
// agenda (tabela no computador, lista de cartões no celular) e clientes sumidos.
// Tudo lido e escrito via DataStore. "Reiniciar demo" fica na barra de demonstração do topo.

import { CONFIG, getBarber, formatBRL, servicesSummary } from './config.js?v=9';
import { apptLabel, apptPrice, badgeText, isUnseen, isWalkIn, unseenCountByBarber, unseenCountByDay } from './insights.js?v=9';
import { LocalDataStore, fitFormReady, parsePrice } from './store.js?v=9';
import { resolveBranding, withBranding } from './branding.js?v=9';
import { checkInterval, fitNote, gridTimes, overlapGroups, overlappingIds } from './availability.js?v=9';
import { h, icon, mountDemoBanner, toast, setupSync, safeSession, applyBranding, siteBase, safeRender, markReady } from './ui.js?v=9';
import { renderValues } from './valores.js?v=9';
import { mountGbaFooter } from './gba.js?v=9';
import { tapBounce } from './motion.js?v=9';
import { relativeDayLabel, shortDate, minToTime, timeToMin, waShareUrl, formatPhone, normalizePhone } from './utils.js?v=9';

const store = new LocalDataStore();
const session = safeSession();
const branding = resolveBranding({ search: window.location.search, session });
const base = siteBase();
const $ = (sel) => document.querySelector(sel);
const UNLOCK_KEY = 'cadeiraum.painel';

applyBranding(branding);
mountDemoBanner({ current: 'painel', branding, base, onReset: () => resetAll() });
mountGbaFooter({ branding, base });

const ui = {
  // Filtro da tabela: 'all' ou id do barbeiro. No celular começa num barbeiro só (coluna inteira na tela).
  barberId: window.matchMedia('(max-width: 767px)').matches ? CONFIG.barbers[0].id : 'all',
  dateKey: store.todayKey,
  highlightId: new URLSearchParams(window.location.search).get('ag'),
  query: '',
};

const barberName = (id) => getBarber(id)?.name ?? '';
const firstName = (n) => String(n).split(' ')[0];
const siteUrl = () => `${window.location.origin}${withBranding(base, branding.custom)}`;

// ---------- PIN ----------
let pin = '';
function isUnlocked() {
  if (store.getSettings().keepPanelOpen) return true;
  try {
    return session?.getItem(UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}
function unlock() {
  const keep = $('#keep-open');
  if (keep?.checked) store.updateSettings({ keepPanelOpen: true });
  try {
    session?.setItem(UNLOCK_KEY, '1');
  } catch {
    /* sem sessão: vale só nesta página */
  }
  $('#gate').hidden = true;
  $('#app').hidden = false;
  startApp();
}
function renderDots() {
  [...$('#pin-dots').children].forEach((d, i) => d.classList.toggle('is-on', i < pin.length));
  $('#pin-status').textContent = `${pin.length} de 4 dígitos`;
}
function pressDigit(d) {
  if (pin.length >= 4) return;
  pin += d;
  $('#pin-error').textContent = '';
  renderDots();
  if (pin.length === 4) {
    if (pin === CONFIG.demo.pin) unlock();
    else {
      $('#pin-error').textContent = 'PIN errado. Na demo, o PIN é 1234.';
      pin = '';
      setTimeout(renderDots, 150);
    }
  }
}
function backspace() {
  pin = pin.slice(0, -1);
  renderDots();
}
function buildKeypad() {
  const pad = $('#keypad');
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del']) {
    if (k === '') pad.append(h('span', { class: 'keypad__blank', 'aria-hidden': 'true' }));
    else if (k === 'del') pad.append(h('button', { class: 'keypad__key keypad__key--del', type: 'button', 'aria-label': 'Apagar', onclick: backspace }, icon('backspace', 26)));
    else pad.append(h('button', { class: 'keypad__key', type: 'button', onclick: () => pressDigit(k), text: k }));
  }
  document.addEventListener('keydown', (e) => {
    if (!$('#gate').hidden && /^[0-9]$/.test(e.key)) pressDigit(e.key);
    if (!$('#gate').hidden && e.key === 'Backspace') backspace();
  });
  $('#quick-enter').addEventListener('click', unlock);
  renderDots();
}

// ---------- KPIs ----------
function renderKpis() {
  const k = store.getKpis();
  const items = [
    ['Na agenda hoje', k.scheduled, ''],
    ['Atendidos hoje', k.done, ''],
    ['Faltas e cancelados', k.missedOrCanceled, k.missedOrCanceled ? 'kpi--alert' : ''],
    ['Clientes sumidos', k.absent, k.absent ? 'kpi--alert' : ''],
  ];
  $('#kpis').replaceChildren(...items.map(([label, value, cls]) => h('li', { class: `kpi ${cls}` }, h('span', { class: 'kpi__value', text: String(value) }), h('span', { class: 'kpi__label', text: label }))));
}

// ---------- Busca por nome do cliente ----------
const STATUS_TEXT = { marcado: 'Marcado', atendido: 'Atendido', faltou: 'Faltou', cancelado: 'Cancelado' };
function renderSearch() {
  const box = $('#search-results');
  $('#search-clear').hidden = !ui.query;
  if (!ui.query.trim()) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  const found = store.searchAppointments(ui.query);
  box.hidden = false;
  if (!found.length) {
    box.replaceChildren(h('li', { class: 'search__empty', text: 'Nenhum cliente encontrado' }));
    return;
  }
  box.replaceChildren(
    ...found.slice(0, 30).map((a) =>
      h(
        'li',
        {},
        h(
          'button',
          { class: 'search__item', type: 'button', onclick: () => goToAppointment(a) },
          h('span', { class: 'search__name', text: a.clientName }),
          h('span', { class: 'search__meta', text: `${relativeDayLabel(a.dateKey, store.todayKey)}, ${shortDate(a.dateKey)} às ${a.time} · ${apptLabel(a)} · ${barberName(a.barberId)}` }),
          h('span', { class: `tag status--${a.status}`, text: STATUS_TEXT[a.status] }),
        ),
      ),
    ),
  );
}

// Vai para o dia e o barbeiro do agendamento e destaca o cartão.
function goToAppointment(a) {
  ui.dateKey = a.dateKey;
  if (ui.barberId !== 'all') ui.barberId = a.barberId;
  ui.highlightId = a.id;
  store.markAppointmentSeen(a.id); // escolher o cliente na busca conta como "visto"
  renderAgenda(); // rola até o cartão, centraliza e pisca (ver flashAppointment)
}

// Destaque do resultado da busca: contorno vermelho de 3px + flash vermelho pulsando 3 vezes (~2 s),
// com a tela centralizada no cartão. Com movimento reduzido, contorno vermelho fixo até tocar em
// outro lugar. No celular, vibra rápido (quando o aparelho deixa).
let clearFlash = null;
function flashAppointment(el) {
  clearFlash?.();
  const cls = reduceMotion() ? 'is-found-static' : 'is-found';
  el.classList.remove('is-found', 'is-found-static');
  void el.offsetWidth;
  el.classList.add(cls);
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
  if (window.matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(60);
  const off = () => {
    el.classList.remove('is-found', 'is-found-static');
    document.removeEventListener('pointerdown', onOutside, true);
    clearFlash = null;
  };
  const onOutside = (e) => {
    if (!el.contains(e.target)) off();
  };
  if (cls === 'is-found') el.addEventListener('animationend', off, { once: true });
  else setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0);
  clearFlash = off;
}

// ---------- Agenda em tabela: linhas = horários, colunas = barbeiros ----------
const photoUrl = (b) => `${base}${b.photo}`;
const STATUS_LABEL = { marcado: 'Marcado', atendido: 'Atendido', faltou: 'Faltou', cancelado: 'Cancelado' };
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function visibleBarbers() {
  return ui.barberId === 'all' ? CONFIG.barbers : CONFIG.barbers.filter((b) => b.id === ui.barberId);
}

// Bolinha vermelha com número: agendamentos novos do site ainda não vistos (circular, para não
// confundir com o vermelho de cancelado/faltou). Pulsa uma vez quando o número sobe.
const shownBadges = new Map(); // chave da aba -> último número mostrado (para a pulsada)
let badgesReady = false;
function badge(key, n) {
  const text = badgeText(n);
  const prev = shownBadges.get(key) || 0;
  shownBadges.set(key, n);
  if (!text) return null;
  const pulse = badgesReady && n > prev && !reduceMotion();
  return h('span', { class: `nbadge${pulse ? ' is-pulse' : ''}`, 'aria-hidden': 'true', text });
}
const novosText = (n) => `${n} ${n === 1 ? 'agendamento novo' : 'agendamentos novos'}`;

// Abrir um dia NÃO marca nada como visto: a bolinha só desce quando o barbeiro clica no agendamento novo.
function openDay(key) {
  ui.dateKey = key;
  renderAgenda();
}

function renderFilters() {
  const days = store.getOpenDays();
  // Um dia fora das abas (resultado da busca, por exemplo) ganha uma aba própria.
  if (!ui.dateKey) ui.dateKey = days[0];
  if (!days.includes(ui.dateKey)) days.unshift(ui.dateKey);
  const all = store.getAppointments();
  const byDay = unseenCountByDay(all, ui.barberId);
  $('#day-tabs').replaceChildren(
    ...days.map((key) => {
      const n = byDay[key] || 0;
      const label = `${relativeDayLabel(key, store.todayKey)} ${shortDate(key)}`;
      return h(
        'button',
        { class: `day-btn${n ? ' has-badge' : ''}`, type: 'button', 'aria-pressed': String(ui.dateKey === key), 'aria-label': n ? `${label}, ${novosText(n)}` : label, onclick: () => openDay(key) },
        h('span', { class: 'day-btn__main', text: relativeDayLabel(key, store.todayKey) }),
        h('span', { class: 'day-btn__sub', text: shortDate(key) }),
        badge(`day:${ui.barberId}:${key}`, n),
      );
    }),
  );
  const byBarber = unseenCountByBarber(all);
  const total = Object.values(byBarber).reduce((t, n) => t + n, 0);
  const options = [{ id: 'all', name: 'Todos' }, ...CONFIG.barbers];
  $('#barber-tabs').replaceChildren(
    ...options.map((b) => {
      const n = b.id === 'all' ? total : byBarber[b.id] || 0;
      return h(
        'button',
        { class: `seg__btn${n ? ' has-badge' : ''}`, type: 'button', 'aria-pressed': String(ui.barberId === b.id), 'aria-label': n ? `${b.name}, ${novosText(n)}` : b.name, onclick: () => ((ui.barberId = b.id), renderAgenda()) },
        h('span', { text: b.name }),
        badge(`barber:${b.id}`, n),
      );
    }),
  );
  // Um barbeiro só: não tem filtro de barbeiro.
  $('#barber-tabs').hidden = CONFIG.barbers.length === 1;
  $('#agenda-day').textContent = `${relativeDayLabel(ui.dateKey, store.todayKey)}, ${shortDate(ui.dateKey)}`;
  badgesReady = true;
}

// Celular: lista compacta de cartões. Computador: tabela (horários x barbeiro).
const mobileAgenda = window.matchMedia('(max-width: 767px)');

function renderAgenda() {
  renderFilters();
  const list = mobileAgenda.matches;
  $('#table-wrap').hidden = list;
  $('#sched-list').hidden = !list;
  if (list) renderAgendaList();
  else renderAgendaTable();
  if (ui.highlightId) {
    const el = document.querySelector(`[data-appt="${ui.highlightId}"]`);
    if (el) flashAppointment(el);
    ui.highlightId = null;
  }
}

function renderAgendaTable() {
  const clock = store.getDemoClock();
  const isToday = ui.dateKey === clock.todayKey;
  const isPastDay = ui.dateKey < clock.todayKey;
  const step = CONFIG.slotStepMinutes;
  const dayAppts = store.getAppointments({ dateKey: ui.dateKey });
  const all = store.getAppointments();
  const minDur = Math.min(...CONFIG.services.map((s) => s.duration));
  const barbers = visibleBarbers();
  const covered = Object.fromEntries(barbers.map((b) => [b.id, 0]));
  const inBreak = (m) => CONFIG.hours.breaks.find((b) => m >= timeToMin(b.start) && m < timeToMin(b.end));
  // Encaixes podem se sobrepor: cada grupo sobreposto ocupa uma célula, com os cartões lado a lado.
  const groupsBy = Object.fromEntries(barbers.map((b) => [b.id, overlapGroups(dayAppts.filter((a) => a.barberId === b.id))]));
  agendaOverlaps = overlappingIds(dayAppts);
  const lastRowStart = timeToMin(gridTimes().at(-1));

  const thead = h(
    'thead',
    {},
    h(
      'tr',
      {},
      h('th', { scope: 'col', class: 'sched__corner', text: 'Horário' }),
      ...barbers.map((b) => {
        const n = dayAppts.filter((a) => a.barberId === b.id && a.status === 'marcado').length;
        return h(
          'th',
          { scope: 'col', class: 'sched__barber' },
          h('span', { class: 'sched__who' }, h('img', { class: 'sched__avatar', src: photoUrl(b), width: '40', height: '40', alt: '' }), h('span', { class: 'sched__bname' }, h('strong', { text: b.name }), h('small', { text: `${n} ${n === 1 ? 'marcado' : 'marcados'}` }))),
        );
      }),
    ),
  );

  const rows = [];
  for (const t of gridTimes()) {
    const m = timeToMin(t);
    const isNowRow = isToday && clock.minutes >= m && clock.minutes < m + step;
    const past = isPastDay || (isToday && m < clock.minutes);
    const brk = inBreak(m);
    const tr = h('tr', { class: `${isNowRow ? 'is-now' : ''}${past ? ' is-past' : ''}${brk ? ' is-break' : ''}`.trim() || null });
    tr.append(
      h('th', { scope: 'row', class: 'sched__time' }, h('span', { text: t }), isNowRow ? h('span', { class: 'sched__now', 'aria-label': `Agora · ${clock.time} (simulado)` }, h('span', { text: 'Agora' }), h('span', { text: '(simulado)' })) : null),
    );
    for (const b of barbers) {
      if (covered[b.id] > 0) {
        covered[b.id]--;
        continue;
      }
      const startsHere = dayAppts.filter((a) => a.barberId === b.id && timeToMin(a.time) >= m && timeToMin(a.time) < m + step);
      const group = groupsBy[b.id].find((g) => g.start >= m && g.start < m + step);
      if (group) {
        // Até o fim do grupo, sem passar da última linha da grade (encaixe pode ir além do expediente).
        const span = Math.max(1, Math.min(Math.ceil((group.end - m) / step), Math.floor((lastRowStart - m) / step) + 1));
        covered[b.id] = span - 1;
        const cells = group.items.map((a) => apptCell(a));
        // Cancelados/faltas do mesmo horário continuam visíveis acima do grupo.
        const closedHere = startsHere.filter((a) => a.status === 'cancelado' || a.status === 'faltou').map((a) => closedLine(a));
        const main = cells.length > 1 ? h('div', { class: 'sched__stack', role: 'group', 'aria-label': `${cells.length} atendimentos sobrepostos` }, ...cells) : cells[0];
        tr.append(h('td', { rowspan: String(span), class: `sched__cell${cells.length > 1 ? ' sched__cell--overlap' : ''}` }, ...closedHere, main));
        continue;
      }
      if (brk) {
        tr.append(h('td', { class: 'sched__cell sched__cell--break', text: brk.label }));
        continue;
      }
      const closed = startsHere.filter((a) => a.status === 'cancelado' || a.status === 'faltou');
      const free = checkInterval({ barberId: b.id, dateKey: ui.dateKey, time: t, duration: minDur, appointments: all }).ok;
      tr.append(
        h(
          'td',
          { class: `sched__cell${free ? ' sched__cell--free' : ''}` },
          ...closed.map((a) => closedLine(a)),
          free
            ? past
              ? h('span', { class: 'sched__muted', text: 'Livre' })
              : h('button', { class: 'fit-btn', type: 'button', 'aria-label': `Encaixar com ${b.name} às ${t}`, onclick: () => openFit(b.id, t) }, '+ Encaixar')
            : null,
        ),
      );
    }
    rows.push(tr);
  }

  const caption = h('caption', { class: 'visually-hidden', text: `Agenda de ${relativeDayLabel(ui.dateKey, store.todayKey)}, ${shortDate(ui.dateKey)}, por barbeiro` });
  $('#sched').replaceChildren(caption, thead, h('tbody', {}, ...rows));
  $('#sched').classList.toggle('sched--single', barbers.length === 1);
  tapBounce($('#sched .sched__who'));
}

// Lista do celular: um cartão por atendimento (hora, cliente, serviços, situação), horários livres
// agrupados em uma linha com botões de encaixe, almoço numa linha só e a marca de "Agora".
function renderAgendaList() {
  const clock = store.getDemoClock();
  const isToday = ui.dateKey === clock.todayKey;
  const isPastDay = ui.dateKey < clock.todayKey;
  const step = CONFIG.slotStepMinutes;
  const b = visibleBarbers()[0] || CONFIG.barbers[0];
  const dayAppts = store.getAppointments({ dateKey: ui.dateKey }).filter((a) => a.barberId === b.id);
  const all = store.getAppointments();
  const minDur = Math.min(...CONFIG.services.map((s) => s.duration));
  const inBreak = (m) => CONFIG.hours.breaks.find((x) => m >= timeToMin(x.start) && m < timeToMin(x.end));
  const marked = dayAppts.filter((a) => a.status === 'marcado').length;
  const groups = overlapGroups(dayAppts);
  agendaOverlaps = overlappingIds(dayAppts);

  const items = [];
  let freeGroup = null;
  let busyUntil = -1;
  let shownBreak = null;
  let nowShown = !isToday;
  const flushFree = () => {
    if (freeGroup) items.push(freeRow(b, freeGroup));
    freeGroup = null;
  };
  const nowLine = () => h('li', { class: 'mlist__now', 'aria-label': `Agora, ${clock.time} (horário simulado)` }, h('span', { text: `Agora · ${clock.time}` }), h('small', { text: '(simulado)' }));

  for (const t of gridTimes()) {
    const m = timeToMin(t);
    if (!nowShown && clock.minutes < m + step && clock.minutes >= m) {
      flushFree();
      items.push(nowLine());
      nowShown = true;
    }
    const past = isPastDay || (isToday && m + step <= clock.minutes);
    const startsHere = dayAppts.filter((a) => timeToMin(a.time) >= m && timeToMin(a.time) < m + step);
    for (const a of startsHere.filter((x) => x.status === 'cancelado' || x.status === 'faltou')) {
      flushFree();
      items.push(h('li', {}, closedCard(a)));
    }
    const group = groups.find((g) => g.start >= m && g.start < m + step);
    if (group) {
      flushFree();
      // Sobrepostos: empilhados, cada um com hora, cliente, serviços e situação.
      if (group.items.length > 1) items.push(h('li', { class: 'mlist__overlap', 'aria-label': `${group.items.length} atendimentos sobrepostos` }, ...group.items.map((a) => apptCard(a))));
      else items.push(h('li', {}, apptCard(group.items[0])));
      busyUntil = Math.max(busyUntil, group.end);
      continue;
    }
    if (m < busyUntil) continue;
    const brk = inBreak(m);
    if (brk) {
      flushFree();
      if (shownBreak !== brk) items.push(h('li', { class: 'mlist__break' }, h('span', { text: `${brk.start}–${brk.end}` }), h('span', { text: brk.label })));
      shownBreak = brk;
      continue;
    }
    if (past) continue;
    const free = checkInterval({ barberId: b.id, dateKey: ui.dateKey, time: t, duration: minDur, appointments: all, now: store.nowRef() }).ok;
    if (free) (freeGroup ||= []).push(t);
    else flushFree();
  }
  flushFree();
  if (!nowShown) items.push(nowLine());
  if (!dayAppts.length && !items.some((li) => li.classList.contains('mlist__free'))) items.push(h('li', { class: 'mlist__empty', text: 'Nada marcado neste dia.' }));

  const head = h(
    'li',
    { class: 'mlist__who' },
    h('span', { class: 'sched__who' }, h('img', { class: 'sched__avatar', src: photoUrl(b), width: '40', height: '40', alt: '' }), h('span', { class: 'sched__bname' }, h('strong', { text: b.name }), h('small', { text: `${marked} ${marked === 1 ? 'marcado' : 'marcados'}` }))),
  );
  $('#sched-list').replaceChildren(head, ...items);
  tapBounce(head.querySelector('.sched__who'));
}

function freeRow(b, times) {
  const label = times.length === 1 ? times[0] : `${times[0]} a ${times[times.length - 1]}`;
  return h(
    'li',
    { class: 'mlist__free' },
    h('p', { class: 'mlist__free-label' }, h('strong', { text: 'Livre' }), ` · ${label}`),
    h('div', { class: 'mlist__fits', role: 'group', 'aria-label': `Encaixar entre ${label}` }, ...times.map((t) => h('button', { class: 'fit-chip', type: 'button', 'aria-label': `Encaixar às ${t}`, onclick: () => openFit(b.id, t) }, `+ ${t}`))),
  );
}

// Cartão compacto do celular: hora à esquerda, cliente e serviços no meio, situação embaixo.
// Ids sobrepostos da agenda em tela (etiqueta "Sobreposto").
let agendaOverlaps = new Set();
const overlapTag = (a) => (agendaOverlaps.has(a.id) ? h('span', { class: 'tag tag--overlap', text: 'Sobreposto' }) : null);
// Pontinho vermelho no canto do cartão: agendamento novo do site que o barbeiro ainda não clicou.
const unseenDot = (a) => (isUnseen(a) ? h('span', { class: 'ndot', 'aria-hidden': 'true' }) : null);
const unseenSay = (a) => (isUnseen(a) ? ', ainda não visto' : '');

function apptCard(a) {
  const label = apptLabel(a);
  const isNew = a.isNew && a.status === 'marcado';
  return h(
    'button',
    { class: `mcard appt appt--${a.status}${isNew ? ' appt--new' : ''}${isUnseen(a) ? ' is-unseen' : ''}`, type: 'button', 'data-appt': a.id, onclick: () => openDetail(a.id), 'aria-label': `${a.time}, ${a.clientName}, ${label}. ${STATUS_LABEL[a.status]}${isNew ? ', novo pelo site' : ''}${unseenSay(a)}. Abrir detalhes.` },
    unseenDot(a),
    h('span', { class: 'mcard__time' }, h('strong', { text: a.time }), h('small', { text: minToTime(timeToMin(a.time) + a.duration) })),
    h('span', { class: 'mcard__main' }, h('span', { class: 'appt__name', text: a.clientName }), h('span', { class: 'appt__meta', text: `${label} · ${formatBRL(apptPrice(a))}` })),
    h('span', { class: 'mcard__tags' }, isNew ? h('span', { class: 'tag tag--new', text: 'Novo' }) : null, isWalkIn(a) ? h('span', { class: 'tag tag--walkin', text: 'Encaixe' }) : null, overlapTag(a), h('span', { class: `tag status--${a.status}`, text: STATUS_LABEL[a.status] })),
  );
}

function closedCard(a) {
  return h(
    'button',
    { class: 'mcard mcard--closed closed-line', type: 'button', 'data-appt': a.id, onclick: () => openDetail(a.id) },
    h('span', { class: 'mcard__time' }, h('strong', { text: a.time })),
    h('span', { class: 'mcard__main' }, h('span', { class: 'is-struck', text: a.clientName }), h('span', { class: 'appt__meta', text: apptLabel(a) })),
    h('span', { class: 'mcard__tags' }, h('span', { class: `tag status--${a.status}`, text: STATUS_LABEL[a.status] })),
  );
}

function apptCell(a) {
  const label = apptLabel(a);
  const isNew = a.isNew && a.status === 'marcado';
  const tags = [];
  if (isNew) tags.push(h('span', { class: 'tag tag--new', text: 'Novo' }));
  if (isWalkIn(a)) tags.push(h('span', { class: 'tag tag--walkin', text: 'Encaixe' }));
  if (agendaOverlaps.has(a.id)) tags.push(overlapTag(a));
  if (a.status === 'atendido') tags.push(h('span', { class: 'tag status--atendido', text: 'Atendido' }));
  return h(
    'button',
    { class: `appt appt--${a.status}${isNew ? ' appt--new' : ''}${isUnseen(a) ? ' is-unseen' : ''}`, type: 'button', 'data-appt': a.id, onclick: () => openDetail(a.id), 'aria-label': `${a.clientName}, ${label}, ${a.time}. ${STATUS_LABEL[a.status]}${unseenSay(a)}. Abrir detalhes.` },
    unseenDot(a),
    h('span', { class: 'appt__name', text: a.clientName }),
    h('span', { class: 'appt__meta', text: `${a.time}–${minToTime(timeToMin(a.time) + a.duration)} · ${label} · ${formatBRL(apptPrice(a))}` }),
    tags.length ? h('span', { class: 'appt__tags' }, ...tags) : null,
  );
}

// Cancelado/faltou: nome riscado, etiqueta fora do risco; o horário segue livre.
function closedLine(a) {
  return h(
    'button',
    { class: 'closed-line', type: 'button', 'data-appt': a.id, onclick: () => openDetail(a.id) },
    h('span', { class: 'is-struck', text: firstName(a.clientName) }),
    h('span', { class: `tag status--${a.status}`, text: STATUS_LABEL[a.status] }),
  );
}

// ---------- Detalhe do atendimento (ações) ----------
function openDetail(id) {
  store.markAppointmentSeen(id); // clicar no agendamento novo: a bolinha do dia desce 1
  const a = store.getAppointment(id);
  if (!a) return;
  const client = store.getClients().find((c) => c.id === a.clientId);
  const closed = a.status === 'cancelado' || a.status === 'faltou';

  $('#appt-title').textContent = a.clientName;
  $('#appt-sub').textContent = `${barberName(a.barberId)} · ${relativeDayLabel(a.dateKey, store.todayKey)}, ${shortDate(a.dateKey)} · ${a.time}–${minToTime(timeToMin(a.time) + a.duration)}`;

  const tags = [h('span', { class: `tag status--${a.status}`, text: STATUS_LABEL[a.status] })];
  if (a.isNew && a.status === 'marcado') tags.push(h('span', { class: 'tag tag--new', text: 'Novo' }));
  if (a.source === 'site') tags.push(h('span', { class: 'tag', text: 'Marcado pelo site' }));
  if (isWalkIn(a)) tags.push(h('span', { class: 'tag tag--walkin', text: 'Encaixe' }));

  const rows = [
    [a.services.length > 1 ? 'Serviços' : 'Serviço', `${apptLabel(a)} (${a.duration} min)`],
    ['Valor (exemplo)', apptPrice(a) !== a.price && Number.isFinite(a.price) ? `${formatBRL(apptPrice(a))} (tabela: ${formatBRL(a.price)})` : formatBRL(apptPrice(a))],
    ['WhatsApp', a.phone ? formatPhone(a.phone) : 'Não informado'],
    ['Histórico', client?.visits ? `${client.visits} ${client.visits === 1 ? 'corte' : 'cortes'} · último: ${client.lastService} com ${client.lastBarber}` : 'Primeira vez'],
  ];

  $('#appt-body').replaceChildren(
    ...[
      h('div', { class: 'appt__tags' }, ...tags),
      h('dl', { class: 'detail' }, ...rows.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
      closed ? h('p', { class: 'card__note', text: 'Esse horário foi liberado e pode receber encaixe.' }) : null,
    ].filter(Boolean),
  );

  const close = h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => $('#appt-dialog').close() }, 'Fechar');
  $('#appt-foot').replaceChildren(
    ...(a.status === 'marcado'
      ? [
          h('button', { class: 'btn btn--dark btn--block', type: 'button', onclick: () => setStatus(a, 'atendido') }, icon('check', 18), 'Concluir atendimento'),
          h('button', { class: 'btn', type: 'button', onclick: () => setStatus(a, 'faltou') }, 'Marcar falta'),
          h('button', { class: 'btn btn--danger', type: 'button', onclick: () => setStatus(a, 'cancelado') }, 'Cancelar'),
          close,
        ]
      : [close]),
  );
  $('#appt-dialog').showModal();
}

function setStatus(a, status) {
  if (status === 'cancelado' && !window.confirm(`Cancelar o horário de ${a.clientName} às ${a.time}? O horário volta a ficar livre.`)) return;
  const r = store.updateAppointmentStatus(a.id, status);
  if (!r.ok) return toast('Não deu para mudar esse atendimento.', 'error');
  $('#appt-dialog').close();
  const msg = {
    atendido: `${firstName(a.clientName)}: atendimento concluído e salvo no histórico.`,
    faltou: `${firstName(a.clientName)} marcado como falta. Horário liberado.`,
    cancelado: `Horário das ${a.time} cancelado e liberado.`,
  };
  toast(msg[status]);
}

// ---------- Encaixe ----------
// Mesmo caminho de criação do site (store.createAppointment com source 'painel'): mesma lista de
// serviços, mesma tabela de preços por combinação, mesma revalidação da agenda.
const fit = { time: null, barberId: null, ids: new Set(), priceTouched: false };
const fitSvcIds = () => CONFIG.services.map((s) => s.id).filter((id) => fit.ids.has(id));

function openFit(barberId, time) {
  fit.time = time;
  fit.barberId = barberId;
  fit.ids = new Set([CONFIG.services[0].id]);
  fit.priceTouched = false;
  $('#fit-services').replaceChildren(
    ...CONFIG.services.map((s) =>
      h(
        'label',
        { class: 'fitsvc__card' },
        h('input', { type: 'checkbox', value: s.id, checked: fit.ids.has(s.id), onchange: (e) => toggleFitService(s.id, e.target) }),
        h('span', { class: 'fitsvc__name', text: s.name }),
        h('span', { class: 'fitsvc__meta', text: `${s.duration} min` }),
      ),
    ),
  );
  $('#fit-barber').replaceChildren(...CONFIG.barbers.map((b) => h('option', { value: b.id, text: b.name, selected: b.id === barberId })));
  $('#fit-barber-field').hidden = CONFIG.barbers.length < 2;
  $('#fit-clients').replaceChildren(...store.getClients().map((c) => h('option', { value: c.name, label: c.phone ? formatPhone(c.phone) : 'sem WhatsApp' })));
  $('#fit-name').value = '';
  $('#fit-phone').value = '';
  $('#fit-done').checked = false;
  $('#fit-done').disabled = ui.dateKey !== store.todayKey;
  $('#fit-error').textContent = '';
  updateFit();
  $('#fit-dialog').showModal();
  $('#fit-name').focus();
}

function toggleFitService(id, input) {
  if (input.checked) fit.ids.add(id);
  else if (fit.ids.size === 1) {
    input.checked = true; // pelo menos 1 serviço
    $('#fit-error').textContent = 'Escolha pelo menos 1 serviço.';
    return;
  } else fit.ids.delete(id);
  $('#fit-error').textContent = '';
  updateFit();
}

function fitPhoneOk() {
  const raw = $('#fit-phone').value.trim();
  return !raw || Boolean(normalizePhone(raw));
}

// Recalcula ao vivo: contador, duração total, horário final e preço da combinação.
// Se o encaixe passar do espaço livre, mostra só uma nota neutra: o barbeiro decide, nada é bloqueado.
function updateFit() {
  const ids = fitSvcIds();
  const sum = servicesSummary(ids);
  const barberId = $('#fit-barber').value || fit.barberId;
  const end = timeToMin(fit.time) + sum.duration;

  $('#fit-sub').textContent = `${barberName(barberId)} · ${relativeDayLabel(ui.dateKey, store.todayKey)}, ${shortDate(ui.dateKey)} às ${fit.time}`;
  $('#fit-count').textContent = `${ids.length} de ${CONFIG.maxServicesPerBooking}`;
  for (const card of document.querySelectorAll('.fitsvc__card')) card.classList.toggle('is-on', card.querySelector('input').checked);

  if (!fit.priceTouched) $('#fit-price').value = String(sum.price);
  const final = parsePrice($('#fit-price').value);
  const diff = final === null ? 0 : sum.price - final;
  $('#fit-price-help').textContent =
    final === null
      ? 'Valor inválido. Use só números (ex.: 55).'
      : `Tabela da combinação: ${formatBRL(sum.price)}.${diff > 0 ? ` Desconto de ${formatBRL(diff)}.` : diff < 0 ? ` ${formatBRL(-diff)} acima da tabela.` : ' Pode mudar se der desconto.'}`;
  $('#fit-price').setAttribute('aria-invalid', String(final === null));

  $('#fit-sum').replaceChildren(
    h('span', { class: 'fitsum__item' }, h('small', { text: 'Pedido' }), h('strong', { text: sum.label || '—' })),
    h('span', { class: 'fitsum__item' }, h('small', { text: 'Duração' }), h('strong', { text: `${sum.duration} min` })),
    h('span', { class: 'fitsum__item' }, h('small', { text: 'Horário' }), h('strong', { text: `${fit.time} às ${minToTime(end)}` })),
    h('span', { class: 'fitsum__item fitsum__item--price' }, h('small', { text: 'Valor' }), h('strong', { text: formatBRL(final ?? sum.price) })),
  );
  const note = ids.length ? fitNote(store.getFitConflicts({ barberId, dateKey: ui.dateKey, time: fit.time, serviceIds: ids })) : '';
  $('#fit-note').hidden = !note;
  $('#fit-note').textContent = note;

  const phoneOk = fitPhoneOk();
  $('#fit-phone').setAttribute('aria-invalid', String(!phoneOk));
  $('#fit-phone-help').textContent = phoneOk ? 'Pode deixar em branco se o cliente está sem o celular.' : 'WhatsApp inválido: use DDD + número, ou deixe em branco.';
  const ready = fitFormReady({ serviceIds: ids, clientName: $('#fit-name').value, priceFinal: $('#fit-price').value, phone: $('#fit-phone').value });
  $('#fit-submit').disabled = !ready.ok;
  $('#fit-submit').textContent = $('#fit-done').checked ? 'Salvar como atendido' : 'Salvar encaixe';
}

// Nome igual a um cliente já existente: completa o WhatsApp (se estiver vazio).
function fillKnownClient() {
  const name = $('#fit-name').value.trim().toLowerCase();
  const c = name && store.getClients().find((x) => x.name.toLowerCase() === name);
  if (c?.phone && !$('#fit-phone').value.trim()) $('#fit-phone').value = formatPhone(c.phone);
  updateFit();
}

function saveFit(e) {
  e.preventDefault();
  updateFit();
  if ($('#fit-submit').disabled) {
    if ($('#fit-name').value.trim().length < 2) $('#fit-error').textContent = 'Informe o nome do cliente.';
    return;
  }
  const barberId = $('#fit-barber').value || fit.barberId;
  const r = store.createAppointment({
    serviceIds: fitSvcIds(),
    barberId,
    dateKey: ui.dateKey,
    time: fit.time,
    clientName: $('#fit-name').value,
    phone: $('#fit-phone').value,
    priceFinal: $('#fit-price').value,
    alreadyDone: $('#fit-done').checked,
    source: 'painel',
  });
  if (!r.ok) {
    $('#fit-error').textContent = r.message || 'Não deu para encaixar.';
    return;
  }
  $('#fit-dialog').close();
  const a = r.appointment;
  toast(`${a.status === 'atendido' ? 'Atendimento registrado' : 'Encaixe salvo'}: ${a.clientName}, ${a.time} às ${minToTime(timeToMin(a.time) + a.duration)} · ${apptLabel(a)} · ${formatBRL(apptPrice(a))}.${r.note ? ' Sobreposto a outro horário.' : ''}`);
}

// ---------- Clientes sumidos ----------
function renderAbsent() {
  const list = store.getAbsentClients();
  if (!list.length) {
    $('#absent-list').replaceChildren(h('li', { class: 'people__empty', text: 'Ninguém sumido agora.' }));
    return;
  }
  $('#absent-list').replaceChildren(
    ...list.map((c) => {
      const msg = `Fala, ${firstName(c.name)}! Aqui é da ${branding.name}. Faz ${c.daysSince} dias do seu último corte. Bora deixar o visual em dia? Marca seu horário por aqui: ${siteUrl()}`;
      return h(
        'li',
        { class: 'person' },
        h('div', { class: 'person__info' }, h('p', { class: 'person__name', text: c.name }), h('p', { class: 'person__meta', text: `${c.daysSince} dias sem vir · último: ${c.lastService} com ${c.lastBarber}` })),
        h('a', { class: 'btn btn--sm btn--dark person__wa', href: waShareUrl(msg), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 18), 'Chamar no WhatsApp'),
      );
    }),
  );
}

// ---------- Janela "Valores" ----------
let valuesOpener = null;
function renderValuesWindow() {
  renderValues($('#values-body'), $('#values-title'), store.getValues());
}
function openValues(e) {
  const dlg = $('#values-dialog');
  valuesOpener = e?.currentTarget || document.activeElement;
  safeRender('#values-body', renderValuesWindow, resetAll);
  document.documentElement.classList.add('is-locked'); // trava a rolagem do fundo
  dlg.showModal();
  $('#values-close').focus();
}
function setupValues() {
  const dlg = $('#values-dialog');
  $('#values-close').append(icon('close', 22));
  $('#values-open').prepend(icon('chart', 18));
  $('#values-open-m').prepend(icon('chart', 20));
  $('#values-open').addEventListener('click', openValues);
  $('#values-open-m').addEventListener('click', openValues);
  $('#values-close').addEventListener('click', () => dlg.close());
  // Clique fora do painel (no fundo escurecido) fecha.
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });
  // Esc fecha (evento "cancel" do <dialog>); ao fechar, destrava e devolve o foco.
  dlg.addEventListener('close', () => {
    document.documentElement.classList.remove('is-locked');
    if (valuesOpener && document.contains(valuesOpener)) valuesOpener.focus();
  });
}

function resetAll() {
  try {
    store.resetDemo();
  } catch (err) {
    console.error(err);
  }
  ui.dateKey = store.todayKey;
  renderAll();
  toast('Demo reiniciada.');
}

// Cada bloco carrega sozinho: se um falhar, mostra "Não foi possível carregar" e os outros seguem.
function renderAll() {
  safeRender('#kpis', renderKpis, resetAll);
  safeRender('#search-results', renderSearch, resetAll);
  safeRender(mobileAgenda.matches ? '#sched-list' : '#sched', renderAgenda, resetAll);
  safeRender('#absent-list', renderAbsent, resetAll);
  if ($('#values-dialog').open) safeRender('#values-body', renderValuesWindow, resetAll);
}

// Novo agendamento vindo do site (outra aba ou aparelho, via evento storage): aviso visual.
let knownIds = new Set(store.getAppointments().map((a) => a.id));
function notifyNewFromSite() {
  const now = store.getAppointments();
  const fresh = now.filter((a) => !knownIds.has(a.id) && a.source === 'site' && a.isNew);
  knownIds = new Set(now.map((a) => a.id));
  for (const a of fresh) {
    toast(`Notificação no painel (simulação): novo agendamento de ${a.clientName}, ${relativeDayLabel(a.dateKey, store.todayKey).toLowerCase()} às ${a.time} · ${apptLabel(a)}`, 'new', 7000);
  }
}

let started = false;
function startApp() {
  if (started) return;
  started = true;
  const clock = store.getDemoClock();
  $('#sim-clock').replaceChildren(icon('clock', 16), `Horário simulado: ${clock.time}`);
  if (clock.realClosed) {
    const note = $('#closed-note');
    note.hidden = false;
    note.textContent = `Hoje não tem atendimento (abre de terça a sábado). A demo mostra o próximo dia aberto, ${shortDate(clock.todayKey)}, como "Hoje".`;
  }
  setupValues();

  if (ui.highlightId) {
    const a = store.getAppointment(ui.highlightId);
    if (a) {
      ui.dateKey = a.dateKey;
      if (ui.barberId !== 'all') ui.barberId = a.barberId;
      store.markAppointmentSeen(a.id); // chegou pelo link do agendamento, que abre selecionado: conta como visto
    } else {
      ui.highlightId = null;
    }
    // Limpa o ?ag= da URL (mantém nome e bairro).
    window.history.replaceState(null, '', withBranding(window.location.pathname, branding.custom));
  }

  $('#logout').addEventListener('click', () => {
    store.updateSettings({ keepPanelOpen: false });
    try {
      session?.removeItem(UNLOCK_KEY);
    } catch {
      /* ignora */
    }
    window.location.reload();
  });
  $('#search-input').addEventListener('input', (e) => {
    ui.query = e.target.value;
    renderSearch();
  });
  $('#search-form').addEventListener('submit', (e) => e.preventDefault());
  $('#search-clear').addEventListener('click', () => {
    ui.query = '';
    $('#search-input').value = '';
    ui.dateKey = store.todayKey;
    renderSearch();
    renderAgenda();
    $('#search-input').focus();
  });
  $('#fit-form').addEventListener('submit', saveFit);
  $('#fit-cancel').addEventListener('click', () => $('#fit-dialog').close());
  $('#fit-name').addEventListener('input', updateFit);
  $('#fit-name').addEventListener('change', fillKnownClient);
  $('#fit-phone').addEventListener('input', updateFit);
  $('#fit-barber').addEventListener('change', updateFit);
  $('#fit-done').addEventListener('change', updateFit);
  $('#fit-price').addEventListener('input', () => {
    fit.priceTouched = true;
    updateFit();
  });

  if (!store.persistent) toast('Este navegador não deixou salvar dados: a demo funciona, mas reinicia ao recarregar.', 'error', 6000);
  setupSync(store, (type) => {
    if (type === 'reload') notifyNewFromSite();
    else knownIds = new Set(store.getAppointments().map((a) => a.id));
    renderAll();
  });
  mobileAgenda.addEventListener('change', () => safeRender('#sched-list', renderAgenda, resetAll));
  renderAll();
}

// ---------- Início ----------
buildKeypad();
if (isUnlocked()) unlock();
markReady();
