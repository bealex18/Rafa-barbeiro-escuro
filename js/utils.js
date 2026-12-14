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

// ---------- Relógio real num fuso (modo online) ----------
// Data e hora de `date` no fuso dado (padrão America/Sao_Paulo), sem depender do fuso do aparelho.
export function zonedNow(date = new Date(), timeZone = 'America/Sao_Paulo') {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return { dateKey: `${parts.year}-${parts.month}-${parts.day}`, hour, minute, minutes: hour * 60 + minute, time: `${pad2(hour)}:${pad2(minute)}` };
}

// ---------- Observações do agendamento ----------
// Texto livre do cliente (até `max` caracteres reais). Mantém quebras de linha simples,
// tira controles e formatação invisível. Sempre exibido com textContent.
export function sanitizeNotes(value, max = 300) {
  if (typeof value !== 'string') return '';
  let s = value.normalize('NFC').replace(/\r\n?/g, '\n');
  s = s.replace(/[\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, ' ');
  s = s
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max).join('').trim() : s;
}

export function charCount(value) {
  return Array.from(String(value ?? '')).length;
}

// ---------- Senha do cliente (4 a 6 números) ----------
export function isValidPin(pin, { min = 4, max = 6 } = {}) {
  return typeof pin === 'string' && new RegExp(`^\\d{${min},${max}}$`).test(pin);
}

// SHA-256 em JavaScript puro (síncrono). Usado só na DEMO para não guardar a senha em texto
// no aparelho. No modo online a senha vira hash bcrypt dentro do banco (pgcrypto).
export function sha256Hex(message) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bytes = new TextEncoder().encode(String(message));
  const len = bytes.length;
  const total = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, Math.floor((len * 8) / 2 ** 32));
  view.setUint32(total - 4, (len * 8) >>> 0);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

// ---------- Recado do barbeiro para o cliente (WhatsApp, envio manual) ----------
// Telefone canônico (DDD + número) vira o link do wa.me com 55 + DDD + número (o 55 nunca duplica).
// Sem telefone válido, abre o WhatsApp sem destinatário (o barbeiro escolhe o contato).
export function waClientUrl(phone, text) {
  const p = normalizePhone(phone);
  const q = `text=${encodeURIComponent(String(text ?? ''))}`;
  return p ? `https://wa.me/55${p}?${q}` : `https://wa.me/?${q}`;
}

// Modelos prontos (editáveis na tela): 'lembrete', 'atraso' ou 'zero'.
export function clientMessage(kind, { clientName = '', services = '', day = '', time = '', barberName = '', shopName = '' } = {}) {
  const first = String(clientName).trim().split(' ')[0] || '';
  const hello = first ? `Olá, ${first}!` : 'Olá!';
  const me = barberName && shopName && barberName !== shopName ? `Aqui é o ${barberName}, da ${shopName}.` : `Aqui é da ${shopName || barberName}.`;
  if (kind === 'lembrete') return `${hello} ${me} Passando para lembrar do seu horário: ${services}, ${day} às ${time}. Até lá!`;
  if (kind === 'atraso') return `${hello} ${me} Estou com um pequeno atraso e vou levar alguns minutos a mais para te atender no horário das ${time}. Desculpe pelo transtorno!`;
  return `${hello} `;
}

// Aviso do cliente ao barbeiro ("Avisar o barbeiro no WhatsApp"), com as observações quando houver.
export function barberNoticeText({ clientName, services, day, time, phone, notes }) {
  const text = `Novo agendamento: ${clientName}, ${services}, ${day} às ${time}, WhatsApp ${phone}`;
  return notes ? `${text}\nObservações: ${notes}` : text;
}

// Entre 22h e 8h, mensagem pode incomodar o cliente (só um aviso; nada é bloqueado).
export function isQuietHours(hour) {
  return hour >= 22 || hour < 8;
}

// ---------- Mapa e "Como chegar" ----------
// Todos os valores passam por encodeURIComponent. A 99 não tem link público documentado
// que abra o app com o destino: o botão copia o endereço e abre o site da 99 (ver site.js).
export const NINETY_NINE_URL = 'https://99app.com/';
export function mapLinks({ address, lat, lng }) {
  const A = encodeURIComponent(address);
  const LAT = encodeURIComponent(lat);
  const LNG = encodeURIComponent(lng);
  return {
    embed: `https://www.google.com/maps?q=${LAT},${LNG}&z=16&output=embed`,
    google: `https://www.google.com/maps/search/?api=1&query=${A}`,
    waze: `https://waze.com/ul?ll=${LAT},${LNG}&navigate=yes`,
    apple: `https://maps.apple.com/?daddr=${LAT},${LNG}`,
    uber: `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${LAT}&dropoff[longitude]=${LNG}&dropoff[formatted_address]=${A}`,
    ninetyNine: NINETY_NINE_URL,
  };
}
