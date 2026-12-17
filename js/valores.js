// Janela "Valores" do painel: números do mês, arrecadado por dia (recebido e agendado),
// "Por pedido" (combinações pedidas) e histórico completo com filtros.
// Só desenha; os cálculos ficam em insights.js (puros, testados).
// Cores: verde = atendido (já recebido), cinza = agendado (a receber), vermelho = cancelou ou faltou.
// Gráficos em HTML/CSS, sem biblioteca, com tabela oculta para leitor de tela.

import { formatBRL } from './config.js?v=12';
import { HISTORY_FILTERS, filterHistory } from './insights.js?v=12';
import { h } from './ui.js?v=12';
import { parseDateKey, relativeDayLabel, shortDate } from './utils.js?v=12';

export function monthTitle(todayKey) {
  const m = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(parseDateKey(todayKey));
  return `Valores de ${m}`;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function block(title, ...content) {
  return h('section', { class: 'vblock' }, h('h3', { class: 'vblock__title', text: title }), ...content);
}

function empty(text) {
  return h('p', { class: 'vblock__empty', text });
}

// Legenda das cores (a mesma do painel e do site).
const LEGEND = [
  ['done', 'Atendido, já recebido'],
  ['scheduled', 'Agendado, a receber'],
  ['lost', 'Cancelou ou faltou'],
];
function legend(extraNew = false) {
  return h(
    'ul',
    { class: 'vkey', 'aria-label': 'Legenda das cores' },
    ...LEGEND.map(([g, text]) => h('li', {}, h('span', { class: `vkey__sw vkey__sw--${g}`, 'aria-hidden': 'true' }), text)),
    extraNew ? h('li', {}, h('span', { class: 'vkey__sw vkey__sw--new', 'aria-hidden': 'true' }), 'Novo pelo site') : null,
  );
}

function bigCards(v) {
  const items = [
    ['Atendimentos no mês', String(v.doneMonth), 'vcard--neutral'],
    ['Arrecadado no mês', formatBRL(v.earnedMonth), 'vcard--green'],
    ['A receber', formatBRL(v.toReceive), 'vcard--gray'],
  ];
  return h('ul', { class: 'vcards' }, ...items.map(([label, value, cls]) => h('li', { class: `vcard ${cls}` }, h('span', { class: 'vcard__value', text: value }), h('span', { class: 'vcard__label', text: label }))));
}

// Barras empilhadas "Arrecadado por dia": verde = recebido; cinza em cima = agendado (a receber).
// Cada barra é um botão: mouse, foco ou toque mostram os valores.
function dayChart(days, todayKey) {
  const sum = (d) => d.total + d.scheduled;
  if (!days.some((d) => sum(d) > 0)) return empty('Nenhum atendimento nem horário marcado neste mês ainda.');
  const max = Math.max(...days.map(sum));
  const tip = h('div', { class: 'vchart__tip', role: 'status', 'aria-live': 'polite' });
  const describe = (d) => {
    const parts = [`${relativeDayLabel(d.dateKey, todayKey)}, ${shortDate(d.dateKey)}`];
    if (d.count) parts.push(`recebido ${formatBRL(d.total)} (${plural(d.count, 'atendimento', 'atendimentos')})`);
    if (d.scheduledCount) parts.push(`a receber ${formatBRL(d.scheduled)} (${plural(d.scheduledCount, 'agendado', 'agendados')})`);
    if (!d.count && !d.scheduledCount) parts.push('sem valores');
    return parts.join(' · ');
  };
  const show = (d, bar) => {
    tip.textContent = describe(d);
    tip.classList.add('is-on');
    const box = bar.closest('.vchart__plot').getBoundingClientRect();
    const r = bar.getBoundingClientRect();
    const half = tip.offsetWidth / 2;
    const center = r.left - box.left + r.width / 2;
    // A dica nunca passa das bordas do gráfico.
    tip.style.left = `${Math.min(Math.max(center, half), Math.max(half, box.width - half))}px`;
  };
  const hide = () => tip.classList.remove('is-on');
  const bars = days.map((d) => {
    const isToday = d.dateKey === todayKey;
    const pct = (x) => (max ? (x / max) * 100 : 0);
    const bar = h(
      'button',
      {
        class: `vchart__bar${isToday ? ' is-today' : ''}`,
        type: 'button',
        'aria-label': describe(d),
        onmouseenter: (e) => show(d, e.currentTarget),
        onfocus: (e) => show(d, e.currentTarget),
        onclick: (e) => show(d, e.currentTarget),
        onmouseleave: hide,
        onblur: hide,
      },
      d.scheduled ? h('span', { class: 'vchart__fill vchart__fill--sched', style: `height:${pct(d.scheduled)}%` }) : null,
      d.total ? h('span', { class: 'vchart__fill', style: `height:${pct(d.total)}%` }) : null,
      !sum(d) ? h('span', { class: 'vchart__fill vchart__fill--zero' }) : null,
    );
    return h('div', { class: 'vchart__col' }, bar, h('span', { class: `vchart__x${isToday ? ' is-today' : ''}`, text: d.dateKey.slice(8), title: isToday ? 'Hoje' : null }));
  });
  const axis = h('div', { class: 'vchart__y', 'aria-hidden': 'true' }, h('span', { text: formatBRL(max) }), h('span', { text: formatBRL(max / 2) }), h('span', { text: formatBRL(0) }));
  const table = h(
    'table',
    { class: 'visually-hidden' },
    h('caption', { text: 'Arrecadado por dia neste mês: recebido e a receber' }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Dia' }), h('th', { scope: 'col', text: 'Recebido' }), h('th', { scope: 'col', text: 'A receber' }))),
    h('tbody', {}, ...days.map((d) => h('tr', {}, h('th', { scope: 'row', text: shortDate(d.dateKey) }), h('td', { text: formatBRL(d.total) }), h('td', { text: formatBRL(d.scheduled) })))),
  );
  return h(
    'div',
    { class: 'vchart-wrap' },
    h(
      'div',
      { class: `vchart${days.length > 14 ? ' vchart--dense' : ''}` },
      axis,
      h('div', { class: 'vchart__plot' }, h('div', { class: 'vchart__bars' }, ...bars), tip),
      table,
    ),
    h('ul', { class: 'vkey vkey--small', 'aria-hidden': 'true' }, h('li', {}, h('span', { class: 'vkey__sw vkey__sw--done' }), 'Recebido'), h('li', {}, h('span', { class: 'vkey__sw vkey__sw--scheduled' }), 'A receber')),
  );
}

// "Por pedido": uma linha por combinação pedida (sem as que ninguém pediu), em barras
// horizontais: verde = já recebido, cinza = a receber. Ordem: maior faturamento.
function comboChart(byCombo) {
  if (!byCombo.rows.length) return empty('Nenhum pedido neste mês ainda.');
  const max = Math.max(...byCombo.rows.map((r) => r.total));
  return h(
    'ul',
    { class: 'vcombo' },
    ...byCombo.rows.map((r) => {
      const label = `${r.label}: ${plural(r.done, 'atendido', 'atendidos')}, ${plural(r.scheduled, 'agendado', 'agendados')}, ${formatBRL(r.unit)} cada, total ${formatBRL(r.total)} (${String(r.pct).replace('.', ',')}%)`;
      return h(
        'li',
        { class: 'vcombo__row', 'aria-label': label },
        h('div', { class: 'vcombo__top', 'aria-hidden': 'true' }, h('strong', { class: 'vcombo__name', text: r.label }), h('strong', { class: 'vcombo__total', text: formatBRL(r.total) })),
        h(
          'div',
          { class: 'vcombo__track', 'aria-hidden': 'true' },
          r.received ? h('span', { class: 'vcombo__fill vcombo__fill--done', style: `width:${(r.received / max) * 100}%` }) : null,
          r.toReceive ? h('span', { class: 'vcombo__fill vcombo__fill--sched', style: `width:${(r.toReceive / max) * 100}%` }) : null,
        ),
        h(
          'p',
          { class: 'vcombo__meta', 'aria-hidden': 'true' },
          h('span', { class: 'vcombo__done', text: plural(r.done, 'atendido', 'atendidos') }),
          h('span', { class: 'vcombo__sched', text: plural(r.scheduled, 'agendado', 'agendados') }),
          h('span', { text: `${formatBRL(r.unit)} cada` }),
          h('span', { text: `${String(r.pct).replace('.', ',')}%` }),
        ),
      );
    }),
  );
}

// ---------- Histórico ----------
const FILTER_TEXT = { all: 'Todos', done: 'Atendidos', scheduled: 'Agendados', lost: 'Cancelados e faltas' };
const GROUP_TEXT = { done: 'Atendido', scheduled: 'Agendado', lost: '' };
const STATUS_TEXT = { cancelado: 'Cancelou', faltou: 'Faltou' };
const PAGE = 20;
// Filtro e quantidade mostrada sobrevivem às atualizações em tempo real.
const historyUi = { filter: 'all', shown: PAGE };

function historyBlock(hist, todayKey, rerender) {
  const chips = h(
    'div',
    { class: 'vchips', role: 'group', 'aria-label': 'Filtrar histórico' },
    ...HISTORY_FILTERS.map((f) =>
      h(
        'button',
        {
          class: `vchip vchip--${f}`,
          type: 'button',
          'aria-pressed': String(historyUi.filter === f),
          onclick: () => {
            historyUi.filter = f;
            historyUi.shown = PAGE;
            rerender();
          },
        },
        h('span', { class: 'vchip__name', text: `${FILTER_TEXT[f]} (${hist.counts[f]})` }),
        h('span', { class: `vchip__total${f === 'lost' ? ' is-struck' : ''}`, text: formatBRL(hist.totals[f]) }),
      ),
    ),
  );
  const items = filterHistory(hist.items, historyUi.filter);
  const visible = items.slice(0, historyUi.shown);
  const list = items.length
    ? h(
        'ul',
        { class: 'vhist', 'aria-label': `Histórico: ${FILTER_TEXT[historyUi.filter]}` },
        ...visible.map((a) => {
          const status = a.group === 'lost' ? STATUS_TEXT[a.status] : GROUP_TEXT[a.group];
          return h(
            'li',
            { class: `vhist__row vhist__row--${a.group}` },
            h('span', { class: 'vhist__who' }, h('strong', { text: a.clientName }), a.isNew && a.status === 'marcado' ? h('span', { class: 'tag tag--new', text: 'Novo' }) : null, a.source === 'painel' ? h('span', { class: 'tag tag--walkin', text: 'Encaixe' }) : null),
            h('span', { class: 'vhist__when', text: `${relativeDayLabel(a.dateKey, todayKey)}, ${shortDate(a.dateKey)} · ${a.time}` }),
            h('span', { class: 'vhist__what', text: a.label }),
            h('span', { class: 'vhist__value' }, a.group === 'lost' ? h('s', { text: formatBRL(a.value) }) : formatBRL(a.value)),
            h('span', { class: `vhist__status vhist__status--${a.group}`, text: status }),
          );
        }),
      )
    : empty('Nada nesse filtro.');
  const rest = items.length - visible.length;
  const more = rest
    ? h(
        'button',
        {
          class: 'btn btn--ghost btn--block vhist__more',
          type: 'button',
          onclick: () => {
            historyUi.shown += PAGE;
            rerender();
          },
        },
        `Ver mais (${rest})`,
      )
    : null;
  return block('Histórico', legend(true), chips, h('div', { class: 'vhist-scroll', tabindex: '0', 'aria-label': 'Lista do histórico (role para ver mais)' }, list), more, h('p', { class: 'vblock__note', text: 'Do mais recente para o mais antigo. Cancelados e faltas aparecem riscados e não entram nos totais.' }));
}

export function renderValues(body, titleEl, v) {
  titleEl.textContent = monthTitle(v.todayKey);
  const scroll = body.querySelector('.vhist-scroll')?.scrollTop || 0;
  const draw = () => {
    body.replaceChildren(
      bigCards(v),
      h('div', { class: 'vgrid' }, block('Arrecadado por dia', dayChart(v.byDay, v.todayKey)), block('Por pedido', comboChart(v.byCombo))),
      historyBlock(v.history, v.todayKey, draw),
    );
  };
  draw();
  const hs = body.querySelector('.vhist-scroll');
  if (hs) hs.scrollTop = scroll;
}
