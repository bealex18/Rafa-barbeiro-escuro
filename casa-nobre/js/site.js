// Site do cliente (/): serviços, equipe, galeria, avaliações, mapa e agendamento em 4 etapas
// (serviço, barbeiro, dia e horário, dados). Todos os dados vêm do repositório (js/repo.js).

import { CASA, barbeiroPorId } from './casa.config.js';
import { abrirRepositorio } from './repo.js';
import { normalizarServicos, resumoPedido, ultimoDiaJanela } from './regras.js';
import { aplicarIdentidade, barraDemo, fill, h, icon, prontoParaUso, seguro, siteBase, toast } from './ui.js';
import { mountGbaFooter } from './gba.js';
import { setupCarousel } from './carousel.js';
import {
  MESES, SEMANA, contarCaracteres, dataCurta, dataDeDia, diaHumano, formatarTelefone, gradeMes, horaParaMin, limparObservacoes, linkWhatsapp,
  linksMapa, mesDe, minParaHora, normalizarTelefone, primeiroNome, rotuloDia, rotuloMes, somarMeses,
} from './util.js';

const base = siteBase();
const repo = abrirRepositorio();
const $ = (s) => document.querySelector(s);
const foto = (p) => `${base}${p}`;
const nomeBarbeiro = (id) => barbeiroPorId(id)?.nome ?? '';

aplicarIdentidade(base);
barraDemo({ atual: 'site', base, aoReiniciar: async () => {
  await repo.reiniciarDemo();
  toast('Demo reiniciada.');
} });

// ---------- Seções a partir da configuração ----------
function renderServicos() {
  fill(
    $('#service-list'),
    CASA.servicos.map((s) =>
      h(
        'li',
        { class: 'service-row', onclick: (e) => !e.target.closest('button') && abrirAgendamento({ servicos: [s.slug] }) },
        h('div', { class: 'service-row__info' }, h('h3', { class: 'service-row__name' }, s.nome, h('span', { class: 'service-row__dur', text: `${s.duracaoMin} min` })), h('p', { class: 'service-row__desc', text: s.descricao })),
        h('button', { class: 'btn btn--sm service-row__btn', type: 'button', 'aria-label': `Agendar ${s.nome}`, onclick: () => abrirAgendamento({ servicos: [s.slug] }) }, 'Agendar'),
      ),
    ),
  );
  fill(
    $('#combo-list'),
    CASA.combos.map((c) => {
      const r = resumoPedido(c.servicos);
      return h('li', {}, h('button', { class: 'casa-combo', type: 'button', onclick: () => abrirAgendamento({ servicos: c.servicos }), 'aria-label': `Agendar ${r.rotulo}, ${r.duracaoMin} minutos` }, h('strong', { text: r.rotulo }), h('span', { text: `${r.duracaoMin} min` })));
    }),
  );
}

function renderEquipe() {
  fill(
    $('#team-list'),
    CASA.equipe.map((b) =>
      h(
        'li',
        { class: 'team__card' },
        h('div', { class: 'team__photo' }, h('img', { src: foto(b.foto), width: '720', height: '900', loading: 'lazy', decoding: 'async', alt: b.fotoAlt })),
        h('div', { class: 'team__info' }, h('h3', { class: 'team__name display', text: b.nome }), h('p', { class: 'team__tag', text: b.tag })),
        h('button', { class: 'btn btn--primary btn--block team__btn', type: 'button', onclick: () => abrirAgendamento({ barbeiroId: b.id }) }, `Agendar com ${b.nome}`),
      ),
    ),
  );
}

function renderGaleria() {
  fill(
    $('#gallery'),
    CASA.galeria.map((g) => h('li', {}, h('img', { src: foto(g.src), width: String(g.width), height: String(g.height), loading: 'lazy', decoding: 'async', draggable: 'false', alt: g.alt }), g.rotulo ? h('span', { text: g.rotulo }) : null)),
  );
  setupCarousel($('#gallery-carousel'));
}

function renderRodapeEMapa() {
  const wa = $('#footer-wa');
  wa.href = linkWhatsapp(CASA.whatsapp, `Olá, ${CASA.nome}! Quero marcar um horário.`);
  fill(wa, icon('whatsapp', 20), CASA.whatsapp ? CASA.whatsappExibicao : `${CASA.whatsappExibicao} (fictício)`);
  const L = linksMapa({ endereco: CASA.endereco, lat: CASA.lat, lng: CASA.lng });
  const frame = $('#map-frame');
  frame.src = L.embed;
  frame.title = `Mapa: ${CASA.endereco}`;
  const ir = (href, texto, extra = {}) => h('li', {}, h('a', { class: 'btn btn--block route__btn', href, target: '_blank', rel: 'noopener noreferrer', ...extra }, h('span', { text: texto }), icon('arrow', 18)));
  fill($('#route-list'), ir(L.google, 'Google Maps'), ir(L.waze, 'Waze'), ir(L.apple, 'Mapas do iPhone'), ir(L.uber, 'Uber'), ir(L.noventaENove, '99', { onclick: () => copiarEndereco(), 'aria-label': '99: copia o endereço e abre a 99' }));
}

async function copiarEndereco() {
  try {
    await navigator.clipboard.writeText(CASA.endereco);
    toast('Endereço copiado, cole no destino');
  } catch {
    toast(`Copie o endereço: ${CASA.endereco}`, 'error', 6000);
  }
}

// ---------- Próximo horário livre de cada barbeiro ----------
async function renderProximos() {
  const dias = await repo.diasDisponiveis();
  const { dia: hoje } = await repo.relogio();
  const chips = [];
  for (const b of CASA.equipe) {
    let achou = null;
    for (const dia of dias.slice(0, 10)) {
      const [s] = await repo.horariosLivres({ barbeiroId: b.id, dia, duracao: 30 });
      if (s) {
        achou = { dia, hora: s.hora };
        break;
      }
    }
    if (!achou) continue;
    chips.push(
      h(
        'button',
        { class: 'slot-chip casa-slot', type: 'button', 'aria-label': `${b.nome}: ${diaHumano(achou.dia, hoje)}, às ${achou.hora}. Agendar corte.`, onclick: () => abrirAgendamento({ servicos: ['corte'], barbeiroId: b.id, dia: achou.dia, hora: achou.hora }) },
        h('img', { class: 'casa-slot__avatar', src: foto(b.avatar), width: '40', height: '40', alt: '' }),
        h('span', { class: 'casa-slot__txt' }, h('span', { class: 'slot-chip__who', text: b.nome }), h('span', { class: 'slot-chip__time', text: achou.hora }), h('span', { class: 'slot-chip__day', text: rotuloDia(achou.dia, hoje) })),
      ),
    );
  }
  fill($('#hero-slots'), chips.length ? chips : h('p', { class: 'slot-chips__empty', text: 'Agenda cheia nos próximos dias.' }));
}

// ---------- Agendamento (4 etapas) ----------
const dialog = $('#booking');
const body = $('#booking-body');
const foot = $('#booking-foot');
let st = null;

function abrirAgendamento(p = {}) {
  st = {
    etapa: 1,
    servicos: normalizarServicos(p.servicos) || ['corte'],
    barbeiroId: p.barbeiroId || null, // id ou 'qualquer'
    dia: p.dia || null,
    hora: p.hora || null,
    mes: p.dia ? mesDe(p.dia) : null,
    nome: '',
    telefone: '',
    observacoes: '',
    erros: {},
    ocupado: false,
    resultado: null,
    livresPorDia: new Map(),
  };
  if (!dialog.open) dialog.showModal();
  render();
}

dialog.querySelector('[data-close]').append(icon('close', 22));
dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
dialog.querySelector('form').addEventListener('submit', (e) => {
  e.preventDefault();
  acaoPrincipal();
});

async function irPara(etapa) {
  st.etapa = etapa;
  await render();
  body.scrollTop = 0;
  body.querySelector('h3')?.focus({ preventScroll: true });
}

async function acaoPrincipal() {
  if (!st || st.ocupado) return;
  if (st.etapa === 1 && st.servicos.length) await irPara(2);
  else if (st.etapa === 2 && st.barbeiroId) await irPara(3);
  else if (st.etapa === 3 && st.hora) await irPara(4);
  else if (st.etapa === 4) await confirmar();
  else if (st.etapa === 'feito') dialog.close();
}

async function render() {
  const n = st.etapa === 'feito' ? 5 : st.etapa;
  for (const dot of dialog.querySelectorAll('[data-step-dot]')) {
    const i = Number(dot.dataset.stepDot);
    dot.classList.toggle('is-active', i === n);
    dot.classList.toggle('is-done', i < n);
    if (i === n) dot.setAttribute('aria-current', 'step');
    else dot.removeAttribute('aria-current');
  }
  if (st.etapa === 1) etapaServico();
  else if (st.etapa === 2) etapaBarbeiro();
  else if (st.etapa === 3) await etapaHorario();
  else if (st.etapa === 4) etapaDados();
  else etapaFeito();
}

const voltar = (to) => h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => irPara(to) }, icon('back', 18), 'Voltar');
const continuar = (txt = 'Continuar', off = false) => h('button', { class: 'btn btn--primary booking__next', type: 'submit', disabled: off }, txt, icon('arrow', 18));
const pedido = () => resumoPedido(st.servicos);

// 1) Serviço: até 3, com a duração total.
function etapaServico() {
  const max = CASA.maxServicosPorPedido;
  const contador = h('p', { class: 'svc-pick__count', 'aria-live': 'polite' });
  const grupo = h(
    'fieldset',
    { class: 'choice-group svc-pick' },
    h('legend', { text: 'Serviços (pode marcar mais de um)' }),
    CASA.servicos.map((s) =>
      h(
        'label',
        { class: 'choice choice--toggle', for: `svc-${s.slug}` },
        h('input', {
          type: 'checkbox',
          id: `svc-${s.slug}`,
          value: s.slug,
          checked: st.servicos.includes(s.slug),
          onchange: (e) => {
            const on = new Set(st.servicos);
            if (e.target.checked) on.add(s.slug);
            else on.delete(s.slug);
            st.servicos = normalizarServicos([...on]) || [];
            st.hora = null;
            atualizar();
          },
        }),
        h('span', { class: 'choice__box' }, h('span', { class: 'choice__check', 'aria-hidden': 'true' }), h('span', { class: 'choice__name', text: s.nome }), h('span', { class: 'choice__meta', text: `${s.duracaoMin} min` })),
      ),
    ),
    contador,
  );
  const atualizar = () => {
    const r = pedido();
    fill(contador, h('span', { text: `${st.servicos.length} de ${max} selecionados` }), st.servicos.length ? h('strong', { text: `Total: ${r.duracaoMin} min` }) : h('span', { class: 'svc-pick__need', text: 'Escolha pelo menos 1 serviço' }));
    for (const box of grupo.querySelectorAll('input')) box.disabled = !box.checked && st.servicos.length >= max;
    const next = foot.querySelector('.booking__next');
    if (next) next.disabled = !st.servicos.length;
  };
  fill(body, h('h3', { class: 'booking__h', tabindex: '-1', text: 'Escolha o serviço' }), grupo);
  fill(foot, h('span'), continuar());
  atualizar();
}

// 2) Barbeiro: cards com foto, mais "Sem preferência".
function etapaBarbeiro() {
  const opcao = (id, conteudo) =>
    h(
      'label',
      { class: 'choice casa-pick', for: `bb-${id}` },
      h('input', { type: 'radio', name: 'barbeiro', id: `bb-${id}`, value: id, checked: st.barbeiroId === id, onchange: () => {
        if (st.barbeiroId !== id) st.hora = null;
        st.barbeiroId = id;
        foot.querySelector('.booking__next').disabled = false;
      } }),
      h('span', { class: 'choice__box casa-pick__box' }, conteudo),
    );
  const r = pedido();
  fill(
    body,
    h('h3', { class: 'booking__h', tabindex: '-1', text: 'Escolha o barbeiro' }),
    h('div', { class: 'pick-summary' }, h('p', {}, h('strong', { text: r.rotulo }), ` · ${r.duracaoMin} min`), h('button', { class: 'linklike', type: 'button', onclick: () => irPara(1) }, 'Trocar serviço')),
    h(
      'fieldset',
      { class: 'choice-group casa-picks' },
      h('legend', { class: 'visually-hidden', text: 'Barbeiro' }),
      opcao('qualquer', [h('span', { class: 'casa-pick__any', 'aria-hidden': 'true', text: '?' }), h('span', { class: 'choice__name', text: 'Sem preferência' }), h('span', { class: 'choice__meta', text: 'o primeiro livre' })]),
      CASA.equipe.map((b) => opcao(b.id, [h('img', { class: 'casa-pick__img', src: foto(b.avatar), width: '72', height: '72', alt: '' }), h('span', { class: 'choice__name', text: b.nome }), h('span', { class: 'choice__meta', text: b.tag })])),
    ),
    h('p', { class: 'note' }, h('span', { class: 'tag tag--sim', text: 'Fotos ilustrativas' })),
  );
  fill(foot, voltar(1), continuar('Continuar', !st.barbeiroId));
}

// 3) Dia e horário: só os livres do barbeiro escolhido (ou a união, em "Sem preferência").
async function livresDe(dia) {
  const chave = `${dia}|${st.barbeiroId}|${pedido().duracaoMin}`;
  if (!st.livresPorDia.has(chave)) st.livresPorDia.set(chave, await repo.horariosLivres({ barbeiroId: st.barbeiroId, dia, duracao: pedido().duracaoMin }));
  return st.livresPorDia.get(chave);
}

async function etapaHorario() {
  st.livresPorDia.clear();
  const { dia: hoje, hora: agoraTxt, simulado } = await repo.relogio();
  const dias = await repo.diasDisponiveis();
  const contagem = new Map();
  for (const d of dias) contagem.set(d, (await livresDe(d)).length);
  if (!st.dia || !contagem.get(st.dia)) {
    st.dia = dias.find((d) => contagem.get(d)) || null;
    st.hora = null;
  }
  const slots = st.dia ? await livresDe(st.dia) : [];
  if (!slots.some((s) => s.hora === st.hora)) st.hora = null;
  const escolhido = slots.find((s) => s.hora === st.hora);
  const r = pedido();
  const quem = st.barbeiroId === 'qualquer' ? 'Sem preferência' : nomeBarbeiro(st.barbeiroId);

  const grade = slots.length
    ? h(
        'div',
        { class: 'time-grid', role: 'group', 'aria-label': `Horários livres, ${diaHumano(st.dia, hoje)}` },
        slots.map((s) =>
          h('button', { class: 'time', type: 'button', 'aria-pressed': String(st.hora === s.hora), onclick: () => ((st.hora = s.hora), render()) }, h('span', { class: 'time__t', text: s.hora }), st.barbeiroId === 'qualquer' ? h('span', { class: 'time__who', text: `${s.livres.length} ${s.livres.length === 1 ? 'livre' : 'livres'}` }) : null),
        ),
      )
    : h('p', { class: 'recog__hint', text: 'Sem horário livre nos próximos 30 dias para essa escolha. Tente outro barbeiro ou "Sem preferência".' });

  fill(
    body,
    h('h3', { class: 'booking__h', tabindex: '-1', text: 'Escolha o dia e o horário' }),
    h('div', { class: 'pick-summary' }, h('p', {}, h('strong', { text: r.rotulo }), ` · ${r.duracaoMin} min · ${quem}`), h('button', { class: 'linklike', type: 'button', onclick: () => irPara(2) }, 'Trocar barbeiro')),
    h('p', { class: 'mini-label', text: 'Dia' }),
    calendario(hoje, dias, contagem),
    h('p', { class: 'mini-label' }, st.dia ? `Horário · ${diaHumano(st.dia, hoje)} ` : 'Horário ', simulado ? h('span', { class: 'tag tag--sim', text: 'agenda simulada' }) : null),
    st.dia === hoje && simulado ? h('p', { class: 'note', text: `Hoje a demo considera que agora são ${agoraTxt} (horário simulado).` }) : null,
    st.dia ? grade : null,
    escolhido
      ? h('p', { class: 'selected-line' }, 'Selecionado: ', h('strong', { text: `${diaHumano(st.dia, hoje)} às ${st.hora}` }), st.barbeiroId === 'qualquer' ? ` · o sistema escolhe um barbeiro livre ao confirmar` : ` com ${quem}`)
      : null,
  );
  fill(foot, voltar(2), continuar('Continuar', !st.hora));
}

const CAB_SEMANA = [['D', 'Domingo'], ['S', 'Segunda'], ['T', 'Terça'], ['Q', 'Quarta'], ['Q', 'Quinta'], ['S', 'Sexta'], ['S', 'Sábado']];
function calendario(hoje, dias, contagem) {
  const ultimo = ultimoDiaJanela(hoje);
  const meses = [];
  for (let m = mesDe(hoje); m <= mesDe(ultimo); m = somarMeses(m, 1)) meses.push(m);
  if (!st.mes || !meses.includes(st.mes)) st.mes = mesDe(st.dia || hoje);
  const i = meses.indexOf(st.mes);
  const abertos = new Set(dias);
  const mudar = (n) => {
    st.mes = meses[i + n];
    render();
  };
  const celulas = [];
  for (const semana of gradeMes(st.mes)) {
    for (const d of semana) {
      if (!d) {
        celulas.push(h('span', { class: 'cal__blank', 'aria-hidden': 'true' }));
        continue;
      }
      const naJanela = d >= hoje && d <= ultimo;
      const n = abertos.has(d) ? contagem.get(d) || 0 : 0;
      const estado = !naJanela ? (d < hoje ? 'já passou' : 'ainda não abriu') : !abertos.has(d) ? 'fechado' : n ? `${n} ${n === 1 ? 'horário livre' : 'horários livres'}` : 'lotado';
      celulas.push(
        h(
          'button',
          {
            class: `cal__day${d === hoje ? ' is-today' : ''}${naJanela && abertos.has(d) && !n ? ' is-full' : ''}`,
            type: 'button',
            disabled: !n,
            'aria-pressed': String(st.dia === d),
            'aria-label': `${SEMANA[dataDeDia(d).getDay()]}, ${Number(d.slice(8))} de ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}${d === hoje ? ', hoje' : ''}: ${estado}`,
            onclick: () => {
              st.dia = d;
              st.hora = null;
              render().then(() => body.querySelector('.time-grid')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
            },
          },
          h('span', { text: String(Number(d.slice(8))) }),
        ),
      );
    }
  }
  return h(
    'div',
    { class: 'cal', role: 'group', 'aria-label': `Dia, ${rotuloMes(st.mes)}` },
    h(
      'div',
      { class: 'cal__nav' },
      h('button', { class: 'cal__arrow', type: 'button', disabled: i <= 0, 'aria-label': 'Mês anterior', onclick: () => mudar(-1) }, icon('back', 20)),
      h('p', { class: 'cal__title', 'aria-live': 'polite', text: rotuloMes(st.mes) }),
      h('button', { class: 'cal__arrow', type: 'button', disabled: i >= meses.length - 1, 'aria-label': 'Próximo mês', onclick: () => mudar(1) }, icon('arrow', 20)),
    ),
    h('div', { class: 'cal__week', 'aria-hidden': 'true' }, CAB_SEMANA.map(([s, t]) => h('span', { title: t, text: s }))),
    h('div', { class: 'cal__grid' }, celulas),
    h('p', { class: 'cal__legend', text: `Dá para marcar até ${dataCurta(ultimo)}. Dias apagados: fechado, lotado ou fora do prazo.` }),
  );
}

// 4) Dados: nome e WhatsApp obrigatórios; observações opcionais.
function etapaDados() {
  const r = pedido();
  const erro = (k) => (st.erros[k] ? h('p', { class: 'field-error', id: `err-${k}`, text: st.erros[k] }) : null);
  const MAX = CASA.observacoesMax;
  const cont = h('small', { class: 'notes__count', id: 'bk-notes-count', 'aria-live': 'polite', text: `${contarCaracteres(st.observacoes)}/${MAX}` });
  const obs = h('textarea', { class: 'input notes__input', id: 'bk-notes', rows: '3', maxlength: String(MAX), placeholder: 'Digite aqui...', 'aria-describedby': 'bk-notes-count', oninput: (e) => {
    st.observacoes = e.target.value;
    cont.textContent = `${contarCaracteres(st.observacoes)}/${MAX}`;
  } });
  obs.value = st.observacoes;
  const quem = st.barbeiroId === 'qualquer' ? 'Sem preferência (o sistema escolhe um barbeiro livre)' : nomeBarbeiro(st.barbeiroId);
  fill(
    body,
    h('h3', { class: 'booking__h', tabindex: '-1', text: 'Seus dados' }),
    h('div', { class: 'field' }, h('label', { for: 'bk-name' }, 'Nome ', h('span', { class: 'req', 'aria-hidden': 'true', text: '*' })), h('input', { class: 'input', id: 'bk-name', type: 'text', autocomplete: 'name', maxlength: '40', required: true, value: st.nome, 'aria-invalid': st.erros.nome ? 'true' : null, 'aria-describedby': st.erros.nome ? 'err-nome' : null, oninput: (e) => (st.nome = e.target.value) }), erro('nome')),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'bk-phone' }, 'WhatsApp ', h('span', { class: 'req', 'aria-hidden': 'true', text: '*' })),
      h('input', { class: 'input', id: 'bk-phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel', required: true, placeholder: '(21) 99999-0000', value: st.telefone, 'aria-invalid': st.erros.telefone ? 'true' : null, 'aria-describedby': `${st.erros.telefone ? 'err-telefone ' : ''}bk-phone-help`, oninput: (e) => (st.telefone = e.target.value) }),
      erro('telefone'),
      h('small', { id: 'bk-phone-help', text: 'Com DDD. Na demo, os dados ficam só neste aparelho e nenhuma mensagem é enviada.' }),
    ),
    h('div', { class: 'field notes' }, h('div', { class: 'notes__head' }, h('label', { for: 'bk-notes', text: 'Observações (opcional)' }), cont), obs),
    h(
      'dl',
      { class: 'summary' },
      h('dt', { text: st.servicos.length > 1 ? 'Serviços' : 'Serviço' }), h('dd', { text: r.rotulo }),
      h('dt', { text: 'Barbeiro' }), h('dd', { text: quem }),
      h('dt', { text: 'Dia e horário' }), h('dd', { text: `${dataCurta(st.dia)} às ${st.hora}` }),
      h('dt', { text: 'Duração' }), h('dd', { text: `${r.duracaoMin} min (até ${minParaHora(horaParaMin(st.hora) + r.duracaoMin)})` }),
    ),
    h('p', { class: 'note' }, 'Ao confirmar, você concorda com os ', h('a', { href: `${base}termos/`, target: '_blank', rel: 'noopener noreferrer', text: 'Termos de serviço' }), '.'),
  );
  fill(foot, voltar(3), continuar('Confirmar agendamento'));
}

async function confirmar() {
  const erros = {};
  if (String(st.nome).trim().length < 2) erros.nome = 'Informe seu nome.';
  if (!normalizarTelefone(st.telefone)) erros.telefone = 'Informe um WhatsApp válido com DDD, por exemplo (21) 99999-0000.';
  st.erros = erros;
  if (Object.keys(erros).length) {
    etapaDados();
    body.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }
  st.ocupado = true;
  const btn = foot.querySelector('.booking__next');
  btn.disabled = true;
  fill(btn, h('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Confirmando…');
  const r = await repo.criarAgendamento({ origem: 'site', servicos: st.servicos, barbeiroId: st.barbeiroId, dia: st.dia, hora: st.hora, clienteNome: st.nome, telefone: st.telefone, observacoes: st.observacoes });
  st.ocupado = false;
  if (!r.ok) {
    toast(r.mensagem, 'error', 5000);
    if (['ocupado', 'passou', 'pausa', 'fora-da-janela'].includes(r.motivo)) {
      st.hora = null;
      await irPara(3);
    } else etapaDados();
    return;
  }
  st.resultado = r.agendamento;
  await irPara('feito');
}

function etapaFeito() {
  const a = st.resultado;
  const b = barbeiroPorId(a.barbeiroId);
  const dia = a.inicio.slice(0, 10);
  const hora = a.inicio.slice(11, 16);
  const r = resumoPedido(st.servicos);
  const texto = `Olá! Acabei de marcar pelo site da ${CASA.nome}: ${r.rotulo} com ${b.nome}, ${SEMANA[dataDeDia(dia).getDay()].toLowerCase()} ${dataCurta(dia)} às ${hora}. Nome: ${a.clienteNome}. WhatsApp: ${formatarTelefone(a.telefone)}.${a.observacoes ? `\nObservações: ${limparObservacoes(a.observacoes)}` : ''}`;
  const numero = b.whatsapp || CASA.whatsapp;
  fill(
    body,
    h(
      'div',
      { class: 'done' },
      h('span', { class: 'done__icon' }, icon('check', 36)),
      h('h3', { class: 'booking__h done__title', tabindex: '-1', text: 'Horário marcado!' }),
      h('div', { class: 'casa-done' }, h('img', { class: 'casa-done__img', src: foto(b.avatar), width: '64', height: '64', alt: '' }), h('div', {}, h('p', { class: 'casa-done__who', text: b.nome }), h('p', { class: 'casa-done__when', text: `${SEMANA[dataDeDia(dia).getDay()]}, ${dataCurta(dia)} às ${hora}` }))),
      h('p', { class: 'done__line', text: `${r.rotulo} · ${r.duracaoMin} min` }),
      st.barbeiroId === 'qualquer' ? h('p', { class: 'note', text: `Você escolheu "Sem preferência": ${b.nome} estava livre nesse horário.` }) : null,
      h('p', { class: 'note', text: `Pronto, ${primeiroNome(a.clienteNome)}. Te esperamos no horário.` }),
      h(
        'div',
        { class: 'notify' },
        h('a', { class: 'btn btn--primary btn--block notify__btn', id: 'notify-barber', href: linkWhatsapp(numero, texto), target: '_blank', rel: 'noopener noreferrer' }, icon('whatsapp', 20), 'Avisar no WhatsApp'),
        h('p', { class: 'note notify__sim' }, h('span', { class: 'tag tag--sim', text: 'Simulação' }), ' Abre o WhatsApp com a mensagem pronta; você toca em enviar. Nada é enviado automaticamente. Na demo, abre sem destinatário.'),
      ),
    ),
  );
  fill(foot, h('span'), h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Fechar'));
}

// ---------- Início ----------
for (const b of document.querySelectorAll('[data-book]')) b.addEventListener('click', () => abrirAgendamento({}));
seguro('#service-list', renderServicos);
seguro('#team-list', renderEquipe);
seguro('#gallery', renderGaleria);
seguro('#route-list', renderRodapeEMapa);
seguro('#hero-slots', renderProximos);
mountGbaFooter({ base });
repo.assinar(() => {
  seguro('#hero-slots', renderProximos);
  if (dialog.open && st?.etapa === 3 && !st.ocupado) render();
});
if (!repo.persistente) toast('Este navegador não deixou salvar dados: a demo funciona, mas reinicia ao recarregar.', 'error', 6000);
prontoParaUso();
