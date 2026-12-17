// Dados de EXEMPLO da demonstração (nomes e números fictícios). Puro: recebe o "hoje" da demo
// e devolve { clientes, agendamentos }. Usado só pela implementação local do repositório.
// Hoje: ~17 agendamentos com todos os status; 30 dias de histórico; próximos dias com horários;
// 8 clientes sumidos (última visita há mais de 30 dias) com o último barbeiro.

import { CASA } from './casa.config.js';
import { diaAberto, horaDe, intervaloDe, resumoPedido, sobrepoe, diaDe } from './regras.js';
import { horaParaMin, isoDe, minParaHora, novoId, somarDias } from './util.js';

// Gerador previsível (o mesmo "hoje" gera o mesmo cenário).
function sorteador(semente) {
  let s = 0;
  for (const ch of String(semente)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Clientes fictícios (nenhum nome real nem da demo Rafa).
const FREQUENTES = [
  'Anderson Lacerda', 'Renan Quintela', 'Otávio Sampaio', 'Wesley Brandão', 'Igor Cavalcante', 'Murilo Teixeira',
  'Hugo Valadares', 'Ícaro Mendonça', 'Jonas Peixoto', 'Fábio Arruda', 'Raul Figueira', 'Saulo Andrade',
  'Danilo Coutinho', 'Marcelo Viana', 'Paulo Henrique Sá', 'Ronaldo Paiva', 'Alan Barcellos', 'Kevin Moraes',
  'Yuri Fontes', 'Emerson Leal', 'Breno Castilho', 'Luan Pimentel', 'Nicolas Rocha', 'Samuel Bittencourt',
  'Tomás Guerra', 'Vitor Albuquerque', 'Elias Nogueira', 'Cristiano Veloso', 'Ruan Seixas', 'Heitor Campello',
  'Joel Damasceno', 'Pietro Macedo',
];
const SUMIDOS = [
  ['Augusto Fernandes', 0, 74, 'corte'],
  ['Lucas Bastos', 1, 66, 'barba'],
  ['Gilberto Assunção', 1, 58, 'corte+barba'],
  ['Mateus Carvalhal', 2, 52, 'corte'],
  ['Rafael Ventura', 3, 47, 'corte+sobrancelha'],
  ['Wagner Lopes', 0, 41, 'corte+barba'],
  ['Enzo Martins', 2, 37, 'corte'],
  ['Sérgio Prates', 3, 34, 'barba+sobrancelha'],
];

const telefoneFicticio = (i) => `2199${String(800000 + i * 137).slice(-6)}0`.slice(0, 11);

// Hoje, por barbeiro (índice na equipe): [hora, serviços, status]. Agora simulado: 14:00.
const HOJE = [
  [0, '09:00', 'corte', 'atendido'],
  [0, '10:00', 'corte+barba', 'atendido'],
  [0, '11:30', 'corte', 'faltou'],
  [0, '15:00', 'corte', 'agendado'],
  [0, '16:30', 'corte+sobrancelha', 'novo_site'],
  [1, '09:30', 'barba', 'atendido'],
  [1, '10:30', 'corte+barba', 'atendido'],
  [1, '14:30', 'barba', 'agendado'],
  [1, '17:00', 'corte', 'cancelado'],
  [2, '09:00', 'corte', 'atendido'],
  [2, '11:00', 'corte+barba', 'cancelado'],
  [2, '13:00', 'corte', 'atendido'],
  [2, '15:30', 'corte', 'novo_site'],
  [3, '10:00', 'corte+sobrancelha', 'atendido'],
  [3, '12:00', 'barba', 'faltou'],
  [3, '14:00', 'corte', 'agendado'],
  [3, '20:00', 'barba', 'novo_site'],
];

const PEDIDOS = ['corte', 'corte', 'corte', 'corte+barba', 'corte+barba', 'barba', 'corte+sobrancelha', 'barba+sobrancelha', 'corte+barba+sobrancelha'];

export function gerarDemo({ hoje, agoraMin = horaParaMin(CASA.demo.horaSimulada), casa = CASA }) {
  const rnd = sorteador(hoje);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const criadoEm = `${somarDias(hoje, -90)}T10:00:00${casa.offsetIso}`;

  const clientes = FREQUENTES.map((nome, i) => ({ id: novoId(), nome, telefone: telefoneFicticio(i), criadoEm }));
  const sumidos = SUMIDOS.map(([nome], i) => ({ id: novoId(), nome, telefone: telefoneFicticio(60 + i), criadoEm }));
  const agendamentos = [];

  const novo = ({ barbeiro, cliente, dia, hora, pedido, status, origem = 'site' }) => {
    const r = resumoPedido(pedido.split('+'), casa);
    const a = {
      id: novoId(),
      barbeiroId: barbeiro.id,
      clienteId: cliente.id,
      clienteNome: cliente.nome,
      telefone: cliente.telefone,
      inicio: isoDe(dia, hora, casa.offsetIso),
      duracaoMin: r.duracaoMin,
      servicoIds: r.servicoIds,
      precoCentavos: r.precoCentavos,
      precoFinalCentavos: null,
      status,
      origem,
      observacoes: '',
      sobreposicaoAutorizada: false,
      criadoEm: `${somarDias(dia, -2)}T12:00:00${casa.offsetIso}`,
      atualizadoEm: `${dia}T${hora}:00${casa.offsetIso}`,
    };
    agendamentos.push(a);
    return a;
  };
  // Cabe sem sobrepor nem cair na pausa / depois do fechamento?
  const cabe = (barbeiro, dia, hora, pedido) => {
    const dur = resumoPedido(pedido.split('+'), casa).duracaoMin;
    const ini = horaParaMin(hora);
    const fim = ini + dur;
    if (fim > horaParaMin(casa.horario.fecha)) return false;
    if ((barbeiro.pausas || []).some((p) => sobrepoe(ini, fim, horaParaMin(p.inicio), horaParaMin(p.fim)))) return false;
    return !agendamentos.some((a) => a.barbeiroId === barbeiro.id && diaDe(a) === dia && a.status !== 'cancelado' && a.status !== 'faltou' && sobrepoe(ini, fim, ...intervaloDe(a)));
  };

  // Hoje (clientes diferentes entre si).
  const usados = [...clientes].sort(() => rnd() - 0.5);
  HOJE.forEach(([bi, hora, pedido, status], i) => {
    const a = novo({ barbeiro: casa.equipe[bi], cliente: usados[i % usados.length], dia: hoje, hora, pedido, status, origem: status === 'novo_site' || rnd() < 0.6 ? 'site' : 'painel' });
    if (status === 'novo_site') a.criadoEm = `${hoje}T${minParaHora(agoraMin - 40 - i)}:00${casa.offsetIso}`;
  });
  agendamentos.find((a) => a.status === 'novo_site').observacoes = 'Quero manter o comprimento em cima, só acertar as laterais.';

  // Histórico: 30 dias para trás, só dias abertos.
  const grade = [];
  for (let m = horaParaMin(casa.horario.abre); m < horaParaMin(casa.horario.fecha); m += casa.intervaloGradeMin) grade.push(minParaHora(m));
  for (let d = 1; d <= 30; d++) {
    const dia = somarDias(hoje, -d);
    if (!diaAberto(dia, casa)) continue;
    for (const barbeiro of casa.equipe) {
      const n = 3 + Math.floor(rnd() * 5);
      for (let k = 0; k < n * 3 && agendamentos.filter((a) => a.barbeiroId === barbeiro.id && diaDe(a) === dia).length < n; k++) {
        const hora = pick(grade);
        const pedido = pick(PEDIDOS);
        if (!cabe(barbeiro, dia, hora, pedido)) continue;
        const x = rnd();
        novo({ barbeiro, cliente: pick(clientes), dia, hora, pedido, status: x < 0.84 ? 'atendido' : x < 0.92 ? 'faltou' : 'cancelado', origem: rnd() < 0.7 ? 'site' : 'painel' });
      }
    }
  }

  // Próximos 7 dias corridos: horários marcados (alguns novos pelo site, um ou outro cancelado).
  for (let d = 1; d <= 7; d++) {
    const dia = somarDias(hoje, d);
    if (!diaAberto(dia, casa)) continue;
    for (const barbeiro of casa.equipe) {
      const n = Math.max(1, 5 - d + Math.floor(rnd() * 3));
      for (let k = 0; k < n * 3 && agendamentos.filter((a) => a.barbeiroId === barbeiro.id && diaDe(a) === dia).length < n; k++) {
        const hora = pick(grade);
        const pedido = pick(PEDIDOS);
        if (!cabe(barbeiro, dia, hora, pedido)) continue;
        const x = rnd();
        novo({ barbeiro, cliente: pick(clientes), dia, hora, pedido, status: x < 0.12 ? 'novo_site' : x < 0.18 ? 'cancelado' : 'agendado', origem: 'site' });
      }
    }
  }

  // Clientes sumidos: última visita há mais de 30 dias, com o último barbeiro e o último serviço.
  SUMIDOS.forEach(([, bi, diasAtras, pedido], i) => {
    const barbeiro = casa.equipe[bi];
    let dia = somarDias(hoje, -diasAtras);
    while (!diaAberto(dia, casa)) dia = somarDias(dia, -1);
    let hora = grade[2 + ((i * 3) % (grade.length - 6))];
    while (!cabe(barbeiro, dia, hora, pedido)) hora = minParaHora(horaParaMin(hora) + 30);
    novo({ barbeiro, cliente: sumidos[i], dia, hora, pedido, status: 'atendido' });
    // uma visita mais antiga, com o mesmo barbeiro
    const antes = somarDias(dia, -21);
    if (diaAberto(antes, casa) && cabe(barbeiro, antes, '10:00', 'corte')) novo({ barbeiro, cliente: sumidos[i], dia: antes, hora: '10:00', pedido: 'corte', status: 'atendido' });
  });

  agendamentos.sort((x, y) => x.inicio.localeCompare(y.inicio));
  return { clientes: [...clientes, ...sumidos], agendamentos };
}

export { horaDe };
