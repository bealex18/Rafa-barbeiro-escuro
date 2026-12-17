# Casa Nobre Barbearia · demo de barbearia com vários barbeiros

Demonstração de site de agendamento e painel para uma barbearia com equipe.
Tudo roda no navegador (simulação local). Nada é enviado a servidor e nenhuma mensagem de WhatsApp sai sozinha.

- `/` site do cliente: serviços e combos, equipe, horários livres, galeria, avaliações de exemplo, mapa e agendamento em 4 etapas (serviço, barbeiro, horário, dados).
- `/painel/` painel da barbearia: PIN `1234` ou "Entrar na demo (1 clique)". Perfil de dono (casa toda) ou de cada barbeiro (só a própria agenda).
- `/termos/` termos simplificados.

Esta pasta é independente da demo Rafa Barbeiro (raiz do repositório). Nada da Rafa foi alterado.

## Rodar no computador

Sem build. Sirva a pasta com qualquer servidor estático (ES modules não funcionam em `file://`):

```bash
cd casa-nobre
python3 -m http.server 8765
```

Abra http://localhost:8765/ e http://localhost:8765/painel/.

Testes das regras e do repositório (Node 20+):

```bash
cd casa-nobre
npm test
```

## Trocar a identidade da casa

Tudo fica em `js/casa.config.js`. O HTML não tem o nome da casa escrito.

- `nome`, `nomeCurto`, `endereco`, `bairro`, `cidade`, `lat`, `lng`
- `logo`: `monograma` (texto do círculo) ou `arquivo` (caminho da imagem, ex. `assets/img/logo.webp`)
- `corMarca` e `corMarcaTexto`: cor dos botões principais. Não use amarelo: `#FFD400` é o status "novo pelo site".
- `horario`: dias abertos, abertura e fechamento
- `whatsapp` (só dígitos com 55) e `linkAvaliacao` (link do Google)
- `equipe`: nome, especialidade, fotos, pausas de cada barbeiro
- `servicos` e `combos`: duração e preço em centavos

Fotos da equipe: 4:5, até 900px de largura, em `assets/img/equipe/`.

## Como os dados funcionam

- `js/repo.js` é a única porta para os dados. Só ele usa `localStorage`.
- IDs UUID, datas ISO 8601 (`2026-12-17T14:00:00-03:00`), valores em centavos.
- Regras puras (horários livres, sobreposição, combos) em `js/regras.js`.
- Dados de exemplo em `js/seed.js`: refeitos a cada dia e pelo botão "Reiniciar demo".
- Relógio da demo: data de hoje, hora simulada 14:00 (domingo vira segunda, a casa fecha domingo).
- Plano para ligar ao Supabase: `SUPABASE-PLANO.md` (só documentação).

## Publicar na Vercel

Projeto novo na Vercel, apontando para este repositório:

1. Add New Project, importe o repositório.
2. Root Directory: `casa-nobre`.
3. Framework Preset: Other. Sem build command, sem output directory.
4. Deploy.

`vercel.json` e `.vercelignore` desta pasta escondem `tests/`, `README.md`, `SUPABASE-PLANO.md` e `package.json` do site publicado e marcam tudo como `noindex`.

## Créditos

Ver `assets/img/CREDITS.md`. Feito pela GBA Systems.
