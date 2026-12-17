# Colocar a agenda online (Supabase)

Sem este passo a passo, o site funciona como **demonstração**: cada aparelho guarda os próprios dados e o barbeiro não vê o que o cliente marcou no celular dele. Com ele, site e painel passam a usar o mesmo banco de dados na nuvem.

Você vai precisar de uns 20 minutos e de um e-mail para a conta do Supabase. O plano gratuito basta para um barbeiro.

> Os nomes dos menus do Supabase mudam de vez em quando. Se algum não bater exatamente, procure o mais parecido.

---

## 1. Criar o projeto

1. Entre em <https://supabase.com> e crie uma conta.
2. Clique em **New project**.
3. Dê um nome (por exemplo, `rafa-barbeiro`).
4. Em **Database Password**, crie uma senha forte e guarde num lugar seguro. Ela não vai para o site.
5. Em **Region**, escolha **South America (São Paulo)**.
6. Clique em **Create new project** e espere uns 2 minutos até ele ficar pronto.

## 2. Rodar o SQL

1. No menu da esquerda, abra **SQL Editor**.
2. Clique em **New query**.
3. Abra o arquivo `supabase/schema.sql` deste repositório, copie **tudo** e cole no editor.
4. Clique em **Run**.
5. Deve aparecer **Success. No rows returned**.

Isso cria as tabelas, as regras de acesso (quem pode ler o quê) e as funções que marcam horário sem deixar dois clientes pegarem o mesmo.

Pode rodar o arquivo de novo depois de uma atualização: ele não apaga agendamentos nem clientes.

## 3. Fechar o cadastro público

Ninguém além do barbeiro deve conseguir criar conta.

1. Abra **Authentication** e depois **Sign In / Providers** (em algumas versões, **Providers**).
2. Em **Email**, deixe ligado.
3. Desligue **Allow new users to sign up** (ou "Enable sign ups").
4. Clique em **Save**.

Mesmo que alguém consiga criar uma conta, ela não vê nada: só quem está na lista do passo 5 abre a agenda.

## 4. Criar o usuário do barbeiro

1. Abra **Authentication** e depois **Users**.
2. Clique em **Add user** e depois em **Create new user**.
3. Preencha o e-mail e uma senha do barbeiro. É com eles que ele entra no painel.
4. Marque **Auto Confirm User**.
5. Clique em **Create user**.

## 5. Liberar o barbeiro na agenda

1. Volte ao **SQL Editor** e clique em **New query**.
2. Cole o comando abaixo, trocando o e-mail pelo do passo 4:

```sql
insert into public.staff (user_id)
select id from auth.users where email = 'email-do-barbeiro@exemplo.com';
```

3. Clique em **Run**. Deve aparecer **Success. 1 row affected** (ou parecido).

Se aparecer **0 rows**, o e-mail não bateu com o do passo 4.

## 5b. PIN do painel (entrada rápida)

O barbeiro entra no painel só com um PIN de 4 números. O PIN fica guardado como hash no banco e 5 erros seguidos travam a entrada por 15 minutos.

1. No **SQL Editor**, rode, trocando o e-mail (o mesmo do passo 4) e o PIN:

```sql
select public.set_panel_pin('email-do-barbeiro@exemplo.com', '1234');
```

2. Publique a Edge Function `supabase/functions/panel-pin-login` (pelo Supabase CLI: `supabase functions deploy panel-pin-login --no-verify-jwt`, ou em **Edge Functions**, **Deploy a new function**, colando o `index.ts`, com **Verify JWT** desligado).

Para trocar o PIN, rode o mesmo comando com o PIN novo. A entrada por e-mail e senha continua no botão "Entrar com e-mail e senha".

## 6. Pegar as chaves e colar no site

1. Abra **Project Settings** (a engrenagem) e depois **API** (ou **Data API** e **API Keys**).
2. Copie a **Project URL** (algo como `https://abcdefgh.supabase.co`).
3. Copie a chave **anon public** (ou **publishable**, que começa com `sb_publishable_`).
4. Abra `js/config.js` e preencha no começo do arquivo:

```js
backend: {
  supabaseUrl: 'https://abcdefgh.supabase.co',
  supabaseAnonKey: 'cole-aqui-a-chave-anon-public',
},
```

> **Nunca** cole a chave **service_role** (ou **secret**, que começa com `sb_secret_`). Ela passa por cima de todas as regras de acesso e daria a qualquer visitante acesso a todos os dados. A chave anon pode ficar no site: quem protege os dados são as regras do passo 2.

5. Ainda no `js/config.js`, em `barbers`, preencha `whatsapp` com o número do barbeiro, só dígitos com 55 (exemplo: `'5521999999999'`). É para onde vai o botão "Avisar o barbeiro no WhatsApp".
6. Publique o site de novo (Netlify).

## 7. Testar

1. Abra o site no celular e marque um horário. Na primeira vez, ele pede uma senha de 4 a 6 números.
2. Abra `/painel/` e entre com o e-mail e a senha do passo 4.
3. O agendamento aparece na agenda com a bolinha vermelha.
4. Marque outro horário pelo site com o painel aberto. Ele aparece sozinho em alguns segundos.
5. No site, abra **Meus cortes** e entre com o WhatsApp e a senha do passo 1.

Se o painel não atualizar sozinho, abra **Database** e depois **Publications** e confira se `supabase_realtime` inclui a tabela `appointments`. O SQL do passo 2 já faz isso. Sem tempo real, o painel ainda recarrega a cada minuto e quando volta para a aba.

---

## No dia a dia

**Esqueci a senha do barbeiro.** Em **Authentication** e depois **Users**, abra o usuário e use **Send password recovery** ou defina uma senha nova.

**O cliente esqueceu a senha de "Meus cortes".** No painel, toque no nome dele na agenda e depois em **Redefinir senha**. Ele cria outra no próximo agendamento.

**Um cliente pediu para apagar os dados (LGPD).** No **SQL Editor**, rode com o WhatsApp dele (DDD + número, sem 55 e sem espaços):

```sql
delete from public.clients where phone = '21999999999';
```

Isso apaga o cliente, o histórico de horários dele e os acessos lembrados. Depois confirme com ele pelo WhatsApp.

**Mudei serviço, preço, duração ou horário de funcionamento.** Mude em `js/config.js` **e** no começo de `supabase/schema.sql` (tabelas `app_settings`, `services` e `combo_prices`) e rode o SQL de novo (passo 2). Os dois precisam bater: o banco usa os números dele para conferir cada agendamento.

**Atualizar o supabase-js.** A versão fica fixa em `js/supabaseClient.js`, com o hash de integridade. Para trocar, mude `version`, `src` e `integrity` juntos. O hash sai de:

```bash
curl -s https://cdn.jsdelivr.net/npm/@supabase/supabase-js@VERSAO/dist/umd/supabase.js | openssl dgst -sha384 -binary | openssl base64 -A
```

**Voltar para a demonstração.** Deixe `supabaseUrl` e `supabaseAnonKey` vazios no `js/config.js`.

## Testes do banco (opcional, para quem programa)

`tests/sql/run.sh` roda `supabase/schema.sql` num Postgres local e confere as regras de acesso, a trava contra horário duplicado e o limite de tentativas da senha. Precisa de `psql` e de um Postgres 15 ou mais novo:

```bash
PGHOST=localhost PGUSER=postgres tests/sql/run.sh
```
