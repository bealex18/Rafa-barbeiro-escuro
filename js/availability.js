// Motor de disponibilidade (puro, sem DOM e sem storage).
// Regras: grade de 30 min, expediente, almoço/bloqueios, agendamentos ativos
// e duração INTEGRAL dos serviços somados (bloqueia todo horário que o intervalo sobrepõe).

import { CONFIG, ACTIVE_STATUSES, normalizeServiceIds, servicesSummary } from './config.js?v=11';
import { addDays, dateKey, timeToMin, minToTime, weekdayOf } from './utils.js?v=11';

export function isOpenDay(key, config = CONFIG) {
  return config.hours.openDays.includes(weekdayOf(key));
}

// demoToday: hoje real, ou o próximo dia aberto se hoje estiver fechado.
export function computeDemoToday(realDate, config = CONFIG) {
  const realKey = dateKey(realDate);
  let key = realKey;
  for (let i = 0; i < 14 && !isOpenDay(key, config); i++) key = addDays(key, 1);
  return { todayKey: key, realKey, realClosed: key !== realKey };
}

// N dias abertos a partir de startKey (inclusive), pulando os fechados.
export function openDaysFrom(startKey, count, config = CONFIG) {
  const out = [];
  let key = startKey;
  for (let i = 0; out.length < count && i < count * 7; i++) {
    if (isOpenDay(key, config)) out.push(key);
    key = addDays(key, 1);
  }
  return out;
}

// N-ésimo dia aberto ANTES de startKey (n >= 1).
export function openDayBefore(startKey, n, config = CONFIG) {
  let key = startKey;
  let found = 0;
  for (let i = 0; i < n * 7 + 7; i++) {
    key = addDays(key, -1);
    if (isOpenDay(key, config) && ++found === n) return key;
  }
  return key;
}

// Volta pelo menos `days` dias corridos e cai num dia aberto (recuando).
export function openDayAtLeastDaysAgo(startKey, days, config = CONFIG) {
  let key = addDays(startKey, -days);
  while (!isOpenDay(key, config)) key = addDays(key, -1);
  return key;
}

export function gridTimes(config = CONFIG) {
  const open = timeToMin(config.hours.open);
  const close = timeToMin(config.hours.close);
  const out = [];
  for (let m = open; m < close; m += config.slotStepMinutes) out.push(minToTime(m));
  return out;
}

const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;

export function isActive(appt) {
  return ACTIVE_STATUSES.includes(appt.status);
}

// Verifica se [start, start+duration) cabe para o barbeiro naquele dia.
// Retorna { ok: true } ou { ok: false, reason }.
export function checkInterval({ barberId, dateKey: key, time, duration, appointments = [], config = CONFIG, now = null, ignoreId = null }) {
  if (!isOpenDay(key, config)) return { ok: false, reason: 'fechado' };
  const start = timeToMin(time);
  const end = start + duration;
  if (!Number.isFinite(start) || !(duration > 0)) return { ok: false, reason: 'invalido' };
  if (start < timeToMin(config.hours.open) || end > timeToMin(config.hours.close)) return { ok: false, reason: 'fora-do-expediente' };
  if (now && (key < now.dateKey || (key === now.dateKey && start < now.minutes))) return { ok: false, reason: 'passou' };
  for (const b of config.hours.breaks || []) {
    if (overlaps(start, end, timeToMin(b.start), timeToMin(b.end))) return { ok: false, reason: 'bloqueio' };
  }
  for (const a of appointments) {
    if (a.id === ignoreId || a.barberId !== barberId || a.dateKey !== key || !isActive(a)) continue;
    const aStart = timeToMin(a.time);
    if (overlaps(start, end, aStart, aStart + a.duration)) return { ok: false, reason: 'ocupado' };
  }
  return { ok: true };
}

// Até quando o barbeiro fica livre a partir de `time` (minutos): o que vier primeiro entre
// o fim do expediente, o próximo almoço/bloqueio e o próximo agendamento ativo.
// Devolve null se o próprio início já estiver ocupado, bloqueado ou fora do expediente.
export function freeUntil({ barberId, dateKey: key, time, appointments = [], config = CONFIG, ignoreId = null }) {
  if (!isOpenDay(key, config)) return null;
  const start = timeToMin(time);
  const close = timeToMin(config.hours.close);
  if (!Number.isFinite(start) || start < timeToMin(config.hours.open) || start >= close) return null;
  let end = close;
  for (const b of config.hours.breaks || []) {
    const bs = timeToMin(b.start);
    const be = timeToMin(b.end);
    if (start >= bs && start < be) return null;
    if (bs >= start) end = Math.min(end, bs);
  }
  for (const a of appointments) {
    if (a.id === ignoreId || a.barberId !== barberId || a.dateKey !== key || !isActive(a)) continue;
    const as = timeToMin(a.time);
    if (start >= as && start < as + a.duration) return null;
    if (as >= start) end = Math.min(end, as);
  }
  return end;
}

// O que um encaixe do barbeiro atravessa: agendamentos ativos do mesmo barbeiro, almoço/bloqueios
// e fim do expediente. Puro e só informativo (o painel nunca bloqueia o barbeiro por isso).
export function fitConflicts({ barberId, dateKey: key, time, duration, appointments = [], config = CONFIG, ignoreId = null }) {
  const start = timeToMin(time);
  const end = start + duration;
  const close = timeToMin(config.hours.close);
  const overlapsWith = appointments
    .filter((a) => a.id !== ignoreId && a.barberId === barberId && a.dateKey === key && isActive(a))
    .filter((a) => overlaps(start, end, timeToMin(a.time), timeToMin(a.time) + a.duration))
    .sort((x, y) => timeToMin(x.time) - timeToMin(y.time))
    .map((a) => ({ id: a.id, clientName: a.clientName, time: a.time }));
  const breaks = (config.hours.breaks || []).filter((b) => overlaps(start, end, timeToMin(b.start), timeToMin(b.end))).map((b) => ({ ...b }));
  const pastClose = end > close;
  return { start: time, end: minToTime(end), appointments: overlapsWith, breaks, pastClose, close: config.hours.close, any: overlapsWith.length > 0 || breaks.length > 0 || pastClose };
}

// Nota neutra para a janela "Encaixar": "Vai até 14:25, passando do horário de Fulano (14:00). Será salvo mesmo assim."
export function fitNote(c) {
  if (!c?.any) return '';
  const parts = [];
  if (c.appointments.length === 1) parts.push(`do horário de ${c.appointments[0].clientName} (${c.appointments[0].time})`);
  else if (c.appointments.length > 1) parts.push(`dos horários de ${c.appointments.map((a) => `${a.clientName} (${a.time})`).join(', ')}`);
  for (const b of c.breaks) parts.push(`do ${b.label.toLowerCase()} (${b.start})`);
  if (c.pastClose) parts.push(`do fim do expediente (${c.close})`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}` : parts[0];
  return `Vai até ${c.end}, passando ${list}. Será salvo mesmo assim.`;
}

// Grupos de agendamentos ativos que se sobrepõem (mesmo barbeiro e dia), para a agenda mostrar
// todos lado a lado. Cada grupo: { start, end (minutos), items (por horário) }.
export function overlapGroups(appointments) {
  const list = appointments.filter(isActive).sort((x, y) => timeToMin(x.time) - timeToMin(y.time) || x.id.localeCompare(y.id));
  const groups = [];
  for (const a of list) {
    const s = timeToMin(a.time);
    const e = s + a.duration;
    const g = groups[groups.length - 1];
    if (g && s < g.end) {
      g.items.push(a);
      g.end = Math.max(g.end, e);
    } else groups.push({ start: s, end: e, items: [a] });
  }
  return groups;
}

// Ids dos agendamentos ativos que se sobrepõem a outro (etiqueta "Sobreposto").
export function overlappingIds(appointments) {
  const ids = new Set();
  const active = appointments.filter(isActive);
  for (const a of active) {
    const s = timeToMin(a.time);
    for (const b of active) {
      if (b === a || b.barberId !== a.barberId || b.dateKey !== a.dateKey) continue;
      const bs = timeToMin(b.time);
      if (overlaps(s, s + a.duration, bs, bs + b.duration)) {
        ids.add(a.id);
        break;
      }
    }
  }
  return ids;
}

export function activeCountForDay(barberId, key, appointments) {
  return appointments.filter((a) => a.barberId === barberId && a.dateKey === key && isActive(a)).length;
}

// "Qualquer barbeiro": entre os livres durante TODA a duração, o que tem menos
// agendamentos ativos no dia; empate = o primeiro da lista da configuração.
export function pickBarber({ dateKey: key, time, duration, appointments = [], config = CONFIG, now = null }) {
  let best = null;
  let bestCount = Infinity;
  for (const b of config.barbers) {
    if (!checkInterval({ barberId: b.id, dateKey: key, time, duration, appointments, config, now }).ok) continue;
    const c = activeCountForDay(b.id, key, appointments);
    if (c < bestCount) {
      best = b.id;
      bestCount = c;
    }
  }
  return best;
}

// Horários livres do dia para um ou mais serviços (serviceIds; serviceId aceito por conveniência).
// A duração usada é a SOMA dos serviços. barberId pode ser 'any'. Retorna [{ time, barberId }].
export function availableSlots({ dateKey: key, serviceIds, serviceId, barberId = 'any', appointments = [], config = CONFIG, now = null }) {
  const ids = normalizeServiceIds(serviceIds ?? serviceId, config);
  if (!ids || !isOpenDay(key, config)) return [];
  const { duration } = servicesSummary(ids, config);
  const out = [];
  for (const time of gridTimes(config)) {
    if (barberId === 'any') {
      const chosen = pickBarber({ dateKey: key, time, duration, appointments, config, now });
      if (chosen) out.push({ time, barberId: chosen });
    } else if (checkInterval({ barberId, dateKey: key, time, duration, appointments, config, now }).ok) {
      out.push({ time, barberId });
    }
  }
  return out;
}

// Próximos N horários livres (qualquer barbeiro) a partir de agora.
export function nextFreeSlots({ count = 3, serviceIds = ['corte'], appointments = [], config = CONFIG, now, days }) {
  const out = [];
  for (const key of days) {
    for (const s of availableSlots({ dateKey: key, serviceIds, barberId: 'any', appointments, config, now })) {
      out.push({ dateKey: key, ...s });
      if (out.length >= count) return out;
    }
  }
  return out;
}

// ---------- Janela de agendamento (30 dias corridos, contando hoje) ----------
export function bookingWindow(todayKey, config = CONFIG) {
  const days = Math.max(1, Number(config.bookingWindowDays) || 30);
  return { first: todayKey, last: addDays(todayKey, days - 1) };
}

export function inBookingWindow(key, todayKey, config = CONFIG) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key))) return false;
  const { first, last } = bookingWindow(todayKey, config);
  return key >= first && key <= last;
}

// Dias ABERTOS dentro da janela (o que o site oferece e as abas do painel mostram).
export function bookingDays(todayKey, config = CONFIG) {
  const { first, last } = bookingWindow(todayKey, config);
  const out = [];
  for (let key = first; key <= last; key = addDays(key, 1)) if (isOpenDay(key, config)) out.push(key);
  return out;
}

// ---------- Calendário em grade, por mês ----------
export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

// "AAAA-MM" de uma data, e o mês seguinte/anterior (vira o ano em dezembro/janeiro).
export const monthOf = (key) => String(key).slice(0, 7);
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}
export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} de ${y}`;
}

// Meses que a janela atravessa, em ordem (1 ou 2; 3 se a janela for maior que um mês).
export function windowMonths(todayKey, config = CONFIG) {
  const { first, last } = bookingWindow(todayKey, config);
  const out = [];
  for (let ym = monthOf(first); ym <= monthOf(last); ym = addMonths(ym, 1)) out.push(ym);
  return out;
}

// Semanas do mês (domingo a sábado): cada célula é 'AAAA-MM-DD' ou null (fora do mês).
export function monthGrid(ym) {
  const first = `${ym}-01`;
  const weeks = [];
  let week = new Array(weekdayOf(first)).fill(null);
  for (let key = first; monthOf(key) === ym; key = addDays(key, 1)) {
    week.push(key);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) weeks.push([...week, ...new Array(7 - week.length).fill(null)]);
  return weeks;
}
