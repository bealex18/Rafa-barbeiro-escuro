import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AVALIACOES } from '../js/avaliacoes.js';
import { formatDataBR } from '../js/avaliacoesUI.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('avaliações: dados num lugar só, demo marcada como exemplo e sem link', () => {
  const { resumo, lista, urlAvaliar } = AVALIACOES;
  assert.deepEqual(resumo, { nota: 5, total: 187, ehExemplo: true });
  assert.equal(urlAvaliar, '');
  assert.ok(lista.length >= 8);
  for (const r of lista) {
    assert.ok(r.nome && r.texto, r.nome);
    assert.match(r.data, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(r.nota >= 1 && r.nota <= 5);
  }
  assert.equal(new Set(lista.map((r) => r.nome)).size, lista.length);
});

test('avaliações: data em dd/mm/aaaa', () => {
  assert.equal(formatDataBR('2026-12-05'), '05/12/2026');
  assert.equal(formatDataBR('2026-12-05T10:00:00Z'), '05/12/2026');
  assert.equal(formatDataBR(''), '');
});

test('avaliações: HTML acessível, traço bege e botão ghost', () => {
  const html = read('index.html');
  assert.match(html, /role="region" aria-label="Avaliações"/);
  assert.match(html, /aria-label="Avaliações anteriores"/);
  assert.match(html, /aria-label="Próximas avaliações"/);
  assert.match(html, /data-rv-exemplo>Avaliações de exemplo</);
  assert.match(html, /Avalie a gente no Google/);
  const car = read('css/carousel.css');
  assert.match(car, /scroll-snap-type: x mandatory/);
  assert.match(car, /prefers-reduced-motion: reduce\) \{\s*\.carousel__track \{\s*scroll-behavior: auto/);
  assert.match(read('js/carousel.js'), /prefers-reduced-motion: reduce/);
  const css = read('css/avaliacoes.css');
  assert.match(css, /--rv-beige: #d8cbb4/);
  assert.match(css, /\.rv__line \{[^}]*background: var\(--rv-beige\)/);
  const ui = read('js/avaliacoesUI.js');
  assert.match(ui, /rel', 'noopener noreferrer'/);
  assert.match(ui, /Demonstração: na versão real, este botão abre a página de avaliação do Google da barbearia\./);
  assert.match(ui, /5000/);
});
