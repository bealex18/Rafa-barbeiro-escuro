// Funções puras (sem DOM, sem storage): datas, horários, telefone, texto e links.
// Importáveis pelo navegador e pelo Node (testes).

// ---------- Horários ----------
export const pad2 = (n) => String(n).padStart(2, '0');

export function timeToMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm));
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minToTime(min) {
  return `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;
}

// ---------- Datas (chaves locais "AAAA-MM-DD") ----------
export function dateKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0); // meio-dia evita problemas de horário de verão
}

export function addDays(key, n) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function weekdayOf(key) {
  return parseDateKey(key).getDay();
}

export function daysBetween(fromKey, toKey) {
  return Math.round((parseDateKey(toKey) - parseDateKey(fromKey)) / 86400000);
}

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function shortDate(key) {
  const d = parseDateKey(key);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
}

// "Hoje", "Amanhã" ou o dia da semana.
export function relativeDayLabel(key, todayKey) {
  const diff = daysBetween(todayKey, key);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  return WEEKDAYS[weekdayOf(key)];
}

// ---------- Telefone / WhatsApp ----------
// Forma canônica: DDD + número com nono dígito (11 dígitos), sem 55.
// Aceita com ou sem 55, com ou sem nono dígito, com qualquer pontuação.
export function normalizePhone(input) {
  let d = String(input ?? '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d[0] === '0' || d[1] === '0') return ''; // DDD vai de 11 a 99
  if (d.length === 10 && /[6-9]/.test(d[2])) d = d.slice(0, 2) + '9' + d.slice(2); // celular antigo sem o 9
  if (d.length !== 11 || d[2] !== '9') return ''; // celular: DDD + 9 dígitos (ou 8, sem o 9 da frente)
  return d;
}

export function formatPhone(canonical) {
  const d = normalizePhone(canonical);
  if (!d) return String(canonical ?? '');
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

// ---------- Texto vindo da URL ----------
// Remove controles (Cc), formatação invisível (Cf: zero-width, bidi), quebras;
// junta espaços; corta pelo número de caracteres reais (não de bytes).
export function sanitizeText(value, max, fallback = '') {
  if (typeof value !== 'string') return fallback;
  let s = value.normalize('NFC');
  s = s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
  s = s.replace(/[<>]/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  const chars = Array.from(s);
  if (chars.length > max) {
    // Corta no fim de uma palavra quando possível ("Vila Nova Conceição", não "…Nort").
    const cut = chars.slice(0, max + 1).join('');
    const lastSpace = cut.lastIndexOf(' ');
    s = lastSpace >= Math.floor(max / 2) ? cut.slice(0, lastSpace) : chars.slice(0, max).join('');
    s = s.trim();
  }
  return s || fallback;
}

// ---------- Links de WhatsApp ----------
// Mensagem para os clientes fictícios: SEM número de destino.
export function waShareUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function salesMessage(shopName) {
  return `Olá! Vi a demonstração do site + painel para barbeiro autônomo (${shopName}) e quero um para o meu atendimento.`;
}

// Único link com número real: o contato comercial (B2B).
export function salesWhatsappUrl(number, shopName) {
  const digits = String(number ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(salesMessage(shopName))}`;
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
