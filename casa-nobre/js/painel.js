// Painel (/painel/): PIN da demo, escolha de perfil (dono ou barbeiro) e as telas.
//   Barbeiro: vê SÓ a própria agenda, os próprios clientes sumidos e os próprios valores.
//   Dono: a casa inteira, agenda em colunas (uma por barbeiro), faltas, sumidos e valores.
// Todos os dados vêm do repositório (js/repo.js). Nada é enviado automaticamente.

import { CASA, barbeiroPorId, formatarCentavos as R$ } from './casa.config.js';
import { abrirRepositorio } from './repo.js';
import { diaAberto, diaDe, gradeHorarios, horaDe, intervaloDe, normalizarServicos, precoParaCentavos, resumoPedido, rotuloDe, valorDe } from './regras.js';
import { aplicarIdentidade, barraDemo, fill, h, icon, prontoParaUso, seguro, sessao, siteBase, toast } from './ui.js';
import { mountGbaFooter } from './gba.js';
import { dataCurta, diaHumano, formatarTelefone, horaParaMin, linkWhatsapp, minParaHora, normalizarTelefone, primeiroNome, rotuloDia, somarDias } from './util.js';

const base = siteBase();
const repo = abrirRepositorio();
const ses = sessao();
const $ = (s) => document.querySelector(s);
const foto = (p) => `${base}${p}`;
const nomeB = (id) => barbeiroPorId(id)?.nome ?? '';
const K_PIN = 'casanobre.painel.pin';
const K_PERFIL = 'casanobre.painel.perfil';
const lerSes = (k) => {
  try {
    return ses?.getItem(k) || null;
  } catch {
    return null;
  }
};
const gravarSes = (k, v) => {
  try {
    if (v == null) ses?.removeItem(k);
    else ses?.setItem(k, v);
  } catch {
    /* sem sessão: vale só nesta página */
  }
};

aplicarIdentidade(base);
barraDemo({ atual: 'painel', base, aoReiniciar: async () => {
  await repo.reiniciarDemo();
  toast('Demo reiniciada.');
} });
mountGbaFooter({ base });

const STATUS_TXT = { agendado: 'Agendado', atendido: 'Atendido', faltou: 'Faltou', cancelado: 'Cancelado', novo_site: 'Novo pelo site' };
const ui = { perfil: null, aba: 'agenda', dia: null, filtro: 'todos', busca: '', relogio: null, achado: null };
const eDono = () => ui.perfil === 'dono';
const meuId = () => (eDono() ? null : ui.perfil); // filtro de dados do perfil barbeiro

// ---------- 1. PIN ----------
let pin = '';
function pontos() {
  [...$('#pin-dots').children].forEach((d, i) => d.classList.toggle('is-on', i < pin.length));
  $('#pin-status').textContent = `${pin.length} de 4 dígitos`;
}
function digito(d) {
  if (pin.length >= 4) return;
  pin += d;
  $('#pin-error').textContent = '';
  pontos();
  if (pin.length === 4) {
    if (pin === CASA.demo.pin) liberar();
    else {
      $('#pin-error').textContent = 'PIN errado. Na demo, o PIN é 1234.';
      pin = '';
      setTimeout(pontos, 150);
    }
  }
}
function montarTeclado() {
  const pad = $('#keypad');
  for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del']) {
    if (!k) pad.append(h('span', { class: 'keypad__blank', 'aria-hidden': 'true' }));
    else if (k === 'del') pad.append(h('button', { class: 'keypad__key keypad__key--del', type: 'button', 'aria-label': 'Apagar', onclick: () => ((pin = pin.slice(0, -1)), pontos()) }, icon('backspace', 26)));
    else pad.append(h('button', { class: 'keypad__key', type: 'button', onclick: () => digito(k), text: k }));
  }
  document.addEventListener('keydown', (e) => {
    if ($('#gate').hidden) return;
    if (/^[0-9]$/.test(e.key)) digito(e.key);
    if (e.key === 'Backspace') ((pin = pin.slice(0, -1)), pontos());
  });
  $('#quick-enter').addEventListener('click', liberar);
  pontos();
}
function liberar() {
  gravarSes(K_PIN, '1');
  $('#gate').hidden = true;
  mostrarPerfis();
}

// ---------- 2. Perfil (só na demo) ----------
function mostrarPerfis() {
  $('#app').hidden = true;
  $('#profiles').hidden = false;
  fill(
    $('#profile-list'),
    h('li', {}, h('button', { class: 'profile-btn profile-btn--owner', type: 'button', onclick: () => entrar('dono') }, h('span', { class: 'profile-btn__icon' }, icon('chart', 22)), h('span', {}, 'Entrar como dono', h('small', { text: 'Vê a casa inteira: todos os barbeiros' })))),
    CASA.equipe.map((b) => h('li', {}, h('button', { class: 'profile-btn', type: 'button', onclick: () => entrar(b.id) }, h('img', { src: foto(b.avatar), width: '44', height: '44', alt: '' }), h('span', {}, `Entrar como ${b.nome}`, h('small', { text: 'Vê só a própria agenda' }))))),
  );
  $('#profile-list button')?.focus();
}

async function entrar(perfil) {
  ui.perfil = perfil;
  ui.filtro = 'todos';
  ui.aba = 'agenda';
  ui.busca = '';
  $('#search-input').value = '';
  gravarSes(K_PERFIL, perfil);
  $('#profiles').hidden = true;
  $('#app').hidden = false;
  ui.relogio = await repo.relogio();
  ui.dia = ui.relogio.dia;
  const b = barbeiroPorId(perfil);
  fill($('#who'), b ? h('img', { src: foto(b.avatar), width: '32', height: '32', alt: '' }) : null, h('span', { text: b ? b.nome : 'Dono' }), h('span', { class: 'role-tag', text: b ? 'Barbeiro' : 'Visão da casa' }));
  fill($('#sim-clock'), icon('clock', 16), `Agora ${ui.relogio.hora} (simulado)`);
  const nota = $('#closed-note');
  nota.hidden = !ui.relogio.fechadoHoje;
  nota.textContent = ui.relogio.fechadoHoje ? `Hoje é domingo e a casa não abre. A demo mostra ${dataCurta(ui.relogio.dia)} como "Hoje".` : '';
  montarAbas();
  await renderTudo();
}

// ---------- Abas ----------
function abas() {
  return eDono()
    ? [['agenda', 'Agenda'], ['faltas', 'Faltas'], ['sumidos', 'Sumidos'], ['valores', 'Valores']]
    : [['agenda', 'Minha agenda'], ['sumidos', 'Sumidos'], ['valores', 'Valores']];
}
function montarAbas() {
  fill(
    $('#tabs'),
    abas().map(([id, txt]) =>
      h('button', { class: 'ptabs__btn', type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': `v-${id}`, 'aria-selected': String(ui.aba === id), onclick: () => trocarAba(id) }, txt),
    ),
  );
  for (const v of ['agenda', 'faltas', 'sumidos', 'valores']) $(`#v-${v}`).hidden = v !== ui.aba;
}
async function trocarAba(id) {
  ui.aba = id;
  montarAbas();
  await renderAba();
  window.scrollTo({ top: 0 });
}

// ---------- Cartões do dia ----------
async function renderKpis() {
  const k = await repo.resumoDia({ barbeiroId: meuId() });
  const itens = [
    ['Na agenda hoje', k.naAgenda, 'kcard--sched', k.novosSite ? `${k.novosSite} novo${k.novosSite > 1 ? 's' : ''} pelo site` : ''],
    ['Atendidos', k.atendidos, 'kcard--done'],
    ['Faltas e cancelados', k.faltasCancelados, 'kcard--lost'],
    ['Clientes sumidos', k.sumidos, 'kcard--absent'],
    ['Arrecadado hoje', R$(k.arrecadadoCentavos), 'kcard--done', 'exemplo'],
    ['A receber hoje', R$(k.aReceberCentavos), 'kcard--sched', 'exemplo'],
  ];
  fill($('#kpis'), itens.map(([l, v, c, ex]) => h('li', { class: `kcard ${c}` }, h('span', { class: 'kcard__v', text: String(v) }), h('span', { class: 'kcard__l', text: l }), ex ? h('span', { class: 'kcard__ex', text: ex }) : null)));
}

// ---------- Abas de dia e filtro de barbeiro ----------
async function diasDaAgenda() {
  const hoje = ui.relogio.dia;
  const out = [];
  for (let i = -3; out.length < 17 && i < 40; i++) {
    const d = somarDias(hoje, i);
    if (diaAberto(d)) out.push(d);
  }
  return out;
}

async function renderFiltros() {
  const hoje = ui.relogio.dia;
  const dias = await diasDaAgenda();
  if (!dias.includes(ui.dia)) dias.push(ui.dia), dias.sort();
  const novos = await repo.listarAgendamentos({ barbeiroId: meuId(), status: ['novo_site'], de: dias[0] });
  const porDia = {};
  for (const a of novos) if (eDono() ? ui.filtro === 'todos' || a.barbeiroId === ui.filtro : true) porDia[diaDe(a)] = (porDia[diaDe(a)] || 0) + 1;
  fill(
    $('#day-tabs'),
    dias.map((d) =>
      h(
        'button',
        { class: 'dtab', type: 'button', 'aria-pressed': String(ui.dia === d), 'aria-label': `${diaHumano(d, hoje)}${porDia[d] ? `, ${porDia[d]} novo pelo site` : ''}`, onclick: () => ((ui.dia = d), renderAgenda()) },
        h('strong', { text: rotuloDia(d, hoje) }),
        h('small', { text: dataCurta(d) }),
        porDia[d] ? h('span', { class: 'dtab__dot', 'aria-hidden': 'true', text: String(porDia[d]) }) : null,
      ),
    ),
  );
  const sel = $('#day-tabs [aria-pressed="true"]');
  if (sel) $('#day-tabs').scrollLeft = sel.offsetLeft - $('#day-tabs').offsetLeft - 60;

  const chips = $('#barber-chips');
  chips.hidden = !eDono();
  if (eDono()) {
    const porB = {};
    for (const a of novos) porB[a.barbeiroId] = (porB[a.barbeiroId] || 0) + 1;
    fill(
      chips,
      h('button', { class: 'chipf', type: 'button', 'aria-pressed': String(ui.filtro === 'todos'), onclick: () => ((ui.filtro = 'todos'), renderAgenda()) }, 'Todos'),
      CASA.equipe.map((b) =>
        h(
          'button',
          { class: 'chipf', type: 'button', 'aria-pressed': String(ui.filtro === b.id), 'aria-label': `${b.nome}${porB[b.id] ? `, ${porB[b.id]} novo pelo site` : ''}`, onclick: () => ((ui.filtro = b.id), renderAgenda()) },
          h('img', { src: foto(b.avatar), width: '26', height: '26', alt: '' }),
          b.nome,
          porB[b.id] ? h('span', { class: 'dtab__dot', style: { position: 'static' }, 'aria-hidden': 'true', text: String(porB[b.id]) }) : null,
        ),
      ),
    );
  }
}

// ---------- Agenda em colunas ----------
const PPM = 2; // pixels por minuto (igual a --ppm no CSS)
const ABRE = horaParaMin(CASA.horario.abre);
const FECHA = horaParaMin(CASA.horario.fecha);
const y = (min) => (min - ABRE) * PPM;

// Cartões que se sobrepõem (encaixe, ou cancelado no mesmo horário de um novo) dividem a largura.
function emFaixas(lista) {
  const ord = [...lista].sort((a, b) => intervaloDe(a)[0] - intervaloDe(b)[0] || b.duracaoMin - a.duracaoMin);
  const out = [];
  let grupo = [];
  let fimGrupo = -1;
  const fechar = () => {
    const faixas = [];
    for (const a of grupo) {
      const [ini] = intervaloDe(a);
      let i = faixas.findIndex((fim) => fim <= ini);
      if (i < 0) i = faixas.push(0) - 1;
      faixas[i] = Math.max(intervaloDe(a)[1], ini + 22); // altura mínima do cartão (44px)
      out.push({ a, faixa: i });
    }
    for (const x of out.slice(-grupo.length)) x.total = faixas.length;
    grupo = [];
  };
  for (const a of ord) {
    const [ini, fim] = intervaloDe(a);
    if (grupo.length && ini >= fimGrupo) fechar();
    grupo.push(a);
    fimGrupo = Math.max(fimGrupo, fim, ini + 22);
  }
  if (grupo.length) fechar();
  return out;
}

async function renderAgenda() {
  await renderFiltros();
  const hoje = ui.relogio.dia;
  const agora = ui.relogio.minutos;
  const barbeiros = eDono() ? (ui.filtro === 'todos' ? CASA.equipe : CASA.equipe.filter((b) => b.id === ui.filtro)) : [barbeiroPorId(ui.perfil)];
  const doDia = await repo.listarAgendamentos({ dia: ui.dia, barbeiroId: meuId() });
  const altura = y(FECHA);
  const passado = ui.dia < hoje ? altura : ui.dia === hoje ? Math.max(0, Math.min(altura, y(agora))) : 0;
  const mostraAgora = ui.dia === hoje && agora >= ABRE && agora <= FECHA;

  // Coluna das horas (fixa à esquerda)
  const ticks = [];
  for (let m = ABRE; m <= FECHA; m += 60) ticks.push(h('span', { class: 'cols__tick', style: { top: `${60 + y(m)}px` }, text: minParaHora(m) }));
  const tempos = h('div', { class: 'cols__times', style: { height: `${60 + altura}px` } }, h('div', { class: 'cols__corner' }), ticks);

  const colunas = barbeiros.map((b) => {
    const meus = doDia.filter((a) => a.barbeiroId === b.id);
    const naAgenda = meus.filter((a) => a.status === 'agendado' || a.status === 'novo_site').length;
    const linhas = [];
    for (const m of gradeHorarios()) linhas.push(h('div', { class: `col__line${m % 60 === 0 ? ' col__line--h' : ''}`, style: { top: `${y(m)}px` } }));
    const pausas = (b.pausas || []).map((p) => h('div', { class: 'col__pause', style: { top: `${y(horaParaMin(p.inicio))}px`, height: `${(horaParaMin(p.fim) - horaParaMin(p.inicio)) * PPM}px` }, text: `${p.rotulo} ${p.inicio}–${p.fim}` }));
    const cartoes = emFaixas(meus).map(({ a, faixa, total }) => {
      const [ini, fim] = intervaloDe(a);
      const w = 100 / total;
      const novo = a.status === 'novo_site';
      return h(
        'button',
        {
          class: `ev ev--${a.status}`,
          type: 'button',
          'data-appt': a.id,
          style: { top: `${y(ini)}px`, height: `${Math.max(44, (fim - ini) * PPM - 2)}px`, left: `calc(${faixa * w}% + 3px)`, width: `calc(${w}% - 6px)` },
          'aria-label': `${horaDe(a)} às ${minParaHora(fim)}, ${a.clienteNome}, ${rotuloDe(a)}, ${b.nome}. ${STATUS_TXT[a.status]}. Abrir ficha.`,
          onclick: (e) => {
            e.stopPropagation();
            abrirFicha(a.id);
          },
        },
        h('span', { class: 'ev__top' }, h('span', { class: 'ev__t', text: `${horaDe(a)}–${minParaHora(fim)}` }), a.status !== 'agendado' ? h('span', { class: 'ev__badge', text: novo ? 'Novo' : STATUS_TXT[a.status] }) : null),
        h('span', { class: 'ev__n', text: a.clienteNome }),
        fim - ini >= 30 ? h('span', { class: 'ev__s', text: `${rotuloDe(a)} · ${R$(valorDe(a))}` }) : null,
      );
    });
    const corpo = h(
      'div',
      {
        class: 'col__body',
        style: { height: `${altura}px` },
        title: `Toque num espaço vazio para encaixar com ${b.nome}`,
        onclick: (e) => {
          if (e.target.closest('.ev, .col__pause')) return;
          const r = e.currentTarget.getBoundingClientRect();
          const min = ABRE + Math.floor((e.clientY - r.top) / PPM / CASA.intervaloGradeMin) * CASA.intervaloGradeMin;
          abrirEncaixe({ barbeiroId: b.id, hora: minParaHora(Math.min(Math.max(min, ABRE), FECHA - CASA.intervaloGradeMin)) });
        },
      },
      linhas,
      pausas,
      passado ? h('div', { class: 'col__past', style: { height: `${passado}px` } }) : null,
      cartoes,
    );
    return h(
      'div',
      { class: 'col', role: 'group', 'aria-label': `Agenda de ${b.nome}` },
      h('div', { class: 'col__head' }, h('img', { src: foto(b.avatar), width: '40', height: '40', alt: '' }), h('div', {}, h('strong', { text: b.nome }), h('small', { text: `${naAgenda} na agenda` }))),
      corpo,
      mostraAgora ? h('div', { class: 'now-line', style: { top: `${60 + y(agora)}px` }, 'aria-hidden': 'true' }) : null,
    );
  });

  const box = $('#cols');
  const scrollY = box.scrollTop;
  const scrollX = box.scrollLeft;
  box.classList.toggle('cols--single', barbeiros.length === 1);
  fill(box, tempos, colunas);
  if (mostraAgora) tempos.append(h('div', { class: 'now-line', style: { top: `${60 + y(agora)}px` } }, h('span', { text: `Agora ${ui.relogio.hora} (simulado)` })));
  if (ui.rolouPara !== ui.dia) {
    ui.rolouPara = ui.dia;
    box.scrollTop = ui.dia === hoje ? Math.max(0, y(agora) - 120) : 0;
  } else {
    box.scrollTop = scrollY;
    box.scrollLeft = scrollX;
  }
  if (ui.achado) {
    const el = box.querySelector(`[data-appt="${ui.achado}"]`);
    ui.achado = null;
    if (el) {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      el.classList.add('is-found');
      el.addEventListener('animationend', () => el.classList.remove('is-found'), { once: true });
    }
  }
}

// ---------- Busca de cliente ----------
async function renderBusca() {
  const box = $('#search-results');
  $('#search-clear').hidden = !ui.busca;
  if (!ui.busca.trim()) {
    box.hidden = true;
    return fill(box);
  }
  const achados = await repo.buscarAgendamentos({ texto: ui.busca, barbeiroId: meuId() });
  box.hidden = false;
  if (!achados.length) return fill(box, h('li', { class: 'search__empty', text: 'Nenhum cliente encontrado' }));
  const hoje = ui.relogio.dia;
  fill(
    box,
    achados.map((a) =>
      h(
        'li',
        {},
        h(
          'button',
          { class: 'search__item', type: 'button', onclick: () => irPara(a) },
          h('span', { class: 'search__name', text: a.clienteNome }),
          h('span', { class: 'search__meta', text: `${diaHumano(diaDe(a), hoje)} às ${horaDe(a)} · ${rotuloDe(a)}${eDono() ? ` · ${nomeB(a.barbeiroId)}` : ''}` }),
          h('span', { class: `tag status--${a.status === 'agendado' ? 'marcado' : a.status === 'novo_site' ? 'marcado' : a.status}`, text: STATUS_TXT[a.status] }),
        ),
      ),
    ),
  );
}
async function irPara(a) {
  ui.dia = diaDe(a);
  if (eDono() && ui.filtro !== 'todos') ui.filtro = a.barbeiroId;
  ui.achado = a.id;
  await renderAgenda();
}

// ---------- Ficha do agendamento ----------
async function abrirFicha(id) {
  let a = await repo.obterAgendamento(id);
  if (!a) return;
  // O barbeiro tocou no novo pelo site: sai do amarelo (vira "agendado").
  if (!eDono() && a.status === 'novo_site') {
    await repo.marcarVisto(id);
    a = await repo.obterAgendamento(id);
  }
  const hoje = ui.relogio.dia;
  const [, fim] = intervaloDe(a);
  $('#appt-title').textContent = a.clienteNome;
  $('#appt-sub').textContent = `${nomeB(a.barbeiroId)} · ${diaHumano(diaDe(a), hoje)} · ${horaDe(a)}–${minParaHora(fim)}`;
  const historico = (await repo.listarAgendamentos({ barbeiroId: meuId() })).filter((x) => x.clienteId === a.clienteId && x.status === 'atendido');
  const linhas = [
    ['Situação', STATUS_TXT[a.status]],
    [a.servicoIds.length > 1 ? 'Serviços' : 'Serviço', `${rotuloDe(a)} (${a.duracaoMin} min)`],
    ['Valor (exemplo)', Number.isInteger(a.precoFinalCentavos) ? `${R$(a.precoFinalCentavos)} (tabela ${R$(a.precoCentavos)})` : R$(a.precoCentavos)],
    ['WhatsApp', a.telefone ? `${formatarTelefone(a.telefone)} (fictício)` : 'Não informado'],
    ['Origem', a.origem === 'site' ? 'Marcado pelo site' : 'Encaixe no painel'],
    ['Histórico', historico.length ? `${historico.length} atendimento${historico.length > 1 ? 's' : ''}${eDono() ? ' na casa' : ' com você'}` : 'Primeira vez'],
  ];
  const aberto = a.status === 'agendado' || a.status === 'novo_site';
  let troca = null;
  if (eDono() && aberto) {
    const livres = await repo.barbeirosLivresPara(a.id);
    const sel = h('select', { class: 'input', id: 'swap-barber' }, livres.length ? livres.map((bid) => h('option', { value: bid, text: nomeB(bid) })) : h('option', { value: '', text: 'Nenhum barbeiro livre nesse horário' }));
    troca = h(
      'div',
      { class: 'swap' },
      h('label', { for: 'swap-barber', text: 'Mudar o barbeiro (só aparece quem está livre nesse horário)' }),
      sel,
      h('button', { class: 'btn', type: 'button', disabled: !livres.length, onclick: async (e) => {
        e.currentTarget.disabled = true;
        const r = await repo.trocarBarbeiro(a.id, sel.value);
        if (!r.ok) {
          toast(r.mensagem, 'error');
          return abrirFicha(a.id);
        }
        $('#appt-dialog').close();
        toast(`${primeiroNome(a.clienteNome)} passou para ${nomeB(sel.value)}.`);
      } }, icon('swap', 18), 'Mudar barbeiro'),
    );
  }
  fill(
    $('#appt-body'),
    h('div', { class: 'appt__tags' }, h('span', { class: `tag ${a.status === 'novo_site' ? 'tag--new' : `status--${a.status === 'agendado' ? 'marcado' : a.status}`}`, text: STATUS_TXT[a.status] })),
    h('dl', { class: 'detail' }, linhas.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
    a.observacoes ? h('div', { class: 'detail-notes' }, h('p', { class: 'detail-notes__label', text: 'Observações do cliente' }), h('p', { class: 'detail-notes__text', text: a.observacoes })) : null,
    eDono() && a.status === 'novo_site' ? h('p', { class: 'card__note', text: `Continua amarelo até ${nomeB(a.barbeiroId)} abrir a ficha no perfil dele.` }) : null,
    troca,
    !aberto && a.status !== 'atendido' ? h('p', { class: 'card__note', text: 'Esse horário foi liberado e pode receber outro cliente. Não entra nos totais.' }) : null,
  );
  const fechar = h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => $('#appt-dialog').close() }, 'Fechar');
  const recado = `Olá, ${primeiroNome(a.clienteNome)}! Aqui é da ${CASA.nome}. Lembrete do seu horário: ${rotuloDe(a)} com ${nomeB(a.barbeiroId)}, ${diaHumano(diaDe(a), hoje).toLowerCase()} às ${horaDe(a)}. Até lá!`;
  fill(
    $('#appt-foot'),
    aberto
      ? [
          h('button', { class: 'btn btn--dark btn--block', type: 'button', onclick: (e) => mudarStatus(a, 'atendido', e.currentTarget) }, icon('check', 18), 'Concluir atendimento'),
          h('a', { class: 'btn btn--block', href: linkWhatsapp('', recado), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 18), 'Lembrete no WhatsApp'),
          h('button', { class: 'btn', type: 'button', onclick: (e) => mudarStatus(a, 'faltou', e.currentTarget) }, 'Marcar falta'),
          h('button', { class: 'btn btn--danger', type: 'button', onclick: (e) => mudarStatus(a, 'cancelado', e.currentTarget) }, 'Cancelar'),
          fechar,
        ]
      : [fechar],
  );
  if (aberto) $('#appt-body').append(h('p', { class: 'card__note', text: 'O lembrete abre o WhatsApp com a mensagem pronta (na demo, sem destinatário). Nada é enviado automaticamente.' }));
  if (!$('#appt-dialog').open) $('#appt-dialog').showModal();
}

async function mudarStatus(a, status, btn) {
  if (status === 'cancelado' && !window.confirm(`Cancelar o horário de ${a.clienteNome} às ${horaDe(a)}? O horário volta a ficar livre.`)) return;
  btn.disabled = true;
  const r = await repo.atualizarStatus(a.id, status);
  if (!r.ok) {
    btn.disabled = false;
    return toast(r.mensagem, 'error');
  }
  $('#appt-dialog').close();
  toast({ atendido: `${primeiroNome(a.clienteNome)}: atendimento concluído.`, faltou: `${primeiroNome(a.clienteNome)} marcado como falta. Horário liberado.`, cancelado: `Horário das ${horaDe(a)} cancelado e liberado.` }[status]);
}

// ---------- Encaixe ----------
const enc = { slugs: new Set(['corte']), precoMexido: false };
function abrirEncaixe({ barbeiroId = null, hora = null } = {}) {
  const hoje = ui.relogio.dia;
  const bid = eDono() ? barbeiroId || (ui.filtro !== 'todos' ? ui.filtro : CASA.equipe[0].id) : ui.perfil;
  if (!hora) {
    const prox = gradeHorarios().find((m) => ui.dia !== hoje || m >= ui.relogio.minutos);
    hora = minParaHora(prox ?? ABRE);
  }
  enc.slugs = new Set(['corte']);
  enc.precoMexido = false;
  $('#fit-barber-field').hidden = !eDono();
  fill($('#fit-barber'), CASA.equipe.map((b) => h('option', { value: b.id, text: b.nome, selected: b.id === bid })));
  fill($('#fit-time'), gradeHorarios().map((m) => h('option', { value: minParaHora(m), text: minParaHora(m), selected: minParaHora(m) === hora })));
  fill(
    $('#fit-services'),
    CASA.servicos.map((s) =>
      h('label', { class: 'fitsvc__card' }, h('input', { type: 'checkbox', value: s.slug, checked: enc.slugs.has(s.slug), onchange: (e) => {
        if (e.target.checked) enc.slugs.add(s.slug);
        else if (enc.slugs.size === 1) {
          e.target.checked = true;
          $('#fit-error').textContent = 'Escolha pelo menos 1 serviço.';
          return;
        } else enc.slugs.delete(s.slug);
        $('#fit-error').textContent = '';
        atualizarEncaixe();
      } }), h('span', { class: 'fitsvc__name', text: s.nome }), h('span', { class: 'fitsvc__meta', text: `${s.duracaoMin} min` })),
    ),
  );
  repo.listarClientes({ barbeiroId: meuId() }).then((cs) => fill($('#fit-clients'), cs.map((c) => h('option', { value: c.nome }))));
  $('#fit-name').value = '';
  $('#fit-phone').value = '';
  $('#fit-done').checked = false;
  $('#fit-done').disabled = ui.dia !== hoje;
  $('#fit-error').textContent = '';
  atualizarEncaixe();
  $('#fit-dialog').showModal();
}

const slugsEnc = () => normalizarServicos([...enc.slugs]) || ['corte'];
async function atualizarEncaixe() {
  const slugs = slugsEnc();
  const r = resumoPedido(slugs);
  const bid = $('#fit-barber').value;
  const hora = $('#fit-time').value;
  $('#fit-sub').textContent = `${nomeB(bid)} · ${diaHumano(ui.dia, ui.relogio.dia)}`;
  $('#fit-count').textContent = `${slugs.length} de ${CASA.maxServicosPorPedido}`;
  for (const c of document.querySelectorAll('.fitsvc__card')) c.classList.toggle('is-on', c.querySelector('input').checked);
  if (!enc.precoMexido) $('#fit-price').value = (r.precoCentavos / 100).toFixed(2).replace('.', ',');
  const preco = precoParaCentavos($('#fit-price').value);
  $('#fit-price').setAttribute('aria-invalid', String(preco === null));
  $('#fit-price-help').textContent = preco === null ? 'Valor inválido. Use só números (ex.: 55 ou 55,90).' : `Tabela: ${R$(r.precoCentavos)}.${preco < r.precoCentavos ? ` Desconto de ${R$(r.precoCentavos - preco)}.` : preco > r.precoCentavos ? ` ${R$(preco - r.precoCentavos)} acima da tabela.` : ' Pode mudar se der desconto.'} Valor de exemplo.`;
  fill(
    $('#fit-sum'),
    h('span', { class: 'fitsum__item' }, h('small', { text: 'Pedido' }), h('strong', { text: r.rotulo })),
    h('span', { class: 'fitsum__item' }, h('small', { text: 'Duração' }), h('strong', { text: `${r.duracaoMin} min` })),
    h('span', { class: 'fitsum__item' }, h('small', { text: 'Horário' }), h('strong', { text: `${hora} às ${minParaHora(horaParaMin(hora) + r.duracaoMin)}` })),
    h('span', { class: 'fitsum__item fitsum__item--price' }, h('small', { text: 'Valor' }), h('strong', { text: R$(preco ?? r.precoCentavos) })),
  );
  const av = await repo.avisoEncaixe({ barbeiroId: bid, dia: ui.dia, hora, servicos: slugs });
  $('#fit-note').hidden = !av.avisos.length;
  $('#fit-note').textContent = av.avisos.join(' ');
  const telOk = !$('#fit-phone').value.trim() || Boolean(normalizarTelefone($('#fit-phone').value));
  $('#fit-phone').setAttribute('aria-invalid', String(!telOk));
  $('#fit-phone-help').textContent = telOk ? 'Pode deixar em branco se o cliente está sem o celular.' : 'WhatsApp inválido: use DDD + número, ou deixe em branco.';
  $('#fit-submit').disabled = preco === null || !telOk || $('#fit-name').value.trim().length < 2;
  $('#fit-submit').textContent = $('#fit-done').checked ? 'Salvar como atendido' : av.conflitos.length ? 'Salvar mesmo assim' : 'Salvar encaixe';
}

async function salvarEncaixe(e) {
  e.preventDefault();
  await atualizarEncaixe();
  if ($('#fit-submit').disabled) {
    if ($('#fit-name').value.trim().length < 2) $('#fit-error').textContent = 'Informe o nome do cliente.';
    return;
  }
  $('#fit-submit').disabled = true;
  const r = await repo.criarAgendamento({
    origem: 'painel',
    servicos: slugsEnc(),
    barbeiroId: $('#fit-barber').value,
    dia: ui.dia,
    hora: $('#fit-time').value,
    clienteNome: $('#fit-name').value,
    telefone: $('#fit-phone').value,
    precoFinalCentavos: precoParaCentavos($('#fit-price').value),
    jaAtendido: $('#fit-done').checked,
    permitirSobreposicao: true, // o aviso já foi mostrado; o dono/barbeiro decide
  });
  if (!r.ok) {
    $('#fit-submit').disabled = false;
    $('#fit-error').textContent = r.mensagem;
    return;
  }
  $('#fit-dialog').close();
  const a = r.agendamento;
  toast(`${a.status === 'atendido' ? 'Atendimento registrado' : 'Encaixe salvo'}: ${a.clienteNome}, ${horaDe(a)} com ${nomeB(a.barbeiroId)}.${r.aviso ? ' Atenção: sobrepõe outro horário.' : ''}`);
}

// ---------- Faltas (dono) ----------
const faltasUi = { dias: 30, mostrar: 20 };
async function renderFaltas() {
  const f = await repo.listarFaltas({ dias: faltasUi.dias, barbeiroId: ui.filtro === 'todos' ? null : ui.filtro });
  const hoje = ui.relogio.dia;
  fill(
    $('#v-faltas'),
    h('div', { class: 'phead' }, h('h2', { class: 'panel-title', text: 'Faltas e cancelamentos' }), h('span', { class: 'tag tag--sim', text: 'Valores de exemplo da demo' })),
    h(
      'div',
      { class: 'chips', role: 'group', 'aria-label': 'Período' },
      [7, 15, 30].map((d) => h('button', { class: 'chipf', type: 'button', 'aria-pressed': String(faltasUi.dias === d), onclick: () => ((faltasUi.dias = d), (faltasUi.mostrar = 20), renderFaltas()) }, `Últimos ${d} dias`)),
    ),
    filtroBarbeiro(renderFaltas),
    h('div', { class: 'psum' }, h('span', {}, h('strong', { text: String(f.faltas) }), ' faltas'), h('span', {}, h('strong', { text: String(f.cancelados) }), ' cancelados'), h('span', {}, 'Valor perdido: ', h('strong', { text: R$(f.perdidoCentavos) }))),
    f.itens.length
      ? h(
          'ul',
          { class: 'plist' },
          f.itens.slice(0, faltasUi.mostrar).map((a) =>
            h(
              'li',
              { class: 'prow prow--lost' },
              h('div', {}, h('p', { class: 'prow__name', text: a.clienteNome }), h('p', { class: 'prow__meta', text: `${STATUS_TXT[a.status]} · ${diaHumano(diaDe(a), hoje)} às ${horaDe(a)} · ${a.rotulo} · ${nomeB(a.barbeiroId)}` })),
              h('span', { class: 'prow__val' }, h('s', { text: R$(a.valorPerdidoCentavos) })),
            ),
          ),
        )
      : h('p', { class: 'pnote', text: 'Nenhuma falta ou cancelamento nesse período.' }),
    f.itens.length > faltasUi.mostrar ? h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => ((faltasUi.mostrar += 20), renderFaltas()) }, `Ver mais (${f.itens.length - faltasUi.mostrar})`) : null,
    h('p', { class: 'pnote', text: 'Cancelados e faltas não entram nos totais de arrecadado e a receber.' }),
  );
}

function filtroBarbeiro(rerender) {
  return h(
    'div',
    { class: 'chips', role: 'group', 'aria-label': 'Barbeiro' },
    h('button', { class: 'chipf', type: 'button', 'aria-pressed': String(ui.filtro === 'todos'), onclick: () => ((ui.filtro = 'todos'), rerender()) }, 'Todos'),
    CASA.equipe.map((b) => h('button', { class: 'chipf', type: 'button', 'aria-pressed': String(ui.filtro === b.id), onclick: () => ((ui.filtro = b.id), rerender()) }, h('img', { src: foto(b.avatar), width: '26', height: '26', alt: '' }), b.nome)),
  );
}

// ---------- Sumidos ----------
async function renderSumidos() {
  const lista = await repo.listarClientesSumidos({ barbeiroId: meuId() });
  fill(
    $('#v-sumidos'),
    h('div', { class: 'phead' }, h('h2', { class: 'panel-title', text: 'Clientes sumidos' }), h('span', { class: 'tag tag--sim', text: 'Clientes de exemplo' })),
    h('p', { class: 'card__lead', text: `Mais de ${CASA.diasParaSumido} dias sem voltar e sem horário marcado${eDono() ? '' : ' (último atendimento com você)'}.` }),
    lista.length
      ? h(
          'ul',
          { class: 'plist' },
          lista.map((c) => {
            const quem = nomeB(c.ultimoBarbeiroId);
            const msg = `Fala, ${primeiroNome(c.nome)}! Aqui é ${eDono() ? 'da' : `o ${quem}, da`} ${CASA.nome}. Faz ${c.diasSemVir} dias do seu último ${c.ultimoServico.toLowerCase()}. Bora deixar o visual em dia? Marca pelo site: ${location.origin}${base}`;
            return h(
              'li',
              { class: 'prow' },
              h('div', {}, h('p', { class: 'prow__name', text: c.nome }), h('p', { class: 'prow__meta', text: `${c.diasSemVir} dias sem vir · último: ${c.ultimoServico} com ${quem} em ${dataCurta(c.ultimaVisita)}` })),
              h('a', { class: 'btn btn--sm btn--dark', href: linkWhatsapp('', msg), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 18), 'Chamar no WhatsApp'),
            );
          }),
        )
      : h('p', { class: 'pnote', text: 'Ninguém sumido agora.' }),
    h('p', { class: 'card__note', text: 'O botão abre o WhatsApp com a mensagem pronta; você escolhe o contato e envia. Nada é enviado automaticamente. Na demo, abre sem destinatário.' }),
  );
}

// ---------- Valores ----------
const valUi = { grupo: 'todos', barbeiro: 'todos', mostrar: 20 };
async function renderValores() {
  const v = await repo.resumoValores({ barbeiroId: meuId() });
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(`${v.hoje}T12:00:00`));
  const cartoes = h(
    'ul',
    { class: 'vcards' },
    [
      ['Atendimentos no mês', String(v.atendimentos), 'vcard--neutral'],
      ['Arrecadado no mês', R$(v.arrecadadoCentavos), 'vcard--green'],
      ['A receber', R$(v.aReceberCentavos), 'vcard--gray'],
    ].map(([l, x, c]) => h('li', { class: `vcard ${c}` }, h('span', { class: 'vcard__value', text: x }), h('span', { class: 'vcard__label', text: l }))),
  );
  const bloco = (t, ...k) => h('section', { class: 'vblock' }, h('h3', { class: 'vblock__title', text: t }), ...k);

  // Gráfico por dia: verde recebido, cinza a receber.
  const max = Math.max(1, ...v.porDia.map((d) => d.recebidoCentavos + d.aReceberCentavos));
  const dica = h('div', { class: 'vchart__tip', role: 'status', 'aria-live': 'polite' });
  const desc = (d) => `${diaHumano(d.dia, v.hoje)} · recebido ${R$(d.recebidoCentavos)} (${d.atendidos}) · a receber ${R$(d.aReceberCentavos)} (${d.agendados})`;
  const barras = v.porDia.map((d) => {
    const hoje = d.dia === v.hoje;
    const pct = (x) => `${(x / max) * 100}%`;
    const bar = h(
      'button',
      { class: `vchart__bar${hoje ? ' is-today' : ''}`, type: 'button', 'aria-label': desc(d), onmouseenter: () => mostrar(d), onfocus: () => mostrar(d), onclick: () => mostrar(d), onmouseleave: () => dica.classList.remove('is-on'), onblur: () => dica.classList.remove('is-on') },
      d.aReceberCentavos ? h('span', { class: 'vchart__fill vchart__fill--sched', style: { height: pct(d.aReceberCentavos) } }) : null,
      d.recebidoCentavos ? h('span', { class: 'vchart__fill', style: { height: pct(d.recebidoCentavos) } }) : null,
      !d.recebidoCentavos && !d.aReceberCentavos ? h('span', { class: 'vchart__fill vchart__fill--zero' }) : null,
    );
    return h('div', { class: 'vchart__col' }, bar, h('span', { class: `vchart__x${hoje ? ' is-today' : ''}`, text: d.dia.slice(8) }));
  });
  const mostrar = (d) => {
    dica.textContent = desc(d);
    dica.classList.add('is-on');
    dica.style.left = '50%';
  };
  const grafico = h(
    'div',
    { class: 'vchart-wrap' },
    h('div', { class: `vchart${v.porDia.length > 14 ? ' vchart--dense' : ''}` }, h('div', { class: 'vchart__y', 'aria-hidden': 'true' }, h('span', { text: R$(max) }), h('span', { text: R$(max / 2) }), h('span', { text: R$(0) })), h('div', { class: 'vchart__plot' }, h('div', { class: 'vchart__bars' }, barras), dica)),
    h('ul', { class: 'vkey vkey--small' }, h('li', {}, h('span', { class: 'vkey__sw vkey__sw--done' }), 'Recebido'), h('li', {}, h('span', { class: 'vkey__sw vkey__sw--scheduled' }), 'A receber')),
  );

  const maxB = Math.max(1, ...v.porBarbeiro.map((b) => b.recebidoCentavos + b.aReceberCentavos));
  const porBarbeiro = eDono()
    ? bloco(
        'Por barbeiro',
        h(
          'ul',
          { class: 'vbarb' },
          v.porBarbeiro.map((b) =>
            h(
              'li',
              { 'aria-label': `${b.nome}: ${b.atendidos} atendidos, ${R$(b.recebidoCentavos)} recebido, ${R$(b.aReceberCentavos)} a receber, ${b.faltas} faltas e ${b.cancelados} cancelados` },
              h('img', { src: foto(barbeiroPorId(b.barbeiroId).avatar), width: '40', height: '40', alt: '' }),
              h('strong', { text: b.nome }),
              h('strong', { text: R$(b.recebidoCentavos + b.aReceberCentavos) }),
              h('span', { class: 'vbarb__track', 'aria-hidden': 'true' }, h('span', { style: { width: `${(b.recebidoCentavos / maxB) * 100}%` } }), h('span', { style: { width: `${(b.aReceberCentavos / maxB) * 100}%` } })),
              h('span', { class: 'vbarb__meta', text: `${b.atendidos} atendidos · ${R$(b.recebidoCentavos)} recebido · ${R$(b.aReceberCentavos)} a receber · ${b.faltas} faltas, ${b.cancelados} cancelados (${R$(b.perdidoCentavos)} fora dos totais)` }),
            ),
          ),
        ),
      )
    : null;

  const maxP = Math.max(1, ...v.porPedido.map((p) => p.totalCentavos));
  const porPedido = bloco(
    'Por pedido',
    v.porPedido.length
      ? h(
          'ul',
          { class: 'vcombo' },
          v.porPedido.map((p) =>
            h(
              'li',
              { class: 'vcombo__row' },
              h('div', { class: 'vcombo__top' }, h('strong', { class: 'vcombo__name', text: p.rotulo }), h('strong', { class: 'vcombo__total', text: R$(p.totalCentavos) })),
              h('div', { class: 'vcombo__track', 'aria-hidden': 'true' }, p.recebidoCentavos ? h('span', { class: 'vcombo__fill vcombo__fill--done', style: { width: `${(p.recebidoCentavos / maxP) * 100}%` } }) : null, p.aReceberCentavos ? h('span', { class: 'vcombo__fill vcombo__fill--sched', style: { width: `${(p.aReceberCentavos / maxP) * 100}%` } }) : null),
              h('p', { class: 'vcombo__meta' }, h('span', { class: 'vcombo__done', text: `${p.atendidos} atendidos` }), h('span', { class: 'vcombo__sched', text: `${p.agendados} agendados` })),
            ),
          ),
        )
      : h('p', { class: 'vblock__empty', text: 'Nenhum pedido neste mês ainda.' }),
  );

  // Histórico com filtros (situação e, para o dono, barbeiro).
  const GRUPOS = [['todos', 'Todos'], ['recebido', 'Atendidos'], ['aReceber', 'Agendados'], ['perdido', 'Cancelados e faltas']];
  const itens = v.historico.filter((a) => (valUi.grupo === 'todos' || a.grupo === valUi.grupo) && (valUi.barbeiro === 'todos' || a.barbeiroId === valUi.barbeiro));
  const filtros = h(
    'div',
    { class: 'vfilters' },
    h('div', { class: 'vchips', role: 'group', 'aria-label': 'Situação' }, GRUPOS.map(([g, t]) => h('button', { class: `vchip vchip--${{ todos: 'all', recebido: 'done', aReceber: 'scheduled', perdido: 'lost' }[g]}`, type: 'button', 'aria-pressed': String(valUi.grupo === g), onclick: () => ((valUi.grupo = g), (valUi.mostrar = 20), renderValores()) }, h('span', { class: 'vchip__name', text: `${t} (${v.historico.filter((a) => g === 'todos' || a.grupo === g).length})` })))),
    eDono()
      ? h('label', { class: 'visually-hidden', for: 'val-barber', text: 'Barbeiro' })
      : null,
    eDono()
      ? h('select', { class: 'input', id: 'val-barber', onchange: (e) => ((valUi.barbeiro = e.target.value), (valUi.mostrar = 20), renderValores()) }, h('option', { value: 'todos', text: 'Todos os barbeiros' }), CASA.equipe.map((b) => h('option', { value: b.id, text: b.nome, selected: valUi.barbeiro === b.id })))
      : null,
  );
  const TXT = { recebido: 'Atendido', aReceber: 'Agendado', perdido: '' };
  const GCLS = { recebido: 'done', aReceber: 'scheduled', perdido: 'lost' };
  const lista = itens.length
    ? h(
        'ul',
        { class: 'vhist' },
        itens.slice(0, valUi.mostrar).map((a) =>
          h(
            'li',
            { class: `vhist__row vhist__row--${GCLS[a.grupo]}` },
            h('span', { class: 'vhist__who' }, h('strong', { text: a.clienteNome }), a.status === 'novo_site' ? h('span', { class: 'tag tag--new', text: 'Novo' }) : null),
            h('span', { class: 'vhist__when', text: `${diaHumano(diaDe(a), v.hoje)} · ${horaDe(a)}${eDono() ? ` · ${nomeB(a.barbeiroId)}` : ''}` }),
            h('span', { class: 'vhist__what', text: a.rotulo }),
            h('span', { class: 'vhist__value' }, a.grupo === 'perdido' ? h('s', { text: R$(a.valorCentavos) }) : R$(a.valorCentavos)),
            h('span', { class: `vhist__status vhist__status--${GCLS[a.grupo]}`, text: a.grupo === 'perdido' ? STATUS_TXT[a.status] : TXT[a.grupo] }),
          ),
        ),
      )
    : h('p', { class: 'vblock__empty', text: 'Nada nesse filtro.' });
  const resto = itens.length - Math.min(itens.length, valUi.mostrar);

  fill(
    $('#v-valores'),
    h('div', { class: 'phead' }, h('h2', { class: 'panel-title', text: `Valores de ${mes}${eDono() ? '' : ` · ${nomeB(ui.perfil)}`}` }), h('span', { class: 'tag tag--sim', text: 'Valores de exemplo da demo' })),
    cartoes,
    h('div', { class: 'vgrid' }, bloco('Por dia: recebido x a receber', grafico), porPedido),
    porBarbeiro,
    bloco('Histórico do mês', filtros, h('div', { class: 'vhist-scroll' }, lista), resto ? h('button', { class: 'btn btn--ghost btn--block vhist__more', type: 'button', onclick: () => ((valUi.mostrar += 20), renderValores()) }, `Ver mais (${resto})`) : null, h('p', { class: 'vblock__note', text: 'Cancelados e faltas aparecem riscados e não entram nos totais.' })),
  );
}

// ---------- Desenho ----------
async function renderAba() {
  if (ui.aba === 'agenda') {
    await seguro('#kpis', renderKpis);
    await seguro('#cols', renderAgenda);
    await seguro('#search-results', renderBusca);
  } else if (ui.aba === 'faltas') await seguro('#v-faltas', renderFaltas);
  else if (ui.aba === 'sumidos') await seguro('#v-sumidos', renderSumidos);
  else await seguro('#v-valores', renderValores);
}
async function renderTudo() {
  await renderAba();
}

// Novos pelo site (de outra aba) viram aviso; a agenda se redesenha.
let conhecidos = new Set();
async function lembrarIds() {
  conhecidos = new Set((await repo.listarAgendamentos({ status: ['novo_site'] })).map((a) => a.id));
}
repo.assinar(async (tipo) => {
  if (!ui.perfil || $('#app').hidden) return;
  if (tipo === 'externo') {
    const novos = (await repo.listarAgendamentos({ status: ['novo_site'], barbeiroId: meuId() })).filter((a) => !conhecidos.has(a.id));
    for (const a of novos) toast(`Novo pelo site (simulação): ${a.clienteNome}, ${diaHumano(diaDe(a), ui.relogio.dia).toLowerCase()} às ${horaDe(a)} com ${nomeB(a.barbeiroId)}.`, 'new', 7000);
  }
  if (tipo === 'reinicio') {
    ui.relogio = await repo.relogio();
    ui.dia = ui.relogio.dia;
  }
  await lembrarIds();
  if (!document.querySelector('dialog[open]') || tipo !== 'externo') await renderTudo();
});

// ---------- Início ----------
montarTeclado();
$('#switch-profile').addEventListener('click', () => {
  gravarSes(K_PERFIL, null);
  ui.perfil = null;
  mostrarPerfis();
});
$('#logout').addEventListener('click', () => {
  gravarSes(K_PIN, null);
  gravarSes(K_PERFIL, null);
  location.reload();
});
$('#fit-open').addEventListener('click', () => abrirEncaixe());
$('#fit-form').addEventListener('submit', salvarEncaixe);
$('#fit-cancel').addEventListener('click', () => $('#fit-dialog').close());
for (const id of ['#fit-name', '#fit-phone']) $(id).addEventListener('input', atualizarEncaixe);
for (const id of ['#fit-barber', '#fit-time', '#fit-done']) $(id).addEventListener('change', atualizarEncaixe);
$('#fit-price').addEventListener('input', () => ((enc.precoMexido = true), atualizarEncaixe()));
$('#search-form').addEventListener('submit', (e) => e.preventDefault());
$('#search-input').addEventListener('input', (e) => ((ui.busca = e.target.value), renderBusca()));
$('#search-clear').addEventListener('click', () => {
  ui.busca = '';
  $('#search-input').value = '';
  renderBusca();
  $('#search-input').focus();
});
for (const d of ['#appt-dialog', '#fit-dialog']) $(d).addEventListener('close', () => ui.perfil && renderTudo());

await lembrarIds();
if (lerSes(K_PIN) === '1') {
  $('#gate').hidden = true;
  const p = lerSes(K_PERFIL);
  if (p && (p === 'dono' || barbeiroPorId(p))) await entrar(p);
  else mostrarPerfis();
}
if (!repo.persistente) toast('Este navegador não deixou salvar dados: a demo funciona, mas reinicia ao recarregar.', 'error', 6000);
prontoParaUso();
