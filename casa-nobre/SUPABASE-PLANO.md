# Plano para ligar a demo ao Supabase

> Só documentação. Nada aqui foi executado. A demo continua 100% local (localStorage).

Hoje toda leitura e escrita passa por `js/repo.js`. O site e o painel não conhecem
o armazenamento. Para ligar o Supabase, reescreva só `js/repo.js` mantendo os nomes
das funções, os parâmetros e os formatos de retorno. O resto do código não muda.

Convenções que já valem na demo e continuam no banco:

- IDs: UUID (`uuid`, `gen_random_uuid()`).
- Datas e horas: ISO 8601 com fuso. No banco, `timestamptz`. Fuso da casa: `America/Sao_Paulo` (offset `-03:00`).
- Dinheiro: inteiro em centavos (`integer`). Nunca `numeric` com vírgula, nunca float.
- Status do agendamento: `agendado`, `atendido`, `faltou`, `cancelado`, `novo_site`.
- Status que ocupam a cadeira (ativos): `agendado`, `atendido`, `novo_site`.

---

## 1. Tabelas

### `casas`

Uma linha por barbearia. Hoje vem de `js/casa.config.js`.

| campo | tipo | nota |
|---|---|---|
| id | uuid PK | |
| nome | text not null | |
| nome_curto | text | |
| endereco | text | |
| bairro, cidade | text | |
| lat, lng | double precision | mapa |
| whatsapp | text | só dígitos, com DDI |
| link_avaliacao | text | link do Google |
| cor_marca | text | ex. `#D8CBB4` |
| logo_url | text | null = monograma |
| monograma | text | ex. `CN` |
| fuso | text default `'America/Sao_Paulo'` | |
| dias_abertos | smallint[] | 0 = domingo … 6 = sábado |
| abre, fecha | time | ex. 09:00, 21:00 |
| intervalo_grade_min | smallint default 30 | |
| janela_dias | smallint default 30 | quantos dias à frente o site mostra |
| dias_para_sumido | smallint default 30 | |
| criado_em | timestamptz default now() | |

### `barbeiros`

| campo | tipo | nota |
|---|---|---|
| id | uuid PK | |
| casa_id | uuid FK → casas.id | |
| user_id | uuid FK → auth.users.id, unique, null | login do barbeiro |
| nome | text not null | |
| especialidade | text | "Degradê e social" etc. |
| foto_url, avatar_url | text | |
| whatsapp | text | |
| ordem | smallint | ordem na tela |
| ativo | boolean default true | |

### `barbeiro_pausas`

Pausa fixa por barbeiro (almoço). Na demo é `equipe[].pausas`.

| campo | tipo | nota |
|---|---|---|
| id | uuid PK | |
| barbeiro_id | uuid FK → barbeiros.id on delete cascade | |
| dia_semana | smallint null | null = todos os dias abertos |
| inicio, fim | time | |
| rotulo | text | "Almoço", "Pausa" |

### `servicos`

| campo | tipo | nota |
|---|---|---|
| id | uuid PK | |
| casa_id | uuid FK → casas.id | |
| slug | text | `corte`, `barba`, `sobrancelha`; unique (casa_id, slug) |
| nome | text | |
| duracao_min | smallint | 30, 30, 10 |
| preco_centavos | integer check (>= 0) | |
| descricao | text | |
| ativo | boolean default true | |

### `combos`

Preço fechado para uma combinação exata de serviços.

| campo | tipo | nota |
|---|---|---|
| id | uuid PK | |
| casa_id | uuid FK → casas.id | |
| nome | text | "Corte + Barba" |
| preco_centavos | integer check (>= 0) | |
| ativo | boolean default true | |

### `combo_servicos`

| campo | tipo |
|---|---|
| combo_id | uuid FK → combos.id on delete cascade |
| servico_id | uuid FK → servicos.id |
| PK (combo_id, servico_id) | |

### `clientes`

| campo | tipo | nota |
|---|---|---|
| id | uuid PK | |
| casa_id | uuid FK → casas.id | |
| nome | text not null | |
| telefone | text null | só dígitos; unique (casa_id, telefone) quando não nulo |
| criado_em | timestamptz default now() | |

O cliente não faz login. É criado ou reaproveitado (pelo telefone) quando agenda.

### `agendamentos`

| campo | tipo | nota |
|---|---|---|
| id | uuid PK | |
| casa_id | uuid FK → casas.id | |
| barbeiro_id | uuid FK → barbeiros.id | |
| cliente_id | uuid FK → clientes.id | |
| cliente_nome | text | cópia do nome no momento do pedido |
| telefone | text null | cópia |
| inicio | timestamptz not null | |
| duracao_min | smallint not null check (> 0) | soma dos serviços |
| fim | timestamptz generated always as (inicio + duracao_min * interval '1 minute') stored | |
| combo_id | uuid null FK → combos.id | quando o pedido bate com um combo |
| preco_centavos | integer not null | preço de tabela no momento |
| preco_final_centavos | integer null | preço editado no encaixe |
| status | `status_agendamento` (enum) not null | |
| origem | text check in ('site','painel') | |
| observacoes | text check (char_length <= 300) | |
| sobreposicao_autorizada | boolean default false | encaixe que o dono/barbeiro aceitou sobrepor |
| criado_em, atualizado_em | timestamptz default now() | |

```sql
create type status_agendamento as enum ('agendado','atendido','faltou','cancelado','novo_site');
```

### `agendamento_servicos`

| campo | tipo | nota |
|---|---|---|
| agendamento_id | uuid FK → agendamentos.id on delete cascade | |
| servico_id | uuid FK → servicos.id | |
| ordem | smallint | |
| preco_centavos | integer | cópia do preço do serviço no momento |
| duracao_min | smallint | cópia |
| PK (agendamento_id, servico_id) | | |

Máximo de 3 serviços por pedido: validar na RPC `criar_agendamento`.

### Relações (resumo)

```
casas 1─N barbeiros 1─N barbeiro_pausas
casas 1─N servicos
casas 1─N combos N─N servicos (combo_servicos)
casas 1─N clientes
casas 1─N agendamentos N─1 barbeiros
                       N─1 clientes
                       N─N servicos (agendamento_servicos)
```

Índices úteis: `agendamentos (barbeiro_id, inicio)`, `agendamentos (casa_id, inicio)`,
`agendamentos (cliente_id, inicio desc)`, `agendamentos (status) where status = 'novo_site'`.

---

## 2. Regra de bloqueio: um barbeiro nunca tem dois clientes ao mesmo tempo

Validar no banco, não só na tela. Constraint de exclusão:

```sql
create extension if not exists btree_gist;

alter table agendamentos add constraint sem_sobreposicao_por_barbeiro
  exclude using gist (
    barbeiro_id with =,
    tstzrange(inicio, fim, '[)') with &&
  )
  where (status in ('agendado','atendido','novo_site') and not sobreposicao_autorizada);
```

- Intervalo `[)`: 14:00–14:30 não colide com 14:30–15:00.
- `faltou` e `cancelado` liberam o horário.
- `sobreposicao_autorizada = true` só pode ser gravado por dono ou barbeiro logado
  (encaixe do painel com o aviso aceito). O site nunca grava `true`.
  Política e RPC garantem isso (ver seção 4).
- Pausa, expediente, dia fechado e janela de dias: checar na RPC `criar_agendamento`
  (regras de `js/regras.js`: `motivoIndisponivel`). Constraint só cobre sobreposição.
- Corrida entre dois clientes no mesmo horário: a constraint faz o segundo falhar com
  `23P01 exclusion_violation`. O `repo.js` traduz para `{ ok: false, motivo: 'ocupado' }`.

"Sem preferência" (`barbeiroId: 'qualquer'`): a RPC tenta os barbeiros em ordem e grava
no primeiro livre dentro da mesma transação. Se todos falharem, devolve `ocupado`.

---

## 3. Perfis

| perfil | quem | vê | faz |
|---|---|---|---|
| público (anon) | cliente no site | barbeiros ativos, serviços, combos, horários livres (sem nomes de clientes) | cria agendamento `novo_site` via RPC |
| dono | `auth.users` ligado à casa como dono | tudo da casa | tudo: status, mudar barbeiro, encaixe, valores, faltas, sumidos |
| barbeiro | `auth.users` ligado a `barbeiros.user_id` | só os próprios agendamentos e os clientes que já atendeu ou tem marcados | status, encaixe e marcar visto só nos próprios |

Tabela de vínculo:

### `membros`

| campo | tipo |
|---|---|
| user_id | uuid FK → auth.users.id |
| casa_id | uuid FK → casas.id |
| papel | text check in ('dono','barbeiro') |
| barbeiro_id | uuid null FK → barbeiros.id (obrigatório se papel = barbeiro) |
| PK (user_id, casa_id) | |

Funções auxiliares (`security definer`, `stable`):

```sql
-- true se o usuário logado é dono da casa
create function eh_dono(p_casa uuid) returns boolean ...
-- id do barbeiro do usuário logado nessa casa (ou null)
create function meu_barbeiro(p_casa uuid) returns uuid ...
```

O PIN da demo e o botão "Entrar como…" somem. Login real: Supabase Auth
(link mágico por e-mail ou senha).

---

## 4. Políticas RLS

Ativar RLS em todas as tabelas. Lista de políticas:

**casas**
- `casas_select_publico`: anon e authenticated podem `select` colunas públicas (nome, endereço, horários, cor, logo). Expor via view `casas_publicas` para não vazar campos internos.
- `casas_update_dono`: `update` só se `eh_dono(id)`.

**barbeiros, barbeiro_pausas**
- `*_select_publico`: `select` de barbeiros ativos (nome, especialidade, fotos, pausas) para anon.
- `*_write_dono`: `insert/update/delete` só se `eh_dono(casa_id)`.

**servicos, combos, combo_servicos**
- `*_select_publico`: `select` dos ativos para anon.
- `*_write_dono`: escrita só se `eh_dono(casa_id)`.

**clientes**
- `clientes_select_dono`: `select` se `eh_dono(casa_id)`.
- `clientes_select_barbeiro`: `select` se existe agendamento do cliente com `barbeiro_id = meu_barbeiro(casa_id)`.
- `clientes_insert_equipe`: `insert` por dono ou barbeiro (encaixe).
- anon: sem acesso direto. Criação pelo site só pela RPC.

**agendamentos**
- `ag_select_dono`: `select` se `eh_dono(casa_id)`.
- `ag_select_barbeiro`: `select` se `barbeiro_id = meu_barbeiro(casa_id)`.
- `ag_insert_equipe`: `insert` se dono, ou se barbeiro e `barbeiro_id = meu_barbeiro(casa_id)`. `origem = 'painel'`, `status in ('agendado','atendido')`.
- `ag_update_dono`: `update` de qualquer agendamento da casa (status, barbeiro, preço final).
- `ag_update_barbeiro`: `update` só dos próprios, e `with check` impede trocar `barbeiro_id` para outro.
- `ag_delete`: ninguém (cancelar é mudar status; histórico fica).
- anon: sem `select` nem `insert` direto.

**agendamento_servicos**
- Mesmas regras de leitura do agendamento pai (via `exists`).
- Escrita só pelas RPCs.

**membros**
- `membros_select_proprio`: cada usuário vê a própria linha.
- `membros_write_dono`: dono gerencia a equipe da casa.

### RPCs públicas (security definer, chamadas pelo site)

- `horarios_livres(p_casa, p_barbeiro, p_dia, p_duracao)`: devolve só horas livres
  (e, em "sem preferência", quantos barbeiros livres). Nunca devolve nome de cliente.
- `criar_agendamento(p_casa, p_barbeiro, p_dia, p_hora, p_servicos[], p_nome, p_telefone, p_obs)`:
  valida nome, telefone, até 3 serviços, janela, expediente, pausa; calcula duração e
  preço no servidor (o preço do site nunca vem do navegador); cria ou reaproveita o
  cliente pelo telefone; grava `status = 'novo_site'`, `origem = 'site'`,
  `sobreposicao_autorizada = false`. Aplicar limite de pedidos por telefone/IP
  (ex. Edge Function ou tabela de tentativas) contra spam.

---

## 5. De `repo.js` para o Supabase

| função em `js/repo.js` | no Supabase |
|---|---|
| `relogio()` | `now()` no fuso da casa (some o "agora simulado") |
| `listarBarbeiros()` | `select` em `barbeiros` + `barbeiro_pausas` |
| `listarServicos()` / `listarCombos()` | `select` em `servicos`, `combos` + `combo_servicos` |
| `diasDisponiveis()` | calculado no cliente com `casas.dias_abertos` e `janela_dias` |
| `horariosLivres({ barbeiroId, dia, duracao })` | RPC `horarios_livres` |
| `listarAgendamentos({ barbeiroId, dia, de, ate, status })` | `select` em `agendamentos` com filtros; RLS corta por perfil |
| `obterAgendamento(id)` | `select … where id = $1` |
| `buscarAgendamentos({ texto, barbeiroId })` | `ilike` em `cliente_nome` / `telefone` |
| `listarClientes({ barbeiroId })` | `select` em `clientes` (RLS filtra) |
| `listarClientesSumidos({ barbeiroId })` | view `clientes_sumidos`: último atendimento ativo há mais de `dias_para_sumido` e nada marcado depois; traz último barbeiro e serviço |
| `resumoDia({ barbeiroId })` | RPC ou view com `count`/`sum` do dia |
| `listarFaltas({ barbeiroId, dias })` | `select` com `status in ('faltou','cancelado')` |
| `resumoValores({ barbeiroId })` | RPC `resumo_valores(p_casa, p_barbeiro, p_mes)`: arrecadado = atendidos; a receber = agendados + novo_site; faltas/cancelados fora dos totais; por dia, por barbeiro, por pedido |
| `criarAgendamento({ origem: 'site', … })` | RPC `criar_agendamento` |
| `criarAgendamento({ origem: 'painel', … })` | `insert` direto (RLS) ou RPC `encaixar` |
| `atualizarStatus(id, status)` | `update agendamentos set status` |
| `marcarVisto(id)` | `update … set status = 'agendado' where id = $1 and status = 'novo_site'` (só o próprio barbeiro) |
| `trocarBarbeiro(id, novo)` | `update … set barbeiro_id` (só dono; constraint bloqueia se ocupado) |
| `barbeirosLivresPara(id)` | RPC ou consulta de sobreposição |
| `avisoEncaixe(...)` | consulta de sobreposição (não bloqueia) |
| `reiniciarDemo()` | some em produção |
| `assinar(fn)` | Supabase Realtime: canal em `agendamentos` filtrado por `casa_id` (o painel do barbeiro filtra por `barbeiro_id`). Mantém o aviso "novo pelo site" ao vivo |

Mensagens de erro continuam as de `MSG` em `repo.js`. Mapear códigos do Postgres:
`23P01` → `ocupado`. Criar duas chaves novas em `MSG`: `dados-invalidos` (para `23514`)
e `sem-permissao` (para `42501`, RLS).

---

## 6. Ordem sugerida

1. Criar projeto Supabase e as tabelas da seção 1, com enum e constraint da seção 2.
2. Ativar RLS e as políticas da seção 4. Testar com um usuário dono e um barbeiro.
3. Criar RPCs `horarios_livres`, `criar_agendamento`, `resumo_valores` e a view `clientes_sumidos`.
4. Migrar `js/casa.config.js` para a linha em `casas` (deixar o arquivo como fallback de identidade visual).
5. Reescrever `js/repo.js` com `@supabase/supabase-js` (via ESM de CDN, sem build).
6. Trocar PIN da demo por Supabase Auth no painel.
7. Rodar os mesmos testes de fluxo (site → novo pelo site amarelo → painel do dono e do barbeiro certo).
