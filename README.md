# Site + Painel para Barbeiro Autônomo · demonstração comercial

Demonstração B2B para o barbeiro que trabalha sozinho: uma cadeira, um barbeiro. Mesma base, ideias e paleta da versão "barbearia de bairro" (pasta `cadeira-um-astryx`), adaptada para uma pessoa só. Pensada para abrir pelo link do WhatsApp, no celular. O barbeiro da demo é fictício: **Rafa Barbeiro**, Méier, Rio de Janeiro.

- **Site do cliente** (`/`): a **logo no topo** (espaço "Sua logo" na demo, arquivo `assets/img/logo.svg`), o botão "Agendar meu horário" e os próximos horários livres; depois serviços (sem preço), **Seu barbeiro** (foto do barbeiro e o slogan embaixo, no lugar de "Equipe"), "Modelos de corte" (fotos ilustrativas), depoimentos de exemplo e endereço. Agendamento em 3 passos **sem escolha de profissional** (serviços, horário, seus dados): WhatsApp **obrigatório** no passo 1 (reconhece quem já veio), até 3 serviços num horário só, aceite obrigatório dos **Termos de Serviço** e consentimento opcional para avisos pelo WhatsApp. Na confirmação, o botão **"Avisar o barbeiro no WhatsApp"**. No rodapé de todas as páginas: link **Termos de serviço** (nova aba) e o selo **Desenvolvido por GBA Systems**.
- **Painel do barbeiro** (`/painel/`, tela "Minha agenda"): **oculto para o cliente**. O site não tem nenhum link para ele. Para entrar fácil:
  - salve `/painel/` nos favoritos ou use "Adicionar à tela inicial" no celular (o painel tem `manifest.webmanifest` e vira um ícone "Minha agenda");
  - marque **Manter conectado neste celular** para não digitar o PIN toda vez (**Sair** desliga).
  - PIN da demo **1234** (ou "Entrar na demo (1 clique)"). Janela **Valores** (cartões do mês, arrecadado por dia, por pedido e histórico), **busca por cliente** (o cartão encontrado pisca em vermelho), resumo do dia, **agenda** (tabela no computador, lista de cartões no celular), encaixe, concluir/falta/cancelar e clientes sumidos. **Reiniciar demo** fica na barra de demonstração do topo.

### Visual (v2, "mais simples")

Preto, branco e cinza. O amarelo aparece só nos botões de agendar; o vermelho só no painel, para alerta e "Novo". Fotos em preto e branco. Sem efeitos de rolagem. Decisões em `docs/BRIEF.md`.

O que o produto promete: agendamento pelo celular, cliente reconhecido quando volta, horário marcado é horário atendido (sem fila) e barbeiro que recupera clientes sumidos.

---

## Serviços e valores (preço por combinação)

Só 3 serviços, nesta ordem, em `services` no `js/config.js` (Corte 30 min, Barba 25 min, Sobrancelha 10 min). O preço de exemplo é **por combinação**, na tabela `comboPrices` (editável). O combo sai mais barato que a soma:

| Combinação | Valor de exemplo |
|---|---|
| Corte | R$ 40 |
| Barba | R$ 30 |
| Sobrancelha | R$ 15 |
| Corte + Barba | R$ 60 |
| Corte + Sobrancelha | R$ 50 |
| Barba + Sobrancelha | R$ 40 |
| Corte + Barba + Sobrancelha | R$ 70 |

- A chave da tabela é a lista ordenada dos serviços (`'corte+barba'`): a ordem em que o cliente marca não muda o preço. Combinação que faltar na tabela vale a soma dos `price` de cada serviço.
- O cliente marca **1, 2 ou os 3** no mesmo agendamento (`maxServicesPerBooking: 3`). A duração é a soma e o horário só aparece se a soma inteira couber. O agendamento guarda `services`, `duration` e `price` (o da tabela).
- **Os valores aparecem só no painel**, rotulados "Valores de exemplo da demo". O site do cliente não mostra preço (`showPrices: false`).

## Sistema de cores

Vale para o painel e a janela Valores, sempre com legenda na tela:

| Cor | Significa |
|---|---|
| Verde `#34D399` | Atendido, já recebido |
| Cinza (`#9CA3AF`; cartões em `#D4D7DC`) | Agendado, a receber |
| Vermelho `#EF4444` | Cancelou ou faltou (valor riscado, fora dos totais) |
| Amarelo `#FFD400` | Novo pelo site (e destaques da marca) |

O cinza claro dos cartões e dos botões claros do painel é o token `--paper` em `css/escuro.css` (texto `#111`, contraste 13:1).

## Botão "Painel do barbeiro" e "Reiniciar demo" (barra do topo)

A barra de demonstração fica fixa no topo de todas as páginas, sem recolher ao rolar. Ela tem **Reiniciar demo** (com confirmação, no site e no painel) e, no site e nos termos, **Painel do barbeiro** (no celular, "Painel"). Dentro do painel, o botão vira "Site do cliente".

Controle em `js/config.js`: `demo.showPanelLink: true`. **Na versão final, use `false`**: o botão some e o painel só abre pelo endereço `/painel/` e pela senha.

## Encaixe pelo painel ("+ Encaixar")

Quando o barbeiro toca em **+ Encaixar** num horário livre, abre uma janela (no celular, folha em tela cheia que sobe de baixo, com o botão de salvar fixo no rodapé):

- **Serviços** Corte, Barba e Sobrancelha em cartões que marcam e desmarcam (1 a 3, contador "2 de 3"). Ao menos 1 fica sempre marcado.
- **Ao vivo:** pedido, duração total, horário de início e fim, e o valor da **mesma tabela `comboPrices`** do site.
- **Valor cobrado:** vem com o preço da combinação e pode ser alterado (desconto). O agendamento guarda `price` (tabela) e `priceFinal` (cobrado). **Todos os totais usam `priceFinal`.**
- **Cliente:** nome obrigatório (sugere clientes que já vieram) e WhatsApp **opcional**. O WhatsApp obrigatório vale só para o agendamento do site.
- **"Já atendido agora"** (desligado por padrão, só hoje): o agendamento nasce `atendido` e entra em "Arrecadado".
- **Barbeiro:** o da coluna tocada; a escolha aparece quando há mais de um.
- **Quem manda na agenda é o barbeiro.** O encaixe nunca é recusado por horário: pode passar do próximo cliente, atravessar o almoço, passar do fim do expediente ou sobrepor outro agendamento. A janela só mostra uma nota neutra ("Vai até 14:25, passando do horário de Fulano (14:00). Será salvo mesmo assim."). "Salvar encaixe" só fica desativado sem serviço, sem nome ou com valor inválido.
- **Sobreposição na agenda:** nada é escondido nem cancelado. No computador, os sobrepostos ficam lado a lado na mesma célula; no celular, empilhados. Cada um leva a etiqueta **Sobreposto** e pode ser concluído, marcado como falta ou cancelado sozinho.

Por dentro, o encaixe usa o **mesmo** `createAppointment` do site, com `source: 'painel'`, que dispensa só a checagem de conflito. O site envia sempre `source: 'site'`, e qualquer origem diferente de `'painel'` revalida tudo (expediente, almoço, outros agendamentos e duração inteira). O encaixe bloqueia todos os horários que a duração cobre, e o site não consegue marcar neles. Na agenda e no Histórico ele aparece com a etiqueta **Encaixe**, com os serviços e o valor.

**Migração (`schemaVersion` 4):** dados salvos no mesmo dia por versões anteriores são corrigidos ao carregar. Serviço único (`serviceId`/`service`) ou `serviceIds` viram `services`; preço e duração faltando vêm da tabela; `priceFinal` faltando recebe o preço de tabela; `source: 'encaixe'` vira `'painel'`. Agendamento sem serviço identificável é descartado (nunca fica com valor zero). Se nada sobrar, a demo volta ao cenário inicial.

## Bolinha de agendamento novo (abas de dia da agenda)

Quando um cliente marca pelo site, o quadradinho do dia no painel ganha uma **bolinha vermelha com o número** (no canto superior direito, metade para fora da borda; 22px no computador, 24px no celular) de agendamentos novos ainda não vistos ("1", "2"... acima de 9, "9+"). Com o painel aberto (em outra aba ou aparelho com o mesmo armazenamento), ela aparece na hora pela sincronização existente (`storage`, `visibilitychange`, `focus`, `pageshow`) e pulsa uma vez (sem pulsar com movimento reduzido).

- **Some só ao clicar.** Abrir o dia, trocar de aba ou recarregar **não** apaga a bolinha. Ela desce 1 quando o barbeiro clica no agendamento novo (o cartão tem um pontinho vermelho no canto até ser clicado), quando escolhe o cliente na busca ou quando chega pelo link do agendamento (`/painel/?ag=<id>`). O "visto" fica salvo.
- **Conta** só agendamentos do site (`source: 'site'`) com `seenByBarber: false` e status `marcado`. Encaixe do barbeiro nunca conta; concluir, faltar ou cancelar tira da contagem.
- **Vários barbeiros:** as abas de dia mostram os novos do barbeiro selecionado, e cada aba de barbeiro mostra o total dele.
- **Início e "Reiniciar demo":** sem bolinhas (tudo visto). Dados antigos (`schemaVersion` 5) são migrados como vistos.
- Contagem em funções puras de `js/insights.js`: `unseenCountByDay(appointments, barberId)`, `unseenCountByBarber`, `badgeText`. O store marca com `markAppointmentSeen(id)`.

## Painel: janela "Valores" e busca

- Botão **Valores** no cabeçalho do painel (no celular, também "Ver valores do mês" em destaque no topo). Abre uma janela (tela cheia no celular, ~960px no computador) com o título "Valores de [mês]" e a etiqueta "Valores de exemplo da demo":
  - **Atendimentos no mês** (neutro), **Arrecadado no mês** (verde) e **A receber** (cinza: `marcado` de hoje em diante; cancelado e falta não contam).
  - **Arrecadado por dia**: barras empilhadas, verde para o recebido e cinza para o agendado, com o dia de hoje em destaque e dica ao passar o mouse, focar ou tocar.
  - **Por pedido**: só as combinações que de fato foram pedidas (atendidas no mês ou agendadas), em barras horizontais: atendidos, agendados, valor unitário, total e percentual. Ordem: maior faturamento.
  - **Histórico**: todos os agendamentos, do mais recente ao mais antigo, com filtros Todos / Atendidos / Agendados / Cancelados e faltas (contagem e total de cada), legenda das cores, rolagem interna e "Ver mais" a cada 20.
  - Cada bloco tem estado vazio. Os gráficos têm tabela oculta para leitor de tela. Fecha no X, no Esc e clicando fora; trava a rolagem do fundo e devolve o foco ao botão. Com a janela aberta, os números mudam na hora quando um atendimento muda.
- Os cálculos ficam em `js/insights.js` (`computeFinance`, `financeByDay`, `financeByCombo`, `appointmentHistory`, `filterHistory`); a janela é desenhada por `js/valores.js`.
- **Buscar cliente**: filtra por nome (parte do nome, sem diferenciar maiúsculas nem acentos) e lista os agendamentos com dia, horário, serviços, barbeiro e situação. Tocar num resultado leva a agenda para aquele dia e destaca o horário. **Limpar** volta para hoje.
- Layout: no computador, à esquerda os cartões do dia e a agenda; à direita, busca, clientes sumidos e configurações. No celular, uma coluna: Valores, cartões do dia, busca, agenda, sumidos, configurações. Todos os cartões no tema escuro.

## Cache e arquivos versionados (importante ao editar)

Todo CSS e JS local é carregado com `?v=N` (hoje `?v=8`) (nos `<link>`/`<script>` do HTML e em cada `import` dos módulos). **Ao publicar qualquer mudança, suba o N em todos os arquivos** (um teste confere que estão iguais). Sem isso, o navegador pode reaproveitar um arquivo antigo em cache junto com outro novo e a página quebra. No Netlify, `netlify.toml` também manda revalidar CSS e JS.

Se mesmo assim o JavaScript não subir, a página mostra um aviso com **Recarregar** e **Reiniciar demo** em vez de ficar vazia, e cada seção (horários, serviços, galeria, agenda, cartões, sumidos, Valores) mostra "Não foi possível carregar" com **Reiniciar demo** se falhar sozinha. Dados salvos fora do formato atual voltam ao cenário inicial.

### O que saiu

- Os outros 3 serviços antigos (só ficaram Corte, Barba e Sobrancelha).
- No painel: a lista de aniversários (e o selo na agenda), a "simulação de passagem de tempo" (o cartão e `simulateTimePassageForDemo` no `DataStore`) e o cartão de pontos opcional. O botão e o bloco de Configurações também saíram: **Reiniciar demo** foi para a barra do topo. Os clientes sumidos já aparecem no cenário (3 clientes com mais de 30 dias sem vir).
- No topo do site: o bairro e a cidade. A localização ficou só nos depoimentos e no endereço do rodapé (`?bairro=` continua valendo lá).
- O `schemaVersion` subiu para 2: navegadores com dados antigos recomeçam o cenário sozinhos.

## Visual escuro (branch `visual-escuro`)

Todo o tema escuro está em `css/escuro.css`, carregado depois dos outros CSS no site e no painel. Para voltar ao visual claro, basta tirar a linha `<link rel="stylesheet" href="css/escuro.css" />` do `index.html` e do `painel/index.html`. Paleta em variáveis no topo do arquivo (`--bg-0`, `--bg-1`, `--line`, `--text`, `--text-dim`, `--accent`, `--danger`, `--paper`). O modal de agendamento continua claro (fluxo não alterado).

## Rodar e testar

Sem build e sem dependências.

```bash
python3 -m http.server 8138
# abra http://localhost:8138/ e http://localhost:8138/painel/
```

No Windows, se `python3` não existir, use `python -m http.server 8138`.

Testes (Node 18 ou mais novo, só `node:test`):

```bash
npm test
```

Os testes cobrem: disponibilidade com sobreposição pela duração inteira, "Qualquer barbeiro" com desempate, `demoToday` em dia aberto e fechado, normalização de WhatsApp, sanitização de `?nome=`/`?bairro=`, `encodeURIComponent` da mensagem comercial, transições de estado, KPIs e histórico, soma de serviços (1 a 3) e bloqueio de horários, números do mês, busca por nome, reconhecimento do cliente com vários serviços, `schemaVersion`, `resetDemo`, fallback do storage e guardas de conteúdo (noindex, sem preço, sem termos proibidos, fotos dentro do limite, WhatsApp sem número para clientes fictícios).

### Roteiro para apresentar (2 minutos)

1. No celular, toque em **Agendar meu horário**. No passo 1, toque em "Testar com (21) 99999-0000": aparece "Bem-vindo de volta, João! Seu último serviço foi Corte + Barba com Rafa. Quer repetir?".
2. Toque em **Repetir Corte + Barba**: os dois serviços vêm marcados e só aparecem horários em que os 55 minutos cabem inteiros. Continue e confirme. (Sem o atalho, dá para marcar os 3 serviços: "3 de 3 selecionados · Total: 65 min".)
3. Abra `/painel/` (o site do cliente não mostra o caminho) e toque em **Entrar na demo (1 clique)**. O horário aparece na tabela com borda vermelha e a etiqueta **NOVO**.
4. Toque no atendimento e em **Concluir atendimento**: o resumo do dia e o **Arrecadado no mês** mudam na hora, e o atendimento entra no histórico do cliente.
5. Em **Buscar cliente**, digite "joao": aparecem os horários do João; toque num deles e a agenda vai para aquele dia.
6. Em **Clientes sumidos**, **Chamar no WhatsApp** abre o WhatsApp com a mensagem pronta e sem destinatário.
7. Na tabela, **+ Encaixar** numa célula livre (horários antes das 09:30 simuladas não aceitam encaixe).

### Agenda em tabela (painel)

- Linhas de 30 em 30 minutos e uma coluna só, a do barbeiro (foto, nome e quantos marcados). Um atendimento ocupa as linhas da sua duração (Corte + Barba, 55 min, às 09:30 ocupa 09:30 e 10:00).
- A linha "Agora · 09:30 (simulado)" fica marcada em vermelho; o almoço aparece em cinza.
- Cancelado e falta: nome riscado, etiqueta fora do risco, e a célula continua aceitando encaixe.
- Sem filtro de barbeiro (só existe um). Com mais de um barbeiro em `barbers`, o filtro e as colunas voltam sozinhos.
- Tocar num atendimento abre o detalhe com WhatsApp, histórico e as ações.

Para voltar ao começo: **Reiniciar demo** na barra do topo (site ou painel).

---

## Personalizar pelo link: `?nome=` e `?bairro=`

```
https://seu-site.netlify.app/?nome=Barbearia%20do%20Jo%C3%A3o&bairro=Tijuca
```

| Parâmetro | Efeito | Limite |
|---|---|---|
| `nome` | Nome da barbearia no site, no painel e na mensagem comercial | 28 caracteres |
| `bairro` | Bairro mostrado no topo (com bairro próprio, a cidade do config some) | 24 caracteres |

- Entra sempre como texto puro (`textContent`), nunca como HTML.
- Caracteres de controle e invisíveis são removidos, espaços repetidos viram um, e o excesso é cortado no fim de uma palavra.
- Vazio ou inválido: usa o valor do `js/config.js`.
- Fica salvo em `sessionStorage` (na aba). Um link novo com parâmetros sobrescreve o anterior (o que faltar volta ao padrão).
- Vai junto nos links entre `/` e `/painel/` (barra de demonstração e "Ver esse agendamento no Painel do Barbeiro").

## Avisos por WhatsApp (o que é real e o que é simulação)

- **Fim do agendamento:** o botão **"Avisar o barbeiro no WhatsApp"** abre o WhatsApp com a mensagem pronta ("Novo agendamento: nome, serviços, dia e hora, WhatsApp do cliente"). O cliente é quem toca em enviar. Com `barbers[0].whatsapp` preenchido (só dígitos com 55 e DDD), abre a conversa com o barbeiro. **Vazio (caso da demo)**, abre sem destinatário e mostra "Simulação: na versão real abre a conversa com o WhatsApp do barbeiro".
- **No painel:** quando chega um agendamento novo do site (outra aba, evento `storage`), aparece um aviso amarelo "Notificação no painel (simulação)" e o selo **Novo** no cartão.
- **Fora desta versão:** a notificação **automática** no WhatsApp do barbeiro (sem ninguém tocar em enviar) exige um backend e a **API oficial do WhatsApp Business**, com custo por mensagem e consentimento de quem recebe.

## Termos de Serviço (`/termos/`)

Página própria (`termos/index.html` + `js/termos.js`), no mesmo tema, aberta em nova aba pelo link do rodapé e pela caixa "Li e aceito os Termos de Serviço" no último passo do agendamento. É um **modelo de exemplo**: a barbearia deve revisar antes de usar (o aviso está no topo da página). Usa o nome de `?nome=` e as regras de `terms` no `js/config.js`: tolerância de atraso (`lateToleranceMin`), antecedência para cancelar (`cancelNoticeHours`) e data da última atualização (`updatedAt`). A escolha "Aceito receber avisos desta barbearia pelo WhatsApp" (opcional, desmarcada) fica salva como `consentWhatsapp` no agendamento e no cliente.

## Selo "Desenvolvido por GBA Systems"

Componente reaproveitável: `js/gba.js` + `css/gba.css`. Em qualquer página (ou outra demo), coloque `<div data-gba-footer></div>` no fim do rodapé, carregue `css/gba.css` e chame `mountGbaFooter({ branding, base })`. Ele desenha o link **Termos de serviço** e o selo no canto inferior direito, no rodapé (não fixo na tela). Ao passar o mouse ou tocar, o selo sobe, o texto ganha destaque e as 3 barras da logo crescem em sequência (desligado com `prefers-reduced-motion`). Se `contact.salesWhatsapp` estiver preenchido, o selo abre o WhatsApp comercial em nova aba com "Vi a demo da [nome] e quero saber mais"; vazio, não é link. A logo original está em `assets/brand/GBA_instagram.png`; o selo usa a mesma logo em SVG para animar as barras.

## Configurar o WhatsApp comercial

Em `js/config.js`:

```js
contact: {
  salesWhatsapp: '5521999999999', // só dígitos, com 55 e DDD
},
```

É o **único número real** do projeto. Ele alimenta o botão **"Quero para o meu atendimento"** da barra de demonstração (no computador) e o selo da GBA Systems no rodapé, com mensagem pronta que inclui o nome vindo de `?nome=` (codificada com `encodeURIComponent`). **Hoje está vazio, então o botão fica oculto.** Preencha antes de mandar o link.

Os botões de WhatsApp dos clientes fictícios (painel) e o do rodapé abrem `https://wa.me/?text=...` **sem número**: quem envia escolhe o contato.

## Trocar as fotos

As fotos ficam em `assets/img/` e os créditos em `assets/img/CREDITS.md`.

| Arquivo | Uso | Tamanho |
|---|---|---|
| `logo.svg` | Topo do site: espaço "Sua logo". Troque pela logo da barbearia (SVG, PNG ou WebP quadrado; se mudar o nome, ajuste o `src` no `index.html`) | quadrada, 400×400 ou maior |
| `corte-liso-perfil.webp`, `corte-cacheado-topo.webp`, `corte-crespo-capa.webp` | "Modelos de corte": social liso, cacheado no topo e crespo baixo. Ficam em `gallery` no `js/config.js` (`src`, `alt`, `label`) | 600×800 |
| `barbeiro-solo.webp` | Recorte de fundo transparente da seção "Seu barbeiro" (pode ser `.png` com transparência). Caminho em `barbers[0].cutout` no `js/config.js` | ~760 de largura, ≤ 150 KB |
| `barbeiro-rafa.webp` | Avatar quadrado do barbeiro no painel. Caminho, `alt` e slogan ficam em `barbers[0]` (`photo`, `photoAlt`, `slogan`) | 480×480 |

Para trocar a galeria, edite `gallery` no `js/config.js`: cada item tem `src` (caminho), `alt` (descrição) e `label` (Liso, Cacheado, Crespo). Cada demo tem as suas fotos; não repita fotos entre demos. Nas outras fotos, mantenha o mesmo nome e proporção (ou ajuste `width`/`height` no `index.html`). Sempre WebP com até 150 KB e `alt` descritivo. Critério: barbearia simples de bairro, parede lisa ou azulejo, cadeira comum, cliente comum, corte de lado ou de costas. Evite chapéu, tatuagem à mostra, lâmpada decorativa, tijolo aparente e madeira escura. Para manter o visual, converta para preto e branco. Exemplo com ffmpeg:

```bash
ffmpeg -i foto.jpg -vf "scale=600:800:force_original_aspect_ratio=increase,crop=600:800,hue=s=0" -c:v libwebp -quality 72 assets/img/corte-liso-perfil.webp
ffmpeg -i rafa.jpg -vf "scale=480:480:force_original_aspect_ratio=increase,crop=480:480,hue=s=0" -c:v libwebp -quality 74 assets/img/barbeiro-rafa.webp
```

---

## Como a demo funciona por dentro

```
index.html, painel/index.html
css/   tokens.css (cores, fontes), base.css (botões, barra de demo, toasts), site.css, painel.css
js/    config.js       configuração central (serviços, o barbeiro com foto e slogan, expediente, flags, contato)
       utils.js        datas, horários, telefone, sanitização, links do WhatsApp (puro)
       availability.js motor de disponibilidade e demoToday (puro)
       demoSeed.js     cenário de exemplo relativo a demoToday (puro)
       insights.js     histórico, sumidos, KPIs do dia, números do mês, busca por nome (puro)
       store.js        LocalDataStore (localStorage + fallback em memória)
       apiStore.js     ApiDataStore: stub com TODOs (não usado)
       branding.js     ?nome= / ?bairro= + sessionStorage (puro)
       ui.js           elementos, ícones SVG, barra de demo, toasts, sincronização
       site.js, painel.js
tests/ node:test, sem dependências
```

- **DataStore**: a interface só fala com `getAppointments`, `createAppointment`, `updateAppointmentStatus`, `getAvailableSlots`, `getClients`, `getFinance`, `searchAppointments`, `resetDemo`, `getSettings`, `updateSettings` (mais alguns auxiliares de leitura). Nenhuma tela toca em `localStorage`.
- **Storage**: `localStorage` com `schemaVersion` (versão diferente = reset automático). Se o storage estiver bloqueado, cheio ou em modo anônimo, cai para memória e avisa, sem quebrar a página.
- **Sincronização** entre `/` e `/painel/`: relê os dados em `storage`, `visibilitychange`, `focus` e `pageshow`.
- **Estados**: `marcado`, `atendido`, `cancelado`, `faltou`. Só `atendido` conta como corte concluído; `cancelado` e `faltou` liberam o horário.
- **Disponibilidade**: grade de 30 min, expediente (terça a sábado, 09:00–20:00), almoço 12:00–13:00, agendamentos ativos e soma das durações dos serviços escolhidos (Corte + Barba, 55 min, às 09:00 bloqueia 09:00 e 09:30). Tudo é revalidado na hora de salvar. "Qualquer barbeiro" escolhe quem está livre durante toda a duração e tem menos agendamentos ativos no dia; empate fica com o primeiro da lista.

## O que é simulado (e está escrito na tela)

- **demoToday e horário simulado**: "Hoje" é o dia real, ou o próximo dia aberto se o real estiver fechado (com aviso no painel). O "agora" é sempre **09:30** sobre esse dia, para a demo funcionar a qualquer hora. O painel mostra "Horário simulado: 09:30" e a linha "Agora · 09:30 (simulado)".
- **Cenário de exemplo**: agenda do dia (~9 do Rafa), um atendido, uma falta e um cancelamento, 3 clientes sumidos, atendimentos nos dias anteriores do mês e histórico. Tudo com dias relativos, nunca em dias fechados. Num dia novo, o cenário é recriado.
- **Valores**: os preços por combinação são de exemplo e aparecem só no painel, com o rótulo "Valores de exemplo da demo".
- **Avisos**: o botão "Avisar o barbeiro" (sem número na demo) e a "Notificação no painel (simulação)" estão rotulados como simulação.
- **Termos**: modelo de exemplo, com o aviso no topo.
- **Depoimentos e fotos**: rotulados como "Depoimentos ilustrativos de exemplo" e "Fotos ilustrativas".

## Limites da demo × sistema com backend

a. **Os dados ficam só no aparelho** (`localStorage`). Não sincronizam entre aparelhos: o que o cliente marca no celular dele não aparece no celular do barbeiro.

b. **Lembretes de retorno são por link `wa.me` com envio manual.** Não existe envio automático em segundo plano. Envio automático exigiria a API oficial do WhatsApp Business e um servidor.

c. **Mostrar o histórico só pelo número de telefone** é aceitável numa demo local, mas em produção exigiria verificação por código (OTP) para ninguém ver o histórico de outra pessoa.

d. **O navegador interno do WhatsApp pode não manter `localStorage`/`sessionStorage`** entre aberturas. A demo pode reiniciar e o `?nome=` pode se perder se o link for aberto sem os parâmetros.

e. **Fica de fora desta versão** tudo que depende de backend: login real por barbeiro, banco compartilhado, trava contra dois clientes pegarem o mesmo horário ao mesmo tempo, WhatsApp oficial, notificações. O `js/apiStore.js` marca com `TODO` onde cada coisa entraria.

## Deploy (Netlify)

Publique a pasta como está (`netlify.toml` já define `publish = "."` sem comando de build).

- `<meta name="robots" content="noindex, nofollow">` em todas as páginas e header `X-Robots-Tag: noindex, nofollow` em tudo.
- `/tests/*` responde 404.
- O Netlify não injeta selo no site publicado por padrão. Em links de "deploy preview" pode aparecer uma barra de revisão do Netlify: confira no celular que ela não cobre a barra fixa de agendamento antes de mandar o link (ou mande o link de produção).

## Verificação visual

As capturas em `screenshots/` foram geradas com Playwright usado como ferramenta externa (fora do deploy e fora do `package.json`), em 375px e 1440px: site, nome longo, passos 1 e 2 do agendamento, agendamento aberto por um horário do topo, site rolado (barra de demo recolhida), PIN, painel em tabela, detalhe de um atendimento, agendamento feito no site aparecendo com NOVO no painel, e painel num domingo (aviso de dia fechado, com relógio falso do Playwright). A rodada também confere que nenhum texto "null" ou "undefined" vaza na tela. A mesma rodada checou: nenhuma rolagem horizontal, nenhuma cor marrom ou creme, alvos de toque ≥ 44px no celular, campos com 16px, elementos fixos sem sobreposição e nenhum erro no console.

Checklist manual para conferir no celular de verdade:

- [ ] A barra de demonstração recolhe ao rolar para baixo e volta ao rolar para cima.
- [ ] A barra amarela "Agendar meu horário" fica fixa embaixo e não cobre o rodapé (respeita a área do gesto no iPhone).
- [ ] Não há botão flutuante de WhatsApp no celular.
- [ ] O modal de agendamento rola por dentro e o fundo fica escuro o bastante para ler.
- [ ] Abrindo pelo WhatsApp, os botões "Chamar no WhatsApp" abrem o app com a mensagem pronta e sem contato escolhido.
- [ ] Com `?nome=` comprido, o topo não quebra.

## Créditos

Fotos (Pexels) e fontes (Anton e Inter, OFL) em `assets/img/CREDITS.md`. Barbearia, clientes e depoimentos são fictícios.
