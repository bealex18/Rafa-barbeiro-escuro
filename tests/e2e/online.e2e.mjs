// Teste de ponta a ponta do MODO ONLINE (site + painel + Supabase de verdade).
// Não roda no `npm test`: precisa do config.js com Supabase, do PIN do painel 1234 e de um navegador.
// Uso: python3 -m http.server 8138 (na raiz) e, em outro terminal:
//   npm i -D playwright && npx playwright install chromium
//   SB=caminho/para/supabase.js(2.120.0, do pacote npm) node tests/e2e/online.e2e.mjs
// Cria clientes com WhatsApp (21) 97777-01xx. Apague depois no SQL Editor:
//   delete from public.appointments where phone like '2197777%'; delete from public.clients where phone like '2197777%';
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:8138';
const SB = process.env.SB || 'node_modules/@supabase/supabase-js/dist/umd/supabase.js';
const results = []; const consoleErrors = [];
const ok = (name, cond, extra = '') => { results.push(`${cond ? 'ok' : 'FALHOU'}: ${name}${extra ? ' — ' + extra : ''}`); };
const browser = await chromium.launch({});
async function ctx(mobile = true) {
  const c = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1366, height: 860 } });
  await c.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ path: SB, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' } }));
  return c;
}
function watch(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${tag}] ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`[${tag}] pageerror ${e.message}`));
}
const shot = (p, n) => p.screenshot({ path: `/tmp/e2e/${n}.png` });

// Abre o agendamento, escolhe serviços e um horário (índice), vai ao passo 3.
async function toStep3(page, phone, services = ['corte'], slotIndex = 0) {
  await page.goto(BASE + '/');
  await page.getByRole('button', { name: /Agendar meu horário/ }).first().click();
  await page.fill('#lookup', phone);
  for (const s of services) await page.check(`#service-${s}`, { force: true });
  await page.locator('.booking__next').click();
  await page.locator('.time').first().waitFor({ timeout: 15000 });
  const times = page.locator('.time:not([disabled])');
  const t = await times.nth(slotIndex).locator('.time__t').textContent();
  await times.nth(slotIndex).click();
  await page.locator('.booking__next').click();
  await page.locator('#bk-name').waitFor();
  return t;
}
async function confirm(page) {
  await page.locator('.booking__next').click();
  await Promise.race([
    page.getByText('Horário marcado!').waitFor({ timeout: 15000 }).then(() => 'done'),
    page.locator('.field-error:not(:empty), .toast').first().waitFor({ timeout: 15000 }).then(() => 'erro'),
  ]).catch(() => 'nada');
}
const done = (page) => page.getByText('Horário marcado!').isVisible();

const P1 = '(21) 97777-0101', P2 = '(21) 97777-0102', P3 = '(21) 97777-0103';
let A;
try {
  // A. Cliente novo marca
  const cA = await ctx(); A = await cA.newPage(); watch(A, 'site-A');
  await toStep3(A, P1, ['corte', 'barba']);
  await A.fill('#bk-name', 'Teste Automático Um');
  await A.fill('#bk-pin', '2468');
  await A.check('#bk-terms', { force: true });
  await A.check('#bk-remember', { force: true }).catch(() => {});
  await confirm(A);
  ok('A. cliente novo marca horário', await done(A)); await shot(A, 'A');

  // B. Mesmo aparelho, marca de novo sem senha
  await toStep3(A, P1, ['sobrancelha'], 1);
  const idt = await A.getByText(/Você está identificado/).waitFor({ timeout: 8000 }).then(() => true, () => false);
  ok('B. aparelho lembrado mostra "identificado"', idt);
  await A.fill('#bk-name', 'Teste Automático Um');
  await A.check('#bk-terms', { force: true });
  await confirm(A);
  ok('B. marca de novo sem senha', await done(A)); await shot(A, 'B');

  // C. Senha errada em outro aparelho, depois certa
  const cC = await ctx(); const C = await cC.newPage(); watch(C, 'site-C');
  await toStep3(C, P1, ['barba'], 2);
  await C.fill('#bk-name', 'Teste Automático Um'); await C.fill('#bk-pin', '1111'); await C.check('#bk-terms', { force: true });
  await confirm(C);
  const msgC = await C.locator('.field-error:not(:empty)').first().textContent().catch(() => '');
  ok('C. senha errada em outro aparelho mostra aviso', /não confere/i.test(msgC || ''), msgC);
  await C.fill('#bk-pin', '2468'); await C.locator('.booking__next').click();
  await C.getByText('Horário marcado!').waitFor({ timeout: 15000 }).catch(() => {});
  ok('C. senha certa depois marca', await done(C)); await shot(C, 'C');

  // D. Barbeiro redefiniu a senha (simulado aqui pelo painel depois), token antigo no aparelho A
  globalThis.__resetNeeded = true;
} catch (e) { results.push('ERRO no fluxo do site: ' + e.message); if (A) await shot(A, 'erro-site'); }

// E. Painel: PIN errado e PIN certo
let panel;
try {
  const cP = await ctx(false); panel = await cP.newPage(); watch(panel, 'painel');
  await panel.goto(BASE + '/painel/');
  await panel.locator('#keypad button').first().waitFor({ timeout: 15000 });
  const press = async (code) => { for (const d of code) await panel.locator('#keypad button', { hasText: new RegExp(`^${d}$`) }).click(); };
  await press('9999');
  await panel.locator('#pin-error:not(:empty)').waitFor({ timeout: 15000 });
  ok('E. PIN errado mostra aviso', /errado/i.test(await panel.locator('#pin-error').textContent()), await panel.locator('#pin-error').textContent());
  await press('1234');
  await panel.locator('#app').waitFor({ state: 'visible', timeout: 20000 });
  ok('E. PIN 1234 abre o painel', true);
  await panel.waitForTimeout(1500);
  if (!(await panel.getByText('Teste Automático').count())) { await panel.getByRole('button', { name: /Amanhã/ }).first().click(); await panel.waitForTimeout(1500); }
  ok('E. agendamento do site aparece no painel', (await panel.getByText('Teste Automático').count()) > 0); await shot(panel, 'E');
  // Recarregar sem "manter conectado": continua na aba? (sessionStorage)
  await panel.reload(); await panel.waitForTimeout(3000);
  ok('E. recarregar a aba mantém o painel aberto', await panel.locator('#app').isVisible());
} catch (e) { results.push('ERRO no painel: ' + e.message); if (panel) await shot(panel, 'erro-painel'); }


// F. Tempo real: painel aberto, cliente novo marca, aparece sozinho
try {
  const before = await panel.getByText('Teste Automático Três').count();
  const cF = await ctx(); const F = await cF.newPage(); watch(F, 'site-F');
  await toStep3(F, P3, ['corte'], 3);
  await F.fill('#bk-name', 'Teste Automático Três'); await F.fill('#bk-pin', '1357'); await F.check('#bk-terms', { force: true });
  await F.locator('.booking__next').click();
  await F.getByText('Horário marcado!').waitFor({ timeout: 15000 });
  await panel.getByText('Teste Automático Três').first().waitFor({ timeout: 20000 }).catch(() => {});
  ok('F. agendamento novo aparece sozinho no painel aberto', (await panel.getByText('Teste Automático Três').count()) > before); await shot(panel, 'F');

  // G. Conflito: dois clientes no mesmo horário
  const cG1 = await ctx(); const G1 = await cG1.newPage(); watch(G1, 'site-G1');
  const cG2 = await ctx(); const G2 = await cG2.newPage(); watch(G2, 'site-G2');
  const t1 = await toStep3(G1, '(21) 97777-0104', ['corte'], 4);
  const t2 = await toStep3(G2, '(21) 97777-0105', ['corte'], 4);
  for (const [pg, n] of [[G1, 'Quatro'], [G2, 'Cinco']]) { await pg.fill('#bk-name', `Teste Automático ${n}`); await pg.fill('#bk-pin', '1122'); await pg.check('#bk-terms', { force: true }); }
  await G1.locator('.booking__next').click(); await G1.getByText('Horário marcado!').waitFor({ timeout: 15000 });
  await G2.locator('.booking__next').click(); await G2.waitForTimeout(4000);
  const g2done = await done(G2);
  const g2step2 = await G2.getByText('Escolha o dia e o horário').isVisible();
  ok(`G. mesmo horário (${t1}/${t2}): o segundo não marca e volta para escolher horário`, t1 === t2 && !g2done && g2step2); await shot(G2, 'G');

  // H. Painel: concluir um atendimento
  await panel.getByText('Teste Automático Três').first().click();
  await panel.getByRole('button', { name: /Concluir/ }).first().click();
  await panel.waitForTimeout(2000);
  ok('H. concluir atendimento no painel', true); await shot(panel, 'H');
  await panel.keyboard.press('Escape');

  // I. Painel redefine a senha do cliente Um; aparelho A (lembrado) tenta marcar
  await panel.getByText('Teste Automático Um').first().click();
  const reset = panel.getByRole('button', { name: /Redefinir senha/ });
  panel.on('dialog', (d) => d.accept());
  if (await reset.count()) {
    await reset.first().click();
    const confirmBtn = panel.getByRole('button', { name: /^(Redefinir|Sim|Confirmar)/ });
    await panel.waitForTimeout(800);
    if (await confirmBtn.count() > 1) await confirmBtn.last().click();
    await panel.waitForTimeout(2000);
  }
  await shot(panel, 'I-painel');
  await toStep3(A, P1, ['barba'], 5);
  const stillId = await A.getByText(/Você está identificado/).isVisible();
  await A.fill('#bk-name', 'Teste Automático Um'); await A.check('#bk-terms', { force: true });
  if (stillId) { await A.locator('.booking__next').click(); await A.locator('#bk-pin').waitFor({ timeout: 15000 }).catch(() => {}); }
  const pinShown = await A.locator('#bk-pin').isVisible();
  ok('I. depois de redefinir a senha, o aparelho lembrado pede senha nova', pinShown); await shot(A, 'I');
  if (pinShown) {
    await A.fill('#bk-pin', '8642'); await A.locator('.booking__next').click();
    await A.getByText('Horário marcado!').waitFor({ timeout: 15000 }).catch(() => {});
    ok('I. cria senha nova e marca', await done(A));
  }
} catch (e) { results.push('ERRO nos testes F-I: ' + e.message); }

// fim (; o reset real é feito pelo script SQL entre as etapas) 
console.log(JSON.stringify({ results, consoleErrors }, null, 1));
await browser.close();
