// Encaixe do barbeiro ("+ Encaixar" no painel): mesmo caminho de criação do site,
// preço por combinação, preço final editável, bloqueio da agenda e ligação com "Valores".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../js/config.js';
import { LocalDataStore, STORAGE_KEY, createMemoryStorage, fitFormReady, isValidData, migrateData, parsePrice } from '../js/store.js';
import { fitNote, overlapGroups, overlappingIds } from '../js/availability.js';

const WED = () => new Date(2026, 11, 9, 16, 45); // quarta; "agora" da demo = 09:30
const mk = (storage = createMemoryStorage()) => new LocalDataStore({ storage, now: WED });
const ALL = ['corte', 'barba', 'sobrancelha'];

// Um dia aberto mais à frente, sem nada do cenário de exemplo.
const emptyDay = (store) => {
  const day = store.getOpenDays(7)[6];
  assert.equal(store.getAppointments({ dateKey: day }).length, 0);
  return day;
};
const fitIn = (store, extra) =>
  store.createAppointment({ barberId: 'rafa', clientName: 'Cliente Encaixe', phone: '', source: 'painel', ...extra });
const firstFree = (store, dateKey, serviceIds) => store.getAvailableSlots({ dateKey, serviceIds, barberId: 'rafa' })[0].time;

test('encaixe com 1, 2 e 3 serviços recebe o preço da combinação (combo mais barato que a soma)', () => {
  const store = mk();
  const day = emptyDay(store);
  const cases = [
    [['corte'], 40, 30, '09:00'],
    [['barba', 'corte'], 60, 55, '14:00'], // ordem de toque não muda o preço; soma seria 70
    [ALL, 70, 65, '16:00'], // soma seria 85
  ];
  for (const [ids, price, duration, time] of cases) {
    const r = fitIn(store, { serviceIds: ids, dateKey: day, time });
    assert.equal(r.ok, true, r.message);
    const a = r.appointment;
    assert.deepEqual(a.services, CONFIG.services.map((s) => s.id).filter((id) => ids.includes(id)));
    assert.equal(a.price, price);
    assert.equal(a.priceFinal, price);
    assert.equal(a.duration, duration);
    assert.equal(a.source, 'painel');
    assert.equal(a.status, 'marcado');
    assert.equal(a.barberId, 'rafa');
    assert.equal(a.dateKey, day);
    assert.equal(a.time, time);
    assert.equal(a.isNew, false);
    assert.equal(typeof a.clientId, 'string');
  }
  assert.ok(60 < 40 + 30 && 70 < 40 + 30 + 15, 'combos mais baratos que a soma');
});

test('preço editado é guardado (com o de tabela ao lado) e usado nos totais', () => {
  const store = mk();
  const day = emptyDay(store);
  const before = store.getValues();
  const r = fitIn(store, { serviceIds: ['corte', 'barba'], dateKey: day, time: '10:00', priceFinal: '50' });
  assert.equal(r.ok, true);
  assert.equal(r.appointment.price, 60);
  assert.equal(r.appointment.priceFinal, 50);
  const after = store.getValues();
  assert.equal(after.toReceive - before.toReceive, 50);
  const row = after.history.items.find((a) => a.id === r.appointment.id);
  assert.equal(row.value, 50);
  assert.equal(after.byCombo.rows.find((x) => x.key === 'corte+barba').toReceive - (before.byCombo.rows.find((x) => x.key === 'corte+barba')?.toReceive || 0), 50);
  // valor inválido é recusado, sem criar nada
  const n = store.getAppointments().length;
  assert.equal(fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '15:00', priceFinal: 'abc' }).reason, 'preco');
  assert.equal(fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '15:00', priceFinal: -5 }).reason, 'preco');
  assert.equal(store.getAppointments().length, n);
  assert.equal(parsePrice('R$ 55,50'), 55.5);
  assert.equal(parsePrice('1.200'), 1200);
  assert.equal(parsePrice(''), null);
});

test('o site não muda o preço: priceFinal do cliente é ignorado', () => {
  const store = mk();
  const day = emptyDay(store);
  const r = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: day, time: '10:00', clientName: 'Site', phone: '21988887777', source: 'site', pin: '1234', acceptTerms: true, priceFinal: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.appointment.priceFinal, 40);
});

test('encaixe bloqueia a agenda pela duração total e o site não marca nesses horários', () => {
  const store = mk();
  const day = emptyDay(store);
  const r = fitIn(store, { serviceIds: ALL, dateKey: day, time: '14:00' }); // 14:00 às 15:05
  assert.equal(r.ok, true);
  const free = store.getAvailableSlots({ dateKey: day, serviceIds: ['sobrancelha'], barberId: 'any' }).map((s) => s.time);
  for (const t of ['14:00', '14:30', '15:00']) assert.ok(!free.includes(t), `${t} devia estar ocupado`);
  assert.ok(free.includes('15:30'));
  const site = store.createAppointment({ serviceIds: ['sobrancelha'], barberId: 'any', dateKey: day, time: '15:00', clientName: 'Site', phone: '21988887777', source: 'site', pin: '1234', acceptTerms: true });
  assert.equal(site.ok, false);
  assert.equal(site.reason, 'ocupado');
});

test('cenário da captura: encaixe de 55 min às 13:30 com cliente às 14:00 é salvo (Rafa, hoje)', () => {
  const store = mk();
  const today = store.todayKey;
  const igor = store.getAppointments({ dateKey: today }).find((a) => a.time === '14:00' && a.status === 'marcado');
  assert.ok(igor, 'há cliente marcado às 14:00');
  const note = fitNote(store.getFitConflicts({ barberId: 'rafa', dateKey: today, time: '13:30', serviceIds: ['corte', 'barba'] }));
  assert.equal(note, `Vai até 14:25, passando do horário de ${igor.clientName} (14:00). Será salvo mesmo assim.`);
  const r = fitIn(store, { serviceIds: ['corte', 'barba'], dateKey: today, time: '13:30' });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.appointment.duration, 55);
  assert.equal(r.note, note);
  // o agendamento que já existia não muda
  assert.deepEqual(store.getAppointment(igor.id), igor);
  assert.ok(overlappingIds(store.getAppointments({ dateKey: today })).has(r.appointment.id));
  assert.ok(overlappingIds(store.getAppointments({ dateKey: today })).has(igor.id));
});

test('encaixe que atravessa o almoço, passa do expediente ou sobrepõe outro também é salvo', () => {
  const store = mk();
  const day = emptyDay(store);
  const lunch = fitIn(store, { serviceIds: ALL, dateKey: day, time: '11:30' }); // 11:30 às 12:35
  assert.equal(lunch.ok, true, lunch.message);
  assert.match(lunch.note, /^Vai até 12:35, passando do almoço \(12:00\)\. Será salvo mesmo assim\.$/);
  const late = fitIn(store, { serviceIds: ['corte', 'barba'], dateKey: day, time: '19:30' }); // até 20:25
  assert.equal(late.ok, true, late.message);
  assert.match(late.note, /fim do expediente \(20:00\)/);
  const a = fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '15:00', clientName: 'Primeiro' });
  const b = fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '15:00', clientName: 'Segundo' }); // mesmo horário
  assert.equal(a.ok && b.ok, true);
  assert.equal(store.getAppointment(a.appointment.id).status, 'marcado');
  const groups = overlapGroups(store.getAppointments({ dateKey: day }));
  // nenhum agendamento fica de fora dos grupos da agenda
  assert.equal(groups.reduce((t, g) => t + g.items.length, 0), store.getAppointments({ dateKey: day }).length);
  assert.deepEqual(groups.find((g) => g.items.length > 1).items.map((x) => x.clientName).sort(), ['Primeiro', 'Segundo']);
  // sem conflito: sem nota
  assert.equal(fitIn(store, { serviceIds: ['sobrancelha'], dateKey: day, time: '17:00' }).note, undefined);
});

test('o mesmo caso pelo site continua recusado (e sem origem não há atalho)', () => {
  const store = mk();
  const today = store.todayKey;
  const site = { serviceIds: ['corte', 'barba'], barberId: 'rafa', dateKey: today, time: '13:30', clientName: 'Cliente Site', phone: '21988887777', acceptTerms: true };
  const r = store.createAppointment({ ...site, source: 'site', pin: '1234' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'ocupado');
  assert.equal(store.createAppointment({ ...site, barberId: 'any', source: 'site', pin: '1234' }).ok, false);
  assert.equal(store.createAppointment({ ...site }).ok, false); // sem source: revalida
  assert.equal(store.createAppointment({ ...site, source: 'qualquer' }).ok, false);
  const day = emptyDay(store);
  assert.equal(store.createAppointment({ ...site, dateKey: day, time: '11:30', serviceIds: ALL, source: 'site', pin: '1234' }).reason, 'bloqueio');
  assert.equal(store.createAppointment({ ...site, dateKey: day, time: '19:30', source: 'site', pin: '1234' }).reason, 'fora-do-expediente');
  // o site do cliente sempre envia source 'site' (nunca o caminho do barbeiro)
  const siteJs = readFileSync(new URL('../js/site.js', import.meta.url), 'utf8');
  assert.match(siteJs, /source: 'site'/);
  assert.doesNotMatch(siteJs, /'painel'|alreadyDone|priceFinal/);
});

test('depois do encaixe sobreposto, o site não marca nenhum horário ocupado por ele', () => {
  const store = mk();
  const today = store.todayKey;
  assert.equal(fitIn(store, { serviceIds: ['corte', 'barba'], dateKey: today, time: '13:30' }).ok, true);
  const free = store.getAvailableSlots({ dateKey: today, serviceIds: ['sobrancelha'], barberId: 'any' }).map((s) => s.time);
  for (const t of ['13:30', '14:00']) assert.ok(!free.includes(t), t);
  const day = emptyDay(store);
  assert.equal(fitIn(store, { serviceIds: ALL, dateKey: day, time: '11:30' }).ok, true);
  const freeDay = store.getAvailableSlots({ dateKey: day, serviceIds: ['sobrancelha'], barberId: 'any' }).map((s) => s.time);
  for (const t of ['11:30', '12:00', '12:30']) assert.ok(!freeDay.includes(t), t);
  assert.ok(freeDay.includes('13:00'));
});

test('encaixe sobreposto conta normalmente em Arrecadado, A receber, Por pedido e Histórico', () => {
  const store = mk();
  const today = store.todayKey;
  const v0 = store.getValues();
  const r = fitIn(store, { serviceIds: ['corte', 'barba'], dateKey: today, time: '13:30', priceFinal: 55 });
  const igor = store.getAppointments({ dateKey: today }).find((a) => a.time === '14:00' && a.status === 'marcado');
  const v1 = store.getValues();
  assert.equal(v1.toReceive - v0.toReceive, 55);
  const cb = (v) => v.byCombo.rows.find((x) => x.key === 'corte+barba');
  assert.equal(cb(v1).scheduled - cb(v0).scheduled, 1);
  assert.equal(v1.history.items.find((a) => a.id === r.appointment.id).group, 'scheduled');
  assert.equal(store.updateAppointmentStatus(r.appointment.id, 'atendido').ok, true);
  assert.equal(store.updateAppointmentStatus(igor.id, 'faltou').ok, true); // cada um muda sozinho
  const v2 = store.getValues();
  assert.equal(v2.earnedMonth - v0.earnedMonth, 55);
  assert.equal(v0.toReceive - v2.toReceive, igor.priceFinal);
  assert.equal(cb(v2).done - cb(v0).done, 1);
  assert.equal(v2.history.items.find((a) => a.id === igor.id).group, 'lost');
});

test('"Salvar encaixe" só fica desativado sem serviço, sem nome ou com valor inválido', () => {
  const ok = { serviceIds: ['corte', 'barba'], clientName: 'Fulano', priceFinal: '60', phone: '' };
  assert.deepEqual(fitFormReady(ok), { ok: true });
  assert.equal(fitFormReady({ ...ok, serviceIds: [] }).reason, 'servico');
  assert.equal(fitFormReady({ ...ok, clientName: ' ' }).reason, 'nome');
  assert.equal(fitFormReady({ ...ok, priceFinal: '-5' }).reason, 'preco');
  assert.equal(fitFormReady({ ...ok, priceFinal: 'abc' }).reason, 'preco');
  assert.equal(fitFormReady({ ...ok, priceFinal: '' }).reason, 'preco');
  assert.equal(fitFormReady({ ...ok, phone: '123' }).reason, 'telefone');
  // conflito de horário não é argumento: a função nem recebe horário
  assert.deepEqual(fitFormReady({ ...ok, serviceIds: ALL }), { ok: true });
  const js = readFileSync(new URL('../js/painel.js', import.meta.url), 'utf8');
  assert.match(js, /\$\('#fit-submit'\)\.disabled = !ready\.ok;/);
  assert.doesNotMatch(js, /Cabe só até/);
});

test('encaixe entra em Arrecadado, A receber, Por pedido e Histórico, e muda ao concluir, faltar ou cancelar', () => {
  const store = mk();
  const today = store.todayKey;
  const v0 = store.getValues();
  // a maior combinação que ainda cabe hoje (a agenda de exemplo é cheia)
  const ids = [ALL, ['corte', 'barba'], ['corte', 'sobrancelha'], ['corte']].find((x) => store.getAvailableSlots({ dateKey: today, serviceIds: x, barberId: 'rafa' }).length);
  const key = ids.join('+');
  const price = CONFIG.comboPrices[key];
  const time = firstFree(store, today, ids);
  const r = fitIn(store, { serviceIds: ids, dateKey: today, time });
  assert.equal(r.ok, true);
  const id = r.appointment.id;
  const row = (v) => v.byCombo.rows.find((x) => x.key === key) || { done: 0, scheduled: 0, total: 0 };
  const day = (v) => v.byDay.find((d) => d.dateKey === today);

  const v1 = store.getValues(); // marcado: cinza, a receber
  assert.equal(v1.toReceive - v0.toReceive, price);
  assert.equal(v1.earnedMonth, v0.earnedMonth);
  assert.equal(row(v1).scheduled - row(v0).scheduled, 1);
  assert.equal(day(v1).scheduled - day(v0).scheduled, price);
  assert.equal(v1.history.items.find((a) => a.id === id).group, 'scheduled');
  assert.equal(v1.history.items.find((a) => a.id === id).source, 'painel');
  assert.equal(v1.history.totals.scheduled - v0.history.totals.scheduled, price);

  assert.equal(store.updateAppointmentStatus(id, 'atendido').ok, true); // verde, arrecadado
  const v2 = store.getValues();
  assert.equal(v2.toReceive, v0.toReceive);
  assert.equal(v2.earnedMonth - v0.earnedMonth, price);
  assert.equal(v2.doneMonth - v0.doneMonth, 1);
  assert.equal(day(v2).total - day(v0).total, price);
  assert.equal(row(v2).done - row(v0).done, 1);
  assert.equal(v2.history.items.find((a) => a.id === id).group, 'done');

  // outro encaixe cancelado e outro com falta: vermelho, fora dos totais, horário liberado
  for (const status of ['cancelado', 'faltou']) {
    const t = firstFree(store, today, ['corte']);
    const x = fitIn(store, { serviceIds: ['corte'], dateKey: today, time: t });
    const before = store.getValues();
    assert.equal(store.updateAppointmentStatus(x.appointment.id, status).ok, true);
    const after = store.getValues();
    assert.equal(before.toReceive - after.toReceive, 40);
    assert.equal(after.history.items.find((a) => a.id === x.appointment.id).group, 'lost');
    assert.equal(after.history.totals.lost - before.history.totals.lost, 40);
    assert.equal(after.history.totals.all, before.history.totals.all - 40);
    assert.ok(store.getAvailableSlots({ dateKey: today, serviceIds: ['corte'], barberId: 'rafa' }).some((s) => s.time === t), 'horário liberado');
  }
});

test('"Já atendido agora" nasce como atendido (dinheiro já recebido), só hoje', () => {
  const store = mk();
  const today = store.todayKey;
  const v0 = store.getValues();
  const r = fitIn(store, { serviceIds: ['corte', 'barba'], dateKey: today, time: firstFree(store, today, ['corte', 'barba']), alreadyDone: true, priceFinal: 55 });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.appointment.status, 'atendido');
  const v1 = store.getValues();
  assert.equal(v1.earnedMonth - v0.earnedMonth, 55);
  assert.equal(v1.toReceive, v0.toReceive);
  const day = emptyDay(store);
  assert.equal(fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '10:00', alreadyDone: true }).reason, 'atendido-fora-de-hoje');
  // o site nunca cria "atendido"
  const s = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: day, time: '11:00', clientName: 'Site', phone: '21988887777', source: 'site', pin: '1234', acceptTerms: true, alreadyDone: true });
  assert.equal(s.appointment.status, 'marcado');
});

test('WhatsApp é opcional no encaixe e obrigatório no site', () => {
  const store = mk();
  const day = emptyDay(store);
  const semFone = fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '09:00', phone: '' });
  assert.equal(semFone.ok, true);
  assert.equal(semFone.appointment.phone, '');
  assert.equal(fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '10:00', phone: '123' }).reason, 'telefone'); // digitado errado: avisa
  assert.equal(fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '10:00', phone: '(21) 97777-6666' }).ok, true);
  const site = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: day, time: '11:00', clientName: 'Site', phone: '', source: 'site', pin: '1234', acceptTerms: true });
  assert.equal(site.ok, false);
  assert.equal(site.reason, 'telefone');
  assert.equal(fitIn(store, { serviceIds: [], dateKey: day, time: '14:00' }).reason, 'servico');
  assert.equal(fitIn(store, { serviceIds: ['corte'], dateKey: day, time: '14:00', clientName: '' }).reason, 'nome');
});

test('migração: encaixe antigo sem services ou sem preço é corrigido; sem serviço identificável é descartado', () => {
  assert.equal(CONFIG.demo.schemaVersion, 6);
  const seedStore = mk();
  const seedDay = seedStore.todayKey;
  const day = emptyDay(seedStore);
  const old = JSON.parse(JSON.stringify(seedStore.state));
  old.schemaVersion = 3;
  for (const a of old.appointments) delete a.priceFinal; // formato da versão 3
  old.clients.push({ id: 'c_old', name: 'Antigo', phone: '' });
  const base = { clientId: 'c_old', clientName: 'Antigo', phone: '', barberId: 'rafa', dateKey: day, status: 'marcado', source: 'encaixe', isNew: false };
  old.appointments.push(
    { ...base, id: 'old_single', serviceId: 'barba', time: '09:00', duration: 25 }, // serviço único, sem preço
    { ...base, id: 'old_list', serviceIds: ['sobrancelha', 'corte'], time: '10:00' }, // sem services, duração nem preço
    { ...base, id: 'old_noprice', services: ['corte', 'barba', 'sobrancelha'], time: '14:00', duration: 65, status: 'atendido' },
    { ...base, id: 'old_bad', serviceId: 'massagem', time: '16:00', duration: 30 }, // não dá para identificar
    { ...base, id: 'old_none', time: '17:00', duration: 30 }, // sem serviço nenhum
  );
  assert.equal(isValidData(old), false);

  const storage = createMemoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify(old));
  const store = mk(storage);
  assert.equal(store.todayKey, seedDay);
  const single = store.getAppointment('old_single');
  assert.deepEqual(single.services, ['barba']);
  assert.equal(single.price, 30);
  assert.equal(single.priceFinal, 30);
  assert.equal(single.source, 'painel');
  const list = store.getAppointment('old_list');
  assert.deepEqual(list.services, ['corte', 'sobrancelha']);
  assert.equal(list.duration, 40);
  assert.equal(list.price, 50);
  assert.equal(store.getAppointment('old_noprice').priceFinal, 70);
  assert.equal(store.getAppointment('old_bad'), null);
  assert.equal(store.getAppointment('old_none'), null);
  assert.equal(store.lastMigration.dropped, 2);
  // o resto do cenário continua (nada de tela em branco nem reinício)
  assert.equal(store.getAppointments().length, old.appointments.length - 2);
  assert.ok(store.getAppointments().every((a) => Number.isFinite(a.priceFinal) && a.services.length >= 1));
  const saved = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(saved.schemaVersion, 6);
  assert.equal(isValidData(saved), true);
  assert.ok(store.getValues().history.items.some((a) => a.id === 'old_list' && a.value === 50));

  // migrateData puro: nada aproveitável = null (a loja recria o cenário)
  assert.equal(migrateData({ ...old, appointments: [{ ...base, id: 'x', serviceId: 'nada' }] }).data, null);
  assert.equal(migrateData(null).data, null);
});

test('painel: janela de encaixe com seleção múltipla, preço, cliente, "Já atendido" e etiqueta Encaixe', () => {
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
  for (const id of ['fit-services', 'fit-count', 'fit-sum', 'fit-note', 'fit-price', 'fit-name', 'fit-clients', 'fit-phone', 'fit-barber', 'fit-done', 'fit-submit']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(html, /class="fit fit--sheet"/);
  assert.match(html, /WhatsApp \(opcional\)/);
  assert.match(html, /Já atendido agora/);
  assert.doesNotMatch(html, /id="fit-service"/, 'a lista suspensa antiga saiu');
  const js = readFileSync(new URL('../js/painel.js', import.meta.url), 'utf8');
  assert.match(js, /source: 'painel'/);
  assert.match(js, /priceFinal:/);
  assert.match(js, /alreadyDone:/);
  assert.match(html, /class="fitnote" id="fit-note" role="status"/);
  assert.match(js, /text: 'Sobreposto'/);
  assert.match(js, /text: 'Encaixe'/);
  assert.doesNotMatch(js, /source: 'encaixe'/);
  assert.match(readFileSync(new URL('../js/valores.js', import.meta.url), 'utf8'), /text: 'Encaixe'/);
  const css = readFileSync(new URL('../css/escuro.css', import.meta.url), 'utf8');
  assert.match(css, /@keyframes fit-sheet-up/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.fit--sheet \{\s*animation: none/);
});
