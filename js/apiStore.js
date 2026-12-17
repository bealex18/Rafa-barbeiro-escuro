// ApiDataStore: modo online (Supabase). Mesmo contrato do LocalDataStore (js/store.js):
// as leituras são síncronas sobre um retrato carregado do banco; as gravações devolvem Promises.
//
//   role 'site'   (visitante anônimo): carrega só data, hora e duração dos horários ocupados
//                 (função busy_slots). Agenda pela função book_appointment, que revalida tudo
//                 no banco com trava. Nunca lê as tabelas de clientes ou agendamentos.
//   role 'painel' (barbeiro logado e cadastrado em staff): lê a agenda e os clientes (RLS),
//                 encaixa, conclui/falta/cancela e redefine a senha do cliente.
//
// Data e hora: as reais, no fuso CONFIG.timeZone (America/Sao_Paulo). Sem cenário de exemplo.

import { CONFIG, getBarber, normalizeServiceIds, servicesSummary } from './config.js?v=12';
import { DataReads, PIN_MESSAGES } from './store.js?v=12';
import { fitConflicts, fitNote, isOpenDay } from './availability.js?v=12';
import { addDays, zonedNow } from './utils.js?v=12';

const NET_MESSAGE = 'Sem conexão com a agenda. Confira a internet e tente de novo.';
const HISTORY_DAYS = 400; // o painel carrega ~13 meses para trás (Valores, histórico e clientes sumidos)
const PAGE = 1000;

// Linha do banco -> formato de agendamento usado pela interface.
export function rowToAppointment(r) {
  return {
    id: r.id,
    clientId: r.client_id,
    clientName: r.client_name,
    phone: r.phone || '',
    services: Array.isArray(r.services) ? [...r.services] : [],
    barberId: r.barber_id,
    dateKey: String(r.date_key).slice(0, 10),
    time: String(r.start_time).slice(0, 5),
    duration: Number(r.duration),
    price: Number(r.price),
    priceFinal: Number(r.price_final),
    status: r.status,
    source: r.source,
    notes: r.notes || '',
    isNew: Boolean(r.is_new),
    seenByBarber: r.seen_by_barber !== false,
    createdAt: r.created_at,
  };
}

// Resposta JSON das funções do banco (book_appointment etc.) -> mesmo formato.
function jsonToAppointment(j, fallbackBarber) {
  return {
    ...j,
    barberId: j.barberId || fallbackBarber,
    price: Number(j.price ?? NaN),
    priceFinal: Number(j.priceFinal ?? NaN),
    duration: Number(j.duration),
    notes: j.notes || '',
    phone: j.phone || '',
  };
}

export class ApiDataStore extends DataReads {
  constructor({ client, role = 'site', config = CONFIG, now = () => new Date() } = {}) {
    super();
    if (!client) throw new Error('ApiDataStore precisa do cliente do Supabase.');
    this.client = client;
    this.role = role;
    this.config = config;
    this.nowFn = now;
    this.mode = 'online';
    this.persistent = true;
    this.listeners = new Set();
    this.state = { appointments: [], clients: [] };
    this.loaded = false;
    this.loading = null;
    this.channel = null;
    this.refreshTimer = null;
  }

  // ----- relógio real -----
  getClock() {
    const z = zonedNow(this.nowFn(), this.config.timeZone);
    return { todayKey: z.dateKey, realKey: z.dateKey, realClosed: !isOpenDay(z.dateKey, this.config), time: z.time, minutes: z.minutes, hour: z.hour, simulated: false };
  }

  get todayKey() {
    return this.getClock().todayKey;
  }

  // ----- carga -----
  ready() {
    if (this.loaded) return Promise.resolve(true);
    return this.refresh();
  }

  // Recarrega do banco. Em erro, lança (a tela mostra "Tentar de novo") e mantém o retrato anterior.
  refresh() {
    if (this.loading) return this.loading;
    this.loading = (this.role === 'painel' ? this.loadPanel() : this.loadBusy())
      .then((state) => {
        const before = this.loaded ? JSON.stringify(this.state) : null;
        this.state = state;
        const first = !this.loaded;
        this.loaded = true;
        if (!first && before !== JSON.stringify(this.state)) this.emit('reload');
        return true;
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }

  async loadBusy() {
    const { first, last } = { first: this.todayKey, last: addDays(this.todayKey, this.config.bookingWindowDays - 1) };
    const { data, error } = await this.client.rpc('busy_slots', { p_from: first, p_to: last });
    if (error) throw error;
    const barberId = this.config.barbers[0].id;
    // Só o necessário para calcular horários livres: nenhum nome, telefone ou serviço.
    const appointments = (data || []).map((r, i) => ({ id: `ocupado_${i}`, barberId, dateKey: String(r.date_key).slice(0, 10), time: String(r.start_time).slice(0, 5), duration: Number(r.duration), status: 'marcado' }));
    return { appointments, clients: [] };
  }

  async loadPanel() {
    const from = addDays(this.todayKey, -HISTORY_DAYS);
    const appointments = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await this.client.from('appointments').select('*').gte('date_key', from).order('date_key').order('start_time').range(offset, offset + PAGE - 1);
      if (error) throw error;
      appointments.push(...(data || []).map(rowToAppointment));
      if (!data || data.length < PAGE) break;
    }
    const clients = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await this.client.from('clients').select('id, name, phone, consent_whatsapp, has_pin, created_at').order('created_at').range(offset, offset + PAGE - 1);
      if (error) throw error;
      clients.push(...(data || []).map((c) => ({ id: c.id, name: c.name, phone: c.phone || '', consentWhatsapp: Boolean(c.consent_whatsapp), hasPin: Boolean(c.has_pin), createdAt: c.created_at })));
      if (!data || data.length < PAGE) break;
    }
    return { appointments, clients };
  }

  // Compatível com setupSync (ui.js): reler ao voltar para a aba.
  reload() {
    this.refresh().catch((err) => console.warn('[agenda] não atualizou:', err));
  }

  clientRows() {
    return this.state.clients.map((c) => ({ ...c }));
  }

  // ----- tempo real (painel) -----
  // Agendamento novo, mudança ou exclusão na tabela: recarrega (com um pequeno atraso para juntar eventos).
  // Também recarrega a cada 60 s, caso o tempo real caia.
  startLive() {
    const schedule = () => {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = setTimeout(() => this.reload(), 400);
    };
    if (this.role === 'painel' && this.client.channel && !this.channel) {
      this.channel = this.client
        .channel('agenda')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, schedule)
        .subscribe();
    }
    this.poll ||= setInterval(() => this.reload(), 60000);
  }

  stopLive() {
    if (this.channel) this.client.removeChannel?.(this.channel);
    this.channel = null;
    clearInterval(this.poll);
    this.poll = null;
  }

  async rpc(name, args) {
    try {
      const { data, error } = await this.client.rpc(name, args);
      if (error) return { ok: false, reason: 'erro', message: error.message || NET_MESSAGE };
      return data ?? { ok: false, reason: 'erro', message: NET_MESSAGE };
    } catch {
      return { ok: false, reason: 'rede', message: NET_MESSAGE };
    }
  }

  // ----- gravações -----
  async createAppointment(input) {
    const ids = normalizeServiceIds(input.serviceIds ?? input.serviceId, this.config);
    if (!ids) return { ok: false, reason: 'servico', message: `Escolha de 1 a ${this.config.maxServicesPerBooking} serviços, sem repetir.` };
    if (input.source === 'painel') {
      const barberId = input.barberId && input.barberId !== 'any' ? input.barberId : this.config.barbers[0].id;
      if (!getBarber(barberId, this.config)) return { ok: false, reason: 'barbeiro', message: 'Barbeiro não encontrado.' };
      const conflicts = fitConflicts({ barberId, dateKey: input.dateKey, time: input.time, duration: servicesSummary(ids, this.config).duration, appointments: this.state.appointments, config: this.config });
      const r = await this.rpc('panel_create_appointment', {
        p_services: ids,
        p_date: input.dateKey,
        p_time: input.time,
        p_name: input.clientName ?? '',
        p_phone: input.phone ?? '',
        p_price_final: input.priceFinal === undefined || input.priceFinal === '' ? null : Number(String(input.priceFinal).replace(',', '.')),
        p_already_done: input.alreadyDone === true,
        p_notes: input.notes ?? '',
      });
      if (!r.ok) return r;
      const appointment = jsonToAppointment(r.appointment, barberId);
      this.state.appointments.push(appointment);
      this.emit('create');
      this.reload();
      return { ok: true, appointment: { ...appointment }, ...(conflicts.any ? { note: fitNote(conflicts) } : {}) };
    }
    // Site: tudo é revalidado no banco (expediente, almoço, janela de 30 dias, conflito com trava, senha).
    const r = await this.rpc('book_appointment', {
      p_services: ids,
      p_date: input.dateKey,
      p_time: input.time,
      p_name: input.clientName ?? '',
      p_phone: input.phone ?? '',
      p_accept_terms: input.acceptTerms === true,
      p_consent_whatsapp: input.consentWhatsapp === true,
      p_notes: input.notes ?? '',
      p_pin: input.pin ?? null,
      p_token: input.clientToken ?? null,
    });
    if (!r.ok) {
      if (r.reason === 'ocupado' || r.reason === 'passou') this.reload();
      return r;
    }
    const appointment = jsonToAppointment(r.appointment, this.config.barbers[0].id);
    this.state.appointments.push({ id: appointment.id, barberId: appointment.barberId, dateKey: appointment.dateKey, time: appointment.time, duration: appointment.duration, status: 'marcado' });
    this.emit('create');
    return { ok: true, appointment, token: r.token, clientName: r.clientName };
  }

  async updateAppointmentStatus(id, status) {
    const r = await this.rpc('panel_set_status', { p_id: id, p_status: status });
    if (!r.ok) return r;
    const a = jsonToAppointment(r.appointment, this.config.barbers[0].id);
    this.state.appointments = this.state.appointments.map((x) => (x.id === id ? { ...x, ...a } : x));
    this.emit('status');
    return { ok: true, appointment: { ...a } };
  }

  // Clicar no agendamento novo: some da bolinha na hora (e grava no banco em seguida).
  markAppointmentSeen(id) {
    const a = this.state.appointments.find((x) => x.id === id);
    if (!a || a.seenByBarber !== false) return false;
    a.seenByBarber = true;
    this.emit('seen');
    this.rpc('panel_mark_seen', { p_id: id }).then((r) => {
      if (r && r.ok === false) console.warn('[agenda] não marcou como visto:', r.message);
    });
    return true;
  }

  async resetClientPin(clientId) {
    const r = await this.rpc('reset_client_pin', { p_client: clientId });
    if (r.ok) {
      this.state.clients = this.state.clients.map((c) => (c.id === clientId ? { ...c, hasPin: false } : c));
      this.emit('client');
    }
    return r;
  }

  // ----- "Meus cortes" -----
  clientLogin(phone, pin) {
    return this.rpc('client_login', { p_phone: phone ?? '', p_pin: pin ?? '' });
  }

  async clientHistory(token) {
    if (!token) return { ok: false, reason: 'sessao', message: PIN_MESSAGES.sessao };
    return this.rpc('client_history', { p_token: token });
  }

  clientLogout(token) {
    return this.rpc('client_logout', { p_token: token ?? '' });
  }

  // ----- o que só existe na demo -----
  resetDemo() {
    throw new Error('Reiniciar existe só na demonstração.');
  }

  // "Manter conectado" do painel online é a sessão do Supabase Auth (js/supabaseClient.js).
  getSettings() {
    return { keepPanelOpen: false };
  }

  updateSettings() {
    return { keepPanelOpen: false };
  }
}
