// Funções puras (sem DOM, sem storage): horas, datas, telefone, texto e links.
// Rodam no navegador e no Node (testes).

export const pad2 = (n) => String(n).padStart(2, '0');

// ---------- Horas ----------
export function horaParaMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm));
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}
export const minParaHora = (min) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;

// ---------- Dias ("AAAA-MM-DD", sempre locais) ----------
export const diaDeData = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export function dataDeDia(dia) {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0); // meio-dia: sem surpresa de horário de verão
}
export function somarDias(dia, n) {
  const d = dataDeDia(dia);
  d.setDate(d.getDate() + n);
  return diaDeData(d);
}
export const diaDaSemana = (dia) => dataDeDia(dia).getDay();
export const diasEntre = (de, ate) => Math.round((dataDeDia(ate) - dataDeDia(de)) / 86400000);

export const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export const dataCurta = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
export function rotuloDia(dia, hoje) {
  const n = diasEntre(hoje, dia);
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  if (n === -1) return 'Ontem';
  return SEMANA[diaDaSemana(dia)];
}
export const diaHumano = (dia, hoje) => `${rotuloDia(dia, hoje)}, ${dataCurta(dia)}`;

// ---------- ISO 8601 (com o fuso da casa) ----------
export const isoDe = (dia, hora, offset = '-03:00') => `${dia}T${hora}:00${offset}`;
export const diaDoIso = (iso) => String(iso).slice(0, 10);
export const horaDoIso = (iso) => String(iso).slice(11, 16);

// ---------- Calendário por mês ----------
export const mesDe = (dia) => String(dia).slice(0, 7);
export function somarMeses(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${pad2((i % 12) + 1)}`;
}
export function rotuloMes(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MESES[m - 1]} de ${y}`;
}
// Semanas do mês (domingo a sábado): cada célula é um dia ou null.
export function gradeMes(ym) {
  const semanas = [];
  let semana = new Array(diaDaSemana(`${ym}-01`)).fill(null);
  for (let d = `${ym}-01`; mesDe(d) === ym; d = somarDias(d, 1)) {
    semana.push(d);
    if (semana.length === 7) {
      semanas.push(semana);
      semana = [];
    }
  }
  if (semana.length) semanas.push([...semana, ...new Array(7 - semana.length).fill(null)]);
  return semanas;
}

// ---------- Telefone (forma canônica: DDD + 9 dígitos, sem 55) ----------
export function normalizarTelefone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d[0] === '0' || d[1] === '0') return '';
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2);
  if (d.length !== 11 || d[2] !== '9') return '';
  return d;
}
export function formatarTelefone(v) {
  const d = normalizarTelefone(v);
  return d ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : String(v ?? '');
}

// ---------- Texto livre ----------
export function limparTexto(v, max, padrao = '') {
  if (typeof v !== 'string') return padrao;
  let s = v.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  const c = Array.from(s);
  if (c.length > max) s = c.slice(0, max).join('').trim();
  return s || padrao;
}
export function limparObservacoes(v, max = 300) {
  if (typeof v !== 'string') return '';
  let s = v.normalize('NFC').replace(/\r\n?/g, '\n');
  s = s.replace(/[\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, ' ');
  s = s.split('\n').map((l) => l.replace(/[^\S\n]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const c = Array.from(s);
  return c.length > max ? c.slice(0, max).join('').trim() : s;
}
export const contarCaracteres = (v) => Array.from(String(v ?? '')).length;
export const primeiroNome = (n) => String(n ?? '').trim().split(' ')[0];

// Busca sem maiúsculas nem acentos ("joao" acha "João").
export const dobrar = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// ---------- WhatsApp (sempre manual: só abre o app com a mensagem pronta) ----------
// Número com DDI (casa/barbeiro) ou canônico (cliente). Vazio = abre sem destinatário.
export function linkWhatsapp(numero, texto) {
  let d = String(numero ?? '').replace(/\D/g, '');
  if (d.length === 11 && normalizarTelefone(d)) d = `55${d}`;
  const q = `text=${encodeURIComponent(String(texto ?? ''))}`;
  return d ? `https://wa.me/${d}?${q}` : `https://wa.me/?${q}`;
}

// ---------- IDs ----------
// UUID v4 (crypto quando existe; senão Math.random, suficiente para a demo).
export function novoId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

// ---------- Mapa e rotas (tudo com encodeURIComponent) ----------
export function linksMapa({ endereco, lat, lng }) {
  const A = encodeURIComponent(endereco);
  const LAT = encodeURIComponent(lat);
  const LNG = encodeURIComponent(lng);
  return {
    embed: `https://www.google.com/maps?q=${LAT},${LNG}&z=16&output=embed`,
    google: `https://www.google.com/maps/search/?api=1&query=${A}`,
    waze: `https://waze.com/ul?ll=${LAT},${LNG}&navigate=yes`,
    apple: `https://maps.apple.com/?daddr=${LAT},${LNG}`,
    uber: `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${LAT}&dropoff[longitude]=${LNG}&dropoff[formatted_address]=${A}`,
    noventaENove: 'https://99app.com/',
  };
}
