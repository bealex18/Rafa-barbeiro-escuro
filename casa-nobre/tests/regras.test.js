import test from 'node:test';
import assert from 'node:assert/strict';
import { CASA } from '../js/casa.config.js';
import { resumoPedido, normalizarServicos, sobrepoe, motivoIndisponivel, horariosLivres, precoParaCentavos, diaAberto } from '../js/regras.js';

const [thiago] = CASA.equipe;
const DIA = '2026-12-17'; // quinta-feira

test('combo Corte + Barba usa preço fechado e soma duração', () => {
  const p = resumoPedido(['corte', 'barba']);
  assert.equal(p.duracaoMin, 60);
  assert.equal(p.precoCentavos, 8000);
  assert.ok(Number.isInteger(p.precoCentavos));
});

test('de 1 a 3 serviços, sem repetir, na ordem da tabela', () => {
  assert.equal(normalizarServicos([]), null);
  assert.equal(normalizarServicos(['barba', 'corte', 'corte']), null);
  assert.deepEqual(normalizarServicos(['sobrancelha', 'barba', 'corte']), ['corte', 'barba', 'sobrancelha']);
  assert.equal(normalizarServicos(['x']), null);
});

test('intervalos encostados não se sobrepõem', () => {
  assert.equal(sobrepoe(840, 870, 870, 900), false);
  assert.equal(sobrepoe(840, 870, 860, 900), true);
});

test('domingo fechado, segunda aberto', () => {
  assert.equal(diaAberto('2026-12-20'), false);
  assert.equal(diaAberto('2026-12-21'), true);
});

test('pausa do barbeiro e ocupado bloqueiam', () => {
  const base = { barbeiro: thiago, dia: DIA, duracaoMin: 30, agendamentos: [], agora: { dia: DIA, minutos: 600 } };
  assert.equal(motivoIndisponivel({ ...base, hora: '13:00' }), 'pausa');
  assert.equal(motivoIndisponivel({ ...base, hora: '09:00' }), 'passou');
  assert.equal(motivoIndisponivel({ ...base, hora: '20:45' }), 'fora-do-expediente');
  const ag = [{ id: 'a', barbeiroId: thiago.id, inicio: `${DIA}T15:00:00-03:00`, duracaoMin: 60, status: 'agendado' }];
  assert.equal(motivoIndisponivel({ ...base, hora: '15:30', agendamentos: ag }), 'ocupado');
  assert.equal(motivoIndisponivel({ ...base, hora: '16:00', agendamentos: ag }), null);
  const cancelado = [{ ...ag[0], status: 'cancelado' }];
  assert.equal(motivoIndisponivel({ ...base, hora: '15:30', agendamentos: cancelado }), null);
});

test('"sem preferência" devolve a união dos barbeiros', () => {
  const agora = { dia: DIA, minutos: 600 };
  const um = horariosLivres({ barbeiroId: thiago.id, dia: DIA, duracaoMin: 30, agendamentos: [], agora });
  const todos = horariosLivres({ barbeiroId: 'qualquer', dia: DIA, duracaoMin: 30, agendamentos: [], agora });
  assert.ok(!um.some((x) => x.hora === '13:00'), 'Thiago em almoço às 13:00');
  assert.ok(todos.some((x) => x.hora === '13:00'), 'outro barbeiro livre às 13:00');
  assert.ok(todos.length >= um.length);
});

test('preço digitado vira centavos', () => {
  assert.equal(precoParaCentavos('55,90'), 5590);
  assert.equal(precoParaCentavos('55.90'), 5590);
  assert.equal(precoParaCentavos('1.234,50'), 123450);
  assert.equal(precoParaCentavos('R$ 80'), 8000);
});
