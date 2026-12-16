// Guardas de conteúdo: decisões do dono do projeto que não podem regredir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../js/config.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const pages = ['index.html', 'painel/index.html', 'termos/index.html', '404.html'];
const jsFiles = readdirSync(join(root, 'js')).map((f) => `js/${f}`);
const shipped = [...pages, ...jsFiles].map((p) => [p, read(p)]);

test('noindex em todas as páginas e no netlify.toml', () => {
  for (const p of pages) assert.match(read(p), /<meta name="robots" content="noindex/, p);
  assert.match(read('netlify.toml'), /X-Robots-Tag = "noindex/);
});

test('package.json sem dependências, com type module e node --test', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts.test, 'node --test');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test('sem preços e flags padrão', () => {
  assert.equal(CONFIG.showPrices, false);
  for (const [p, src] of shipped) assert.ok(!/R\$\s?\d/.test(src), `preço em ${p}`);
  // valores em reais só no painel: o site do cliente não lê price nem formata moeda
  const site = read('js/site.js');
  assert.ok(!/\.price\b|formatBRL|currency/.test(site), 'site.js não mostra preço');
  assert.match(read('js/painel.js'), /formatBRL/);
  assert.match(read('js/config.js'), /Intl\.NumberFormat\('pt-BR', \{ style: 'currency', currency: 'BRL' \}\)/);
});

test('nada de recursos/textos proibidos', () => {
  const banned = [/monte seu corte/i, /\bquiz\b/i, /calculadora/i, /toalha quente/i, /gourmet/i, /\bluxo\b/i, /antes e depois/i, /antes\/depois/i];
  for (const [p, src] of shipped) for (const re of banned) assert.ok(!re.test(src), `${re} em ${p}`);
});

test('rótulos de honestidade presentes', () => {
  const site = read('index.html');
  assert.match(site, /Avaliações de exemplo/);
  assert.match(site, /Fotos ilustrativas/);
  assert.match(site, /Agenda simulada/);
  const painel = read('painel/index.html');
  assert.match(painel, /Valores de exemplo da demo/);
  assert.match(painel, /Nada é enviado automaticamente/);
  assert.match(read('js/painel.js'), /Agora · \$\{clock\.time\}\$\{clock\.simulated \? ' \(simulado\)' : ''\}/);
});

test('WhatsApp: clientes fictícios sem número; só o comercial usa número', () => {
  // Único número montado no código: o do cliente cadastrado, em waClientUrl (utils.js), com o 55 na frente.
  for (const [p, src] of shipped) {
    const numbered = src.replace(/wa\.me\/55\$\{p\}/g, '').match(/wa\.me\/\d/g);
    assert.equal(numbered, null, `wa.me com número fixo em ${p}`);
  }
  assert.equal(shipped.filter(([, src]) => /wa\.me\/55\$\{p\}/.test(src)).map(([p]) => p).join(), 'js/utils.js');
  assert.match(read('js/painel.js'), /waShareUrl\(/);
  assert.match(read('js/painel.js'), /rel: 'noopener noreferrer'/);
});

test('fotos: WebP ≤ 150 KB, width/height, lazy (menos a logo do topo) e alt', () => {
  for (const f of readdirSync(join(root, 'assets/img')).filter((f) => /\.(webp|jpe?g|png)$/i.test(f))) {
    assert.match(f, /\.webp$/, `${f} deveria ser WebP`);
    assert.ok(statSync(join(root, 'assets/img', f)).size <= 150 * 1024, `${f} passa de 150 KB`);
  }
  const imgs = read('index.html').match(/<img[\s\S]*?\/>/g);
  assert.ok(imgs.length >= 2 && imgs.length <= 5); // logos do topo + barbeiro (a galeria vem da config)
  for (const tag of imgs) {
    assert.match(tag, /width="\d+"/);
    assert.match(tag, /height="\d+"/);
    assert.match(tag, /alt="[^"]{15,}"/);
    if (/logo/.test(tag)) assert.ok(!tag.includes('loading="lazy"'));
    else assert.match(tag, /loading="lazy"/);
  }
});

test('nome/bairro só entram como texto (sem innerHTML no código)', () => {
  for (const [p, src] of shipped.filter(([p]) => p.endsWith('.js'))) assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(src), p);
});

test('a interface não acessa localStorage diretamente', () => {
  for (const p of ['js/site.js', 'js/painel.js', 'js/ui.js']) assert.ok(!/localStorage/.test(read(p)), p);
});

test('o barbeiro tem foto e slogan; cada profissional tem foto (arquivo existe, ≤ 150 KB) e alt', () => {
  for (const b of CONFIG.barbers) {
    assert.ok(b.photo && b.photoAlt && b.photoAlt.length > 10, b.id);
    assert.ok(statSync(join(root, b.photo)).size <= 150 * 1024, b.photo);
  }
  assert.match(read('index.html'), /id="barber-photo"/);
  assert.match(read('index.html'), /id="barber-slogan"/);
  for (const b of CONFIG.barbers.filter((x) => x.cutout)) assert.ok(statSync(join(root, b.cutout)).size <= 150 * 1024, b.cutout);
  assert.ok(CONFIG.barbers.every((b) => b.slogan && b.slogan.length > 10));
  assert.match(read('js/painel.js'), /sched__avatar/);
});

test('amarelo só nos botões de agendar e vermelho só no painel', () => {
  const siteCss = read('css/site.css');
  assert.ok(!/var\(--red\)/.test(siteCss), 'site.css não usa vermelho');
  const yellowUses = (siteCss.match(/var\(--yellow\)/g) || []).length;
  assert.equal(yellowUses, 0, 'site.css não usa amarelo fora de .btn--primary (base.css)');
});

test('botão "Painel do barbeiro" no topo controlado por demo.showPanelLink', () => {
  assert.equal(CONFIG.demo.showPanelLink, true);
  const ui = read('js/ui.js');
  assert.match(ui, /showPanelLink !== false/);
  assert.match(ui, /Painel do barbeiro/);
  // a barra não recolhe mais ao rolar
  assert.ok(!/is-collapsed/.test(ui));
  // o link não fica escrito no HTML do site: só aparece pela barra (some com a flag false)
  for (const p of ['index.html', 'js/site.js', '404.html']) assert.ok(!/painel\//.test(read(p)), p);
});

test('"Reiniciar demo" fica na barra do topo, com confirmação, no site e no painel', () => {
  const ui = read('js/ui.js');
  assert.match(ui, /id: 'reset-demo'/);
  assert.match(ui, /window\.confirm\(/);
  assert.match(read('js/site.js'), /mountDemoBanner\(\{[^)]*onReset/);
  assert.match(read('js/painel.js'), /mountDemoBanner\(\{[^)]*onReset/);
  const html = read('painel/index.html');
  assert.ok(!/id="config"|Configurações/.test(html), 'bloco e botão de configurações saíram');
});

test('topo mostra o espaço da logo, não foto de pessoa', () => {
  const html = read('index.html');
  assert.match(html, /assets\/img\/logo-rafa\.webp/);
  assert.match(html, /assets\/img\/logo\.svg/); // espaço "Sua logo" quando o nome vem por ?nome=
  assert.ok(!/hero-corte-perfil/.test(html));
});

test('galeria vem da config: fotos com src, alt, tamanho e legenda opcional; arquivos existem', () => {
  assert.ok(CONFIG.gallery.length >= 6);
  assert.deepEqual(CONFIG.gallery.slice(0, 3).map((g) => g.src), ['assets/img/galeria/galeria-01.webp', 'assets/img/galeria/galeria-02.webp', 'assets/img/galeria/galeria-03.webp']);
  const html = read('index.html');
  assert.match(html, /id="gallery-title"[^>]*>Galeria</);
  assert.ok(!/Modelos de corte/.test(html));
  assert.match(html, /aria-label="Fotos anteriores"/);
  assert.match(html, /aria-label="Próximas fotos"/);
  assert.ok(!/Todo tipo de cabelo/.test(html));
  for (const g of CONFIG.gallery) {
    assert.match(g.src, /^assets\/img\/.+\.webp$/);
    assert.ok(statSync(join(root, g.src)).size <= 150 * 1024, g.src);
    assert.ok(g.alt.length > 15, g.src);
    assert.ok(g.width > 0 && g.width <= 900 && g.height > g.width, `${g.src}: retrato, até 900px`);
    assert.ok(g.label == null || typeof g.label === 'string', g.src);
  }
  assert.equal(new Set(CONFIG.gallery.map((g) => g.src)).size, CONFIG.gallery.length);
  assert.match(html, /id="gallery"/);
  const site = read('js/site.js');
  assert.match(site, /loading: 'lazy'/);
  assert.match(site, /g\.label \? h\('span'/);
  assert.match(site, /setupCarousel\(list\.closest\('\[data-carousel\]'\)\)/);
  assert.match(read('css/escuro.css'), /\.gallery img \{[^}]*filter: grayscale\(1\)/);
  // fotos da outra demo (barbearia) não entram aqui
  for (const old of ['corte-lateral', 'corte-cacheado.webp', 'corte-crespo.webp']) assert.ok(!CONFIG.gallery.some((g) => g.src.includes(old)), old);
});

test('só 3 serviços, nesta ordem', () => {
  assert.deepEqual(CONFIG.services.map((s) => s.name), ['Corte', 'Barba', 'Sobrancelha']);
});

test('palavras removidas não aparecem no código de produção', () => {
  const css = readdirSync(join(root, 'css')).map((f) => [`css/${f}`, read(`css/${f}`)]);
  const banned = [/pezinho/i, /degrad[eê]/i, /anivers[aá]rio/i, /fidelidade/i, /corte-barba/i, /simulateTimePassage/];
  for (const [p, src] of [...shipped, ...css]) for (const re of banned) assert.ok(!re.test(src), `${re} em ${p}`);
});

test('topo sem bairro nem cidade; bairro só no rodapé', () => {
  const html = read('index.html');
  const top = html.slice(html.indexOf('<header class="topbar">'), html.indexOf('<!-- Serviços -->'));
  assert.ok(!/Méier|Rio de Janeiro|data-brand="place"/.test(top));
  assert.match(html, /id="footer-address"/);
});

test('painel: cartões do mês, busca e sem simulação/aniversariantes/fidelidade', () => {
  const html = read('painel/index.html');
  assert.match(html, /id="values-open"/);
  assert.match(html, /id="values-dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="values-title"/);
  assert.ok(!/id="finance"|Resumo do mês/.test(html), 'o resumo solto saiu (agora é a janela Valores)');
  assert.match(html, /id="search-input"/);
  assert.match(html, /Buscar cliente/);
  assert.ok(!/sim-advance|bday-list|loyalty-toggle|Simulação didática/.test(html));
  const js = read('js/painel.js');
  const valores = read('js/valores.js');
  for (const t of ['Atendimentos no mês', 'Arrecadado no mês', 'A receber', 'Arrecadado por dia', 'Por pedido', 'Histórico', 'Ver mais', 'Atendido, já recebido', 'Agendado, a receber', 'Cancelou ou faltou']) assert.ok(valores.includes(t), t);
  assert.ok(!/Por serviço/.test(valores));
  for (const t of ['Nenhum cliente encontrado', 'Limpar']) assert.ok(js.includes(t) || html.includes(t), t);
  assert.match(read('css/painel.css'), /#34d399/i);
  assert.match(read('css/painel.css'), /#ffd400/i);
});

test('arquivos versionados: todo CSS/JS local leva o mesmo ?v= (navegador nunca mistura versões)', () => {
  const versions = new Set();
  for (const p of pages) {
    for (const m of read(p).matchAll(/(?:href|src)="[^"]*\/?(?:css|js)\/[\w-]+\.(?:css|js)(\?v=\w+)?"/g)) {
      assert.ok(m[1], `${p}: ${m[0]} sem ?v=`);
      versions.add(m[1]);
    }
  }
  for (const f of jsFiles) {
    for (const m of read(f).matchAll(/from '(\.\/[\w-]+\.js)(\?v=\w+)?'/g)) {
      assert.ok(m[2], `${f}: import ${m[1]} sem ?v=`);
      versions.add(m[2]);
    }
  }
  assert.equal(versions.size, 1, `versões diferentes: ${[...versions]}`);
  assert.match(read('netlify.toml'), /Cache-Control = "public, max-age=0, must-revalidate"/);
});

test('aviso de carregamento e render protegido em cada seção', () => {
  for (const p of ['index.html', 'painel/index.html']) assert.match(read(p), /boot-error/, p);
  const site = read('js/site.js');
  for (const sel of ['#service-list', '#gallery', '#hero-slots']) assert.ok(site.includes(`safeRender('${sel}'`), sel);
  const painel = read('js/painel.js');
  for (const sel of ['#kpis', '#absent-list', '#search-results', '#values-body']) assert.ok(painel.includes(`safeRender('${sel}'`), sel);
  assert.match(painel, /safeRender\(mobileAgenda\.matches \? '#sched-list' : '#sched'/);
  assert.match(read('js/ui.js'), /Não foi possível carregar/);
});

test('valores só no painel: o site não importa a janela Valores', () => {
  assert.ok(!/valores\.js|getValues/.test(read('js/site.js')));
});

test('selo "Desenvolvido por GBA Systems" e link "Termos de serviço" em todas as páginas', () => {
  for (const p of pages) {
    const html = read(p);
    assert.match(html, /data-gba-footer/, `${p}: lugar do selo no rodapé`);
    assert.match(html, /css\/gba\.css/, `${p}: CSS do selo`);
  }
  // cada página monta o componente
  for (const f of ['js/site.js', 'js/painel.js', 'js/termos.js']) assert.match(read(f), /mountGbaFooter\(/, f);
  assert.match(read('404.html'), /mountGbaFooter\(/);
  const gba = read('js/gba.js');
  assert.match(gba, /Desenvolvido por /);
  assert.match(gba, /GBA Systems/);
  assert.match(gba, /Termos de serviço/);
  assert.match(gba, /target: '_blank', rel: 'noopener noreferrer'/);
  assert.match(gba, /Vi a demo da \$\{shopName\} e quero saber mais/);
  assert.match(gba, /#2dd4bf/i);
  assert.ok(existsSync(join(root, 'assets/brand/GBA_instagram.png')), 'logo salva em assets/brand');
  const css = read('css/gba.css');
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.ok(!/position:\s*fixed/.test(css), 'selo no rodapé, não fixo na tela');
});

test('selo: sem WhatsApp comercial não é link; com número abre em nova aba', async () => {
  const { gbaSalesUrl } = await import('../js/gba.js');
  assert.equal(gbaSalesUrl('', 'Rafa Barbeiro'), '');
  assert.equal(gbaSalesUrl('55 21 99999-0000', 'Rafa Barbeiro'), `https://wa.me/5521999990000?text=${encodeURIComponent('Vi a demo da Rafa Barbeiro e quero saber mais')}`);
});

test('página de termos: modelo editável, LGPD, WhatsApp opcional e aviso de exemplo', () => {
  const html = read('termos/index.html');
  for (const t of ['Modelo de exemplo da demonstração.', 'A barbearia deve revisar antes de usar.', 'Atrasos', 'Cancelamento', 'LGPD', 'apagar seus dados', 'SAIR', 'Responsabilidades', 'Contato', 'Última atualização', 'Sistema desenvolvido por GBA Systems']) assert.ok(html.includes(t), t);
  assert.match(html, /data-brand="name"/);
  assert.match(read('js/termos.js'), /lateToleranceMin/);
  assert.equal(typeof CONFIG.terms.cancelNoticeHours, 'number');
});

test('agendamento: WhatsApp obrigatório no passo 1, termos obrigatórios e consentimento opcional', () => {
  const site = read('js/site.js');
  assert.ok(!/'Opcional\./.test(site), 'o WhatsApp não é mais opcional');
  assert.match(site, /required: true/);
  assert.match(site, /const step1Ready = \(\) => Boolean\(normalizePhone\(state\.lookup\)\) && state\.services\.length > 0/);
  assert.match(site, /Li e aceito os /);
  assert.match(site, /Termos de Serviço/);
  assert.match(site, /target: '_blank', rel: 'noopener noreferrer', text: 'Termos de Serviço'/);
  assert.match(site, /Aceito receber avisos desta barbearia pelo WhatsApp/);
  assert.match(site, /acceptTerms: state\.acceptTerms/);
  assert.match(site, /consentWhatsapp: state\.consentWhatsapp/);
  assert.match(site, /Testar com \$\{CONFIG\.demo\.sampleClientPhone\} \(cliente de exemplo, senha \$\{CONFIG\.demo\.sampleClientPin\}\)/);
});

test('aviso ao barbeiro: botão no fim, sem número na demo e rotulado como simulação', () => {
  const site = read('js/site.js');
  assert.match(site, /Avisar o barbeiro no WhatsApp/);
  assert.match(read('js/utils.js'), /Novo agendamento: \$\{clientName\}/);
  assert.match(site, /barberNoticeText\(/);
  assert.match(site, /Simulação/);
  assert.match(site, /Na versão real abre a conversa com o WhatsApp do barbeiro/);
  assert.equal(CONFIG.barbers[0].whatsapp, '');
  assert.match(read('js/painel.js'), /Notificação no painel \(simulação\)/);
});

test('cores de status: novo em amarelo, cinza claro no lugar do branco, legenda no painel', () => {
  const css = read('css/escuro.css');
  assert.match(css, /--paper: #d4d7dc/i);
  assert.match(css, /--st-done: #34d399/i);
  assert.match(css, /--st-lost: #ef4444/i);
  assert.match(css, /--st-new: #ffd400/i);
  assert.ok(!/class: 'tag tag--red', text: 'Novo'/.test(read('js/painel.js')), 'Novo não é mais vermelho');
  const html = read('painel/index.html');
  for (const t of ['Atendido, já recebido', 'Agendado, a receber', 'Cancelou ou faltou', 'Novo pelo site']) assert.ok(html.includes(t), t);
});

test('animações novas respeitam prefers-reduced-motion', () => {
  const css = read('css/escuro.css');
  assert.ok((css.match(/prefers-reduced-motion: reduce/g) || []).length >= 2);
  assert.match(read('js/motion.js'), /prefers-reduced-motion: reduce/);
  assert.match(read('js/painel.js'), /is-found-static/);
  assert.match(read('js/painel.js'), /navigator\.vibrate\?\.\(60\)/);
});
