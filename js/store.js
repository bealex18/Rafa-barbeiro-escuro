// DataStore: contrato único entre a interface e os dados.
//
// Contrato (LocalDataStore e ApiDataStore):
//   getAppointments(filter?)            -> Appointment[]
//   createAppointment(input)            -> { ok, appointment?, reason?, message? }
//   updateAppointmentStatus(id, status) -> { ok, appointment?, reason? }
//   getAvailableSlots(query)            -> [{ time, barberId }]   (query.serviceIds: 1 a 3 serviços)
//   getClients()                        -> ClienteDerivado[]
//   getFinance()                        -> { doneMonth, earnedMonth, toReceive }
//   getValues()                         -> números do mês, por dia, por pedido (combinação) e histórico
//   searchAppointments(nome)            -> Appointment[]
//   resetDemo()                         -> void
//   getSettings()                       -> { keepPanelOpen }
//   updateSettings(patch)               -> settings
//
// A interface NUNCA lê localStorage diretamente: tudo passa por aqui.
// Este módulo não toca em window na importação (roda no Node para os testes).

import { CONFIG, STATUSES, normalizeServiceIds, servicesSummary } from './config.js?v=4';
import { normalizePhone, sanitizeText, timeToMin, uid } from './utils.js?v=4';
import { availableSlots, checkInterval, computeDemoToday, isOpenDay, openDaysFrom, pickBarber } from './availability.js?v=4';
import { buildSeed } from './demoSeed.js?v=4';
import { absentClients, computeFinance, computeKpis, deriveClients, appointmentHistory, financeByCombo, financeByDay, searchAppointments, upcomingReceivables } from './insights.js?v=4';

export const STORAGE_KEY = 'barbeiroautonomo.demo';

// ---------- Armazenamento com fallback em memória ----------
export function createMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

// Testa o storage real; se falhar (anônimo, bloqueado, cheio), usa memória.
export function resolveStorage(candidate) {
  try {
    if (!candidate) throw new Error('sem storage');
    const probe = '__cadeiraum_probe__';
    candidate.setItem(probe, '1');
    candidate.removeItem(probe);
    return { storage: candidate, persistent: true };
  } catch {
    return { storage: createMemoryStorage(), persistent: false };
  }
}

function browserLocalStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null; // acesso bloqueado lança exceção em alguns navegadores
  }
}

// Confere o formato de cada registro salvo. Qualquer coisa fora do formato atual
// (versão antiga, edição manual, gravação pela metade) faz a demo voltar ao cenário inicial.
export function isValidData(data, config = CONFIG) {
  if (!data || !Array.isArray(data.clients) || !Array.isArray(data.appointments)) return false;
  if (!data.settings || typeof data.settings !== 'object') return false;
  const clientIds = new Set();
  for (const c of data.clients) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string') return false;
    clientIds.add(c.id);
  }
  return data.appointments.every(
    (a) =>
      a &&
      typeof a.id === 'string' &&
      clientIds.has(a.clientId) &&
      typeof a.clientName === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(a.dateKey) &&
      Number.isFinite(timeToMin(a.time)) &&
      STATUSES.includes(a.status) &&
      Array.isArray(a.services) &&
      normalizeServiceIds(a.services, config) !== null &&
      Number.isFinite(a.duration) &&
      a.duration > 0 &&
      Number.isFinite(a.price),
  );
}

const TRANSITIONS = { marcado: ['atendido', 'faltou', 'cancelado'] };

export class LocalDataStore {
  constructor({ storage, now = () => new Date(), config = CONFIG } = {}) {
    const resolved = resolveStorage(storage === undefined ? browserLocalStorage() : storage);
    this.storage = resolved.storage;
    this.persistent = resolved.persistent;
    this.config = config;
    this.nowFn = now;
    this.listeners = new Set();
    this.state = null;
    this.load();
  }

  // ----- relógio da demo -----
  getDemoClock() {
    const { todayKey, realClosed, realKey } = computeDemoToday(this.nowFn(), this.config);
    const vt = this.config.demo.virtualTime;
    return { todayKey, realKey, realClosed, time: vt, minutes: timeToMin(vt) };
  }

  get todayKey() {
    return this.getDemoClock().todayKey;
  }

  nowRef() {
    const c = this.getDemoClock();
    return { dateKey: c.todayKey, minutes: c.minutes };
  }

  getOpenDays(count = this.config.demo.horizonDays) {
    return openDaysFrom(this.todayKey, count, this.config);
  }

  // ----- persistência -----
  freshState() {
    const todayKey = this.todayKey;
    const { clients, appointments } = buildSeed(todayKey, this.config);
    return {
      schemaVersion: this.config.demo.schemaVersion,
      seedDay: todayKey,
      settings: { keepPanelOpen: false },
      clients,
      appointments,
    };
  }

  load() {
    let parsed = null;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }
    const valid =
      parsed &&
      parsed.schemaVersion === this.config.demo.schemaVersion &&
      parsed.seedDay === this.todayKey && // cenário é relativo ao dia: dia novo, cenário novo
      isValidData(parsed, this.config);
    if (valid) {
      this.state = parsed;
    } else {
      this.state = this.freshState();
      this.save();
    }
    return this.state;
  }

  save() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage cheio ou bloqueado no meio do uso: segue em memória sem quebrar a página.
      const mem = createMemoryStorage();
      mem.setItem(STORAGE_KEY, JSON.stringify(this.state));
      this.storage = mem;
      this.persistent = false;
    }
  }

  // Relê do storage (outra aba/página mudou) e avisa a interface.
  reload() {
    const before = JSON.stringify(this.state);
    this.load();
    if (JSON.stringify(this.state) !== before) this.emit('reload');
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(type) {
    for (const fn of this.listeners) fn(type);
  }

  commit(type) {
    this.save();
    this.emit(type);
  }

  // ----- contrato -----
  getAppointments({ dateKey, barberId } = {}) {
    return this.state.appointments
      .filter((a) => (!dateKey || a.dateKey === dateKey) && (!barberId || a.barberId === barberId))
      .sort((a, b) => (a.dateKey + a.time).localeCompare(b.dateKey + b.time))
      .map((a) => ({ ...a }));
  }

  getAppointment(id) {
    const a = this.state.appointments.find((x) => x.id === id);
    return a ? { ...a } : null;
  }

  getAvailableSlots({ dateKey, serviceIds, serviceId, barberId = 'any' }) {
    return availableSlots({ dateKey, serviceIds, serviceId, barberId, appointments: this.state.appointments, config: this.config, now: this.nowRef() });
  }

  findClientByPhone(phone) {
    const p = normalizePhone(phone);
    if (!p) return null;
    return this.getClients().find((c) => c.phone === p) || null;
  }

  // input: { serviceIds (1 a 3, sem repetir), barberId ('any' ou id), dateKey, time, clientName, phone, source,
  //          acceptTerms, consentWhatsapp }
  // Com source 'site' (cliente no site): WhatsApp e aceite dos Termos de Serviço são obrigatórios.
  createAppointment(input) {
    const ids = normalizeServiceIds(input.serviceIds ?? input.serviceId, this.config);
    if (!ids) return { ok: false, reason: 'servico', message: `Escolha de 1 a ${this.config.maxServicesPerBooking} serviços, sem repetir.` };
    const sum = servicesSummary(ids, this.config);
    const name = sanitizeText(input.clientName ?? '', 40);
    if (name.length < 2) return { ok: false, reason: 'nome', message: 'Informe o nome.' };
    const phone = normalizePhone(input.phone);
    const fromSite = input.source === 'site'; // agendamento feito pelo cliente no site
    if (fromSite && input.acceptTerms !== true) return { ok: false, reason: 'termos', message: 'Aceite os Termos de Serviço para marcar.' };
    if ((input.requirePhone || fromSite) && !phone) return { ok: false, reason: 'telefone', message: 'Informe um WhatsApp válido com DDD.' };
    if (!isOpenDay(input.dateKey, this.config)) return { ok: false, reason: 'fechado', message: 'Não tem atendimento nesse dia.' };

    // Revalida tudo no momento de salvar (a agenda pode ter mudado em outra aba).
    const params = { dateKey: input.dateKey, time: input.time, duration: sum.duration, appointments: this.state.appointments, config: this.config, now: this.nowRef() };
    let barberId = input.barberId;
    if (!barberId || barberId === 'any') {
      barberId = pickBarber(params);
      if (!barberId) return { ok: false, reason: 'ocupado', message: 'Esse horário acabou de ser ocupado. Escolha outro.' };
    } else {
      const check = checkInterval({ ...params, barberId });
      if (!check.ok) {
        const message = check.reason === 'passou' ? 'Esse horário já passou.' : 'Esse horário não está mais livre. Escolha outro.';
        return { ok: false, reason: check.reason, message };
      }
    }

    // Cliente: reconhece pelo telefone ou cria um novo.
    let client = phone ? this.state.clients.find((c) => c.phone === phone) : null;
    const consentWhatsapp = input.consentWhatsapp === true;
    if (client) {
      client.name = name;
    } else {
      client = { id: uid('c'), name, phone: phone || '', createdAt: new Date().toISOString() };
      this.state.clients.push(client);
    }
    // Última escolha do cliente sobre receber avisos pelo WhatsApp (opcional, desmarcada por padrão).
    if (fromSite) client.consentWhatsapp = consentWhatsapp;

    const appointment = {
      id: uid('ag'),
      clientId: client.id,
      clientName: name,
      phone: phone || '',
      services: sum.ids,
      barberId,
      dateKey: input.dateKey,
      time: input.time,
      duration: sum.duration,
      price: sum.price, // valor interno de exemplo (só o painel mostra)
      status: 'marcado',
      source: input.source || 'site',
      ...(fromSite ? { termsAccepted: true, consentWhatsapp } : {}),
      isNew: (input.source || 'site') === 'site',
      createdAt: new Date().toISOString(),
    };
    this.state.appointments.push(appointment);
    this.commit('create');
    return { ok: true, appointment: { ...appointment } };
  }

  updateAppointmentStatus(id, status) {
    if (!STATUSES.includes(status)) return { ok: false, reason: 'status' };
    const a = this.state.appointments.find((x) => x.id === id);
    if (!a) return { ok: false, reason: 'nao-encontrado' };
    if (!(TRANSITIONS[a.status] || []).includes(status)) return { ok: false, reason: 'transicao' };
    a.status = status;
    a.isNew = false;
    a.updatedAt = new Date().toISOString();
    this.commit('status');
    return { ok: true, appointment: { ...a } };
  }

  getClients() {
    return deriveClients(this.state.clients, this.state.appointments, { todayKey: this.todayKey, config: this.config });
  }

  getAbsentClients() {
    return absentClients(this.getClients());
  }

  getKpis() {
    return computeKpis(this.state.appointments, this.getClients(), this.todayKey);
  }

  getFinance() {
    return computeFinance(this.state.appointments, this.todayKey, this.config);
  }

  // Tudo o que a janela "Valores" mostra, calculado dos dados atuais.
  getValues() {
    const all = this.state.appointments;
    return {
      todayKey: this.todayKey,
      ...computeFinance(all, this.todayKey, this.config),
      byDay: financeByDay(all, this.todayKey, this.config),
      byCombo: financeByCombo(all, this.todayKey, this.config),
      history: appointmentHistory(all, this.config),
      upcoming: upcomingReceivables(all, this.todayKey, 8, this.config),
    };
  }

  searchAppointments(query) {
    return searchAppointments(this.state.appointments, query).map((a) => ({ ...a }));
  }

  resetDemo() {
    this.state = this.freshState();
    this.commit('reset');
  }

  getSettings() {
    return { ...this.state.settings };
  }

  updateSettings(patch = {}) {
    const next = { ...this.state.settings };
    // Barbeiro autônomo: "manter conectado neste aparelho" (só na demo; em produção seria uma sessão de login).
    if ('keepPanelOpen' in patch) next.keepPanelOpen = Boolean(patch.keepPanelOpen);
    this.state.settings = next;
    this.commit('settings');
    return { ...next };
  }
}
