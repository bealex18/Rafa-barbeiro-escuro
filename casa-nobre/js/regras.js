// Regras do negócio, puras (sem DOM, sem storage): pedidos, preços, expediente,
// horários livres e a regra de "nunca sobrepor dois agendamentos do mesmo barbeiro".
// O repositório (js/repo.js) usa estas funções; o Supabase vai repetir a mesma regra no banco
// (ver SUPABASE-PLANO.md).

import { CASA, servicoPorSlug } from './casa.config.js';
import { diaDaSemana, diaDoIso, horaDoIso, horaParaMin, somarDias } from './util.js';

// Status permitidos (iguais aos do banco).
export const STATUS = Object.freeze(['agendado', 'atendido', 'faltou', 'cancelado', 'novo_site']);
// Ocupam a agenda do barbeiro. Cancelado e faltou liberam o horário.
export const STATUS_ATIVOS = Object.freeze(['agendado', 'atendido', 'novo_site']);
export const ativo = (a) => STATUS_ATIVOS.includes(a?.status);

// ---------- Pedido (1 a 3 serviços) ----------
// Valida a escolha: sem repetir, só serviços existentes, até o limite. Devolve os slugs na ordem da config.
export function normalizarServicos(slugs, casa = CASA) {
  const lista = Array.isArray(slugs) ? slugs : slugs ? [slugs] : [];
  if (!lista.length || lista.length > casa.maxServicosPorPedido) return null;
  if (new Set(lista).size !== lista.length) return null;
  if (!lista.every((s) => casa.servicos.some((x) => x.slug === s))) return null;
  return casa.servicos.map((s) => s.slug).filter((s) => lista.includes(s));
}

const mesmaLista = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

// Rótulo, duração total e preço (centavos) de um pedido. Preço: combo da tabela ou soma.
export function resumoPedido(slugs, casa = CASA) {
  const lista = casa.servicos.filter((s) => (slugs || []).includes(s.slug));
  const ss = lista.map((s) => s.slug);
  const combo = casa.combos.find((c) => mesmaLista(c.servicos, ss));
  return {
    slugs: ss,
    servicoIds: lista.map((s) => s.id),
    rotulo: lista.map((s) => s.nome).join(' + '),
    duracaoMin: lista.reduce((t, s) => t + s.duracaoMin, 0),
    precoCentavos: combo ? combo.precoCentavos : lista.reduce((t, s) => t + s.precoCentavos, 0),
    comboId: combo?.id || null,
  };
}

// Slugs de um agendamento a partir dos ids de serviço salvos.
export const slugsDe = (a, casa = CASA) => casa.servicos.filter((s) => (a.servicoIds || []).includes(s.id)).map((s) => s.slug);
export const rotuloDe = (a, casa = CASA) => resumoPedido(slugsDe(a, casa), casa).rotulo;

// Valor que entra nos totais: o cobrado (encaixe com desconto) ou o de tabela.
export const valorDe = (a) => (Number.isInteger(a.precoFinalCentavos) ? a.precoFinalCentavos : a.precoCentavos) || 0;

// ---------- Tempo de um agendamento ----------
export const diaDe = (a) => diaDoIso(a.inicio);
export const horaDe = (a) => horaDoIso(a.inicio);
export function intervaloDe(a) {
  const ini = horaParaMin(horaDe(a));
  return [ini, ini + a.duracaoMin];
}
export const sobrepoe = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

// ---------- Expediente ----------
export const diaAberto = (dia, casa = CASA) => casa.horario.diasAbertos.includes(diaDaSemana(dia));

// Horários da grade (09:00, 09:30, ... até o último que ainda começa antes de fechar).
export function gradeHorarios(casa = CASA) {
  const out = [];
  const fim = horaParaMin(casa.horario.fecha);
  for (let m = horaParaMin(casa.horario.abre); m < fim; m += casa.intervaloGradeMin) out.push(m);
  return out;
}

// Pausa do barbeiro que cruza o intervalo (ou null).
export function pausaNoIntervalo(barbeiro, ini, fim) {
  return (barbeiro?.pausas || []).find((p) => sobrepoe(ini, fim, horaParaMin(p.inicio), horaParaMin(p.fim))) || null;
}

// Agendamentos ATIVOS do barbeiro que cruzam [ini, fim) no dia. É a regra de bloqueio.
export function conflitos({ barbeiroId, dia, ini, fim, agendamentos, ignorarId = null }) {
  return agendamentos.filter((a) => a.barbeiroId === barbeiroId && a.id !== ignorarId && ativo(a) && diaDe(a) === dia && sobrepoe(ini, fim, ...intervaloDe(a)));
}

// Por que um horário não serve (ou null se serve). Ordem das checagens = a do banco.
export function motivoIndisponivel({ barbeiro, dia, hora, duracaoMin, agendamentos, agora = null, ignorarId = null, casa = CASA }) {
  if (!barbeiro) return 'barbeiro';
  if (!diaAberto(dia, casa)) return 'fechado';
  const ini = horaParaMin(hora);
  const fim = ini + duracaoMin;
  if (!Number.isFinite(ini) || ini < horaParaMin(casa.horario.abre) || fim > horaParaMin(casa.horario.fecha)) return 'fora-do-expediente';
  if (agora && (dia < agora.dia || (dia === agora.dia && ini < agora.minutos))) return 'passou';
  if (pausaNoIntervalo(barbeiro, ini, fim)) return 'pausa';
  if (conflitos({ barbeiroId: barbeiro.id, dia, ini, fim, agendamentos, ignorarId }).length) return 'ocupado';
  return null;
}

// Horários livres de UM barbeiro no dia para a duração total do pedido.
export function livresDoBarbeiro({ barbeiro, dia, duracaoMin, agendamentos, agora, casa = CASA }) {
  return gradeHorarios(casa)
    .map((m) => horaDoMin(m))
    .filter((hora) => !motivoIndisponivel({ barbeiro, dia, hora, duracaoMin, agendamentos, agora, casa }));
}
const horaDoMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Horários livres para o site. barbeiroId = id ou 'qualquer' ("Sem preferência": a união dos
// horários de todos, cada um com o primeiro barbeiro livre na ordem da equipe).
// Devolve [{ hora, barbeiroId, livres: [ids] }].
export function horariosLivres({ barbeiroId = 'qualquer', dia, duracaoMin, agendamentos, agora, casa = CASA }) {
  const equipe = barbeiroId === 'qualquer' ? casa.equipe : casa.equipe.filter((b) => b.id === barbeiroId);
  const mapa = new Map();
  for (const b of equipe) {
    for (const hora of livresDoBarbeiro({ barbeiro: b, dia, duracaoMin, agendamentos, agora, casa })) {
      if (!mapa.has(hora)) mapa.set(hora, []);
      mapa.get(hora).push(b.id);
    }
  }
  return [...mapa.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([hora, livres]) => ({ hora, barbeiroId: livres[0], livres }));
}

// Dias abertos da janela de agendamento, a partir de hoje.
export function diasDaJanela(hoje, casa = CASA) {
  const out = [];
  for (let i = 0; i < casa.janelaDias; i++) {
    const d = somarDias(hoje, i);
    if (diaAberto(d, casa)) out.push(d);
  }
  return out;
}
export const ultimoDiaJanela = (hoje, casa = CASA) => somarDias(hoje, casa.janelaDias - 1);

// Encaixe no painel: não bloqueia, só avisa se passar do horário de outro cliente ou da pausa.
export function avisoEncaixe({ barbeiro, dia, hora, duracaoMin, agendamentos, ignorarId = null, casa = CASA }) {
  const ini = horaParaMin(hora);
  const fim = ini + duracaoMin;
  const c = conflitos({ barbeiroId: barbeiro.id, dia, ini, fim, agendamentos, ignorarId });
  const avisos = [];
  if (c.length) {
    const nomes = c.map((a) => `${a.clienteNome} (${horaDe(a)})`).join(', ');
    avisos.push(`Passa do horário de outro cliente: ${nomes}. Dá para salvar mesmo assim.`);
  }
  if (fim > horaParaMin(casa.horario.fecha)) avisos.push(`Termina depois das ${casa.horario.fecha}, quando a casa fecha.`);
  const p = pausaNoIntervalo(barbeiro, ini, fim);
  if (p) avisos.push(`Cai na ${p.rotulo.toLowerCase()} de ${barbeiro.nome} (${p.inicio} às ${p.fim}).`);
  return { conflitos: c, avisos };
}

// Preço digitado no encaixe ("55", "55,90", "R$ 55") em centavos, ou null se inválido.
export function precoParaCentavos(v) {
  let s = String(v ?? '').replace(/R\$\s?/i, '').trim();
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); // "1.234,50": ponto é milhar
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export { servicoPorSlug };
