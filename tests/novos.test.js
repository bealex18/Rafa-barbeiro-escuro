// Bolinha vermelha de "agendamento novo ainda não visto" nas abas de dia da agenda do painel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../js/config.js';
import { LocalDataStore, STORAGE_KEY, createMemoryStorage } from '../js/store.js';
import { badgeText, isUnseen, unseenCountByBarber, unseenCountByDay } from '../js/insights.js';

const WED = () => new Date(2026, 11, 9, 16, 45);
const mk = (storage = createMemoryStorage(), config = CONFIG) => new LocalDataStore({ storage, now: WED, config });
const days = (store) => store.getOpenDays(7);
let phoneN = 0;
const fromSite = (store, dateKey, extra = {}) => {
  const time = store.getAvailableSlots({ dateKey, serviceIds: ['corte'], barberId: extra.barberId || 'rafa' })[0].time;
  const r = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey, time, clientName: `Cliente ${++phoneN}`, phone: `2198888${String(1000 + phoneN).slice(-4)}`, source: 'site', pin: '1234', acceptTerms: true, ...extra });
  assert.equal(r.ok, true, r.message);
  return r.appointment;
};

test('agendamento do site cria contagem no dia certo, para o barbeiro certo', () => {
  const store = mk();
  const tue = days(store)[1];
  assert.deepEqual(unseenCountByDay(store.getAppointments()), {});
  const a = fromSite(store, tue);
  assert.equal(a.seenByBarber, false);
  assert.ok(isUnseen(a));
  assert.deepEqual(unseenCountByDay(store.getAppointments(), 'rafa'), { [tue]: 1 });
  assert.deepEqual(unseenCountByDay(store.getAppointments(), 'all'), { [tue]: 1 });
  assert.deepEqual(unseenCountByDay(store.getAppointments(), 'outro'), {});
  fromSite(store, tue);
  assert.deepEqual(unseenCountByDay(store.getAppointments()), { [tue]: 2 });
  assert.deepEqual(unseenCountByBarber(store.getAppointments()), { rafa: 2 });
});

test('vários barbeiros: cada aba de barbeiro conta os seus', () => {
  const list = [
    { id: '1', source: 'site', pin: '1234', seenByBarber: false, status: 'marcado', barberId: 'a', dateKey: '2026-12-15' },
    { id: '2', source: 'site', pin: '1234', seenByBarber: false, status: 'marcado', barberId: 'b', dateKey: '2026-12-15' },
    { id: '3', source: 'site', pin: '1234', seenByBarber: false, status: 'marcado', barberId: 'b', dateKey: '2026-12-16' },
  ];
  assert.deepEqual(unseenCountByDay(list, 'a'), { '2026-12-15': 1 });
  assert.deepEqual(unseenCountByDay(list, 'b'), { '2026-12-15': 1, '2026-12-16': 1 });
  assert.deepEqual(unseenCountByDay(list), { '2026-12-15': 2, '2026-12-16': 1 });
  assert.deepEqual(unseenCountByBarber(list), { a: 1, b: 2 });
});

test('encaixe do barbeiro não cria contagem', () => {
  const store = mk();
  const tue = days(store)[1];
  const r = store.createAppointment({ serviceIds: ['corte'], barberId: 'rafa', dateKey: tue, time: '10:00', clientName: 'Encaixe', source: 'painel' });
  assert.equal(r.ok, true);
  assert.equal(r.appointment.seenByBarber, true);
  assert.deepEqual(unseenCountByDay(store.getAppointments()), {});
  // mesmo com o campo forçado, encaixe nunca conta
  assert.equal(isUnseen({ ...r.appointment, seenByBarber: false }), false);
});

test('abrir o dia não zera a contagem (só clicar no agendamento novo)', () => {
  const store = mk();
  const tue = days(store)[1];
  fromSite(store, tue);
  fromSite(store, tue);
  assert.equal(typeof store.markDaySeen, 'undefined', 'não existe mais "visto ao abrir o dia"');
  // o painel abre o dia só trocando ui.dateKey e redesenhando: nada no store muda
  const js = readFileSync(new URL('../js/painel.js', import.meta.url), 'utf8');
  const openDay = js.slice(js.indexOf('function openDay('), js.indexOf('function renderFilters('));
  assert.doesNotMatch(openDay, /markAppointmentSeen|seenByBarber/);
  assert.equal(unseenCountByDay(store.getAppointments())[tue], 2);
});

test('clicar em um agendamento novo diminui só 1, no dia certo; dois cliques zeram', () => {
  const storage = createMemoryStorage();
  const store = mk(storage);
  const [, tue, wed] = days(store);
  const a = fromSite(store, tue);
  const b = fromSite(store, tue);
  fromSite(store, wed);
  let events = 0;
  store.subscribe((t) => t === 'seen' && events++);
  assert.equal(store.markAppointmentSeen(a.id), true);
  assert.equal(events, 1);
  assert.deepEqual(unseenCountByDay(store.getAppointments()), { [tue]: 1, [wed]: 1 });
  assert.equal(store.markAppointmentSeen(a.id), false); // já visto: nada muda, sem novo aviso
  assert.equal(events, 1);
  assert.equal(store.markAppointmentSeen(b.id), true);
  assert.deepEqual(unseenCountByDay(store.getAppointments()), { [wed]: 1 });
  assert.equal(store.markAppointmentSeen('nao-existe'), false);
  // encaixe/seed já nascem vistos: clicar não muda nada
  const seed = store.getAppointments().find((x) => x.source === 'seed');
  assert.equal(store.markAppointmentSeen(seed.id), false);
});

test('recarregar mantém a contagem (e o que já foi clicado continua visto)', () => {
  const storage = createMemoryStorage();
  const store = mk(storage);
  const tue = days(store)[1];
  const a = fromSite(store, tue);
  fromSite(store, tue);
  assert.equal(unseenCountByDay(mk(storage).getAppointments())[tue], 2);
  store.markAppointmentSeen(a.id);
  const again = mk(storage);
  assert.equal(unseenCountByDay(again.getAppointments())[tue], 1);
  assert.equal(again.getAppointment(a.id).seenByBarber, true);
});

test('cancelar, concluir ou marcar falta antes de ver tira da contagem', () => {
  const store = mk();
  const tue = days(store)[1];
  const ids = ['cancelado', 'atendido', 'faltou'].map((status) => [fromSite(store, tue).id, status]);
  assert.equal(unseenCountByDay(store.getAppointments())[tue], 3);
  let left = 3;
  for (const [id, status] of ids) {
    assert.equal(store.updateAppointmentStatus(id, status).ok, true);
    left--;
    assert.equal(unseenCountByDay(store.getAppointments())[tue] || 0, left, status);
  }
});

test('mais de 9 mostra "9+"', () => {
  assert.equal(badgeText(0), '');
  assert.equal(badgeText(undefined), '');
  assert.equal(badgeText(1), '1');
  assert.equal(badgeText(9), '9');
  assert.equal(badgeText(10), '9+');
  assert.equal(badgeText(42), '9+');
  const store = mk();
  const day = days(store)[5];
  for (let i = 0; i < 11; i++) fromSite(store, day);
  assert.equal(badgeText(unseenCountByDay(store.getAppointments())[day]), '9+');
});

test('migração de dados antigos não cria bolinhas', () => {
  assert.equal(CONFIG.demo.schemaVersion, 6);
  const seed = mk();
  const tue = days(seed)[1];
  fromSite(seed, tue);
  const old = JSON.parse(JSON.stringify(seed.state));
  old.schemaVersion = 4;
  for (const a of old.appointments) delete a.seenByBarber; // formato da versão 4
  const storage = createMemoryStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify(old));
  const store = mk(storage);
  assert.equal(store.getAppointments().length, old.appointments.length);
  assert.ok(store.getAppointments().every((a) => a.seenByBarber === true));
  assert.deepEqual(unseenCountByDay(store.getAppointments()), {});
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).schemaVersion, 6);
});

test('cenário inicial e "Reiniciar demo" começam sem bolinhas', () => {
  const store = mk();
  assert.ok(store.getAppointments().every((a) => a.seenByBarber === true));
  assert.deepEqual(unseenCountByDay(store.getAppointments()), {});
  fromSite(store, days(store)[1]);
  assert.notDeepEqual(unseenCountByDay(store.getAppointments()), {});
  store.resetDemo();
  assert.deepEqual(unseenCountByDay(store.getAppointments()), {});
});

test('painel: bolinha sobre as abas, aria-label, visto ao clicar no agendamento, pela busca e pelo ?ag=', () => {
  const js = readFileSync(new URL('../js/painel.js', import.meta.url), 'utf8');
  assert.match(js, /unseenCountByDay\(all, ui\.barberId\)/);
  assert.match(js, /unseenCountByBarber\(all\)/);
  assert.match(js, /onclick: \(\) => openDay\(key\)/);
  assert.equal((js.match(/store\.markAppointmentSeen\(/g) || []).length, 3, 'clicar no agendamento, busca e ?ag=');
  assert.match(js, /function openDetail\(id\) \{\s*store\.markAppointmentSeen\(id\);/);
  assert.match(js, /class: 'ndot'/);
  assert.match(js, /`\$\{label\}, \$\{novosText\(n\)\}`/);
  assert.match(js, /'agendamento novo' : 'agendamentos novos'/);
  const html = readFileSync(new URL('../painel/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /Ponto vermelho/, 'a bolinha se explica sozinha no quadradinho');
  const css = readFileSync(new URL('../css/escuro.css', import.meta.url), 'utf8');
  assert.match(css, /\.nbadge \{[^}]*position: absolute;\s*top: -8px;\s*right: -8px;[^}]*min-width: 22px;[^}]*border: 2px solid var\(--bg-0\)[^}]*border-radius: 999px;\s*background: #ef4444;\s*color: #fff;[^}]*font-weight: 800/);
  assert.match(css, /@media \(max-width: 767px\) \{\s*\.nbadge \{\s*min-width: 24px;\s*height: 24px/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.nbadge\.is-pulse \{\s*animation: none/);
  assert.match(css, /\.day-row \{\s*padding: 12px/);
});
