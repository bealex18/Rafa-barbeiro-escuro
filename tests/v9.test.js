// Versão 9: banco online (Supabase) com modo demo, 30 dias para marcar, observações,
// recado no WhatsApp, "Meus cortes" com senha e "Como chegar".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, isOnline, servicesSummary } from '../js/config.js';
import { LocalDataStore, createMemoryStorage, PIN_MESSAGES } from '../js/store.js';
import { ApiDataStore, rowToAppointment } from '../js/apiStore.js';
import { ONLINE, openStore } from '../js/dataSource.js';
import { addMonths, bookingDays, bookingWindow, inBookingWindow, monthGrid, monthLabel, windowMonths } from '../js/availability.js';
import { addDays, barberNoticeText, charCount, clientMessage, isQuietHours, isValidPin, mapLinks, sanitizeNotes, sha256Hex, waClientUrl, zonedNow } from '../js/utils.js';
import { SUPABASE_JS } from '../js/supabaseClient.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const WED = () => new Date(2026, 11, 9, 16, 45); // quarta
const mk = (now = WED, storage = createMemoryStorage()) => new LocalDataStore({ storage, now });
let n = 0;
const phone = () => `2196${String(1000000 + ++n).slice(-7)}`;
const book = (store, extra = {}) => {
  const dateKey = extra.dateKey || store.getBookingDays()[1];
  const time = extra.time || store.getAvailableSlots({ dateKey, serviceIds: ['corte'] })[0]?.time;
  return store.createAppointment({ serviceIds: ['corte'], dateKey, time, clientName: 'Cliente Teste', phone: phone(), acceptTerms: true, source: 'site', pin: '1234', ...extra });
};

// ---------- 30 dias corridos ----------
test('janela de agendamento: 30 dias corridos contando hoje', () => {
  assert.equal(CONFIG.bookingWindowDays, 30);
  assert.deepEqual(bookingWindow('2026-12-15'), { first: '2026-12-15', last: '2027-01-13' });
  assert.equal(inBookingWindow('2026-12-15', '2026-12-15'), true);
  assert.equal(inBookingWindow('2027-01-13', '2026-12-15'), true);
  assert.equal(inBookingWindow('2027-01-14', '2026-12-15'), false);
  assert.equal(inBookingWindow('2026-12-14', '2026-12-15'), false);
  assert.equal(inBookingWindow('lixo', '2026-12-15'), false);
  const days = bookingDays('2026-12-15');
  assert.equal(days[0], '2026-12-15');
  assert.equal(days.at(-1), '2027-01-13'); // quarta, aberto
  assert.equal(days.length, 22); // terça a sábado em 30 dias corridos
});

test('o site marca até o último dia da janela e o store recusa passado e além de 30 dias', () => {
  const store = mk();
  const days = store.getBookingDays();
  assert.equal(store.getOpenDays().length, days.length, 'getOpenDays() sem número = janela inteira');
  assert.ok(days.every((k) => inBookingWindow(k, store.todayKey)));
  const last = days.at(-1);
  assert.ok(last >= addDays(store.todayKey, 26), 'o último dia aberto fica perto do fim da janela');
  assert.equal(book(store, { dateKey: last }).ok, true);
  let beyond = addDays(store.todayKey, 30);
  while (![2, 3, 4, 5, 6].includes(new Date(`${beyond}T12:00:00`).getDay())) beyond = addDays(beyond, 1);
  assert.equal(book(store, { dateKey: beyond, time: '10:00' }).reason, 'fora-da-janela');
  const past = store.createAppointment({ serviceIds: ['corte'], dateKey: addDays(store.todayKey, -7), time: '10:00', clientName: 'Passado', phone: phone(), acceptTerms: true, source: 'site', pin: '1234' });
  assert.equal(past.ok, false);
  assert.equal(past.reason, 'fora-da-janela');
  // O encaixe do barbeiro não tem janela (ele decide).
  assert.equal(store.createAppointment({ serviceIds: ['corte'], dateKey: beyond, time: '10:00', clientName: 'Encaixe', source: 'painel' }).ok, true);
});

test('demo: cenário tem horário depois da primeira semana (o painel mostra os 30 dias)', () => {
  const store = mk();
  const firstWeek = store.getOpenDays(7);
  const later = store.getAppointments().filter((a) => a.status === 'marcado' && a.dateKey > firstWeek.at(-1));
  assert.ok(later.length >= 1);
  assert.ok(later.every((a) => store.getBookingDays().includes(a.dateKey)));
});

// ---------- Calendário: virada de mês e de ano ----------
test('calendário: virada de mês e de ano', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-01', 11), '2026-12');
  assert.equal(addMonths('2026-11', 14), '2028-01');
  assert.equal(monthLabel('2027-01'), 'Janeiro de 2027');
  assert.deepEqual(windowMonths('2026-12-14'), ['2026-12', '2027-01']);
  assert.deepEqual(windowMonths('2026-12-01'), ['2026-12']); // 01 a 30/12
  assert.deepEqual(windowMonths('2027-01-31'), ['2027-01', '2027-02', '2027-03']); // 31/01 + 29 dias = 01/03
});

test('calendário: grade do mês começa no dia da semana certo e tem todos os dias', () => {
  const dec = monthGrid('2026-12'); // 01/12/2026 é terça
  assert.deepEqual(dec[0].slice(0, 3), [null, null, '2026-12-01']);
  assert.ok(dec.every((w) => w.length === 7));
  assert.equal(dec.flat().filter(Boolean).length, 31);
  assert.equal(dec.flat().filter(Boolean).at(-1), '2026-12-31');
  const jan = monthGrid('2027-01'); // 01/01/2027 é sexta
  assert.equal(jan[0].indexOf('2027-01-01'), 5);
  assert.equal(jan.flat().filter(Boolean).length, 31);
  assert.equal(monthGrid('2028-02').flat().filter(Boolean).length, 29); // ano bissexto
  assert.equal(monthGrid('2027-02').flat().filter(Boolean).length, 28);
  // Janela que atravessa o ano: dias de dezembro e de janeiro, sem pular nem repetir.
  const days = bookingDays('2026-12-22');
  assert.ok(days.includes('2026-12-31') && days.includes('2027-01-02'));
  assert.equal(new Set(days).size, days.length);
  assert.ok(days.every((k, i) => i === 0 || k > days[i - 1]));
});

// ---------- Observações ----------
test('observações: limpa o texto e respeita o limite de 300 caracteres', () => {
  assert.equal(CONFIG.notesMax, 300);
  assert.equal(sanitizeNotes('  oi\u0000 tudo\r\n\r\n\r\n\nbem​ x\ty '), 'oi tudo\n\nbem x y');
  assert.equal(sanitizeNotes(null), '');
  assert.equal(charCount('😀'.repeat(3)), 3);
  assert.equal(Array.from(sanitizeNotes('a'.repeat(400))).length, 300);
  assert.equal(sanitizeNotes('<b>oi</b>'), '<b>oi</b>', 'não vira HTML: exibido sempre com textContent');
});

test('observações: 300 salva, 301 é recusado; vai junto com o agendamento', () => {
  const store = mk();
  const ok = book(store, { notes: 'é'.repeat(300) });
  assert.equal(ok.ok, true, ok.message);
  assert.equal(store.getAppointment(ok.appointment.id).notes, 'é'.repeat(300));
  const tooLong = book(store, { notes: 'é'.repeat(301) });
  assert.equal(tooLong.reason, 'observacoes');
  const multi = book(store, { notes: 'Degradê baixo.\nChego de bicicleta.' });
  assert.equal(store.getAppointment(multi.appointment.id).notes, 'Degradê baixo.\nChego de bicicleta.');
  assert.equal(book(store).appointment.notes, '', 'opcional');
});

test('observações na tela: campo opcional com placeholder, limite, contador e indicador no painel', () => {
  const site = read('js/site.js');
  assert.match(site, /placeholder: 'Digite aqui\.\.\.'/);
  assert.match(site, /maxlength: String\(NOTES_MAX\)/);
  assert.match(site, /`\$\{n\}\/\$\{NOTES_MAX\}`/);
  assert.match(site, /Observações \(opcional\)/);
  const painel = read('js/painel.js');
  assert.match(painel, /Observações do cliente/);
  assert.match(painel, /text: 'Obs\.'/);
  assert.match(painel, /class: 'detail-notes__text', text: a\.notes/);
  assert.match(barberNoticeText({ clientName: 'Ana', services: 'Corte', day: 'Amanhã, 16/12', time: '10:00', phone: '(21) 99999-0000', notes: 'Degradê' }), /\nObservações: Degradê$/);
  assert.ok(!/Observações/.test(barberNoticeText({ clientName: 'Ana', services: 'Corte', day: 'Amanhã', time: '10:00', phone: 'x', notes: '' })));
});

// ---------- Recado no WhatsApp ----------
test('links de WhatsApp do recado: 55 + DDD + número, sem duplicar o 55', () => {
  assert.equal(waClientUrl('21999990000', 'Oi'), 'https://wa.me/5521999990000?text=Oi');
  assert.equal(waClientUrl('5521999990000', 'Oi'), 'https://wa.me/5521999990000?text=Oi');
  assert.equal(waClientUrl('+55 (21) 99999-0000', 'Oi'), 'https://wa.me/5521999990000?text=Oi');
  assert.equal(waClientUrl('(21) 9999-0000', 'Oi'), 'https://wa.me/5521999990000?text=Oi'); // celular antigo sem o 9
  assert.equal(waClientUrl('', 'Oi'), 'https://wa.me/?text=Oi');
  assert.equal(waClientUrl('123', 'Oi'), 'https://wa.me/?text=Oi');
  assert.equal(waClientUrl('21999990000', 'Olá, Ana! 10:00 & tal?'), 'https://wa.me/5521999990000?text=Ol%C3%A1%2C%20Ana!%2010%3A00%20%26%20tal%3F');
});

test('modelos de recado: lembrete com nome, serviço, dia e hora; atraso; do zero', () => {
  const f = { clientName: 'Diego Almeida', services: 'Corte + Barba', day: 'amanhã, 16/12', time: '09:30', barberName: 'Rafa', shopName: 'Rafa Barbeiro' };
  const lembrete = clientMessage('lembrete', f);
  for (const part of ['Diego', 'Corte + Barba', 'amanhã, 16/12', '09:30']) assert.ok(lembrete.includes(part), part);
  assert.ok(!lembrete.includes('Almeida'), 'só o primeiro nome');
  assert.match(clientMessage('atraso', f), /atraso/);
  assert.match(clientMessage('atraso', f), /09:30/);
  assert.equal(clientMessage('zero', f), 'Olá, Diego! ');
  assert.equal(clientMessage('zero', {}), 'Olá! ');
});

test('aviso de horário: entre 22h e 8h', () => {
  for (const h of [22, 23, 0, 3, 7]) assert.equal(isQuietHours(h), true, String(h));
  for (const h of [8, 12, 18, 21]) assert.equal(isQuietHours(h), false, String(h));
  assert.equal(zonedNow(new Date('2026-12-15T01:30:00Z'), 'America/Sao_Paulo').hour, 22);
  assert.equal(zonedNow(new Date('2026-12-15T11:00:00Z'), 'America/Sao_Paulo').hour, 8);
});

test('recado no painel: manual, com as três opções, sem número na demo', () => {
  const painel = read('js/painel.js');
  assert.match(painel, /Mandar recado no WhatsApp/);
  for (const t of ["'Lembrete'", "'Estou atrasado'", "'Escrever do zero'"]) assert.ok(painel.includes(t), t);
  assert.match(painel, /const phone = ONLINE \? normalizePhone\(a\.phone\) : ''/);
  assert.match(painel, /waClientUrl\(phone, text\.value\)/);
  assert.match(painel, /isQuietHours\(hour\)/);
  assert.ok(!/api\.whatsapp|graph\.facebook/.test(painel), 'sem API do WhatsApp');
});

// ---------- Mapa ----------
test('mapa e rotas: links oficiais, com encodeURIComponent', () => {
  const l = mapLinks({ address: 'Rua Dias da Cruz, 000 · Méier, Rio de Janeiro', lat: -22.9029, lng: -43.2803 });
  const A = 'Rua%20Dias%20da%20Cruz%2C%20000%20%C2%B7%20M%C3%A9ier%2C%20Rio%20de%20Janeiro';
  assert.equal(l.google, `https://www.google.com/maps/search/?api=1&query=${A}`);
  assert.equal(l.waze, 'https://waze.com/ul?ll=-22.9029,-43.2803&navigate=yes');
  assert.equal(l.apple, 'https://maps.apple.com/?daddr=-22.9029,-43.2803');
  assert.equal(l.uber, `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=-22.9029&dropoff[longitude]=-43.2803&dropoff[formatted_address]=${A}`);
  assert.equal(l.embed, 'https://www.google.com/maps?q=-22.9029,-43.2803&z=16&output=embed');
  assert.equal(l.ninetyNine, 'https://99app.com/');
  const tricky = mapLinks({ address: 'Rua A&B #1 ?x=1', lat: '1', lng: '2' });
  assert.ok(tricky.google.endsWith('Rua%20A%26B%20%231%20%3Fx%3D1'));
});

test('mapa: endereço e coordenadas num lugar só; aviso de endereço fictício; 99 copia o endereço', () => {
  assert.equal(typeof CONFIG.shop.address, 'string');
  assert.ok(Math.abs(CONFIG.shop.lat - -22.90) < 0.05 && Math.abs(CONFIG.shop.lng - -43.28) < 0.05, 'perto do Méier');
  assert.match(CONFIG.shop.addressNote, /fictício/i);
  const site = read('js/site.js');
  assert.match(site, /mapLinks\(\{ address: CONFIG\.shop\.address, lat: CONFIG\.shop\.lat, lng: CONFIG\.shop\.lng \}\)/);
  assert.match(site, /Endereço copiado, cole no destino/);
  for (const t of ["'Google Maps'", "'Waze'", "'Mapas do iPhone'", "'Uber'", "'99'"]) assert.ok(site.includes(t), t);
  // Nada de esquema de URL inventado para a 99.
  for (const [p, src] of [['js/site.js', site], ['js/utils.js', read('js/utils.js')]]) assert.ok(!/taxis99:|99app:\/\/|99taxis/i.test(src), p);
  const html = read('index.html');
  assert.match(html, /id="map-frame"/);
  assert.match(html, /id="endereco"/);
});

// ---------- Modo demo x online ----------
test('modo demo sem Supabase: chaves vazias, store local e nada do supabase-js carregado', async () => {
  assert.equal(CONFIG.backend.supabaseUrl, '');
  assert.equal(CONFIG.backend.supabaseAnonKey, '');
  assert.equal(isOnline(CONFIG), false);
  assert.equal(ONLINE, false);
  assert.equal(isOnline({ backend: { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'chave' } }), true);
  assert.equal(isOnline({ backend: { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: ' ' } }), false);
  const store = await openStore({ role: 'site' });
  assert.equal(store.constructor.name, 'LocalDataStore'); // ?v=10 cria outra instância do módulo
  assert.equal(store.mode, 'demo');
  assert.equal(store.getClock().simulated, true);
  // site e painel não importam o supabase-js direto: só dataSource.js, e só no modo online.
  for (const p of ['js/site.js', 'js/painel.js', 'js/ui.js', 'js/store.js']) assert.ok(!/supabaseClient\.js'|from '\.\/apiStore/.test(read(p).replace(/import\('\.\/supabaseClient\.js\?v=\d+'\)/g, '')), p);
  assert.match(read('js/dataSource.js'), /if \(!ONLINE\) return new LocalDataStore\(\)/);
});

test('modo online: nada de demo (PIN, Entrar na demo, horário simulado, Reiniciar)', () => {
  const html = read('painel/index.html');
  const demoBlock = html.slice(html.indexOf('id="gate-demo"'), html.indexOf('</section>', html.indexOf('id="gate-demo"')));
  assert.match(html, /id="gate-demo" data-demo-only/);
  assert.ok(demoBlock.includes('1234') && demoBlock.includes('Entrar na demo'));
  assert.equal(html.split('Entrar na demo').length - 1, 1, 'botão só dentro do bloco da demo');
  assert.match(html, /id="login-form" novalidate data-online-only hidden/);
  assert.match(html, /id="login-keep"/);
  const painel = read('js/painel.js');
  assert.match(painel, /if \(!ONLINE\) mountDemoBanner/);
  assert.match(read('js/site.js'), /if \(!ONLINE\) mountDemoBanner/);
  assert.match(painel, /signInWithPassword/);
  assert.match(read('js/ui.js'), /for \(const el of document\.querySelectorAll\('\[data-demo-only\]'\)\) el\.hidden = online/);
  assert.match(read('index.html'), /class="tag tag--sim" data-demo-only>Agenda simulada/);
  assert.match(read('index.html'), /class="wrap footer__demo" data-demo-only/);
});

test('supabase-js: única dependência, versão fixa, CDN com integridade', () => {
  assert.match(SUPABASE_JS.version, /^\d+\.\d+\.\d+$/);
  assert.equal(SUPABASE_JS.src, `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${SUPABASE_JS.version}/dist/umd/supabase.js`);
  assert.match(SUPABASE_JS.integrity, /^sha384-[A-Za-z0-9+/]{64}$/);
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  // Nenhum outro script externo.
  for (const p of ['index.html', 'painel/index.html', 'termos/index.html', '404.html']) assert.ok(!/<script[^>]+src="https?:/.test(read(p)), p);
});

test('segredos: nenhuma chave service_role/secret no repositório', () => {
  const files = ['js', 'supabase', 'tests'].flatMap((d) => readdirSync(join(root, d), { recursive: true }).filter((f) => /\.(js|sql|sh)$/.test(f)).map((f) => `${d}/${f}`));
  for (const f of [...files, 'index.html', 'painel/index.html', 'SETUP.md', 'README.md']) {
    const src = read(f);
    assert.ok(!/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/.test(src), `JWT em ${f}`);
    assert.ok(!/sb_secret_[A-Za-z0-9]/.test(src), `chave secreta em ${f}`);
  }
  assert.match(read('js/config.js'), /NUNCA coloque aqui a chave service_role/);
});

test('netlify: /supabase/* e /tests/* não são servidos', () => {
  const toml = read('netlify.toml');
  for (const path of ['/tests/*', '/supabase/*', '/docs/*']) assert.match(toml, new RegExp(`from = "${path.replace('*', '\\*')}"\\s+to = "/404\\.html"\\s+status = 404\\s+force = true`));
});

// ---------- Senha do cliente e "Meus cortes" (demo, mesmas regras do banco) ----------
test('senha: 4 a 6 números', () => {
  for (const p of ['1234', '12345', '123456']) assert.equal(isValidPin(p), true, p);
  for (const p of ['123', '1234567', 'abcd', '12 34', '', null, 1234]) assert.equal(isValidPin(p), false, String(p));
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('primeiro agendamento cria a senha; depois só com a senha certa (ou o acesso lembrado)', () => {
  const store = mk();
  const tel = phone();
  const day = store.getBookingDays()[2];
  const slots = store.getAvailableSlots({ dateKey: day, serviceIds: ['corte'] }).map((s) => s.time);
  const input = (extra) => ({ serviceIds: ['corte'], dateKey: day, clientName: 'Ana Souza', phone: tel, acceptTerms: true, source: 'site', ...extra });
  assert.equal(store.createAppointment(input({ time: slots[0] })).reason, 'senha-nova');
  assert.equal(store.createAppointment(input({ time: slots[0], pin: '12' })).reason, 'senha-nova');
  const first = store.createAppointment(input({ time: slots[0], pin: '2580' }));
  assert.equal(first.ok, true);
  assert.equal(first.token.length, 64);
  const wrong = store.createAppointment(input({ time: slots[3], pin: '0000', clientName: 'Outra Pessoa' }));
  assert.equal(wrong.reason, 'senha-errada');
  assert.equal(store.getClients().find((c) => c.phone === tel).name, 'Ana Souza', 'nome não muda sem a senha');
  assert.equal(store.createAppointment(input({ time: slots[3], pin: '2580' })).ok, true);
  assert.equal(store.createAppointment(input({ time: slots[5], clientToken: first.token })).ok, true, 'acesso lembrado no aparelho');
  assert.equal(store.createAppointment(input({ time: slots[6], clientToken: 'x'.repeat(64) })).reason, 'senha-errada');
  // O painel nunca recebe o hash.
  const c = store.getClients().find((x) => x.phone === tel);
  assert.equal(c.hasPin, true);
  assert.equal('pinHash' in c, false);
});

test('meus cortes: login com WhatsApp + senha, histórico só com o token, sair', () => {
  const store = mk();
  assert.deepEqual(store.clientLogin('21900000000', '1234'), { ok: false, reason: 'login', message: PIN_MESSAGES.login });
  assert.equal(store.clientLogin(CONFIG.demo.sampleClientPhone, '9999').message, PIN_MESSAGES.login, 'mesma mensagem: não revela quem é cliente');
  const r = store.clientLogin(CONFIG.demo.sampleClientPhone, CONFIG.demo.sampleClientPin);
  assert.equal(r.ok, true);
  const h = store.clientHistory(r.token);
  assert.equal(h.ok, true);
  assert.equal(h.client.name, 'João Pereira');
  assert.ok(h.appointments.length >= 3 && h.appointments.every((a) => 'status' in a && 'notes' in a && 'services' in a));
  assert.ok(h.appointments.every((a) => !('priceFinal' in a) && !('phone' in a)), 'sem preço nem telefone no histórico do cliente');
  assert.equal(store.clientHistory('').reason, 'sessao');
  assert.equal(store.clientHistory('a'.repeat(64)).reason, 'sessao');
  store.clientLogout(r.token);
  assert.equal(store.clientHistory(r.token).reason, 'sessao');
});

test('meus cortes: 5 tentativas erradas travam por 15 minutos', () => {
  let t = WED().getTime();
  const store = new LocalDataStore({ storage: createMemoryStorage(), now: () => new Date(t) });
  for (let i = 0; i < 4; i++) assert.equal(store.clientLogin(CONFIG.demo.sampleClientPhone, '0000').reason, 'login');
  assert.equal(store.clientLogin(CONFIG.demo.sampleClientPhone, '0000').reason, 'bloqueado');
  assert.equal(store.clientLogin(CONFIG.demo.sampleClientPhone, CONFIG.demo.sampleClientPin).reason, 'bloqueado', 'nem a certa durante a trava');
  t += 16 * 60000;
  assert.equal(store.clientLogin(CONFIG.demo.sampleClientPhone, CONFIG.demo.sampleClientPin).ok, true);
});

test('barbeiro redefine a senha: acessos lembrados caem e o cliente cria outra', () => {
  const store = mk();
  const r = store.clientLogin(CONFIG.demo.sampleClientPhone, CONFIG.demo.sampleClientPin);
  const joao = store.getClients().find((c) => c.name === 'João Pereira');
  assert.equal(store.resetClientPin(joao.id).ok, true);
  assert.equal(store.getClients().find((c) => c.id === joao.id).hasPin, false);
  assert.equal(store.clientHistory(r.token).reason, 'sessao');
  const day = store.getBookingDays()[3];
  const time = store.getAvailableSlots({ dateKey: day, serviceIds: ['corte'] })[0].time;
  assert.equal(store.createAppointment({ serviceIds: ['corte'], dateKey: day, time, clientName: 'João Pereira', phone: CONFIG.demo.sampleClientPhone, acceptTerms: true, source: 'site', pin: '5678' }).ok, true);
  assert.equal(store.clientLogin(CONFIG.demo.sampleClientPhone, '5678').ok, true);
});

test('"Bem-vindo de volta" só para quem está identificado (o telefone sozinho não mostra nada)', () => {
  const site = read('js/site.js');
  assert.ok(!/findClientByPhone/.test(site), 'o site não procura cliente pelo telefone');
  assert.match(site, /const identifiedFor = \(phone\) => Boolean\(me && normalizePhone\(phone\) && normalizePhone\(phone\) === me\.client\.phone\)/);
  assert.match(site, /if \(!identifiedFor\(state\.lookup\)\) \{/);
  assert.match(site, /Bem-vindo de volta/);
});

// ---------- ApiDataStore com um cliente Supabase falso ----------
function fakeClient(handlers = {}) {
  const calls = [];
  const tables = handlers.tables || {};
  const query = (table) => {
    const q = { table, filters: [], range: null };
    const api = {
      select: () => api,
      gte: (c, v) => (q.filters.push(['gte', c, v]), api),
      order: () => api,
      limit: () => Promise.resolve({ data: tables[table] || [], error: null }),
      range: (a, b) => {
        calls.push(['from', table, q.filters, [a, b]]);
        return Promise.resolve({ data: (tables[table] || []).slice(a, b + 1), error: null });
      },
    };
    return api;
  };
  return {
    calls,
    from: query,
    rpc: async (name, args) => {
      calls.push(['rpc', name, args]);
      if (handlers.fail) throw new Error('offline');
      return handlers[name] ? handlers[name](args) : { data: { ok: true }, error: null };
    },
  };
}

test('ApiDataStore (site): só horários ocupados, relógio real e agendamento pela função do banco', async () => {
  const now = () => new Date('2026-12-15T13:00:00Z'); // 10:00 em São Paulo
  const client = fakeClient({
    busy_slots: () => ({ data: [{ date_key: '2026-12-16', start_time: '10:00', duration: 30 }], error: null }),
    book_appointment: () => ({ data: { ok: true, token: 't'.repeat(64), clientName: 'Ana', appointment: { id: 'u1', clientName: 'Ana', services: ['corte'], barberId: 'rafa', dateKey: '2026-12-16', time: '11:00', duration: 30, status: 'marcado', notes: 'Obs' } }, error: null }),
  });
  const store = new ApiDataStore({ client, role: 'site', now });
  await store.ready();
  const clock = store.getClock();
  assert.equal(clock.todayKey, '2026-12-15');
  assert.equal(clock.time, '10:00');
  assert.equal(clock.simulated, false);
  assert.deepEqual(client.calls[0], ['rpc', 'busy_slots', { p_from: '2026-12-15', p_to: '2027-01-13' }]);
  assert.ok(!client.calls.some((c) => c[0] === 'from'), 'o visitante nunca lê tabelas');
  assert.deepEqual(Object.keys(store.getAppointments()[0]).sort(), ['barberId', 'dateKey', 'duration', 'id', 'status', 'time']);
  const free = store.getAvailableSlots({ dateKey: '2026-12-16', serviceIds: ['corte'] }).map((s) => s.time);
  assert.ok(!free.includes('10:00') && free.includes('10:30'));
  assert.ok(!store.getAvailableSlots({ dateKey: '2026-12-15', serviceIds: ['corte'] }).some((s) => s.time < '10:00'), 'hora real: nada antes de agora');
  assert.equal(store.getBookingDays().length, 22);
  const r = await store.createAppointment({ serviceIds: ['corte'], dateKey: '2026-12-16', time: '11:00', clientName: 'Ana', phone: '21999990000', acceptTerms: true, notes: 'Obs', pin: '1234', source: 'site' });
  assert.equal(r.ok, true);
  assert.equal(r.token, 't'.repeat(64));
  const [, name, args] = client.calls.at(-1);
  assert.equal(name, 'book_appointment');
  assert.deepEqual(args, { p_services: ['corte'], p_date: '2026-12-16', p_time: '11:00', p_name: 'Ana', p_phone: '21999990000', p_accept_terms: true, p_consent_whatsapp: false, p_notes: 'Obs', p_pin: '1234', p_token: null });
  assert.ok(!store.getAvailableSlots({ dateKey: '2026-12-16', serviceIds: ['corte'] }).some((s) => s.time === '11:00'), 'horário marcado sai da lista na hora');
  assert.throws(() => store.resetDemo());
});

test('ApiDataStore: sem internet vira erro amigável (sem travar a tela)', async () => {
  const store = new ApiDataStore({ client: fakeClient({ fail: true }), role: 'site' });
  const r = await store.createAppointment({ serviceIds: ['corte'], dateKey: '2026-12-16', time: '11:00', source: 'site' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'rede');
  await assert.rejects(store.ready());
});

test('ApiDataStore (painel): lê agenda e clientes, conclui, marca visto e redefine senha', async () => {
  const row = { id: 'a1', client_id: 'c1', client_name: 'Bia', phone: '21999990000', services: ['corte', 'barba'], barber_id: 'rafa', date_key: '2026-12-16', start_time: '10:00:00', duration: 55, price: '60.00', price_final: '60.00', status: 'marcado', source: 'site', notes: 'Obs', is_new: true, seen_by_barber: false, created_at: 'x' };
  const client = fakeClient({
    tables: { appointments: [row], clients: [{ id: 'c1', name: 'Bia', phone: '21999990000', consent_whatsapp: false, has_pin: true, created_at: 'x' }] },
    panel_set_status: () => ({ data: { ok: true, appointment: { ...rowToAppointment(row), status: 'atendido', seenByBarber: true } }, error: null }),
    reset_client_pin: () => ({ data: { ok: true }, error: null }),
    panel_mark_seen: () => ({ data: true, error: null }),
  });
  const store = new ApiDataStore({ client, role: 'painel', now: () => new Date('2026-12-15T13:00:00Z') });
  await store.ready();
  const a = store.getAppointment('a1');
  assert.equal(a.time, '10:00');
  assert.equal(a.priceFinal, 60);
  assert.equal(a.notes, 'Obs');
  assert.equal(a.seenByBarber, false);
  assert.equal(store.getClients()[0].hasPin, true);
  const events = [];
  store.subscribe((t) => events.push(t));
  assert.equal(store.markAppointmentSeen('a1'), true);
  assert.equal(store.getAppointment('a1').seenByBarber, true);
  assert.equal((await store.updateAppointmentStatus('a1', 'atendido')).ok, true);
  assert.equal(store.getAppointment('a1').status, 'atendido');
  assert.equal((await store.resetClientPin('c1')).ok, true);
  assert.equal(store.getClients()[0].hasPin, false);
  assert.deepEqual(events, ['seen', 'status', 'client']);
  assert.ok(client.calls.some((c) => c[0] === 'rpc' && c[1] === 'panel_mark_seen'));
});

// ---------- O SQL do banco bate com o config.js ----------
test('supabase/schema.sql usa os mesmos serviços, preços, expediente e limites do config.js', () => {
  const sql = read('supabase/schema.sql');
  for (const s of CONFIG.services) assert.match(sql, new RegExp(`\\('${s.id}', '${s.name}', ${s.duration}, ${s.price}, \\d+\\)`), s.id);
  for (const [combo, price] of Object.entries(CONFIG.comboPrices)) assert.match(sql, new RegExp(`\\('${combo.replace(/\+/g, '\\+')}', ${price}\\)`), combo);
  const settings = sql.match(/values \(1, '([^']+)', '\{([\d,]+)\}', '([\d:]+)', '([\d:]+)', '(\[[^']+\])', (\d+), (\d+), (\d+), (\d+), (\d+), (\d+), (\d+), '(\w+)'\)/);
  assert.ok(settings, 'linha de app_settings');
  const [, tz, days, open, close, breaks, step, windowDays, notesMax, maxServices, attempts, lockMin, sessionDays, barber] = settings;
  assert.equal(tz, CONFIG.timeZone);
  assert.deepEqual(days.split(',').map(Number), CONFIG.hours.openDays);
  assert.equal(open, CONFIG.hours.open);
  assert.equal(close, CONFIG.hours.close);
  assert.deepEqual(JSON.parse(breaks), CONFIG.hours.breaks);
  assert.equal(Number(step), CONFIG.slotStepMinutes);
  assert.equal(Number(windowDays), CONFIG.bookingWindowDays);
  assert.equal(Number(notesMax), CONFIG.notesMax);
  assert.equal(Number(maxServices), CONFIG.maxServicesPerBooking);
  assert.equal(Number(attempts), CONFIG.clientPin.maxAttempts);
  assert.equal(Number(lockMin), CONFIG.clientPin.lockMinutes);
  assert.equal(Number(sessionDays), CONFIG.clientPin.sessionDays);
  assert.equal(barber, CONFIG.barbers[0].id);
  assert.equal(servicesSummary(['corte', 'barba']).price, CONFIG.comboPrices['corte+barba']);
});

test('supabase/schema.sql: RLS ligado, anônimo sem leitura das tabelas, trava e hash da senha', () => {
  const sql = read('supabase/schema.sql');
  for (const t of ['app_settings', 'services', 'combo_prices', 'staff', 'clients', 'client_sessions', 'appointments']) assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security;`), t);
  assert.match(sql, /revoke all on public\.app_settings, public\.services, public\.combo_prices, public\.staff, public\.clients, public\.client_sessions, public\.appointments from anon, authenticated;/);
  // Nenhuma política nem grant de tabela com dados pessoais para anon.
  for (const line of sql.split('\n').filter((l) => /^(grant|create policy)/.test(l) && /\banon\b/.test(l))) assert.ok(!/appointments|clients|client_sessions|staff/.test(line.replace(/function[\s\S]*/, '')), line);
  assert.match(sql, /perform pg_advisory_xact_lock\(/);
  assert.match(sql, /extensions\.crypt\(p_pin, extensions\.gen_salt\('bf', 8\)\)/);
  assert.match(sql, /grant select \(id, name, phone, consent_whatsapp, has_pin, pin_locked_until, created_at\) on public\.clients to authenticated;/);
  assert.match(sql, /alter publication supabase_realtime add table public\.appointments/);
  assert.match(sql, /returns table \(date_key date, start_time text, duration int\)/);
});

test('vercel: mesmos bloqueios e cabeçalhos do netlify.toml', () => {
  const v = JSON.parse(read('vercel.json'));
  const blocked = ['/tests/:path*', '/docs/:path*', '/supabase/:path*', '/SETUP.md'];
  assert.deepEqual(v.redirects.map((r) => r.source), blocked);
  assert.ok(v.redirects.every((r) => r.destination === '/404.html'));
  const all = v.headers.find((h) => h.source === '/(.*)').headers;
  assert.ok(all.some((h) => h.key === 'X-Robots-Tag' && h.value === 'noindex, nofollow'));
  assert.ok(v.headers.some((h) => /js\|css/.test(h.source) && h.headers.some((x) => x.value === 'public, max-age=0, must-revalidate')));
  const ignore = read('.vercelignore').split('\n').filter((l) => l && !l.startsWith('#'));
  assert.deepEqual(ignore, ['/tests', '/docs', '/supabase', '/SETUP.md']);
});

test('"Meus cortes" saiu do site: sem botões, janela ou link; o acesso do cliente continua', () => {
  const html = read('index.html');
  assert.ok(!/Meus cortes|data-mycuts|id="mycuts"|id="my-cuts"|meus-cortes/.test(html));
  const site = read('js/site.js');
  assert.ok(!/openMyCuts|renderMyCuts|#mycuts|#my-cuts|meus-cortes/.test(site));
  // reconhecimento do cliente no agendamento continua
  assert.match(site, /async function loadMe\(/);
  assert.match(site, /saveClientToken\(r\.token, state\.remember\)/);
  assert.ok(!/mycuts|topbar__mine|hero__mine/.test(read('css/escuro.css')));
});

test('mapa do Google sem filtro (claro e colorido), moldura arredondada e altura mínima de 260px', () => {
  const css = read('css/escuro.css');
  const map = css.slice(css.indexOf('.route__map {'), css.indexOf('@media', css.indexOf('.route__map iframe {')));
  assert.ok(!/filter/.test(map), 'sem filter no mapa');
  assert.match(map, /border-radius: 16px/);
  assert.match(map, /min-height: 260px/);
});
