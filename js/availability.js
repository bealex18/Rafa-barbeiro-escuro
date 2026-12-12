// Motor de disponibilidade (puro, sem DOM e sem storage).
// Regras: grade de 30 min, expediente, almoço/bloqueios, agendamentos ativos
// e duração INTEGRAL dos serviços somados (bloqueia todo horário que o intervalo sobrepõe).

import { CONFIG, ACTIVE_STATUSES, normalizeServiceIds, servicesSummary } from './config.js?v=4';
import { addDays, dateKey, timeToMin, minToTime, weekdayOf } from './utils.js?v=4';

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
