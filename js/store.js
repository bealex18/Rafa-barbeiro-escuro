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
//   getClock() / getBookingDays()       -> relógio (simulado na demo, real no online) e dias abertos da janela de 30 dias
//   clientLogin(phone, pin) / clientHistory(token) / clientLogout(token)  -> "Meus cortes"
//   resetClientPin(clientId)            -> o barbeiro apaga a senha do cliente (ele cria outra no próximo agendamento)
//
// Leituras são síncronas (sobre os dados já carregados). Gravações podem ser aguardadas com
// `await` nos dois modos: o ApiDataStore (js/apiStore.js, modo online) devolve Promises.
//
// A interface NUNCA lê localStorage diretamente: tudo passa por aqui.
// Este módulo não toca em window na importação (roda no Node para os testes).

import { CONFIG, STATUSES, getBarber, normalizeServiceIds, servicesSummary } from './config.js?v=10';
import { charCount, isValidPin, minToTime, normalizePhone, sanitizeNotes, sanitizeText, sha256Hex, timeToMin, uid } from './utils.js?v=10';
import { availableSlots, bookingDays, checkInterval, computeDemoToday, fitConflicts, fitNote, freeUntil, inBookingWindow, isOpenDay, openDaysFrom, pickBarber } from './availability.js?v=10';
import { buildSeed, demoPinHash, DEMO_PIN_CLIENT } from './demoSeed.js?v=10';
import { absentClients, computeFinance, computeKpis, deriveClients, appointmentHistory, financeByCombo, financeByDay, searchAppointments, upcomingReceivables } from './insights.js?v=10';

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
      Number.isFinite(a.price) &&
      Number.isFinite(a.priceFinal) &&
      a.priceFinal >= 0 &&
      typeof a.notes === 'string' &&
      typeof a.seenByBarber === 'boolean',
  );
}

// Origem do agendamento: 'site' (cliente), 'painel' (encaixe do barbeiro) ou 'seed' (cenário).
export const SOURCES = Object.freeze(['site', 'painel', 'seed']);
const LEGACY_SOURCES = { encaixe: 'painel', panel: 'painel', walkin: 'painel' };

// Preço final digitado pelo barbeiro no encaixe: número de 0 a 9999, até 2 casas.
export function parsePrice(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' && !/\d/.test(String(value))) return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 9999) return null;
  return Math.round(n * 100) / 100;
}

// "Salvar encaixe" só fica desativado se faltar o essencial: 1 serviço, o nome ou um valor válido.
// Conflito de horário NUNCA entra aqui (o barbeiro decide).
export function fitFormReady({ serviceIds = [], clientName = '', priceFinal = '', phone = '' } = {}, config = CONFIG) {
  if (!normalizeServiceIds(serviceIds, config)) return { ok: false, reason: 'servico' };
  if (sanitizeText(clientName, 40).length < 2) return { ok: false, reason: 'nome' };
  if (parsePrice(priceFinal) === null) return { ok: false, reason: 'preco' };
  if (String(phone ?? '').trim() && !normalizePhone(phone)) return { ok: false, reason: 'telefone' };
  return { ok: true };
}

// Migração de dados salvos por versões anteriores (mesmo dia do cenário):
//   - serviço único (serviceId/service) ou serviceIds viram a lista `services`;
//   - sem duração: soma dos serviços; sem preço: tabela de combinações; sem preço final: o de tabela;
//   - source 'encaixe' vira 'painel'.
// Agendamento sem serviço identificável (ou sem cliente) é DESCARTADO, nunca fica com valor zero.
export function migrateData(data, config = CONFIG) {
  if (!data || !Array.isArray(data.clients) || !Array.isArray(data.appointments)) return { data: null, dropped: 0, changed: false };
  const clientIds = new Set(data.clients.filter((c) => c && typeof c.id === 'string').map((c) => c.id));
  let dropped = 0;
  let changed = data.schemaVersion !== config.demo.schemaVersion;
  const appointments = [];
  for (const raw of data.appointments) {
    if (!raw || typeof raw !== 'object' || !clientIds.has(raw.clientId)) {
      dropped++;
      continue;
    }
    const ids = normalizeServiceIds(raw.services ?? raw.serviceIds ?? raw.serviceId ?? raw.service, config);
    if (!ids) {
      dropped++;
      continue;
    }
    const sum = servicesSummary(ids, config);
    const a = { ...raw, services: sum.ids };
    delete a.serviceIds;
    delete a.serviceId;
    delete a.service;
    if (!(Number.isFinite(a.duration) && a.duration > 0)) a.duration = sum.duration;
    if (!Number.isFinite(a.price)) a.price = sum.price;
    const final = parsePrice(a.priceFinal);
    a.priceFinal = final === null ? a.price : final;
    if (LEGACY_SOURCES[a.source]) a.source = LEGACY_SOURCES[a.source];
    // Dados de antes da bolinha de "novo": tudo conta como já visto (nenhuma bolinha surge na migração).
    if (typeof a.seenByBarber !== 'boolean') a.seenByBarber = true;
    if (!SOURCES.includes(a.source)) a.source = 'site';
    // Antes do campo "Observações": vazio.
    if (typeof a.notes !== 'string') a.notes = '';
    if (JSON.stringify(a) !== JSON.stringify(raw)) changed = true;
    appointments.push(a);
  }
  if (dropped) changed = true;
  // Nada aproveitável: volta ao cenário inicial (melhor que uma agenda vazia sem explicação).
  if (!appointments.length) return { data: null, dropped, changed: true };
  // Só os campos do formato atual (campos de versões antigas, como offsetDays, saem).
  const settings = { keepPanelOpen: Boolean(data.settings?.keepPanelOpen) };
  // Antes da senha de "Meus cortes": o cliente de exemplo ganha a senha da demo.
  const clients = data.clients.map((c) => (c && c.id === DEMO_PIN_CLIENT && !c.pinHash ? { ...c, pinHash: demoPinHash(c.id, config.demo.sampleClientPin) } : c));
  const clientSessions = Array.isArray(data.clientSessions) ? data.clientSessions.filter((x) => x && typeof x.tokenHash === 'string') : [];
  const clean = { schemaVersion: config.demo.schemaVersion, seedDay: data.seedDay, settings, clients, clientSessions, appointments };
  return { data: clean, dropped, changed: changed || JSON.stringify(clean) !== JSON.stringify(data) };
}

const TRANSITIONS = { marcado: ['atendido', 'faltou', 'cancelado'] };

// Mensagens da senha do cliente (iguais às do banco, em supabase/schema.sql).
export const PIN_MESSAGES = Object.freeze({
  'senha-nova': 'Crie uma senha de 4 a 6 números. Ela abre "Meus cortes".',
  'senha-errada': 'Senha não confere. Use a senha do seu primeiro agendamento ou peça ao barbeiro para redefinir.',
  bloqueado: 'Muitas tentativas erradas. Tente de novo mais tarde ou peça ao barbeiro para redefinir a senha.',
  login: 'WhatsApp ou senha não conferem.',
  sessao: 'Seu acesso expirou. Entre de novo com WhatsApp e senha.',
});

function randomToken() {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Leituras comuns aos dois modos, sempre sobre os dados já carregados em this.state
// ({ appointments, clients }). LocalDataStore (demo) e ApiDataStore (online) herdam daqui.
export class DataReads {
  nowRef() {
    const c = this.getClock();
    return { dateKey: c.todayKey, minutes: c.minutes };
  }

  // Sem número: os dias abertos da janela de agendamento (30 dias corridos, contando hoje).
  getOpenDays(count) {
    return count === undefined ? this.getBookingDays() : openDaysFrom(this.todayKey, count, this.config);
  }

  getBookingDays() {
    return bookingDays(this.todayKey, this.config);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(type) {
    for (const fn of this.listeners) fn(type);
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

  // Até que horário o barbeiro está livre a partir de `time` (null se o início já está ocupado).
  getFreeUntil({ barberId, dateKey, time }) {
    const m = freeUntil({ barberId, dateKey, time, appointments: this.state.appointments, config: this.config });
    return m === null ? null : minToTime(m);
  }

  // O que o encaixe atravessa (outros clientes, almoço, fim do expediente): só para a nota
  // informativa da janela "Encaixar". Nunca bloqueia.
  getFitConflicts({ barberId, dateKey, time, serviceIds }) {
    const ids = normalizeServiceIds(serviceIds, this.config);
    if (!ids) return null;
    return fitConflicts({ barberId, dateKey, time, duration: servicesSummary(ids, this.config).duration, appointments: this.state.appointments, config: this.config });
  }

  findClientByPhone(phone) {
    const p = normalizePhone(phone);
    if (!p) return null;
    return this.getClients().find((c) => c.phone === p) || null;
  }

  // Clientes para o painel (histórico, último serviço, sumidos). clientRows() nunca traz o hash da senha.
  getClients() {
    return deriveClients(this.clientRows(), this.state.appointments, { todayKey: this.todayKey, config: this.config });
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
}

export class LocalDataStore extends DataReads {
  constructor({ storage, now = () => new Date(), config = CONFIG } = {}) {
    super();
    const resolved = resolveStorage(storage === undefined ? browserLocalStorage() : storage);
    this.storage = resolved.storage;
    this.persistent = resolved.persistent;
    this.config = config;
    this.nowFn = now;
    this.listeners = new Set();
    this.state = null;
    this.mode = 'demo';
    this.load();
  }

  // Mesma forma do ApiDataStore: a interface sempre faz `await store.ready()` antes de desenhar.
  ready() {
    return Promise.resolve(true);
  }

  refresh() {
    this.reload();
    return Promise.resolve(true);
  }

  // ----- relógio da demo -----
  getDemoClock() {
    const { todayKey, realClosed, realKey } = computeDemoToday(this.nowFn(), this.config);
    const vt = this.config.demo.virtualTime;
    return { todayKey, realKey, realClosed, time: vt, minutes: timeToMin(vt) };
  }

  // Relógio que a interface usa (nos dois modos). Na demo, horário simulado.
  getClock() {
    return { ...this.getDemoClock(), simulated: true, hour: Math.floor(timeToMin(this.config.demo.virtualTime) / 60) };
  }

  get todayKey() {
    return this.getDemoClock().todayKey;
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
      clientSessions: [],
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
    // Cenário é relativo ao dia: dia novo, cenário novo. No mesmo dia, dados de versões
    // anteriores são migrados (e o que não dá para corrigir é descartado, sem tela em branco).
    const sameDay = parsed && parsed.seedDay === this.todayKey && Number(parsed.schemaVersion) <= this.config.demo.schemaVersion;
    const migrated = sameDay ? migrateData(parsed, this.config) : { data: null };
    this.lastMigration = migrated.data ? { dropped: migrated.dropped } : null;
    if (migrated.data && isValidData(migrated.data, this.config)) {
      this.state = migrated.data;
      if (migrated.changed) this.save();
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

  commit(type) {
    this.save();
    this.emit(type);
  }

  // Caminho ÚNICO de criação, para o site e para o encaixe do painel (mesmo formato de dados).
  // input: { serviceIds (1 a 3, sem repetir), barberId ('any' ou id), dateKey, time, clientName, phone,
  //          source ('site' | 'painel'), acceptTerms, consentWhatsapp, priceFinal, alreadyDone }
  // source 'site' (cliente no site): WhatsApp e aceite dos Termos de Serviço são obrigatórios; preço sempre o de tabela.
  // source 'painel' (encaixe do barbeiro): WhatsApp opcional; priceFinal editável; alreadyDone cria já "atendido";
  //   sem checagem de conflito de horário (o barbeiro decide; o resultado traz `note` se houver sobreposição).
  //   O site do cliente (js/site.js) sempre envia source 'site' e passa por toda a revalidação.
  createAppointment(input) {
    const ids = normalizeServiceIds(input.serviceIds ?? input.serviceId, this.config);
    if (!ids) return { ok: false, reason: 'servico', message: `Escolha de 1 a ${this.config.maxServicesPerBooking} serviços, sem repetir.` };
    const sum = servicesSummary(ids, this.config);
    const name = sanitizeText(input.clientName ?? '', 40);
    if (name.length < 2) return { ok: false, reason: 'nome', message: 'Informe o nome.' };
    const phone = normalizePhone(input.phone);
    const source = LEGACY_SOURCES[input.source] || input.source;
    if (input.source !== undefined && !SOURCES.includes(source)) return { ok: false, reason: 'origem', message: 'Origem do agendamento inválida.' };
    const fromSite = source === 'site'; // agendamento feito pelo cliente no site
    const fromPanel = source === 'painel'; // encaixe feito pelo barbeiro na agenda
    if (input.phone && String(input.phone).trim() && !phone && fromPanel) return { ok: false, reason: 'telefone', message: 'WhatsApp inválido. Corrija ou deixe em branco.' };
    let priceFinal = sum.price;
    if (fromPanel && input.priceFinal !== undefined && input.priceFinal !== null && input.priceFinal !== '') {
      priceFinal = parsePrice(input.priceFinal);
      if (priceFinal === null) return { ok: false, reason: 'preco', message: 'Informe um valor válido, de 0 a 9999 reais.' };
    }
    const alreadyDone = fromPanel && input.alreadyDone === true;
    if (alreadyDone && input.dateKey !== this.todayKey) return { ok: false, reason: 'atendido-fora-de-hoje', message: '"Já atendido agora" só vale para hoje.' };
    if (fromSite && input.acceptTerms !== true) return { ok: false, reason: 'termos', message: 'Aceite os Termos de Serviço para marcar.' };
    if ((input.requirePhone || fromSite) && !phone) return { ok: false, reason: 'telefone', message: 'Informe um WhatsApp válido com DDD.' };
    if (!isOpenDay(input.dateKey, this.config)) return { ok: false, reason: 'fechado', message: 'Não tem atendimento nesse dia.' };
    if (fromSite && !inBookingWindow(input.dateKey, this.todayKey, this.config)) {
      return { ok: false, reason: 'fora-da-janela', message: `Dá para marcar de hoje até ${this.config.bookingWindowDays - 1} dias à frente.` };
    }
    const notesMax = this.config.notesMax ?? 300;
    if (charCount(sanitizeNotes(input.notes ?? '', Infinity)) > notesMax) return { ok: false, reason: 'observacoes', message: `As observações podem ter até ${notesMax} caracteres.` };
    const notes = sanitizeNotes(input.notes ?? '', notesMax);

    // Quem manda na agenda é o barbeiro: o encaixe do painel NUNCA é recusado por conflito de
    // horário (próximo cliente, almoço, fim do expediente, sobreposição). Ele só recebe uma nota
    // informativa na janela. Qualquer outra origem (o site do cliente) revalida tudo, sempre.
    let barberId = input.barberId;
    let conflicts = null;
    if (fromPanel) {
      if (!barberId || barberId === 'any') barberId = this.config.barbers[0].id;
      if (!getBarber(barberId, this.config)) return { ok: false, reason: 'barbeiro', message: 'Barbeiro não encontrado.' };
      if (!Number.isFinite(timeToMin(input.time))) return { ok: false, reason: 'invalido', message: 'Horário inválido.' };
      conflicts = fitConflicts({ barberId, dateKey: input.dateKey, time: input.time, duration: sum.duration, appointments: this.state.appointments, config: this.config });
    } else {
      // Revalida tudo no momento de salvar (a agenda pode ter mudado em outra aba).
      const params = { dateKey: input.dateKey, time: input.time, duration: sum.duration, appointments: this.state.appointments, config: this.config, now: this.nowRef() };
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
    }

    // Cliente: reconhece pelo telefone ou cria um novo.
    let client = phone ? this.state.clients.find((c) => c.phone === phone) : null;
    const consentWhatsapp = input.consentWhatsapp === true;
    // Site: o WhatsApp sozinho não basta. Quem já tem senha confirma com ela (ou com o acesso
    // lembrado no aparelho); quem ainda não tem cria uma agora.
    if (fromSite) {
      const auth = this.authorizeClient(client, input);
      if (!auth.ok) return auth;
    }
    if (client) {
      client.name = name;
    } else {
      client = { id: uid('c'), name, phone: phone || '', createdAt: new Date().toISOString() };
      this.state.clients.push(client);
    }
    if (fromSite && !client.pinHash) client.pinHash = demoPinHash(client.id, input.pin);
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
      price: sum.price, // preço de tabela da combinação (valor interno de exemplo; só o painel mostra)
      priceFinal, // o que foi cobrado: usado em todos os totais
      status: alreadyDone ? 'atendido' : 'marcado',
      source: source || 'site',
      notes,
      ...(fromSite ? { termsAccepted: true, consentWhatsapp } : {}),
      isNew: (source || 'site') === 'site',
      seenByBarber: !fromSite, // false = conta na bolinha vermelha da aba do dia até o barbeiro clicar nele
      createdAt: new Date().toISOString(),
    };
    this.state.appointments.push(appointment);
    // Depois de marcar pelo site, o aparelho fica identificado (a interface decide se lembra).
    const token = fromSite ? this.openClientSession(client.id) : undefined;
    this.commit('create');
    return { ok: true, appointment: { ...appointment }, ...(token ? { token, clientName: client.name } : {}), ...(conflicts?.any ? { note: fitNote(conflicts) } : {}) };
  }

  // ----- senha do cliente ("Meus cortes") -----
  // Mesmas regras do banco: 4 a 6 números, hash (nunca a senha em texto), limite de tentativas.
  clientIsLocked(client) {
    return Boolean(client?.pinLockedUntil && client.pinLockedUntil > this.nowFn().getTime());
  }

  checkClientPin(client, pin) {
    if (this.clientIsLocked(client)) return { ok: false, reason: 'bloqueado', message: PIN_MESSAGES.bloqueado };
    if (isValidPin(String(pin ?? ''), this.config.clientPin) && demoPinHash(client.id, pin) === client.pinHash) {
      client.pinFails = 0;
      client.pinLockedUntil = null;
      return { ok: true };
    }
    client.pinFails = (client.pinFails || 0) + 1;
    if (client.pinFails >= this.config.clientPin.maxAttempts) {
      client.pinFails = 0;
      client.pinLockedUntil = this.nowFn().getTime() + this.config.clientPin.lockMinutes * 60000;
    }
    this.save(); // a tentativa errada conta mesmo sem agendamento
    return { ok: false, reason: client.pinLockedUntil ? 'bloqueado' : 'senha-errada', message: client.pinLockedUntil ? PIN_MESSAGES.bloqueado : PIN_MESSAGES['senha-errada'] };
  }

  authorizeClient(client, { pin, clientToken } = {}) {
    if (client?.pinHash) {
      const session = clientToken ? this.findClientSession(clientToken) : null;
      if (session && session.clientId === client.id) return { ok: true };
      return this.checkClientPin(client, pin);
    }
    if (!isValidPin(String(pin ?? ''), this.config.clientPin)) return { ok: false, reason: 'senha-nova', message: PIN_MESSAGES['senha-nova'] };
    return { ok: true };
  }

  openClientSession(clientId) {
    const token = randomToken();
    const days = this.config.clientPin.sessionDays;
    this.state.clientSessions = (this.state.clientSessions || []).filter((s) => s.expiresAt > this.nowFn().getTime());
    this.state.clientSessions.push({ tokenHash: sha256Hex(token), clientId, expiresAt: this.nowFn().getTime() + days * 86400000 });
    return token;
  }

  findClientSession(token) {
    if (typeof token !== 'string' || !token) return null;
    const hash = sha256Hex(token);
    const s = (this.state.clientSessions || []).find((x) => x.tokenHash === hash);
    return s && s.expiresAt > this.nowFn().getTime() ? s : null;
  }

  clientLogin(phone, pin) {
    const p = normalizePhone(phone);
    const client = p ? this.state.clients.find((c) => c.phone === p) : null;
    if (!client?.pinHash) return { ok: false, reason: 'login', message: PIN_MESSAGES.login };
    const check = this.checkClientPin(client, pin);
    if (!check.ok) return { ok: false, reason: check.reason === 'bloqueado' ? 'bloqueado' : 'login', message: check.reason === 'bloqueado' ? PIN_MESSAGES.bloqueado : PIN_MESSAGES.login };
    const token = this.openClientSession(client.id);
    this.commit('client');
    return { ok: true, token, client: { name: client.name } };
  }

  // Histórico do próprio cliente: só com o acesso (token) dele. Nada de telefone sozinho.
  clientHistory(token) {
    const s = this.findClientSession(token);
    const client = s && this.state.clients.find((c) => c.id === s.clientId);
    if (!client) return { ok: false, reason: 'sessao', message: PIN_MESSAGES.sessao };
    const appointments = this.state.appointments
      .filter((a) => a.clientId === client.id)
      .map((a) => ({ id: a.id, dateKey: a.dateKey, time: a.time, duration: a.duration, services: [...a.services], status: a.status, notes: a.notes || '' }));
    return { ok: true, client: { name: client.name, phone: client.phone }, todayKey: this.todayKey, appointments };
  }

  clientLogout(token) {
    if (typeof token !== 'string' || !token) return { ok: true };
    const hash = sha256Hex(token);
    this.state.clientSessions = (this.state.clientSessions || []).filter((x) => x.tokenHash !== hash);
    this.commit('client');
    return { ok: true };
  }

  // Painel: o barbeiro apaga a senha (o cliente cria outra no próximo agendamento) e
  // desconecta os aparelhos lembrados desse cliente.
  resetClientPin(clientId) {
    const c = this.state.clients.find((x) => x.id === clientId);
    if (!c) return { ok: false, reason: 'nao-encontrado' };
    c.pinHash = null;
    c.pinFails = 0;
    c.pinLockedUntil = null;
    this.state.clientSessions = (this.state.clientSessions || []).filter((x) => x.clientId !== clientId);
    this.commit('client');
    return { ok: true };
  }

  // O barbeiro clicou no agendamento novo (ou chegou a ele pela busca ou pelo link ?ag=):
  // só ESSE passa a "visto". Abrir o dia, trocar de aba ou recarregar não marca nada.
  markAppointmentSeen(id) {
    const a = this.state.appointments.find((x) => x.id === id);
    if (!a || a.seenByBarber !== false) return false;
    a.seenByBarber = true;
    this.commit('seen');
    return true;
  }

  updateAppointmentStatus(id, status) {
    if (!STATUSES.includes(status)) return { ok: false, reason: 'status' };
    const a = this.state.appointments.find((x) => x.id === id);
    if (!a) return { ok: false, reason: 'nao-encontrado' };
    if (!(TRANSITIONS[a.status] || []).includes(status)) return { ok: false, reason: 'transicao' };
    a.status = status;
    a.isNew = false;
    a.seenByBarber = true; // concluído, falta ou cancelado sai da contagem de novos
    a.updatedAt = new Date().toISOString();
    this.commit('status');
    return { ok: true, appointment: { ...a } };
  }

  clientRows() {
    return this.state.clients.map(({ pinHash, pinFails, pinLockedUntil, ...c }) => ({ ...c, hasPin: Boolean(pinHash) }));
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
