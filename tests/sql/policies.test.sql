-- Testes do banco (RLS, funções e trava). Rodam num Postgres local com tests/sql/supabase_stub.sql.
-- Uso: tests/sql/run.sh   (cada bloco que falha para o script com "FALHOU: ...")
\set ON_ERROR_STOP 1
set client_min_messages = notice;

-- Datas de teste relativas a hoje (fuso da barbearia): D = próximo dia aberto depois de amanhã.
create temp table t_dates as
with today as (select (now() at time zone 'America/Sao_Paulo')::date as d)
select (select min(x)::date from generate_series(d + 2, d + 9, interval '1 day') x where extract(dow from x)::int in (2,3,4,5,6)) as open_day,
       (select min(x)::date from generate_series(d + 1, d + 8, interval '1 day') x where extract(dow from x)::int = 0) as sunday,
       d as today,
       (select max(x)::date from generate_series(d + 20, d + 29, interval '1 day') x where extract(dow from x)::int in (2,3,4,5,6)) as last_open,
       (select min(x)::date from generate_series(d + 30, d + 40, interval '1 day') x where extract(dow from x)::int in (2,3,4,5,6)) as beyond
from today;
grant select on t_dates to anon, authenticated;

-- Barbeiro (staff) e um usuário qualquer logado que NÃO é barbeiro.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b', 'barbeiro@teste'), ('00000000-0000-0000-0000-00000000000e', 'estranho@teste')
  on conflict do nothing;
insert into public.staff (user_id) values ('00000000-0000-0000-0000-00000000000b') on conflict do nothing;

-- ===================== Visitante anônimo =====================
set role anon;
do $$ begin perform set_config('request.jwt.claim.sub', '', false); end $$;

do $$ begin perform 1 from public.appointments; raise exception 'FALHOU: anon listou agendamentos';
exception when insufficient_privilege then raise notice 'ok: anon não lista agendamentos'; end $$;
do $$ begin perform 1 from public.clients; raise exception 'FALHOU: anon listou clientes';
exception when insufficient_privilege then raise notice 'ok: anon não lista clientes'; end $$;
do $$ begin perform 1 from public.client_sessions; raise exception 'FALHOU: anon leu sessões';
exception when insufficient_privilege then raise notice 'ok: anon não lê sessões'; end $$;
do $$ begin perform 1 from public.staff; raise exception 'FALHOU: anon leu staff';
exception when insufficient_privilege then raise notice 'ok: anon não lê staff'; end $$;
do $$ begin insert into public.appointments (client_id, client_name, services, date_key, start_time, duration, price, price_final, source)
  values (gen_random_uuid(), 'X', '{corte}', current_date, '10:00', 30, 0, 0, 'site'); raise exception 'FALHOU: anon inseriu agendamento direto';
exception when insufficient_privilege then raise notice 'ok: anon não insere direto'; end $$;
do $$ begin perform public.panel_set_status(gen_random_uuid(), 'cancelado'); raise exception 'FALHOU: anon chamou função do painel';
exception when insufficient_privilege then raise notice 'ok: anon não chama funções do painel'; end $$;
do $$ begin perform public.reset_client_pin(gen_random_uuid()); raise exception 'FALHOU: anon redefiniu senha';
exception when insufficient_privilege then raise notice 'ok: anon não redefine senha'; end $$;
do $$ begin if (select count(*) from public.services) <> 3 then raise exception 'FALHOU: catálogo de serviços'; end if; end $$;

-- Agendamento válido (cliente novo cria a senha).
do $$
declare d date := (select open_day from t_dates); r jsonb;
begin
  r := public.book_appointment('{corte}', d, '10:00', 'Ana Teste', '(21) 98888-0001', true, false, 'Corte baixo nas laterais', '1234', null);
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: agendamento válido: %', r; end if;
  if length(r->>'token') <> 64 then raise exception 'FALHOU: token'; end if;
  if r->'appointment' ? 'phone' or r->'appointment' ? 'price' then raise exception 'FALHOU: resposta do site com telefone ou preço'; end if;
  if r->'appointment'->>'notes' <> 'Corte baixo nas laterais' then raise exception 'FALHOU: observação não salva'; end if;
  raise notice 'ok: agendamento do site';
end $$;

-- Horários ocupados: só data, hora e duração.
do $$
declare d date := (select open_day from t_dates); n int;
begin
  select count(*) into n from public.busy_slots() b where b.date_key = d and b.start_time = '10:00' and b.duration = 30;
  if n <> 1 then raise exception 'FALHOU: busy_slots não mostra o horário ocupado'; end if;
  raise notice 'ok: busy_slots';
end $$;
select string_agg(parameter_name, ',' order by ordinal_position) = 'date_key,start_time,duration' as busy_cols_ok
  from information_schema.parameters where specific_name like 'busy_slots%' and parameter_mode = 'OUT' \gset
\if :busy_cols_ok
\echo 'ok: busy_slots devolve só date_key, start_time, duration'
\else
\echo 'FALHOU: colunas de busy_slots'
select 1/0;
\endif

-- Conflitos e regras.
do $$
declare d date := (select open_day from t_dates); s date := (select sunday from t_dates); t date := (select today from t_dates);
  l date := (select last_open from t_dates); b date := (select beyond from t_dates); r jsonb;
  ck text;
begin
  r := public.book_appointment('{corte}', d, '10:00', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'ocupado' then raise exception 'FALHOU: mesmo horário duas vezes: %', r; end if;
  r := public.book_appointment('{corte,barba}', d, '09:30', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'ocupado' then raise exception 'FALHOU: sobreposição pela duração: %', r; end if;
  r := public.book_appointment('{corte,barba}', d, '11:30', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'bloqueio' then raise exception 'FALHOU: almoço: %', r; end if;
  r := public.book_appointment('{corte}', d, '19:45', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'fora-do-expediente' then raise exception 'FALHOU: fora da grade: %', r; end if;
  r := public.book_appointment('{corte}', d, '19:30', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: último horário do dia: %', r; end if;
  r := public.book_appointment('{corte}', s, '10:00', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'fechado' then raise exception 'FALHOU: domingo: %', r; end if;
  r := public.book_appointment('{corte}', t - 1, '10:00', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'fora-da-janela' then raise exception 'FALHOU: data passada: %', r; end if;
  r := public.book_appointment('{corte}', b, '10:00', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'fora-da-janela' then raise exception 'FALHOU: além de 30 dias: %', r; end if;
  r := public.book_appointment('{corte}', l, '10:00', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: último dia da janela (%): %', l, r; end if;
  r := public.book_appointment('{corte}', d, '15:00', 'Bia Teste', '21988880002', false, false, '', '4321', null);
  if r->>'reason' <> 'termos' then raise exception 'FALHOU: termos: %', r; end if;
  r := public.book_appointment('{corte}', d, '15:00', 'Bia Teste', '2198888', true, false, '', '4321', null);
  if r->>'reason' <> 'telefone' then raise exception 'FALHOU: telefone: %', r; end if;
  r := public.book_appointment('{corte,corte}', d, '15:00', 'Bia Teste', '21988880002', true, false, '', '4321', null);
  if r->>'reason' <> 'servico' then raise exception 'FALHOU: serviço repetido: %', r; end if;
  r := public.book_appointment('{corte}', d, '15:00', 'Bia Teste', '21988880002', true, false, repeat('a', 301), '4321', null);
  if r->>'reason' <> 'observacoes' then raise exception 'FALHOU: observação com 301: %', r; end if;
  r := public.book_appointment('{corte}', d, '15:00', 'Bia Teste', '21988880002', true, false, repeat('é', 300), '4321', null);
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: observação com 300: %', r; end if;
  -- Senha: cliente novo sem senha válida; cliente antigo com senha errada.
  r := public.book_appointment('{corte}', d, '16:00', 'Caio Teste', '21988880003', true, false, '', '12', null);
  if r->>'reason' <> 'senha-nova' then raise exception 'FALHOU: senha curta: %', r; end if;
  r := public.book_appointment('{corte}', d, '16:00', 'Outro Nome', '21988880002', true, false, '', '9999', null);
  if r->>'reason' <> 'senha-errada' then raise exception 'FALHOU: senha errada de cliente antigo: %', r; end if;
  raise notice 'ok: conflitos, expediente, almoço, janela de 30 dias, termos, telefone, observações, senha';
end $$;

-- Login e histórico.
do $$
declare r jsonb; tok text;
begin
  r := public.client_login('21900000000', '1234');
  if r->>'reason' <> 'login' then raise exception 'FALHOU: login de número desconhecido: %', r; end if;
  r := public.client_login('21988880001', '0000');
  if r->>'reason' <> 'login' or r->>'message' <> 'WhatsApp ou senha não conferem.' then raise exception 'FALHOU: login com senha errada: %', r; end if;
  r := public.client_login('5521988880001', '1234');
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: login certo (com 55): %', r; end if;
  tok := r->>'token';
  r := public.client_history(tok);
  if (r->>'ok')::boolean is not true or jsonb_array_length(r->'appointments') <> 1 or r->'client'->>'name' <> 'Ana Teste' then
    raise exception 'FALHOU: histórico: %', r; end if;
  if r->'appointments'->0->>'notes' <> 'Corte baixo nas laterais' then raise exception 'FALHOU: observação no histórico'; end if;
  r := public.client_history(repeat('a', 64));
  if r->>'reason' <> 'sessao' then raise exception 'FALHOU: token falso abriu histórico'; end if;
  perform public.client_logout(tok);
  r := public.client_history(tok);
  if r->>'reason' <> 'sessao' then raise exception 'FALHOU: sair não apagou o acesso'; end if;
  raise notice 'ok: login, histórico só com token, sair';
end $$;

-- Limite de tentativas: 5 erradas travam (até a certa fica recusada).
do $$
declare r jsonb; i int;
begin
  -- A cliente 21988880002 já errou 1 vez acima.
  for i in 1..3 loop r := public.client_login('21988880002', '0000'); end loop;
  if r->>'reason' <> 'login' then raise exception 'FALHOU: travou cedo: %', r; end if;
  r := public.client_login('21988880002', '0000');
  if r->>'reason' <> 'bloqueado' then raise exception 'FALHOU: não travou na 5ª: %', r; end if;
  r := public.client_login('21988880002', '4321');
  if r->>'reason' <> 'bloqueado' then raise exception 'FALHOU: senha certa durante a trava: %', r; end if;
  raise notice 'ok: limite de tentativas';
end $$;

-- ===================== Usuário logado que não é barbeiro =====================
reset role;
set role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000e', false); end $$;
do $$ begin
  if (select count(*) from public.appointments) <> 0 then raise exception 'FALHOU: não barbeiro viu agendamentos'; end if;
  if (select count(*) from public.clients) <> 0 then raise exception 'FALHOU: não barbeiro viu clientes'; end if;
  if (public.panel_set_status((select gen_random_uuid()), 'cancelado'))->>'reason' <> 'acesso' then raise exception 'FALHOU: não barbeiro mudou status'; end if;
  raise notice 'ok: usuário logado sem staff não vê nada';
end $$;

-- ===================== Barbeiro =====================
do $$ begin perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false); end $$;
do $$
declare n int; cid uuid; r jsonb; tok text; aid uuid; d date := (select open_day from t_dates);
begin
  select count(*) into n from public.appointments;
  if n < 4 then raise exception 'FALHOU: barbeiro não vê a agenda (%)', n; end if;
  select id into cid from public.clients where phone = '21988880001';
  if not (select has_pin from public.clients where id = cid) then raise exception 'FALHOU: has_pin'; end if;
  begin
    perform pin_hash from public.clients limit 1;
    raise exception 'FALHOU: barbeiro leu o hash da senha';
  exception when insufficient_privilege then null;
  end;
  -- Encaixe pode sobrepor.
  r := public.panel_create_appointment('{corte}', d, '10:00', 'Encaixe Teste', '', 35, false, '');
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: encaixe sobreposto: %', r; end if;
  aid := (r->'appointment'->>'id')::uuid;
  r := public.panel_set_status(aid, 'atendido');
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: concluir: %', r; end if;
  r := public.panel_set_status(aid, 'cancelado');
  if r->>'reason' <> 'transicao' then raise exception 'FALHOU: atendido não pode virar cancelado'; end if;
  -- Redefinir senha derruba os acessos lembrados.
  reset role;
  tok := (public.client_login('21988880001', '1234'))->>'token';
  set role authenticated;
  r := public.reset_client_pin(cid);
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: redefinir senha: %', r; end if;
  if (select has_pin from public.clients where id = cid) then raise exception 'FALHOU: senha não apagada'; end if;
  if (public.client_history(tok))->>'reason' <> 'sessao' then raise exception 'FALHOU: acesso continuou depois de redefinir'; end if;
  raise notice 'ok: barbeiro vê a agenda, encaixa sobreposto, conclui e redefine senha (sem ler o hash)';
end $$;
reset role;

-- Depois de redefinir, o cliente cria outra senha no próximo agendamento.
set role anon;
do $$
declare r jsonb; d date := (select open_day from t_dates);
begin
  r := public.book_appointment('{sobrancelha}', d, '17:00', 'Ana Teste', '21988880001', true, false, '', '5678', null);
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: nova senha depois de redefinir: %', r; end if;
  r := public.client_login('21988880001', '5678');
  if (r->>'ok')::boolean is not true then raise exception 'FALHOU: login com a nova senha: %', r; end if;
  raise notice 'ok: nova senha depois de redefinir';
end $$;
reset role;
-- Token antigo depois de redefinir: o banco pede senha nova (o site mostra o campo).
set role anon;
do $$
declare r jsonb; d date := (select open_day from t_dates); tok text; cid uuid;
begin
  reset role;
  select id into cid from public.clients where phone = '21988880001';
  tok := (public.client_login('21988880001', '5678'))->>'token';
  update public.clients set pin_hash = null where id = cid; delete from public.client_sessions where client_id = cid;
  set role anon;
  r := public.book_appointment('{corte}', d, '18:00', 'Ana Teste', '21988880001', true, false, '', null, tok);
  if r->>'reason' <> 'senha-nova' then raise exception 'FALHOU: token antigo depois de redefinir devia pedir senha nova: %', r; end if;
  raise notice 'ok: token antigo depois de redefinir pede senha nova';
end $$;
reset role;

-- Limpeza de texto: caracteres invisíveis e de controle viram espaço (regex com \uXXXX).
do $$
begin
  if public._clean_text(E'  Jo\u200Bão <b>\u2028Silva\uFEFF ') <> 'Jo ão b Silva' then raise exception 'FALHOU: _clean_text: %', public._clean_text(E'  Jo\u200Bão <b>\u2028Silva\uFEFF '); end if;
  if public._clean_notes(E'linha 1\r\n\r\n\r\n\u2028linha 2\u202E') <> E'linha 1\n\nlinha 2' then raise exception 'FALHOU: _clean_notes: %', public._clean_notes(E'linha 1\r\n\r\n\r\n\u2028linha 2\u202E'); end if;
  if position(E'\u2028' in pg_get_functiondef('public._clean_text(text)'::regprocedure)) > 0 then raise exception 'FALHOU: caractere invisível literal no schema (some ao copiar e colar)'; end if;
  raise notice 'ok: limpeza de texto com caracteres invisíveis';
end $$;

-- PIN do painel: só a service_role confere; hash; trava após 5 erros.
do $$
declare r jsonb;
begin
  perform public.set_panel_pin('barbeiro@teste', '4321');
  if (select pin_hash from public.panel_pin) = '4321' then raise exception 'FALHOU: PIN do painel sem hash'; end if;
  begin
    perform public.set_panel_pin('estranho@teste', '1111');
    raise exception 'FALHOU: PIN para quem não é staff';
  exception when raise_exception then
    if sqlerrm like 'FALHOU%' then raise; end if;
  end;
  set role anon;
  begin
    perform public.panel_pin_check('4321');
    raise exception 'FALHOU: anon chamou panel_pin_check';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.panel_pin;
    raise exception 'FALHOU: anon leu panel_pin';
  exception when insufficient_privilege then null;
  end;
  reset role;
  set role authenticated;
  begin
    perform public.panel_pin_check('4321');
    raise exception 'FALHOU: authenticated chamou panel_pin_check';
  exception when insufficient_privilege then null;
  end;
  reset role;
  set role service_role;
  r := public.panel_pin_check('4321');
  if r->>'status' <> 'ok' or r->>'email' <> 'barbeiro@teste' then raise exception 'FALHOU: PIN certo: %', r; end if;
  for i in 1..4 loop
    r := public.panel_pin_check('0000');
    if r->>'status' <> 'errado' then raise exception 'FALHOU: erro % do PIN: %', i, r; end if;
  end loop;
  r := public.panel_pin_check('0000');
  if r->>'status' <> 'bloqueado' then raise exception 'FALHOU: 5º erro devia travar: %', r; end if;
  r := public.panel_pin_check('4321');
  if r->>'status' <> 'bloqueado' then raise exception 'FALHOU: travado aceitou PIN certo: %', r; end if;
  reset role;
  update public.panel_pin set locked_until = now() - interval '1 second';
  set role service_role;
  r := public.panel_pin_check('4321');
  if r->>'status' <> 'ok' then raise exception 'FALHOU: depois da trava: %', r; end if;
  reset role;
  raise notice 'ok: PIN do painel (hash, só service_role, trava de 5 erros)';
end $$;
reset role;
\echo 'TODOS OS TESTES SQL PASSARAM'
