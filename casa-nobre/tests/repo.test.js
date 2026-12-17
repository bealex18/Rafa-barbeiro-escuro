import test from 'node:test';
import assert from 'node:assert/strict';
import { CASA } from '../js/casa.config.js';
import { criarRepositorio } from '../js/repo.js';
import { ativo, sobrepoe } from '../js/regras.js';
import { horaParaMin, horaDoIso, diaDoIso } from '../js/util.js';

const memoria = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const novoRepo = () => criarRepositorio({ storage: memoria(), agora: () => new Date('2026-12-17T10:00:00-03:00') });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const [thiago, valdir, leo] = CASA.equipe;

function semSobreposicao(lista) {
  const ativos = lista.filter((a) => ativo(a) && !a.sobreposicaoAutorizada);
  for (const a of ativos)
    for (const b of ativos) {
      if (a.id >= b.id || a.barbeiroId !== b.barbeiroId || diaDoIso(a.inicio) !== diaDoIso(b.inicio)) continue;
      const a0 = horaParaMin(horaDoIso(a.inicio)), b0 = horaParaMin(horaDoIso(b.inicio));
      if (sobrepoe(a0, a0 + a.duracaoMin, b0, b0 + b.duracaoMin)) return [a, b];
    }
  return null;
}

test('seed: hoje com todos os status, ids UUID, valores em centavos, sem sobreposição', async () => {
  const r = novoRepo();
  const hoje = await r.listarAgendamentos({ dia: '2026-12-17' });
  const st = new Set(hoje.map((a) => a.status));
  for (const s of ['agendado', 'atendido', 'faltou', 'cancelado', 'novo_site']) assert.ok(st.has(s), s);
  const todos = await r.listarAgendamentos();
  assert.ok(todos.every((a) => UUID.test(a.id) && Number.isInteger(a.precoCentavos)));
  assert.ok(todos.every((a) => /T\d\d:\d\d:00-03:00$/.test(a.inicio)));
  assert.equal(semSobreposicao(todos), null);
});

test('site cria "novo_site" e não deixa marcar o mesmo horário duas vezes', async () => {
  const r = novoRepo();
  const [livre] = await r.horariosLivres({ barbeiroId: leo.id, dia: '2026-12-18', duracao: 30 });
  const pedido = { origem: 'site', barbeiroId: leo.id, dia: '2026-12-18', hora: livre.hora, servicos: ['corte'], clienteNome: 'Cliente Teste', telefone: '21999990000' };
  const a = await r.criarAgendamento(pedido);
  assert.equal(a.ok, true);
  assert.equal(a.agendamento.status, 'novo_site');
  const b = await r.criarAgendamento({ ...pedido, clienteNome: 'Outro' });
  assert.equal(b.ok, false);
  assert.equal(b.motivo, 'ocupado');
});

test('site exige nome e WhatsApp', async () => {
  const r = novoRepo();
  const base = { origem: 'site', barbeiroId: leo.id, dia: '2026-12-18', hora: '18:00', servicos: ['corte'] };
  assert.equal((await r.criarAgendamento({ ...base, clienteNome: 'A', telefone: '21999990000' })).motivo, 'nome');
  assert.equal((await r.criarAgendamento({ ...base, clienteNome: 'Ana', telefone: '123' })).motivo, 'telefone');
});

test('"sem preferência" atribui um barbeiro livre', async () => {
  const r = novoRepo();
  const [slot] = await r.horariosLivres({ barbeiroId: 'qualquer', dia: '2026-12-18', duracao: 60 });
  const x = await r.criarAgendamento({ origem: 'site', barbeiroId: 'qualquer', dia: '2026-12-18', hora: slot.hora, servicos: ['corte', 'barba'], clienteNome: 'Sem Pref', telefone: '21988887777' });
  assert.equal(x.ok, true);
  assert.ok(CASA.equipe.some((b) => b.id === x.agendamento.barbeiroId));
  assert.equal(semSobreposicao(await r.listarAgendamentos()), null);
});

test('barbeiro toca no novo: vira agendado', async () => {
  const r = novoRepo();
  const novo = (await r.listarAgendamentos({ status: 'novo_site' }))[0];
  const v = await r.marcarVisto(novo.id);
  assert.equal(v.mudou, true);
  assert.equal((await r.obterAgendamento(novo.id)).status, 'agendado');
});

test('trocar barbeiro não sobrepõe', async () => {
  const r = novoRepo();
  const a = await r.criarAgendamento({ origem: 'site', barbeiroId: thiago.id, dia: '2026-12-18', hora: '19:00', servicos: ['corte'], clienteNome: 'Troca Um', telefone: '21977776666' });
  const b = await r.criarAgendamento({ origem: 'site', barbeiroId: valdir.id, dia: '2026-12-18', hora: '19:00', servicos: ['corte'], clienteNome: 'Troca Dois', telefone: '21966665555' });
  assert.ok(a.ok && b.ok, `${a.motivo} ${b.motivo}`);
  const t = await r.trocarBarbeiro(b.agendamento.id, thiago.id);
  assert.equal(t.ok, false);
  assert.equal(t.motivo, 'ocupado');
});

test('encaixe sobreposto só com permissão explícita', async () => {
  const r = novoRepo();
  const ocupado = (await r.listarAgendamentos({ dia: '2026-12-17', barbeiroId: thiago.id })).find((a) => ativo(a) && horaDoIso(a.inicio) >= '14:00');
  assert.ok(ocupado, 'Thiago tem cliente à tarde');
  const base = { origem: 'painel', barbeiroId: thiago.id, dia: '2026-12-17', hora: horaDoIso(ocupado.inicio), servicos: ['sobrancelha'], clienteNome: 'Encaixe' };
  assert.equal((await r.criarAgendamento(base)).ok, false);
  const ok = await r.criarAgendamento({ ...base, permitirSobreposicao: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.agendamento.sobreposicaoAutorizada, true);
  assert.equal(ok.agendamento.status, 'agendado');
});

test('sumidos e valores respeitam o barbeiro', async () => {
  const r = novoRepo();
  const todos = await r.listarClientesSumidos();
  assert.equal(todos.length, 8);
  const doLeo = await r.listarClientesSumidos({ barbeiroId: leo.id });
  assert.ok(doLeo.length < todos.length);
  const casa = await r.resumoValores();
  const soma = (await Promise.all(CASA.equipe.map((b) => r.resumoValores({ barbeiroId: b.id })))).reduce((s, v) => s + v.arrecadadoCentavos, 0);
  assert.ok(Number.isInteger(casa.arrecadadoCentavos));
  assert.equal(soma, casa.arrecadadoCentavos);
});

test('reiniciar demo volta ao cenário de exemplo', async () => {
  const r = novoRepo();
  const antes = (await r.listarAgendamentos()).length;
  await r.criarAgendamento({ origem: 'painel', barbeiroId: leo.id, dia: '2026-12-18', hora: '20:00', servicos: ['corte'], clienteNome: 'Temporário' });
  await r.reiniciarDemo();
  assert.equal((await r.listarAgendamentos()).length, antes);
});
