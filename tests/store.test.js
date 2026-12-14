import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { LocalDataStore, STORAGE_KEY, createMemoryStorage, resolveStorage } from '../js/store.js';
import { buildSeed } from '../js/demoSeed.js';
import { isOpenDay, checkInterval } from '../js/availability.js';
import { addDays } from '../js/utils.js';

const WED = () => new Date(2026, 11, 9, 16, 45); // quarta, 16:45 real (a demo usa 09:30 virtual)
const SUN = () => new Date(2026, 11, 13, 11, 0); // domingo (fechado)
const mk = (now = WED, storage = createMemoryStorage()) => new LocalDataStore({ storage, now });

test('seed: só dias abertos, sem sobreposição, um barbeiro com ~11 hoje', () => {
  for (const now of [WED, SUN]) {
    const store = mk(now);
    const today = store.todayKey;
    const all = store.getAppointments();
    assert.ok(all.every((a) => isOpenDay(a.dateKey)), 'nenhum agendamento em dia fechado');
    const rafa = all.filter((a) => a.dateKey === today && a.barberId === 'rafa');
    assert.ok(rafa.length >= 9 && rafa.length <= 12, `rafa: ${rafa.length}`);
    assert.ok(all.every((a) => a.barberId === 'rafa'), 'todo o seed é do único barbeiro');
    for (const a of all.filter((x) => x.status === 'marcado' || x.status === 'atendido')) {
      const others = all.filter((x) => x.id !== a.id);
      assert.ok(checkInterval({ barberId: a.barberId, dateKey: a.dateKey, time: a.time, duration: a.duration, appointments: others }).ok, `${a.id} ${a.dateKey} ${a.time}`);
    }
  }
});

test('seed: um atendido hoje, falta/cancelado, 3 sumidos visíveis sem simulação', () => {
  const store = mk();
  const today = store.getAppointments({ dateKey: store.todayKey });
  assert.equal(today.filter((a) => a.status === 'atendido').length, 1);
  assert.ok(today.some((a) => a.status === 'faltou' || a.status === 'cancelado'));
  const absent = store.getAbsentClients();
  assert.equal(absent.length, 3);
  assert.ok(absent.every((c) => c.daysSince > 30));
  const attendedToday = today.filter((a) => a.status === 'atendido').map((a) => a.clientId);
  assert.ok(absent.every((c) => !attendedToday.includes(c.id)));
});

test('seed é relativo ao dia (nada de data fixa)', () => {
  const a = buildSeed('2026-12-09');
  const b = buildSeed('2027-03-10');
  assert.notDeepEqual(a.appointments.map((x) => x.dateKey), b.appointments.map((x) => x.dateKey));
  assert.ok(b.appointments.some((x) => x.dateKey === '2027-03-10'));
});

test('demoToday em dia fechado: hoje vira terça e relógio é 09:30', () => {
  const store = mk(SUN);
  const clock = store.getDemoClock();
  assert.equal(clock.todayKey, '2026-12-15');
  assert.equal(clock.realClosed, true);
  assert.equal(clock.time, '09:30');
});

test('createAppointment revalida disponibilidade e duração', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const ok = store.createAppointment({ serviceIds: ['corte', 'barba'], barberId: 'rafa', dateKey: day, time: '15:00', clientName: 'Teste', phone: '21977776666' });
  assert.ok(ok.ok);
  const clash = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: day, time: '15:30', clientName: 'Outro', phone: '21977775555' });
  assert.equal(clash.ok, false);
  assert.equal(clash.reason, 'ocupado');
  const past = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: store.todayKey, time: '09:00', clientName: 'Atrasado' });
  assert.equal(past.ok, false);
  assert.equal(past.reason, 'passou');
  const lunch = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: day, time: '12:00', clientName: 'Almoço' });
  assert.equal(lunch.ok, false);
});

test('createAppointment com "Qualquer barbeiro" atribui um profissional livre', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const r = store.createAppointment({ serviceIds: ['corte'], barberId: 'any', dateKey: day, time: '16:00', clientName: 'Qualquer', phone: '' });
  assert.ok(r.ok);
  assert.ok(CONFIG.barbers.some((b) => b.id === r.appointment.barberId));
  assert.equal(r.appointment.isNew, true);
  assert.equal(r.appointment.source, 'site');
});

test('transições de estado: só a partir de marcado', () => {
  const store = mk();
  const a = store.getAppointments({ dateKey: store.todayKey }).find((x) => x.status === 'marcado');
  assert.ok(store.updateAppointmentStatus(a.id, 'atendido').ok);
  assert.equal(store.updateAppointmentStatus(a.id, 'cancelado').ok, false);
  assert.equal(store.updateAppointmentStatus(a.id, 'inventado').ok, false);
  assert.equal(store.updateAppointmentStatus('nao-existe', 'atendido').ok, false);
});

test('KPIs reagem a criar, concluir, faltar e cancelar', () => {
  const store = mk();
  const k0 = store.getKpis();
  const today = store.getAppointments({ dateKey: store.todayKey }).filter((a) => a.status === 'marcado');
  store.updateAppointmentStatus(today[0].id, 'atendido');
  store.updateAppointmentStatus(today[1].id, 'faltou');
  store.updateAppointmentStatus(today[2].id, 'cancelado');
  const k1 = store.getKpis();
  assert.equal(k1.done, k0.done + 1);
  assert.equal(k1.missedOrCanceled, k0.missedOrCanceled + 2);
  assert.equal(k1.scheduled, k0.scheduled - 3);
  const r = store.createAppointment({ serviceIds: ['sobrancelha'], barberId: 'rafa', dateKey: store.todayKey, time: '19:30', clientName: 'Encaixe', source: 'encaixe' });
  assert.ok(r.ok);
  assert.equal(store.getKpis().scheduled, k1.scheduled + 1);
});

test('histórico: só "atendido" conta; concluir atualiza o cliente', () => {
  const store = mk();
  const before = store.getClients().find((c) => c.id === 'c_diego');
  const appt = store.getAppointments({ dateKey: store.todayKey }).find((a) => a.clientId === 'c_diego');
  store.updateAppointmentStatus(appt.id, 'faltou');
  assert.equal(store.getClients().find((c) => c.id === 'c_diego').visits, before.visits);
  const store2 = mk();
  const appt2 = store2.getAppointments({ dateKey: store2.todayKey }).find((a) => a.clientId === 'c_diego');
  store2.updateAppointmentStatus(appt2.id, 'atendido');
  const after = store2.getClients().find((c) => c.id === 'c_diego');
  assert.equal(after.visits, before.visits + 1);
  assert.equal(after.lastVisit, store2.todayKey);
  assert.equal(after.lastService, 'Corte + Barba');
});

test('reconhecimento do cliente pelo WhatsApp (qualquer formato)', () => {
  const store = mk();
  for (const p of ['(21) 99999-0000', '5521999990000', '2199990000']) {
    const c = store.findClientByPhone(p);
    assert.ok(c, p);
    assert.equal(c.name, 'João Pereira');
    assert.equal(c.lastService, 'Corte + Barba');
    assert.deepEqual(c.lastServices, ['corte', 'barba']);
    assert.equal(c.lastBarber, 'Rafa');
  }
  assert.equal(store.findClientByPhone('21900001111'), null);
  assert.equal(store.findClientByPhone(''), null);
});

test('agendar pelo site salva o cliente para reconhecer depois', () => {
  const store = mk();
  const day = addDays(store.todayKey, 2);
  store.createAppointment({ serviceIds: ['barba'], barberId: 'rafa', dateKey: day, time: '11:00', clientName: 'Novo Cliente', phone: '(11) 98765-4321' });
  const c = store.findClientByPhone('5511987654321');
  assert.equal(c.name, 'Novo Cliente');
  assert.equal(c.hasUpcoming, true);
});

test('resetDemo restaura o cenário', () => {
  const store = mk();
  const original = store.getKpis();
  const a = store.getAppointments({ dateKey: store.todayKey }).find((x) => x.status === 'marcado');
  store.updateAppointmentStatus(a.id, 'cancelado');
  const fin = store.getFinance();
  store.resetDemo();
  assert.deepEqual(store.getKpis(), original);
  assert.ok(store.getFinance().toReceive > fin.toReceive);
});

test('persistência entre instâncias (site e painel) e schemaVersion', () => {
  const storage = createMemoryStorage();
  const site = mk(WED, storage);
  const r = site.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: addDays(site.todayKey, 1), time: '17:00', clientName: 'Sync' });
  const painel = mk(WED, storage);
  assert.ok(painel.getAppointment(r.appointment.id));
  // versão diferente = reset automático
  const raw = JSON.parse(storage.getItem(STORAGE_KEY));
  raw.schemaVersion = 999;
  storage.setItem(STORAGE_KEY, JSON.stringify(raw));
  const fresh = mk(WED, storage);
  assert.equal(fresh.getAppointment(r.appointment.id), null);
});

test('reload() relê mudanças feitas por outra página e avisa', () => {
  const storage = createMemoryStorage();
  const a = mk(WED, storage);
  const b = mk(WED, storage);
  let events = 0;
  b.subscribe(() => events++);
  a.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: addDays(a.todayKey, 1), time: '18:00', clientName: 'Outra aba' });
  b.reload();
  assert.equal(events, 1);
  assert.ok(b.getAppointments().some((x) => x.clientName === 'Outra aba'));
});

test('JSON corrompido no storage não quebra', () => {
  const storage = createMemoryStorage();
  storage.setItem(STORAGE_KEY, '{quebrado');
  const store = mk(WED, storage);
  assert.ok(store.getAppointments().length > 0);
});

test('fallback: storage indisponível ou cheio vira memória sem quebrar', () => {
  const bloqueado = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() {} };
  assert.equal(resolveStorage(bloqueado).persistent, false);
  assert.equal(resolveStorage(null).persistent, false);
  const store = mk(WED, bloqueado);
  assert.equal(store.persistent, false);
  assert.ok(store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: addDays(store.todayKey, 1), time: '17:30', clientName: 'Anônimo' }).ok);

  // storage que aceita o teste mas fica cheio depois
  let writes = 0;
  const cheio = { getItem: () => null, removeItem() {}, setItem() { if (++writes > 1) throw new Error('QuotaExceededError'); } };
  const s2 = mk(WED, cheio);
  assert.equal(s2.persistent, false);
  assert.ok(s2.getAppointments().length > 0);
});

test('manter conectado neste aparelho fica salvo nas configurações', () => {
  const storage = createMemoryStorage();
  const a = mk(WED, storage);
  assert.equal(a.getSettings().keepPanelOpen, false);
  a.updateSettings({ keepPanelOpen: true });
  assert.equal(mk(WED, storage).getSettings().keepPanelOpen, true);
});

test('agendamento com vários serviços: guarda a lista, soma a duração e usa o preço do combo', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const r = store.createAppointment({ serviceIds: ['barba', 'corte'], barberId: 'any', dateKey: day, time: '15:00', clientName: 'Combo', phone: '21977770000' });
  assert.ok(r.ok);
  assert.deepEqual(r.appointment.services, ['corte', 'barba']); // ordem da configuração
  assert.equal(r.appointment.duration, 55);
  assert.equal(r.appointment.price, 60); // combo Corte + Barba (40 + 30 = 70 separados)
  // ocupa 15:00 e 15:30 (até 15:55); 16:00 continua livre
  const slots = store.getAvailableSlots({ dateKey: day, serviceIds: ['corte'] }).map((s) => s.time);
  assert.ok(!slots.includes('15:00') && !slots.includes('15:30') && slots.includes('16:00'));
});

test('mínimo 1, máximo 3 e sem repetir serviço', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const base = { barberId: 'rafa', dateKey: day, time: '16:00', clientName: 'Teste' };
  assert.equal(store.createAppointment({ ...base, serviceIds: [] }).reason, 'servico');
  assert.equal(store.createAppointment({ ...base, serviceIds: ['corte', 'corte'] }).reason, 'servico');
  assert.equal(store.createAppointment({ ...base, serviceIds: ['corte', 'barba', 'sobrancelha', 'corte'] }).reason, 'servico');
  assert.equal(store.createAppointment({ ...base, serviceIds: ['nada'] }).reason, 'servico');
  const three = store.createAppointment({ ...base, serviceIds: ['corte', 'barba', 'sobrancelha'] });
  assert.ok(three.ok);
  assert.equal(three.appointment.duration, 65);
  assert.equal(three.appointment.price, 70); // combo dos três (40 + 30 + 15 = 85 separados)
});

test('preços por combinação: tabela de exemplo e combo mais barato que a soma', async () => {
  const { comboKey, comboPrice, servicesSummary } = await import('../js/config.js');
  assert.deepEqual(CONFIG.services.map((s) => [s.id, s.duration, s.price]), [['corte', 30, 40], ['barba', 25, 30], ['sobrancelha', 10, 15]]);
  assert.equal(CONFIG.maxServicesPerBooking, 3);
  const expected = { corte: 40, barba: 30, sobrancelha: 15, 'corte+barba': 60, 'corte+sobrancelha': 50, 'barba+sobrancelha': 40, 'corte+barba+sobrancelha': 70 };
  assert.deepEqual({ ...CONFIG.comboPrices }, expected);
  // a combinação é a lista ordenada: a ordem do clique não muda o preço
  assert.equal(comboKey(['sobrancelha', 'corte']), 'corte+sobrancelha');
  assert.equal(comboPrice(['barba', 'corte']), 60);
  assert.equal(servicesSummary(['sobrancelha', 'barba', 'corte']).price, 70);
  for (const [key, price] of Object.entries(expected)) {
    const ids = key.split('+');
    const sum = ids.reduce((t, id) => t + CONFIG.services.find((s) => s.id === id).price, 0);
    assert.ok(price <= sum, `${key}: combo ${price} não pode passar da soma ${sum}`);
    if (ids.length > 1) assert.ok(price < sum, `${key} sai mais barato`);
  }
  // combinação fora da tabela cai na soma
  const cfg = { ...CONFIG, comboPrices: { corte: 40 } };
  assert.equal(comboPrice(['corte', 'barba'], cfg), 70);
});

test('agendamento pelo site: WhatsApp e aceite dos termos obrigatórios; consentimento opcional', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const base = { serviceIds: ['corte'], barberId: 'rafa', dateKey: day, time: '16:00', clientName: 'Site', phone: '(21) 97000-1111', source: 'site', pin: '1234' };
  assert.equal(store.createAppointment({ ...base, acceptTerms: false }).reason, 'termos');
  assert.equal(store.createAppointment({ ...base }).reason, 'termos');
  assert.equal(store.createAppointment({ ...base, acceptTerms: true, phone: '' }).reason, 'telefone');
  assert.equal(store.createAppointment({ ...base, acceptTerms: true, phone: '21 3333-4444' }).reason, 'telefone');
  const ok = store.createAppointment({ ...base, acceptTerms: true });
  assert.ok(ok.ok);
  assert.equal(ok.appointment.termsAccepted, true);
  assert.equal(ok.appointment.consentWhatsapp, false); // desmarcado por padrão
  const yes = store.createAppointment({ ...base, time: '17:00', acceptTerms: true, consentWhatsapp: true });
  assert.equal(yes.appointment.consentWhatsapp, true);
  assert.equal(store.findClientByPhone('21970001111').consentWhatsapp, true);
});

test('números do mês: atendimentos, arrecadado e a receber reagem às mudanças', () => {
  const store = mk();
  const f0 = store.getFinance();
  assert.ok(f0.doneMonth > 1, 'seed tem atendidos nos dias anteriores do mês');
  assert.ok(f0.earnedMonth > 0 && f0.toReceive > 0);
  const marcados = store.getAppointments({ dateKey: store.todayKey }).filter((a) => a.status === 'marcado');
  const [a, b, c] = marcados;
  // concluir: sai do "a receber" e entra no "arrecadado"
  store.updateAppointmentStatus(a.id, 'atendido');
  const f1 = store.getFinance();
  assert.equal(f1.doneMonth, f0.doneMonth + 1);
  assert.equal(f1.earnedMonth, f0.earnedMonth + a.price);
  assert.equal(f1.toReceive, f0.toReceive - a.price);
  // cancelar e faltar: saem do "a receber" e não entram no arrecadado
  store.updateAppointmentStatus(b.id, 'cancelado');
  store.updateAppointmentStatus(c.id, 'faltou');
  const f2 = store.getFinance();
  assert.equal(f2.earnedMonth, f1.earnedMonth);
  assert.equal(f2.doneMonth, f1.doneMonth);
  assert.equal(f2.toReceive, f1.toReceive - b.price - c.price);
  // novo agendamento entra no "a receber"
  const r = store.createAppointment({ serviceIds: ['corte', 'sobrancelha'], barberId: 'rafa', dateKey: addDays(store.todayKey, 1), time: '17:00', clientName: 'Novo' });
  assert.equal(store.getFinance().toReceive, f2.toReceive + 50); // combo Corte + Sobrancelha
  assert.ok(r.ok);
});

test('a receber não conta dias passados nem outros status; arrecadado só o mês corrente', async () => {
  const { computeFinance } = await import('../js/insights.js');
  const t = '2026-12-11';
  const ap = (o) => ({ services: ['corte'], price: 60, ...o });
  const f = computeFinance(
    [
      ap({ status: 'atendido', dateKey: '2026-12-02' }),
      ap({ status: 'atendido', dateKey: '2026-11-28' }), // mês anterior
      ap({ status: 'marcado', dateKey: '2026-12-11' }),
      ap({ status: 'marcado', dateKey: '2027-01-05' }), // futuro, conta
      ap({ status: 'marcado', dateKey: '2026-12-10' }), // passado, não conta
      ap({ status: 'cancelado', dateKey: '2026-12-12' }),
      ap({ status: 'faltou', dateKey: '2026-12-12' }),
    ],
    t,
  );
  assert.deepEqual(f, { doneMonth: 1, earnedMonth: 60, toReceive: 120 });
});

test('busca por nome: parcial, sem acento e sem diferenciar maiúsculas', () => {
  const store = mk();
  for (const q of ['joão', 'JOAO', 'joa', 'Pereira', '  joão pe ']) {
    const r = store.searchAppointments(q);
    assert.ok(r.length >= 1, q);
    assert.ok(r.every((a) => a.clientName === 'João Pereira'), q);
  }
  assert.ok(store.searchAppointments('kaua').some((a) => a.clientName === 'Kauã Ribeiro'));
  assert.ok(store.searchAppointments('SERGIO').some((a) => a.clientName === 'Sérgio Nunes'));
  assert.deepEqual(store.searchAppointments('ninguém com esse nome'), []);
  assert.deepEqual(store.searchAppointments('   '), []);
});

test('reconhecimento com vários serviços: repetir usa a mesma lista', () => {
  const store = mk();
  const day = addDays(store.todayKey, 1);
  const r = store.createAppointment({ serviceIds: ['corte', 'barba', 'sobrancelha'], barberId: 'rafa', dateKey: day, time: '15:00', clientName: 'Trio', phone: '(21) 97654-3210' });
  store.updateAppointmentStatus(r.appointment.id, 'atendido');
  const c = store.findClientByPhone('21976543210');
  assert.deepEqual(c.lastServices, ['corte', 'barba', 'sobrancelha']);
  assert.equal(c.lastService, 'Corte + Barba + Sobrancelha');
  // "repetir": os mesmos serviços têm horário e o agendamento sai igual
  const again = store.createAppointment({ serviceIds: c.lastServices, barberId: 'rafa', dateKey: addDays(store.todayKey, 2), time: '15:00', clientName: c.name, phone: c.phone });
  assert.deepEqual(again.appointment.services, c.lastServices);
});

test('schemaVersion novo: dados antigos (versão 1, um serviço por agendamento) resetam sozinhos', () => {
  assert.equal(CONFIG.demo.schemaVersion, 6);
  const storage = createMemoryStorage();
  const seedDay = mk(WED, createMemoryStorage()).todayKey;
  const old = { schemaVersion: 1, seedDay, offsetDays: 3, settings: { loyaltyEnabled: true }, clients: [], appointments: [{ id: 'velho', serviceId: 'corte', dateKey: seedDay, time: '10:00', duration: 30, status: 'marcado', barberId: 'rafa' }] };
  storage.setItem(STORAGE_KEY, JSON.stringify(old));
  const store = mk(WED, storage);
  assert.equal(store.getAppointment('velho'), null);
  assert.ok(store.getAppointments().every((a) => Array.isArray(a.services) && a.services.length >= 1));
  const saved = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(saved.schemaVersion, 6);
  assert.equal('offsetDays' in saved, false);
  assert.equal('loyaltyEnabled' in saved.settings, false);
});

test('contrato sem simulação de tempo nem aniversariantes', () => {
  const store = mk();
  assert.equal(typeof store.simulateTimePassageForDemo, 'undefined');
  assert.equal(typeof store.getBirthdays, 'undefined');
});

test('Valores: por dia (recebido e agendado) e por pedido batem com os cartões', () => {
  const store = mk();
  const v = store.getValues();
  assert.ok(v.byDay.length >= 2, 'tem dias anteriores do mês');
  assert.ok(v.byDay.some((d) => d.dateKey === store.todayKey), 'o dia de hoje sempre aparece');
  assert.ok(v.byDay.every((d) => d.dateKey.slice(0, 7) === store.todayKey.slice(0, 7)));
  assert.deepEqual(v.byDay.map((d) => d.dateKey), [...v.byDay.map((d) => d.dateKey)].sort());
  assert.equal(v.byDay.reduce((t, d) => t + d.total, 0), v.earnedMonth);
  assert.equal(v.byDay.reduce((t, d) => t + d.count, 0), v.doneMonth);
  assert.ok(v.byDay.find((d) => d.dateKey === store.todayKey).scheduled > 0, 'hoje tem valor agendado (cinza)');
  // Por pedido: recebido + a receber por combinação = cartões (a receber fora do mês também entra)
  assert.equal(v.byCombo.rows.reduce((t, r) => t + r.received, 0), v.earnedMonth);
  assert.equal(v.byCombo.rows.reduce((t, r) => t + r.toReceive, 0), v.toReceive);
  assert.ok(v.byCombo.rows.some((r) => r.key === 'corte+barba+sobrancelha'), 'seed tem a tripla');
  assert.ok(v.byCombo.rows.length >= 6, 'seed tem combinações variadas');
  for (let i = 1; i < v.byCombo.rows.length; i++) assert.ok(v.byCombo.rows[i - 1].total >= v.byCombo.rows[i].total, 'ordem por faturamento');
  assert.ok(Math.abs(v.byCombo.rows.reduce((t, r) => t + r.pct, 0) - 100) < 0.5);
  assert.ok(v.upcoming.items.length <= 8 && v.upcoming.items.length > 0);
  assert.equal(v.upcoming.total, v.toReceive);
});

test('Por pedido: só aparecem combinações pedidas, com atendidos, agendados, unitário e total', async () => {
  const { financeByCombo } = await import('../js/insights.js');
  const t = '2026-12-11';
  const list = [
    { status: 'atendido', dateKey: '2026-12-02', time: '10:00', services: ['corte', 'barba'], price: 60 },
    { status: 'atendido', dateKey: '2026-12-03', time: '10:00', services: ['corte', 'barba'], price: 60 },
    { status: 'marcado', dateKey: '2026-12-15', time: '10:00', services: ['corte', 'barba'], price: 60 },
    { status: 'marcado', dateKey: '2026-12-12', time: '09:00', services: ['sobrancelha'], price: 15 },
    { status: 'cancelado', dateKey: '2026-12-12', time: '10:00', services: ['barba', 'sobrancelha'], price: 40 }, // não é demanda
    { status: 'atendido', dateKey: '2026-11-20', time: '10:00', services: ['corte'], price: 40 }, // outro mês
  ];
  const r = financeByCombo(list, t);
  assert.deepEqual(
    r.rows.map((x) => [x.label, x.done, x.scheduled, x.unit, x.total]),
    [
      ['Corte + Barba', 2, 1, 60, 180],
      ['Sobrancelha', 0, 1, 15, 15],
    ],
  );
  assert.equal(r.total, 195);
  assert.deepEqual(financeByCombo([], t), { rows: [], total: 0 });
});

test('Histórico: todos os agendamentos com os 3 status, totais e filtros', async () => {
  const { appointmentHistory, filterHistory } = await import('../js/insights.js');
  const list = [
    { id: 'a', status: 'atendido', dateKey: '2026-12-02', time: '10:00', services: ['corte'], price: 40 },
    { id: 'b', status: 'marcado', dateKey: '2026-12-15', time: '09:00', services: ['corte', 'barba'], price: 60 },
    { id: 'c', status: 'cancelado', dateKey: '2026-12-10', time: '11:00', services: ['barba'], price: 30 },
    { id: 'd', status: 'faltou', dateKey: '2026-12-10', time: '15:00', services: ['sobrancelha'], price: 15 },
  ];
  const hist = appointmentHistory(list);
  assert.deepEqual(hist.items.map((x) => x.id), ['b', 'd', 'c', 'a']); // mais recente primeiro
  assert.deepEqual(hist.items.map((x) => x.group), ['scheduled', 'lost', 'lost', 'done']);
  assert.deepEqual(hist.counts, { all: 4, done: 1, scheduled: 1, lost: 2 });
  assert.deepEqual(hist.totals, { all: 100, done: 40, scheduled: 60, lost: 45 }); // cancelado/faltou fora do total
  assert.deepEqual(filterHistory(hist.items, 'done').map((x) => x.id), ['a']);
  assert.deepEqual(filterHistory(hist.items, 'scheduled').map((x) => x.id), ['b']);
  assert.deepEqual(filterHistory(hist.items, 'lost').map((x) => x.id), ['d', 'c']);
  assert.equal(filterHistory(hist.items, 'all').length, 4);
  // com os dados da demo: os 3 grupos aparecem
  const v = mk().getValues();
  assert.ok(v.history.counts.done > 0 && v.history.counts.scheduled > 0 && v.history.counts.lost > 0);
  assert.equal(v.history.counts.all, mk().getAppointments().length);
});

test('Valores: arrecadado por dia empilha recebido e agendado (dados controlados)', async () => {
  const { financeByDay, upcomingReceivables } = await import('../js/insights.js');
  const t = '2026-12-11';
  const ap = (o) => ({ status: 'atendido', time: '10:00', ...o });
  const list = [
    ap({ dateKey: '2026-12-02', services: ['corte', 'barba'], price: 60 }),
    ap({ dateKey: '2026-12-02', services: ['sobrancelha'], price: 15 }),
    ap({ dateKey: '2026-12-05', services: ['corte'], price: 40 }),
    ap({ dateKey: '2026-11-30', services: ['corte'], price: 40 }), // outro mês
    ap({ dateKey: '2026-12-05', services: ['corte'], price: 40, status: 'faltou' }),
    { status: 'marcado', dateKey: '2026-12-12', time: '09:00', services: ['barba'], price: 30, clientName: 'B' },
    { status: 'marcado', dateKey: '2026-12-11', time: '15:00', services: ['corte'], price: 40, clientName: 'A' },
    { status: 'cancelado', dateKey: '2026-12-12', time: '10:00', services: ['corte'], price: 40, clientName: 'C' },
  ];
  assert.deepEqual(financeByDay(list, t), [
    { dateKey: '2026-12-02', total: 75, count: 2, scheduled: 0, scheduledCount: 0 },
    { dateKey: '2026-12-05', total: 40, count: 1, scheduled: 0, scheduledCount: 0 },
    { dateKey: '2026-12-11', total: 0, count: 0, scheduled: 40, scheduledCount: 1 },
    { dateKey: '2026-12-12', total: 0, count: 0, scheduled: 30, scheduledCount: 1 },
  ]);
  const up = upcomingReceivables(list, t, 1);
  assert.equal(up.items[0].clientName, 'A'); // ordem por data e hora
  assert.equal(up.more, 1);
  assert.equal(up.total, 70);
});

test('dados salvos fora do formato (mesma versão) voltam ao cenário inicial sem erro', async () => {
  const { isValidData } = await import('../js/store.js');
  const storage = createMemoryStorage();
  const seedDay = mk(WED, createMemoryStorage()).todayKey;
  // serviço que não existe: não dá para corrigir; sem nada aproveitável, o cenário volta
  const bad = { schemaVersion: CONFIG.demo.schemaVersion, seedDay, settings: {}, clients: [{ id: 'c1', name: 'A' }], appointments: [{ id: 'x', clientId: 'c1', clientName: 'A', serviceId: 'massagem', dateKey: seedDay, time: '10:00', duration: 30, status: 'marcado' }] };
  assert.equal(isValidData(bad), false);
  storage.setItem(STORAGE_KEY, JSON.stringify(bad));
  const store = mk(WED, storage);
  assert.equal(store.getAppointment('x'), null);
  assert.ok(store.getAppointments().length > 10);
  assert.ok(store.getValues().doneMonth > 0);
  assert.equal(isValidData(JSON.parse(storage.getItem(STORAGE_KEY))), true);
});
