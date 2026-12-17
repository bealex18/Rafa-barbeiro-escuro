// =====================================================================
// CAMADA DE REPOSITÓRIO: a ÚNICA porta de entrada para os dados.
// O site e o painel só chamam as funções abaixo; ninguém mais toca no localStorage.
// Hoje a implementação é local (localStorage, dados de exemplo). Para ligar o Supabase,
// troque a implementação deste arquivo mantendo as mesmas funções e os mesmos formatos
// (ver SUPABASE-PLANO.md). Todas as funções são assíncronas (devolvem Promise), como serão no banco.
//
// Formatos:
//   Barbeiro     { id, nome, tag, foto, avatar, fotoAlt, whatsapp, pausas[] }
//   Servico      { id, slug, nome, duracaoMin, precoCentavos, descricao }
//   Cliente      { id, nome, telefone, criadoEm }
//   Agendamento  { id, barbeiroId, clienteId, clienteNome, telefone, inicio (ISO 8601), duracaoMin,
//                  servicoIds[], precoCentavos, precoFinalCentavos|null, status, origem ('site'|'painel'),
//                  observacoes, sobreposicaoAutorizada, criadoEm, atualizadoEm }
//   status: 'agendado' | 'atendido' | 'faltou' | 'cancelado' | 'novo_site'
//   Valores sempre em centavos (inteiro). IDs são UUID (string).
// =====================================================================

import { CASA, barbeiroPorId } from './casa.config.js';
import { gerarDemo } from './seed.js';
import {
  STATUS, ativo, avisoEncaixe, diaDe, diasDaJanela, horaDe, horariosLivres as calcularLivres, motivoIndisponivel,
  normalizarServicos, resumoPedido, rotuloDe, slugsDe, valorDe,
} from './regras.js';
import { contarCaracteres, diaDeData, diasEntre, dobrar, horaParaMin, isoDe, limparObservacoes, limparTexto, minParaHora, normalizarTelefone, novoId, diaDaSemana, somarDias } from './util.js';

const VERSAO = 1;

// Armazenamento: localStorage quando dá; senão memória (a demo funciona, mas zera ao recarregar).
function abrirArmazenamento(storage) {
  if (storage) return { s: storage, persistente: true };
  try {
    const s = globalThis.localStorage;
    const k = '__casa_teste__';
    s.setItem(k, '1');
    s.removeItem(k);
    return { s, persistente: true };
  } catch {
    const mem = new Map();
    return { s: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }, persistente: false };
  }
}

// Relógio da demo: hoje = data do aparelho (domingo, fechado, pula para segunda); agora = hora simulada.
export function relogioDemo(agoraReal = new Date(), casa = CASA) {
  let hoje = diaDeData(agoraReal);
  const fechadoHoje = !casa.horario.diasAbertos.includes(diaDaSemana(hoje));
  while (!casa.horario.diasAbertos.includes(diaDaSemana(hoje))) hoje = somarDias(hoje, 1);
  const minutos = horaParaMin(casa.demo.horaSimulada);
  return { dia: hoje, minutos, hora: minParaHora(minutos), simulado: true, fechadoHoje };
}

const MSG = {
  ocupado: 'Esse horário acabou de ser ocupado. Escolha outro.',
  passou: 'Esse horário já passou. Escolha outro.',
  fechado: 'A casa não abre nesse dia.',
  'fora-do-expediente': 'Fora do horário de funcionamento.',
  pausa: 'O barbeiro está em pausa nesse horário.',
  barbeiro: 'Barbeiro não encontrado.',
  'fora-da-janela': 'Dá para marcar só nos próximos 30 dias.',
  servicos: 'Escolha de 1 a 3 serviços.',
  nome: 'Informe o nome.',
  telefone: 'Informe um WhatsApp válido com DDD.',
  observacoes: `As observações podem ter até ${CASA.observacoesMax} caracteres.`,
  status: 'Status inválido.',
  'nao-encontrado': 'Agendamento não encontrado.',
};
const falha = (motivo) => ({ ok: false, motivo, mensagem: MSG[motivo] || 'Não deu para salvar.' });

export function criarRepositorio({ storage = null, agora = () => new Date(), casa = CASA } = {}) {
  const { s, persistente } = abrirArmazenamento(storage);
  const CHAVE = casa.demo.chaveStorage;
  const ouvintes = new Set();
  let db = null;

  const relogio = () => relogioDemo(agora(), casa);

  function semear() {
    const r = relogio();
    db = { versao: VERSAO, diaDemo: r.dia, ...gerarDemo({ hoje: r.dia, agoraMin: r.minutos, casa }) };
    gravar();
  }
  function ler() {
    try {
      const x = JSON.parse(s.getItem(CHAVE) || 'null');
      // Dados de outro dia (ou de outra versão): o cenário de exemplo é refeito para "hoje".
      if (x && x.versao === VERSAO && x.diaDemo === relogio().dia && Array.isArray(x.agendamentos) && Array.isArray(x.clientes)) {
        db = x;
        return;
      }
    } catch {
      /* dado corrompido: recomeça */
    }
    semear();
  }
  function gravar() {
    try {
      s.setItem(CHAVE, JSON.stringify(db));
    } catch {
      /* sem espaço: segue em memória */
    }
  }
  const avisar = (tipo) => ouvintes.forEach((fn) => fn(tipo));
  ler();

  const copia = (x) => (x ? structuredClone(x) : x);
  const agora_ = () => {
    const r = relogio();
    return { dia: r.dia, minutos: r.minutos };
  };
  const carimbo = () => `${relogio().dia}T${relogio().hora}:00${casa.offsetIso}`;

  function acharOuCriarCliente(nome, telefone) {
    const tel = normalizarTelefone(telefone);
    let c = tel ? db.clientes.find((x) => x.telefone === tel) : db.clientes.find((x) => dobrar(x.nome) === dobrar(nome) && !x.telefone);
    if (!c) {
      c = { id: novoId(), nome, telefone: tel || '', criadoEm: carimbo() };
      db.clientes.push(c);
    } else if (nome && c.nome !== nome && tel) c.nome = nome;
    return c;
  }

  // ---------- Leituras ----------
  const api = {
    persistente,
    chaveStorage: CHAVE,

    async relogio() {
      return relogio();
    },
    async listarBarbeiros() {
      return copia(casa.equipe);
    },
    async listarServicos() {
      return copia(casa.servicos);
    },
    async listarCombos() {
      return copia(casa.combos);
    },
    async diasDisponiveis() {
      return diasDaJanela(relogio().dia, casa);
    },

    // Horários livres. barbeiroId: id ou 'qualquer'. duracao: minutos (soma dos serviços).
    async horariosLivres({ barbeiroId = 'qualquer', dia, duracao }) {
      if (!diasDaJanela(relogio().dia, casa).includes(dia)) return [];
      return calcularLivres({ barbeiroId, dia, duracaoMin: duracao, agendamentos: db.agendamentos, agora: agora_(), casa });
    },

    // Filtros opcionais: barbeiroId, dia, de/ate (dias), status[].
    async listarAgendamentos({ barbeiroId = null, dia = null, de = null, ate = null, status = null } = {}) {
      return copia(
        db.agendamentos
          .filter((a) => (!barbeiroId || a.barbeiroId === barbeiroId) && (!dia || diaDe(a) === dia) && (!de || diaDe(a) >= de) && (!ate || diaDe(a) <= ate) && (!status || status.includes(a.status)))
          .sort((x, y) => x.inicio.localeCompare(y.inicio)),
      );
    },
    async obterAgendamento(id) {
      return copia(db.agendamentos.find((a) => a.id === id) || null);
    },

    // Busca por nome do cliente (sem acento), mais recentes primeiro.
    async buscarAgendamentos({ texto, barbeiroId = null }) {
      const q = dobrar(texto);
      if (!q) return [];
      return copia(db.agendamentos.filter((a) => (!barbeiroId || a.barbeiroId === barbeiroId) && dobrar(a.clienteNome).includes(q)).sort((x, y) => y.inicio.localeCompare(x.inicio)).slice(0, 30));
    },

    async listarClientes({ barbeiroId = null } = {}) {
      const ids = barbeiroId ? new Set(db.agendamentos.filter((a) => a.barbeiroId === barbeiroId).map((a) => a.clienteId)) : null;
      return copia(db.clientes.filter((c) => !ids || ids.has(c.id)).sort((a, b) => a.nome.localeCompare(b.nome)));
    },

    // Clientes há mais de N dias sem voltar e sem horário marcado. Com barbeiroId: só os que
    // tiveram o último atendimento com ele.
    async listarClientesSumidos({ barbeiroId = null } = {}) {
      const hoje = relogio().dia;
      const out = [];
      for (const c of db.clientes) {
        const meus = db.agendamentos.filter((a) => a.clienteId === c.id);
        const ultimo = meus.filter((a) => a.status === 'atendido').sort((x, y) => y.inicio.localeCompare(x.inicio))[0];
        if (!ultimo) continue;
        const temMarcado = meus.some((a) => (a.status === 'agendado' || a.status === 'novo_site') && diaDe(a) >= hoje);
        const dias = diasEntre(diaDe(ultimo), hoje);
        if (dias <= casa.diasParaSumido || temMarcado) continue;
        if (barbeiroId && ultimo.barbeiroId !== barbeiroId) continue;
        out.push({ clienteId: c.id, nome: c.nome, telefone: c.telefone, diasSemVir: dias, ultimaVisita: diaDe(ultimo), ultimoBarbeiroId: ultimo.barbeiroId, ultimoServico: rotuloDe(ultimo, casa) });
      }
      return out.sort((a, b) => b.diasSemVir - a.diasSemVir);
    },

    // Cartões do dia (casa inteira ou um barbeiro). Cancelados e faltas não entram nos valores.
    async resumoDia({ barbeiroId = null } = {}) {
      const hoje = relogio().dia;
      const doDia = db.agendamentos.filter((a) => diaDe(a) === hoje && (!barbeiroId || a.barbeiroId === barbeiroId));
      const sumidos = await api.listarClientesSumidos({ barbeiroId });
      return {
        dia: hoje,
        naAgenda: doDia.filter((a) => a.status === 'agendado' || a.status === 'novo_site').length,
        atendidos: doDia.filter((a) => a.status === 'atendido').length,
        faltasCancelados: doDia.filter((a) => a.status === 'faltou' || a.status === 'cancelado').length,
        novosSite: doDia.filter((a) => a.status === 'novo_site').length,
        sumidos: sumidos.length,
        arrecadadoCentavos: doDia.filter((a) => a.status === 'atendido').reduce((t, a) => t + valorDe(a), 0),
        aReceberCentavos: doDia.filter((a) => a.status === 'agendado' || a.status === 'novo_site').reduce((t, a) => t + valorDe(a), 0),
      };
    },

    // Faltas e cancelamentos de um período (padrão: últimos 30 dias até hoje).
    async listarFaltas({ barbeiroId = null, dias = 30 } = {}) {
      const hoje = relogio().dia;
      const de = somarDias(hoje, -(dias - 1));
      const lista = db.agendamentos
        .filter((a) => (a.status === 'faltou' || a.status === 'cancelado') && diaDe(a) >= de && diaDe(a) <= hoje && (!barbeiroId || a.barbeiroId === barbeiroId))
        .sort((x, y) => y.inicio.localeCompare(x.inicio))
        .map((a) => ({ ...copia(a), rotulo: rotuloDe(a, casa), valorPerdidoCentavos: valorDe(a) }));
      return {
        de,
        ate: hoje,
        itens: lista,
        faltas: lista.filter((a) => a.status === 'faltou').length,
        cancelados: lista.filter((a) => a.status === 'cancelado').length,
        perdidoCentavos: lista.reduce((t, a) => t + a.valorPerdidoCentavos, 0),
      };
    },

    // Valores do mês atual (casa inteira ou um barbeiro). Recebido = atendido no mês;
    // a receber = agendado/novo de hoje até o fim do mês. Cancelados e faltas ficam fora dos totais.
    async resumoValores({ barbeiroId = null } = {}) {
      const hoje = relogio().dia;
      const mes = hoje.slice(0, 7);
      const doMes = db.agendamentos.filter((a) => diaDe(a).slice(0, 7) === mes && (!barbeiroId || a.barbeiroId === barbeiroId));
      const recebido = (a) => a.status === 'atendido';
      const aReceber = (a) => (a.status === 'agendado' || a.status === 'novo_site') && diaDe(a) >= hoje;
      const porDia = new Map();
      const dia = (d) => porDia.get(d) || porDia.set(d, { dia: d, recebidoCentavos: 0, atendidos: 0, aReceberCentavos: 0, agendados: 0 }).get(d);
      dia(hoje);
      const porBarbeiro = new Map(casa.equipe.filter((b) => !barbeiroId || b.id === barbeiroId).map((b) => [b.id, { barbeiroId: b.id, nome: b.nome, atendidos: 0, recebidoCentavos: 0, agendados: 0, aReceberCentavos: 0, faltas: 0, cancelados: 0, perdidoCentavos: 0 }]));
      const porPedido = new Map();
      for (const a of doMes) {
        const v = valorDe(a);
        const pb = porBarbeiro.get(a.barbeiroId);
        if (recebido(a) || aReceber(a)) {
          const k = slugsDe(a, casa).join('+');
          const p = porPedido.get(k) || porPedido.set(k, { chave: k, rotulo: rotuloDe(a, casa), atendidos: 0, agendados: 0, recebidoCentavos: 0, aReceberCentavos: 0, totalCentavos: 0 }).get(k);
          p.totalCentavos += v;
          if (recebido(a)) {
            p.atendidos++;
            p.recebidoCentavos += v;
          } else {
            p.agendados++;
            p.aReceberCentavos += v;
          }
        }
        if (recebido(a)) {
          const d = dia(diaDe(a));
          d.recebidoCentavos += v;
          d.atendidos++;
          if (pb) (pb.atendidos++, (pb.recebidoCentavos += v));
        } else if (aReceber(a)) {
          const d = dia(diaDe(a));
          d.aReceberCentavos += v;
          d.agendados++;
          if (pb) (pb.agendados++, (pb.aReceberCentavos += v));
        } else if (pb && (a.status === 'faltou' || a.status === 'cancelado') && diaDe(a) <= hoje) {
          if (a.status === 'faltou') pb.faltas++;
          else pb.cancelados++;
          pb.perdidoCentavos += v;
        }
      }
      const historico = doMes
        .slice()
        .sort((x, y) => y.inicio.localeCompare(x.inicio))
        .map((a) => ({ ...copia(a), rotulo: rotuloDe(a, casa), valorCentavos: valorDe(a), grupo: a.status === 'atendido' ? 'recebido' : a.status === 'faltou' || a.status === 'cancelado' ? 'perdido' : 'aReceber' }));
      const lista = [...porPedido.values()].sort((x, y) => y.totalCentavos - x.totalCentavos);
      return {
        hoje,
        mes,
        atendimentos: doMes.filter(recebido).length,
        arrecadadoCentavos: doMes.filter(recebido).reduce((t, a) => t + valorDe(a), 0),
        aReceberCentavos: doMes.filter(aReceber).reduce((t, a) => t + valorDe(a), 0),
        porDia: [...porDia.values()].sort((x, y) => x.dia.localeCompare(y.dia)),
        porBarbeiro: [...porBarbeiro.values()],
        porPedido: lista,
        historico,
      };
    },

    // ---------- Gravações ----------
    // Cria um agendamento. Do site: entra como 'novo_site' e NUNCA sobrepõe (revalida aqui).
    // Do painel (encaixe): entra como 'agendado' (ou 'atendido' se jaAtendido) e pode sobrepor
    // só com permitirSobreposicao = true (o painel mostra o aviso antes).
    async criarAgendamento(entrada) {
      const origem = entrada.origem === 'painel' ? 'painel' : 'site';
      const slugs = normalizarServicos(entrada.servicos, casa);
      if (!slugs) return falha('servicos');
      const nome = limparTexto(entrada.clienteNome, 40);
      if (Array.from(nome).length < 2) return falha('nome');
      const tel = normalizarTelefone(entrada.telefone);
      if (origem === 'site' && !tel) return falha('telefone');
      if (origem === 'painel' && String(entrada.telefone || '').trim() && !tel) return falha('telefone');
      if (contarCaracteres(entrada.observacoes || '') > casa.observacoesMax) return falha('observacoes');
      const pedido = resumoPedido(slugs, casa);
      const r = relogio();
      const { dia, hora } = entrada;
      if (origem === 'site' && !diasDaJanela(r.dia, casa).includes(dia)) return falha('fora-da-janela');

      let barbeiroId = entrada.barbeiroId;
      if (origem === 'site' && barbeiroId === 'qualquer') {
        // "Sem preferência": o primeiro barbeiro livre (na ordem da equipe) neste horário.
        const slot = calcularLivres({ barbeiroId: 'qualquer', dia, duracaoMin: pedido.duracaoMin, agendamentos: db.agendamentos, agora: agora_(), casa }).find((x) => x.hora === hora);
        if (!slot) return falha('ocupado');
        barbeiroId = slot.barbeiroId;
      }
      const barbeiro = barbeiroPorId(barbeiroId);
      if (!barbeiro) return falha('barbeiro');

      let aviso = null;
      if (origem === 'site') {
        const motivo = motivoIndisponivel({ barbeiro, dia, hora, duracaoMin: pedido.duracaoMin, agendamentos: db.agendamentos, agora: agora_(), casa });
        if (motivo) return falha(motivo);
      } else {
        const av = avisoEncaixe({ barbeiro, dia, hora, duracaoMin: pedido.duracaoMin, agendamentos: db.agendamentos, casa });
        if (av.conflitos.length && !entrada.permitirSobreposicao) return falha('ocupado');
        aviso = av.avisos.join(' ') || null;
      }

      const preco = Number.isInteger(entrada.precoFinalCentavos) && entrada.precoFinalCentavos >= 0 ? entrada.precoFinalCentavos : null;
      const cliente = acharOuCriarCliente(nome, tel);
      const a = {
        id: novoId(),
        barbeiroId: barbeiro.id,
        clienteId: cliente.id,
        clienteNome: nome,
        telefone: tel,
        inicio: isoDe(dia, hora, casa.offsetIso),
        duracaoMin: pedido.duracaoMin,
        servicoIds: pedido.servicoIds,
        precoCentavos: pedido.precoCentavos,
        precoFinalCentavos: origem === 'painel' && preco !== null && preco !== pedido.precoCentavos ? preco : null,
        status: origem === 'site' ? 'novo_site' : entrada.jaAtendido ? 'atendido' : 'agendado',
        origem,
        observacoes: limparObservacoes(entrada.observacoes || '', casa.observacoesMax),
        sobreposicaoAutorizada: Boolean(origem === 'painel' && aviso && entrada.permitirSobreposicao),
        criadoEm: carimbo(),
        atualizadoEm: carimbo(),
      };
      db.agendamentos.push(a);
      gravar();
      avisar('criado');
      return { ok: true, agendamento: copia(a), aviso };
    },

    // Muda o status (concluir, falta, cancelar; ou 'agendado' quando o barbeiro toca no novo).
    async atualizarStatus(id, status) {
      if (!STATUS.includes(status)) return falha('status');
      const a = db.agendamentos.find((x) => x.id === id);
      if (!a) return falha('nao-encontrado');
      // Reativar um cancelado/faltou não pode sobrepor ninguém.
      if (!ativo(a) && ['agendado', 'atendido', 'novo_site'].includes(status)) {
        const motivo = motivoIndisponivel({ barbeiro: barbeiroPorId(a.barbeiroId), dia: diaDe(a), hora: horaDe(a), duracaoMin: a.duracaoMin, agendamentos: db.agendamentos, ignorarId: a.id, casa });
        if (motivo === 'ocupado') return falha('ocupado');
      }
      a.status = status;
      a.atualizadoEm = carimbo();
      gravar();
      avisar('status');
      return { ok: true, agendamento: copia(a) };
    },

    // O barbeiro tocou no agendamento novo pelo site: sai do amarelo e vira 'agendado'.
    async marcarVisto(id) {
      const a = db.agendamentos.find((x) => x.id === id);
      if (!a || a.status !== 'novo_site') return { ok: true, mudou: false };
      const r = await api.atualizarStatus(id, 'agendado');
      return { ...r, mudou: r.ok };
    },

    // Dono: passa o agendamento para outro barbeiro, sem sobrepor (nem pausa, nem outro cliente).
    async trocarBarbeiro(id, novoBarbeiroId) {
      const a = db.agendamentos.find((x) => x.id === id);
      if (!a) return falha('nao-encontrado');
      const barbeiro = barbeiroPorId(novoBarbeiroId);
      if (!barbeiro) return falha('barbeiro');
      if (ativo(a)) {
        const motivo = motivoIndisponivel({ barbeiro, dia: diaDe(a), hora: horaDe(a), duracaoMin: a.duracaoMin, agendamentos: db.agendamentos, ignorarId: a.id, casa });
        if (motivo === 'ocupado' || motivo === 'pausa') return falha(motivo);
      }
      a.barbeiroId = barbeiro.id;
      a.sobreposicaoAutorizada = false;
      a.atualizadoEm = carimbo();
      gravar();
      avisar('barbeiro');
      return { ok: true, agendamento: copia(a) };
    },

    // Barbeiros que podem receber o agendamento (para o seletor do dono).
    async barbeirosLivresPara(id) {
      const a = db.agendamentos.find((x) => x.id === id);
      if (!a) return [];
      return casa.equipe.filter((b) => b.id !== a.barbeiroId && !['ocupado', 'pausa'].includes(motivoIndisponivel({ barbeiro: b, dia: diaDe(a), hora: horaDe(a), duracaoMin: a.duracaoMin, agendamentos: db.agendamentos, ignorarId: a.id, casa }))).map((b) => b.id);
    },

    // Aviso do encaixe (não bloqueia).
    async avisoEncaixe({ barbeiroId, dia, hora, servicos }) {
      const slugs = normalizarServicos(servicos, casa);
      if (!slugs) return { avisos: [], conflitos: [] };
      const av = avisoEncaixe({ barbeiro: barbeiroPorId(barbeiroId), dia, hora, duracaoMin: resumoPedido(slugs, casa).duracaoMin, agendamentos: db.agendamentos, casa });
      return { avisos: av.avisos, conflitos: copia(av.conflitos) };
    },

    async reiniciarDemo() {
      semear();
      avisar('reinicio');
    },

    // Mudanças: nesta página (gravações) e em outras abas (evento storage). Devolve "desinscrever".
    assinar(fn) {
      ouvintes.add(fn);
      return () => ouvintes.delete(fn);
    },
    // Outra aba gravou: relê e avisa.
    recarregar() {
      const antes = JSON.stringify(db);
      ler();
      if (JSON.stringify(db) !== antes) avisar('externo');
    },
  };
  return api;
}

// Instância única do navegador (site e painel). Sincroniza entre abas.
let instancia = null;
export function abrirRepositorio() {
  if (instancia) return instancia;
  instancia = criarRepositorio();
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key === null || e.key === instancia.chaveStorage) instancia.recarregar();
    });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && instancia.recarregar());
    window.addEventListener('pageshow', () => instancia.recarregar());
  }
  return instancia;
}
