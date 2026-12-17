// Dados derivados (puros): histórico do cliente, clientes sumidos, KPIs do dia,
// números do mês e busca por nome. Só "atendido" conta como atendimento concluído.

import { CONFIG, getBarber, servicesSummary } from './config.js?v=12';
import { daysBetween } from './utils.js?v=12';
import { isActive } from './availability.js?v=12';

const byDateTimeDesc = (a, b) => (a.dateKey + a.time < b.dateKey + b.time ? 1 : -1);

// Rótulo dos serviços de um agendamento ("Corte + Barba").
export function apptLabel(a, config = CONFIG) {
  return servicesSummary(a.services || [], config).label;
}

// Valor de um agendamento, usado em TODOS os totais: o preço final (o que o barbeiro cobrou,
// com desconto se houve); sem ele, o preço de tabela salvo; sem os dois, a tabela de combinações.
export function apptPrice(a, config = CONFIG) {
  if (Number.isFinite(a.priceFinal)) return a.priceFinal;
  return Number.isFinite(a.price) ? a.price : servicesSummary(a.services || [], config).price;
}

// Encaixe: agendamento criado pelo barbeiro direto na agenda do painel.
export function isWalkIn(a) {
  return a?.source === 'painel';
}

export function clientHistory(clientId, appointments) {
  return appointments.filter((a) => a.clientId === clientId && a.status === 'atendido').sort(byDateTimeDesc);
}

export function deriveClients(clients, appointments, { todayKey, config = CONFIG }) {
  // Quem tem horário marcado (de hoje em diante) não é considerado sumido.
  return clients.map((c) => {
    const history = clientHistory(c.id, appointments);
    const last = history[0] || null;
    const hasUpcoming = appointments.some((a) => a.clientId === c.id && a.status === 'marcado' && a.dateKey >= todayKey);
    const daysSince = last ? daysBetween(last.dateKey, todayKey) : null;
    return {
      ...c,
      visits: history.length,
      history,
      lastVisit: last ? last.dateKey : null,
      lastService: last ? apptLabel(last, config) : null,
      lastServices: last ? [...last.services] : null,
      lastBarberId: last ? last.barberId : null,
      lastBarber: last ? getBarber(last.barberId, config)?.name : null,
      daysSince,
      isAbsent: last !== null && daysSince > config.demo.absentDays && !hasUpcoming,
      hasUpcoming,
    };
  });
}

export function absentClients(derived) {
  return derived.filter((c) => c.isAbsent).sort((a, b) => b.daysSince - a.daysSince);
}

export function computeKpis(appointments, derived, todayKey) {
  const today = appointments.filter((a) => a.dateKey === todayKey);
  return {
    scheduled: today.filter((a) => a.status === 'marcado').length,
    done: today.filter((a) => a.status === 'atendido').length,
    missedOrCanceled: today.filter((a) => a.status === 'faltou' || a.status === 'cancelado').length,
    absent: derived.filter((c) => c.isAbsent).length,
    activeToday: today.filter(isActive).length,
  };
}

// Números do mês corrente de demoToday (valores internos de exemplo):
//   doneMonth   = atendimentos "atendido" no mês
//   earnedMonth = soma dos valores dos "atendido" no mês
//   toReceive   = soma dos "marcado" de hoje em diante (cancelado, faltou e atendido não contam)
export function computeFinance(appointments, todayKey, config = CONFIG) {
  const month = todayKey.slice(0, 7);
  const doneInMonth = appointments.filter((a) => a.status === 'atendido' && a.dateKey.slice(0, 7) === month);
  const upcoming = appointments.filter((a) => a.status === 'marcado' && a.dateKey >= todayKey);
  return {
    doneMonth: doneInMonth.length,
    earnedMonth: doneInMonth.reduce((t, a) => t + apptPrice(a, config), 0),
    toReceive: upcoming.reduce((t, a) => t + apptPrice(a, config), 0),
  };
}

// Busca sem diferenciar maiúsculas nem acentos ("joao" acha "João").
export function foldText(s) {
  return String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function searchAppointments(appointments, query) {
  const q = foldText(query);
  if (!q) return [];
  return appointments.filter((a) => foldText(a.clientName).includes(q)).sort(byDateTimeDesc);
}

// ---------- Janela "Valores" (painel) ----------
const inMonth = (a, todayKey) => a.dateKey.slice(0, 7) === todayKey.slice(0, 7);

// Grupo de cor de um agendamento: verde (atendido, já recebido), cinza (marcado, a receber)
// e vermelho (cancelado ou faltou: fora dos totais).
export function statusGroup(a) {
  if (a.status === 'atendido') return 'done';
  if (a.status === 'marcado') return 'scheduled';
  return 'lost';
}

// Arrecadado por dia do mês, em barras empilhadas:
//   total/count            = atendidos no dia (verde, já recebido)
//   scheduled/scheduledCount = marcados de hoje em diante no dia (cinza, a receber)
// Entram os dias do mês com algum dos dois, e sempre o dia de hoje.
export function financeByDay(appointments, todayKey, config = CONFIG) {
  const days = new Map();
  const day = (key) => {
    if (!days.has(key)) days.set(key, { dateKey: key, total: 0, count: 0, scheduled: 0, scheduledCount: 0 });
    return days.get(key);
  };
  for (const a of appointments) {
    if (!inMonth(a, todayKey)) continue;
    if (a.status === 'atendido') {
      const d = day(a.dateKey);
      d.total += apptPrice(a, config);
      d.count += 1;
    } else if (a.status === 'marcado' && a.dateKey >= todayKey) {
      const d = day(a.dateKey);
      d.scheduled += apptPrice(a, config);
      d.scheduledCount += 1;
    }
  }
  day(todayKey);
  return [...days.values()].sort((x, y) => x.dateKey.localeCompare(y.dateKey));
}

// "Por pedido": só as combinações que de fato foram pedidas (atendidas no mês ou marcadas
// de hoje em diante). Uma combinação sem nenhum pedido não aparece. Ordem: maior faturamento.
export function financeByCombo(appointments, todayKey, config = CONFIG) {
  const rows = new Map();
  for (const a of appointments) {
    const done = a.status === 'atendido' && inMonth(a, todayKey);
    const scheduled = a.status === 'marcado' && a.dateKey >= todayKey;
    if (!done && !scheduled) continue;
    const sum = servicesSummary(a.services || [], config);
    if (!sum.key) continue;
    if (!rows.has(sum.key)) rows.set(sum.key, { key: sum.key, ids: sum.ids, label: sum.label, unit: sum.price, done: 0, scheduled: 0, received: 0, toReceive: 0, total: 0, pct: 0 });
    const r = rows.get(sum.key);
    const value = apptPrice(a, config);
    if (done) {
      r.done += 1;
      r.received += value;
    } else {
      r.scheduled += 1;
      r.toReceive += value;
    }
    r.total += value;
  }
  const list = [...rows.values()].sort((x, y) => y.total - x.total || x.label.localeCompare(y.label));
  const total = list.reduce((t, r) => t + r.total, 0);
  for (const r of list) r.pct = total ? Math.round((r.total / total) * 1000) / 10 : 0;
  return { rows: list, total };
}

// Histórico completo: todos os agendamentos, do mais recente para o mais antigo,
// com contagem e total de cada grupo. Cancelado/faltou ficam fora do total "Todos".
export function appointmentHistory(appointments, config = CONFIG) {
  const items = appointments
    .map((a) => ({ ...a, label: apptLabel(a, config), value: apptPrice(a, config), group: statusGroup(a) }))
    .sort((x, y) => (y.dateKey + y.time).localeCompare(x.dateKey + x.time));
  const counts = { all: items.length, done: 0, scheduled: 0, lost: 0 };
  const totals = { all: 0, done: 0, scheduled: 0, lost: 0 };
  for (const a of items) {
    counts[a.group] += 1;
    totals[a.group] += a.value;
  }
  totals.all = totals.done + totals.scheduled;
  return { items, counts, totals };
}

export const HISTORY_FILTERS = Object.freeze(['all', 'done', 'scheduled', 'lost']);
export function filterHistory(items, filter = 'all') {
  return filter === 'all' ? items : items.filter((a) => a.group === filter);
}

// A receber: próximos "marcado" (de hoje em diante), por data e horário.
export function upcomingReceivables(appointments, todayKey, limit = 8, config = CONFIG) {
  const all = appointments
    .filter((a) => a.status === 'marcado' && a.dateKey >= todayKey)
    .sort((x, y) => (x.dateKey + x.time).localeCompare(y.dateKey + y.time));
  return {
    items: all.slice(0, limit).map((a) => ({ ...a, label: apptLabel(a, config), value: apptPrice(a, config) })),
    more: Math.max(0, all.length - limit),
    total: all.reduce((t, a) => t + apptPrice(a, config), 0),
  };
}

// ---------- Bolinha de "agendamento novo ainda não visto" (abas de dia da agenda) ----------
// Conta só o que veio do site, ainda não foi visto pelo barbeiro e continua "marcado".
// Encaixe do barbeiro (source 'painel') nunca conta.
export function isUnseen(a) {
  return a?.source === 'site' && a.seenByBarber === false && a.status === 'marcado';
}

// { dateKey: quantidade } dos não vistos do barbeiro ('all' = todos os barbeiros).
export function unseenCountByDay(appointments, barberId = 'all') {
  const out = {};
  for (const a of appointments) {
    if (!isUnseen(a) || (barberId !== 'all' && a.barberId !== barberId)) continue;
    out[a.dateKey] = (out[a.dateKey] || 0) + 1;
  }
  return out;
}

// { barberId: quantidade } dos não vistos, para as abas de barbeiro.
export function unseenCountByBarber(appointments) {
  const out = {};
  for (const a of appointments) if (isUnseen(a)) out[a.barberId] = (out[a.barberId] || 0) + 1;
  return out;
}

// Texto da bolinha: '' (sem bolinha), '1'...'9' ou '9+'.
export function badgeText(n) {
  if (!(n > 0)) return '';
  return n > 9 ? '9+' : String(n);
}
