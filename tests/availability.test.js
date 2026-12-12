import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../js/config.js';
import { availableSlots, checkInterval, computeDemoToday, isOpenDay, openDaysFrom, pickBarber } from '../js/availability.js';

const DAY = '2026-12-09'; // quarta-feira (aberto)
// O motor continua aceitando vários barbeiros (versão barbearia): testado com uma equipe de exemplo.
const TEAM = { ...CONFIG, barbers: [{ id: 'rafa', name: 'Rafa' }, { id: 'duda', name: 'Duda' }, { id: 'leo', name: 'Léo' }] };
const appt = (o) => ({ id: Math.random().toString(36), status: 'marcado', dateKey: DAY, ...o });

test('demoToday: dia aberto usa hoje', () => {
  const r = computeDemoToday(new Date(2026, 11, 9, 22, 0));
  assert.equal(r.todayKey, '2026-12-09');
  assert.equal(r.realClosed, false);
});

test('demoToday: domingo e segunda pulam para terça', () => {
  for (const d of [13, 14]) {
    const r = computeDemoToday(new Date(2026, 11, d, 10, 0));
    assert.equal(r.todayKey, '2026-12-15');
    assert.equal(r.realClosed, true);
  }
});

test('openDaysFrom conta só dias abertos', () => {
  const days = openDaysFrom('2026-12-09', 7);
  assert.equal(days.length, 7);
  assert.deepEqual(days, ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-15', '2026-12-16', '2026-12-17']);
  assert.ok(days.every((k) => isOpenDay(k)));
});

test('serviço de 50 min às 09:00 bloqueia 09:00 e 09:30, libera 10:00', () => {
  const appointments = [appt({ barberId: 'rafa', time: '09:00', duration: 50 })];
  const slots = availableSlots({ dateKey: DAY, serviceIds: ['corte'], barberId: 'rafa', appointments }).map((s) => s.time);
  assert.ok(!slots.includes('09:00'));
  assert.ok(!slots.includes('09:30'));
  assert.ok(slots.includes('10:00'));
});

test('soma das durações bloqueia os horários: 1, 2 e 3 serviços', () => {
  const appointments = [appt({ barberId: 'rafa', time: '10:00', duration: 30 })];
  const slots = (serviceIds) => availableSlots({ dateKey: DAY, serviceIds, barberId: 'rafa', appointments }).map((s) => s.time);
  // 1 serviço (30 min): 09:30 cabe até 10:00
  assert.ok(slots(['corte']).includes('09:30'));
  // 2 serviços (Corte + Barba = 55 min): 09:30 invade 10:00; 09:00 também (até 09:55 cabe)
  assert.ok(!slots(['corte', 'barba']).includes('09:30'));
  assert.ok(slots(['corte', 'barba']).includes('09:00'));
  // 3 serviços (65 min): 09:00 vai até 10:05 e invade 10:00
  assert.ok(!slots(['corte', 'barba', 'sobrancelha']).includes('09:00'));
  assert.ok(slots(['corte', 'barba', 'sobrancelha']).includes('10:30'));
  // perto do almoço e do fechamento
  assert.ok(slots(['sobrancelha']).includes('11:30'));
  assert.ok(!slots(['corte', 'barba']).includes('11:30'));
  assert.ok(slots(['corte']).includes('19:30'));
  assert.ok(!slots(['corte', 'barba']).includes('19:30'));
  assert.ok(slots(['corte', 'barba']).includes('19:00'));
});

test('serviços inválidos, repetidos ou mais de 3 não geram horários', () => {
  assert.deepEqual(availableSlots({ dateKey: DAY, serviceIds: [], barberId: 'rafa' }), []);
  assert.deepEqual(availableSlots({ dateKey: DAY, serviceIds: ['corte', 'corte'], barberId: 'rafa' }), []);
  assert.deepEqual(availableSlots({ dateKey: DAY, serviceIds: ['corte', 'barba', 'sobrancelha', 'corte'], barberId: 'rafa' }), []);
  assert.deepEqual(availableSlots({ dateKey: DAY, serviceIds: ['inventado'], barberId: 'rafa' }), []);
});

test('serviço novo não pode invadir um agendamento que começa no meio', () => {
  const appointments = [appt({ barberId: 'rafa', time: '10:30', duration: 30 })];
  const slots = availableSlots({ dateKey: DAY, serviceIds: ['corte', 'sobrancelha'], barberId: 'rafa', appointments }).map((s) => s.time);
  assert.ok(!slots.includes('10:00')); // 10:00–10:40 sobrepõe 10:30
  assert.ok(slots.includes('09:30')); // 09:30–10:10 cabe
});

test('cancelado e faltou liberam a agenda', () => {
  const appointments = [
    appt({ barberId: 'rafa', time: '09:00', duration: 30, status: 'cancelado' }),
    appt({ barberId: 'rafa', time: '10:00', duration: 30, status: 'faltou' }),
  ];
  const slots = availableSlots({ dateKey: DAY, serviceIds: ['corte'], barberId: 'rafa', appointments }).map((s) => s.time);
  assert.ok(slots.includes('09:00'));
  assert.ok(slots.includes('10:00'));
});

test('horário anterior ao "agora" simulado não aparece', () => {
  const now = { dateKey: DAY, minutes: 570 };
  const slots = availableSlots({ dateKey: DAY, serviceIds: ['corte'], barberId: 'rafa', now }).map((s) => s.time);
  assert.equal(slots[0], '09:30');
  assert.equal(checkInterval({ barberId: 'rafa', dateKey: DAY, time: '09:00', duration: 30, now }).reason, 'passou');
});

test('dia fechado não tem horários', () => {
  assert.deepEqual(availableSlots({ dateKey: '2026-12-13', serviceIds: ['corte'] }), []);
});

test('Qualquer barbeiro: empate escolhe o primeiro da configuração', () => {
  assert.equal(pickBarber({ dateKey: DAY, time: '10:00', duration: 30, appointments: [] }), CONFIG.barbers[0].id);
});

test('Qualquer barbeiro: escolhe quem tem menos agendamentos ativos no dia', () => {
  const appointments = [
    appt({ barberId: 'rafa', time: '15:00', duration: 30 }),
    appt({ barberId: 'duda', time: '16:00', duration: 30 }),
    appt({ barberId: 'leo', time: '17:00', duration: 30, status: 'cancelado' }), // não conta
  ];
  assert.equal(pickBarber({ dateKey: DAY, time: '10:00', duration: 30, appointments, config: TEAM }), 'leo');
});

test('Qualquer barbeiro: precisa estar livre durante TODA a duração', () => {
  const appointments = [
    appt({ barberId: 'rafa', time: '09:30', duration: 30 }), // rafa ocupado no fim do intervalo
    appt({ barberId: 'duda', time: '15:00', duration: 30 }),
    appt({ barberId: 'duda', time: '16:00', duration: 30 }),
  ];
  // leo livre e com 0; mas testamos o caso em que leo também está ocupado
  appointments.push(appt({ barberId: 'leo', time: '09:00', duration: 25 }));
  const chosen = pickBarber({ dateKey: DAY, time: '09:00', duration: 50, appointments, config: TEAM });
  assert.equal(chosen, 'duda');
  const slots = availableSlots({ dateKey: DAY, serviceIds: ['corte', 'barba'], barberId: 'any', appointments, config: TEAM });
  assert.equal(slots.find((s) => s.time === '09:00').barberId, 'duda');
  // 3 serviços (65 min) às 09:00: duda livre até 15:00, continua sendo a escolhida
  const three = availableSlots({ dateKey: DAY, serviceIds: ['corte', 'barba', 'sobrancelha'], barberId: 'any', appointments, config: TEAM });
  assert.equal(three.find((s) => s.time === '09:00').barberId, 'duda');
  // 1 serviço curto às 09:00: leo está ocupado até 09:25, rafa só a partir de 09:30 -> rafa ou duda livres; desempate por menos agendamentos (rafa tem 1, duda 2)
  const one = availableSlots({ dateKey: DAY, serviceIds: ['sobrancelha'], barberId: 'any', appointments, config: TEAM });
  assert.equal(one.find((s) => s.time === '09:00').barberId, 'rafa');
});

test('Qualquer barbeiro: ninguém livre = sem horário', () => {
  const appointments = CONFIG.barbers.map((b) => appt({ barberId: b.id, time: '10:00', duration: 30 }));
  const slots = availableSlots({ dateKey: DAY, serviceIds: ['corte'], barberId: 'any', appointments }).map((s) => s.time);
  assert.ok(!slots.includes('10:00'));
});

test('barbeiro autônomo: "qualquer" sempre cai no único barbeiro', () => {
  assert.equal(CONFIG.barbers.length, 1);
  const slots = availableSlots({ dateKey: DAY, serviceIds: ['corte'], barberId: 'any', appointments: [] });
  assert.ok(slots.length > 0 && slots.every((s) => s.barberId === CONFIG.barbers[0].id));
});
