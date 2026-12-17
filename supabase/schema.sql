-- =====================================================================
-- Rafa Barbeiro · banco de dados online (Supabase)
-- Rode este arquivo inteiro no SQL Editor do Supabase (passo a passo em SETUP.md).
-- Pode rodar de novo depois de uma atualização: ele recria funções e políticas
-- sem apagar agendamentos nem clientes.
--
-- Regras de segurança:
--   * O visitante anônimo (site do cliente) NUNCA lê as tabelas de clientes ou de
--     agendamentos. Ele só chama funções que devolvem o mínimo necessário:
--       - busy_slots: data, hora e duração dos horários ocupados (sem nome, sem telefone);
--       - book_appointment: cria o agendamento revalidando tudo, com trava;
--       - client_login / client_history / client_logout: "Meus cortes", com senha.
--   * Só quem está na tabela staff (o barbeiro, criado no painel do Supabase) lê e altera a agenda.
--   * A senha do cliente vira hash bcrypt (pgcrypto). Ninguém lê o hash pela API.
--   * A chave service_role NUNCA vai para o site. O site usa só a chave anon.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Configuração (igual a js/config.js: mude nos dois lugares)
-- ---------------------------------------------------------------------
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  time_zone text not null,
  open_days int[] not null,            -- 0 = domingo ... 6 = sábado
  open_time time not null,
  close_time time not null,
  breaks jsonb not null,               -- [{ "start": "12:00", "end": "13:00", "label": "Almoço" }]
  slot_step_minutes int not null check (slot_step_minutes > 0),
  booking_window_days int not null check (booking_window_days between 1 and 366),
  notes_max int not null check (notes_max between 0 and 2000),
  max_services int not null check (max_services between 1 and 10),
  pin_max_attempts int not null default 5,
  pin_lock_minutes int not null default 15,
  session_days int not null default 90,
  default_barber_id text not null default 'rafa'
);

insert into public.app_settings (id, time_zone, open_days, open_time, close_time, breaks, slot_step_minutes, booking_window_days, notes_max, max_services, pin_max_attempts, pin_lock_minutes, session_days, default_barber_id)
values (1, 'America/Sao_Paulo', '{2,3,4,5,6}', '09:00', '20:00', '[{"start":"12:00","end":"13:00","label":"Almoço"}]', 30, 30, 300, 3, 5, 15, 90, 'rafa')
on conflict (id) do update set
  time_zone = excluded.time_zone, open_days = excluded.open_days, open_time = excluded.open_time, close_time = excluded.close_time,
  breaks = excluded.breaks, slot_step_minutes = excluded.slot_step_minutes, booking_window_days = excluded.booking_window_days,
  notes_max = excluded.notes_max, max_services = excluded.max_services, pin_max_attempts = excluded.pin_max_attempts,
  pin_lock_minutes = excluded.pin_lock_minutes, session_days = excluded.session_days, default_barber_id = excluded.default_barber_id;

-- Serviços (duração usada para revalidar o horário; preço é valor interno, só o painel vê).
create table if not exists public.services (
  id text primary key,
  name text not null,
  duration int not null check (duration > 0),
  price numeric(8,2) not null check (price >= 0),
  sort int not null
);

insert into public.services (id, name, duration, price, sort) values
  ('corte', 'Corte', 30, 40, 1),
  ('barba', 'Barba', 25, 30, 2),
  ('sobrancelha', 'Sobrancelha', 10, 15, 3)
on conflict (id) do update set name = excluded.name, duration = excluded.duration, price = excluded.price, sort = excluded.sort;

-- Preço por combinação (ids na ordem de "sort", unidos por '+'). Fora da tabela = soma.
create table if not exists public.combo_prices (
  combo text primary key,
  price numeric(8,2) not null check (price >= 0)
);

insert into public.combo_prices (combo, price) values
  ('corte', 40), ('barba', 30), ('sobrancelha', 15),
  ('corte+barba', 60), ('corte+sobrancelha', 50), ('barba+sobrancelha', 40),
  ('corte+barba+sobrancelha', 70)
on conflict (combo) do update set price = excluded.price;

-- ---------------------------------------------------------------------
-- Dados
-- ---------------------------------------------------------------------
-- Quem é barbeiro: usuários do Supabase Auth que podem abrir a agenda.
create table if not exists public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  barber_id text not null default 'rafa',
  created_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  phone text unique check (phone ~ '^[1-9][1-9]9[0-9]{8}$'),  -- DDD + 9 dígitos, sem 55; vazio = null
  consent_whatsapp boolean not null default false,
  pin_hash text,
  has_pin boolean generated always as (pin_hash is not null) stored,
  pin_failed int not null default 0,
  pin_locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.client_sessions (
  token_hash text primary key,          -- sha256 do token; o token só fica no aparelho do cliente
  client_id uuid not null references public.clients (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists client_sessions_client_idx on public.client_sessions (client_id);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  client_name text not null,
  phone text not null default '',
  services text[] not null check (cardinality(services) between 1 and 10),
  barber_id text not null default 'rafa',
  date_key date not null,
  start_time time not null,
  duration int not null check (duration > 0),
  price numeric(8,2) not null check (price >= 0),
  price_final numeric(8,2) not null check (price_final between 0 and 9999),
  status text not null default 'marcado' check (status in ('marcado', 'atendido', 'cancelado', 'faltou')),
  source text not null check (source in ('site', 'painel')),
  notes text not null default '' check (char_length(notes) <= 2000),
  terms_accepted boolean not null default false,
  consent_whatsapp boolean not null default false,
  is_new boolean not null default false,
  seen_by_barber boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists appointments_date_idx on public.appointments (date_key, start_time);
create index if not exists appointments_client_idx on public.appointments (client_id);

-- ---------------------------------------------------------------------
-- Acesso: tudo fechado por padrão (RLS ligado, nenhum privilégio para anon)
-- ---------------------------------------------------------------------
alter table public.app_settings enable row level security;
alter table public.services enable row level security;
alter table public.combo_prices enable row level security;
alter table public.staff enable row level security;
alter table public.clients enable row level security;
alter table public.client_sessions enable row level security;
alter table public.appointments enable row level security;

revoke all on public.app_settings, public.services, public.combo_prices, public.staff, public.clients, public.client_sessions, public.appointments from anon, authenticated;

-- O barbeiro é quem está em staff.
create or replace function public.is_barber()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;
revoke all on function public.is_barber() from public;
grant execute on function public.is_barber() to authenticated;

-- Catálogo (sem dado pessoal): leitura para todos.
grant select on public.app_settings, public.services, public.combo_prices to anon, authenticated;
drop policy if exists "catalogo leitura" on public.app_settings;
create policy "catalogo leitura" on public.app_settings for select to anon, authenticated using (true);
drop policy if exists "catalogo leitura" on public.services;
create policy "catalogo leitura" on public.services for select to anon, authenticated using (true);
drop policy if exists "catalogo leitura" on public.combo_prices;
create policy "catalogo leitura" on public.combo_prices for select to anon, authenticated using (true);

-- staff: cada usuário só vê a própria linha (o painel usa isso para saber se tem acesso).
grant select on public.staff to authenticated;
drop policy if exists "staff ve a si mesmo" on public.staff;
create policy "staff ve a si mesmo" on public.staff for select to authenticated using (user_id = auth.uid());

-- Agendamentos: só o barbeiro. O anônimo não tem nenhuma política (nem select).
grant select, insert, update, delete on public.appointments to authenticated;
drop policy if exists "barbeiro le e altera agendamentos" on public.appointments;
create policy "barbeiro le e altera agendamentos" on public.appointments for all to authenticated using (public.is_barber()) with check (public.is_barber());

-- Clientes: só o barbeiro, e sem a coluna pin_hash (só has_pin).
grant select (id, name, phone, consent_whatsapp, has_pin, pin_locked_until, created_at) on public.clients to authenticated;
grant update (name, phone, consent_whatsapp) on public.clients to authenticated;
drop policy if exists "barbeiro le clientes" on public.clients;
create policy "barbeiro le clientes" on public.clients for select to authenticated using (public.is_barber());
drop policy if exists "barbeiro altera clientes" on public.clients;
create policy "barbeiro altera clientes" on public.clients for update to authenticated using (public.is_barber()) with check (public.is_barber());

-- client_sessions: nenhuma política. Só as funções abaixo (security definer) mexem nela.

-- ---------------------------------------------------------------------
-- Funções auxiliares (internas)
-- ---------------------------------------------------------------------
-- "Agora" no fuso da barbearia.
create or replace function public._local_now()
returns timestamp
language sql stable
set search_path = public
as $$
  select now() at time zone (select time_zone from public.app_settings where id = 1);
$$;

-- Telefone canônico: DDD + número com nono dígito (11 dígitos), sem 55. Inválido = null.
-- Mesmas regras de normalizePhone (js/utils.js).
create or replace function public._normalize_phone(p text)
returns text
language plpgsql immutable
as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if length(d) in (12, 13) and left(d, 2) = '55' then d := substr(d, 3); end if;
  if substr(d, 1, 1) = '0' or substr(d, 2, 1) = '0' then return null; end if;
  if length(d) = 10 and substr(d, 3, 1) ~ '[6-9]' then d := substr(d, 1, 2) || '9' || substr(d, 3); end if;
  if length(d) <> 11 or substr(d, 3, 1) <> '9' then return null; end if;
  return d;
end;
$$;

-- Texto curto (nome): sem controles nem < >, espaços juntados.
create or replace function public._clean_text(p text)
returns text
language sql immutable
as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[\x00-\x1F\x7F-\x9F<>\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]', ' ', 'g'), '\s+', ' ', 'g'));
$$;

-- Observações: mantém quebras de linha (até 2 seguidas), tira controles.
create or replace function public._clean_notes(p text)
returns text
language sql immutable
as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(replace(replace(coalesce(p, ''), E'\r\n', E'\n'), E'\r', E'\n'),
    '[\x00-\x09\x0B-\x1F\x7F-\x9F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]', ' ', 'g'),
    '[ \t]+', ' ', 'g'), ' ?\n ?', E'\n', 'g'), E'\n{3,}', E'\n\n', 'g'), E' \n');
$$;

-- Valida e resume uma lista de serviços: ids na ordem do catálogo, duração somada e preço da combinação.
create or replace function public._services_summary(p_services text[], out ids text[], out duration int, out price numeric)
language plpgsql stable
set search_path = public
as $$
declare
  n int := coalesce(cardinality(p_services), 0);
  maxs int := (select max_services from public.app_settings where id = 1);
  v_combo text;
begin
  if n < 1 or n > maxs or (select count(distinct x) from unnest(p_services) x) <> n then ids := null; return; end if;
  select array_agg(s.id order by s.sort), sum(s.duration)::int, sum(s.price)
    into ids, duration, price
    from public.services s where s.id = any (p_services);
  if coalesce(cardinality(ids), 0) <> n then ids := null; return; end if;
  v_combo := array_to_string(ids, '+');
  select coalesce((select c.price from public.combo_prices c where c.combo = v_combo), price) into price;
end;
$$;

-- Sessão do cliente ("lembrar neste aparelho"): devolve o token; guarda só o hash.
create or replace function public._open_client_session(p_client uuid)
returns text
language plpgsql volatile
set search_path = public, extensions
as $$
declare
  token text := encode(extensions.gen_random_bytes(32), 'hex');
  days int := (select session_days from public.app_settings where id = 1);
begin
  delete from public.client_sessions where expires_at < now();
  insert into public.client_sessions (token_hash, client_id, expires_at)
    values (encode(extensions.digest(token, 'sha256'), 'hex'), p_client, now() + make_interval(days => days));
  return token;
end;
$$;

create or replace function public._session_client(p_token text)
returns uuid
language sql stable
set search_path = public, extensions
as $$
  select client_id from public.client_sessions
   where p_token is not null and length(p_token) between 32 and 128
     and token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and expires_at > now();
$$;

-- Confere a senha com limite de tentativas. A tentativa errada fica gravada (a função que
-- chama devolve o erro como resultado, sem desfazer a transação).
create or replace function public._check_pin(p_client uuid, p_pin text)
returns text   -- 'ok' | 'senha-errada' | 'bloqueado'
language plpgsql volatile
set search_path = public, extensions
as $$
declare
  c public.clients%rowtype;
  s public.app_settings%rowtype;
begin
  select * into s from public.app_settings where id = 1;
  select * into c from public.clients where id = p_client for update;
  if c.pin_locked_until is not null and c.pin_locked_until > now() then return 'bloqueado'; end if;
  if p_pin ~ '^\d{4,6}$' and c.pin_hash is not null and extensions.crypt(p_pin, c.pin_hash) = c.pin_hash then
    update public.clients set pin_failed = 0, pin_locked_until = null where id = p_client;
    return 'ok';
  end if;
  if c.pin_failed + 1 >= s.pin_max_attempts then
    update public.clients set pin_failed = 0, pin_locked_until = now() + make_interval(mins => s.pin_lock_minutes) where id = p_client;
    return 'bloqueado';
  end if;
  update public.clients set pin_failed = pin_failed + 1 where id = p_client;
  return 'senha-errada';
end;
$$;

create or replace function public._appointment_json(a public.appointments)
returns jsonb
language sql immutable
as $$
  select jsonb_build_object(
    'id', a.id, 'clientId', a.client_id, 'clientName', a.client_name, 'phone', a.phone, 'services', to_jsonb(a.services),
    'barberId', a.barber_id, 'dateKey', to_char(a.date_key, 'YYYY-MM-DD'), 'time', to_char(a.start_time, 'HH24:MI'),
    'duration', a.duration, 'price', a.price, 'priceFinal', a.price_final, 'status', a.status, 'source', a.source,
    'notes', a.notes, 'isNew', a.is_new, 'seenByBarber', a.seen_by_barber, 'createdAt', a.created_at);
$$;

revoke all on function public._local_now(), public._normalize_phone(text), public._clean_text(text), public._clean_notes(text),
  public._services_summary(text[]), public._open_client_session(uuid), public._session_client(text), public._check_pin(uuid, text),
  public._appointment_json(public.appointments) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Site do cliente (anônimo)
-- ---------------------------------------------------------------------
-- Horários ocupados da janela: só data, hora e duração.
create or replace function public.busy_slots(p_from date default null, p_to date default null)
returns table (date_key date, start_time text, duration int)
language sql stable security definer
set search_path = public
as $$
  with s as (select * from public.app_settings where id = 1),
       today as (select (public._local_now())::date as d)
  select a.date_key, to_char(a.start_time, 'HH24:MI'), a.duration
    from public.appointments a, s, today
   where a.status in ('marcado', 'atendido')
     and a.date_key between greatest(coalesce(p_from, today.d), today.d)
                        and least(coalesce(p_to, today.d + s.booking_window_days - 1), today.d + s.booking_window_days - 1)
   order by 1, 2;
$$;

-- Agendamento pelo site. Revalida tudo no banco, com trava por dia: dois clientes nunca
-- ficam com o mesmo horário. Devolve { ok, reason, message, appointment, token }.
create or replace function public.book_appointment(
  p_services text[],
  p_date date,
  p_time text,
  p_name text,
  p_phone text,
  p_accept_terms boolean,
  p_consent_whatsapp boolean default false,
  p_notes text default '',
  p_pin text default null,
  p_token text default null
)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  s public.app_settings%rowtype;
  sv record;
  v_name text := public._clean_text(p_name);
  v_phone text := public._normalize_phone(p_phone);
  v_notes text := public._clean_notes(p_notes);
  local_now timestamp := public._local_now();
  today date := local_now::date;
  start_min int;
  end_min int;
  open_min int;
  close_min int;
  b jsonb;
  c public.clients%rowtype;
  pin_check text;
  a public.appointments%rowtype;
  token text;
  fail constant text := 'Esse horário não está mais livre. Escolha outro.';
begin
  select * into s from public.app_settings where id = 1;
  sv := public._services_summary(p_services);
  if sv.ids is null then
    return jsonb_build_object('ok', false, 'reason', 'servico', 'message', format('Escolha de 1 a %s serviços, sem repetir.', s.max_services));
  end if;
  if char_length(v_name) < 2 then return jsonb_build_object('ok', false, 'reason', 'nome', 'message', 'Informe o nome.'); end if;
  if char_length(v_name) > 40 then v_name := btrim(left(v_name, 40)); end if;
  if v_phone is null then return jsonb_build_object('ok', false, 'reason', 'telefone', 'message', 'Informe um WhatsApp válido com DDD.'); end if;
  if p_accept_terms is not true then return jsonb_build_object('ok', false, 'reason', 'termos', 'message', 'Aceite os Termos de Serviço para marcar.'); end if;
  if char_length(v_notes) > s.notes_max then
    return jsonb_build_object('ok', false, 'reason', 'observacoes', 'message', format('As observações podem ter até %s caracteres.', s.notes_max));
  end if;
  if p_date is null or p_date < today or p_date > today + s.booking_window_days - 1 then
    return jsonb_build_object('ok', false, 'reason', 'fora-da-janela', 'message', format('Dá para marcar de hoje até %s dias à frente.', s.booking_window_days - 1));
  end if;
  if not (extract(dow from p_date)::int = any (s.open_days)) then
    return jsonb_build_object('ok', false, 'reason', 'fechado', 'message', 'Não tem atendimento nesse dia.');
  end if;
  if p_time !~ '^\d{2}:\d{2}$' then return jsonb_build_object('ok', false, 'reason', 'invalido', 'message', 'Horário inválido.'); end if;
  start_min := split_part(p_time, ':', 1)::int * 60 + split_part(p_time, ':', 2)::int;
  end_min := start_min + sv.duration;
  open_min := extract(epoch from s.open_time)::int / 60;
  close_min := extract(epoch from s.close_time)::int / 60;
  if start_min < open_min or end_min > close_min or (start_min - open_min) % s.slot_step_minutes <> 0 then
    return jsonb_build_object('ok', false, 'reason', 'fora-do-expediente', 'message', 'Horário fora do expediente.');
  end if;
  if p_date = today and start_min < extract(hour from local_now)::int * 60 + extract(minute from local_now)::int then
    return jsonb_build_object('ok', false, 'reason', 'passou', 'message', 'Esse horário já passou.');
  end if;
  for b in select * from jsonb_array_elements(s.breaks) loop
    if start_min < split_part(b->>'end', ':', 1)::int * 60 + split_part(b->>'end', ':', 2)::int
       and split_part(b->>'start', ':', 1)::int * 60 + split_part(b->>'start', ':', 2)::int < end_min then
      return jsonb_build_object('ok', false, 'reason', 'bloqueio', 'message', fail);
    end if;
  end loop;

  -- Trava do dia: quem chegar depois espera e revalida com a agenda já atualizada.
  perform pg_advisory_xact_lock(hashtext('agenda:' || s.default_barber_id || ':' || p_date::text));
  if exists (
    select 1 from public.appointments x
     where x.barber_id = s.default_barber_id and x.date_key = p_date and x.status in ('marcado', 'atendido')
       and start_min < extract(epoch from x.start_time)::int / 60 + x.duration
       and extract(epoch from x.start_time)::int / 60 < end_min
  ) then
    return jsonb_build_object('ok', false, 'reason', 'ocupado', 'message', fail);
  end if;

  -- Cliente: o WhatsApp sozinho não basta. Quem já tem senha confirma com ela (ou com o acesso
  -- lembrado no aparelho); quem não tem cria uma agora.
  select * into c from public.clients where clients.phone = v_phone for update;
  if found and c.pin_hash is not null then
    if public._session_client(p_token) is distinct from c.id then
      pin_check := public._check_pin(c.id, p_pin);
      if pin_check = 'bloqueado' then
        return jsonb_build_object('ok', false, 'reason', 'bloqueado', 'message', 'Muitas tentativas erradas. Tente de novo mais tarde ou peça ao barbeiro para redefinir a senha.');
      elsif pin_check <> 'ok' then
        return jsonb_build_object('ok', false, 'reason', 'senha-errada', 'message', 'Senha não confere. Use a senha do seu primeiro agendamento ou peça ao barbeiro para redefinir.');
      end if;
    end if;
    update public.clients set name = v_name, consent_whatsapp = coalesce(p_consent_whatsapp, false) where id = c.id;
  else
    if coalesce(p_pin, '') !~ '^\d{4,6}$' then
      return jsonb_build_object('ok', false, 'reason', 'senha-nova', 'message', 'Crie uma senha de 4 a 6 números. Ela abre "Meus cortes".');
    end if;
    if found then
      update public.clients set name = v_name, consent_whatsapp = coalesce(p_consent_whatsapp, false),
        pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), pin_failed = 0, pin_locked_until = null
       where id = c.id;
    else
      insert into public.clients (name, phone, consent_whatsapp, pin_hash)
        values (v_name, v_phone, coalesce(p_consent_whatsapp, false), extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
        returning * into c;
    end if;
  end if;

  insert into public.appointments (client_id, client_name, phone, services, barber_id, date_key, start_time, duration, price, price_final,
                                   status, source, notes, terms_accepted, consent_whatsapp, is_new, seen_by_barber)
    values (c.id, v_name, v_phone, sv.ids, s.default_barber_id, p_date, p_time::time, sv.duration, sv.price, sv.price,
            'marcado', 'site', v_notes, true, coalesce(p_consent_whatsapp, false), true, false)
    returning * into a;
  token := public._open_client_session(c.id);
  return jsonb_build_object('ok', true, 'appointment', public._appointment_json(a) - 'clientId' - 'price' - 'priceFinal' - 'phone', 'token', token, 'clientName', v_name);
end;
$$;

-- "Meus cortes": entra com WhatsApp + senha. A mensagem de erro é a mesma para número
-- desconhecido e senha errada (não revela quem é cliente).
create or replace function public.client_login(p_phone text, p_pin text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  v_phone text := public._normalize_phone(p_phone);
  c public.clients%rowtype;
  r text;
begin
  select * into c from public.clients where clients.phone = v_phone;
  if not found or c.pin_hash is null then
    perform extensions.crypt(coalesce(p_pin, ''), extensions.gen_salt('bf', 8)); -- mesmo tempo de resposta
    return jsonb_build_object('ok', false, 'reason', 'login', 'message', 'WhatsApp ou senha não conferem.');
  end if;
  r := public._check_pin(c.id, p_pin);
  if r = 'bloqueado' then
    return jsonb_build_object('ok', false, 'reason', 'bloqueado', 'message', 'Muitas tentativas erradas. Tente de novo mais tarde ou peça ao barbeiro para redefinir a senha.');
  elsif r <> 'ok' then
    return jsonb_build_object('ok', false, 'reason', 'login', 'message', 'WhatsApp ou senha não conferem.');
  end if;
  return jsonb_build_object('ok', true, 'token', public._open_client_session(c.id), 'client', jsonb_build_object('name', c.name));
end;
$$;

-- Histórico do próprio cliente (só com o token dele).
create or replace function public.client_history(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  cid uuid := public._session_client(p_token);
  c public.clients%rowtype;
begin
  if cid is null then
    return jsonb_build_object('ok', false, 'reason', 'sessao', 'message', 'Seu acesso expirou. Entre de novo com WhatsApp e senha.');
  end if;
  select * into c from public.clients where id = cid;
  return jsonb_build_object(
    'ok', true,
    'todayKey', to_char(public._local_now(), 'YYYY-MM-DD'),
    'client', jsonb_build_object('name', c.name, 'phone', c.phone),
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'dateKey', to_char(a.date_key, 'YYYY-MM-DD'), 'time', to_char(a.start_time, 'HH24:MI'),
                                          'duration', a.duration, 'services', to_jsonb(a.services), 'status', a.status, 'notes', a.notes)
                       order by a.date_key, a.start_time)
        from public.appointments a where a.client_id = cid), '[]'::jsonb));
end;
$$;

create or replace function public.client_logout(p_token text)
returns jsonb
language sql volatile security definer
set search_path = public, extensions
as $$
  delete from public.client_sessions where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  select jsonb_build_object('ok', true);
$$;

-- ---------------------------------------------------------------------
-- Painel do barbeiro (usuário logado e cadastrado em staff)
-- ---------------------------------------------------------------------
-- Encaixe: sem checagem de conflito (o barbeiro decide; pode sobrepor).
create or replace function public.panel_create_appointment(
  p_services text[],
  p_date date,
  p_time text,
  p_name text,
  p_phone text default '',
  p_price_final numeric default null,
  p_already_done boolean default false,
  p_notes text default ''
)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare
  s public.app_settings%rowtype;
  sv record;
  v_name text := public._clean_text(p_name);
  raw_phone text := btrim(coalesce(p_phone, ''));
  v_phone text := public._normalize_phone(p_phone);
  final numeric := coalesce(p_price_final, null);
  c public.clients%rowtype;
  a public.appointments%rowtype;
begin
  if not public.is_barber() then
    return jsonb_build_object('ok', false, 'reason', 'acesso', 'message', 'Entre como barbeiro para encaixar.');
  end if;
  select * into s from public.app_settings where id = 1;
  sv := public._services_summary(p_services);
  if sv.ids is null then return jsonb_build_object('ok', false, 'reason', 'servico', 'message', format('Escolha de 1 a %s serviços, sem repetir.', s.max_services)); end if;
  if char_length(v_name) < 2 then return jsonb_build_object('ok', false, 'reason', 'nome', 'message', 'Informe o nome.'); end if;
  v_name := btrim(left(v_name, 40));
  if raw_phone <> '' and v_phone is null then return jsonb_build_object('ok', false, 'reason', 'telefone', 'message', 'WhatsApp inválido. Corrija ou deixe em branco.'); end if;
  if final is null then final := sv.price; end if;
  if final < 0 or final > 9999 then return jsonb_build_object('ok', false, 'reason', 'preco', 'message', 'Informe um valor válido, de 0 a 9999 reais.'); end if;
  if p_already_done and p_date <> (public._local_now())::date then
    return jsonb_build_object('ok', false, 'reason', 'atendido-fora-de-hoje', 'message', '"Já atendido agora" só vale para hoje.');
  end if;
  if not (extract(dow from p_date)::int = any (s.open_days)) then return jsonb_build_object('ok', false, 'reason', 'fechado', 'message', 'Não tem atendimento nesse dia.'); end if;
  if p_time !~ '^\d{2}:\d{2}$' then return jsonb_build_object('ok', false, 'reason', 'invalido', 'message', 'Horário inválido.'); end if;
  if char_length(public._clean_notes(p_notes)) > s.notes_max then return jsonb_build_object('ok', false, 'reason', 'observacoes', 'message', format('As observações podem ter até %s caracteres.', s.notes_max)); end if;

  if v_phone is not null then
    select * into c from public.clients where clients.phone = v_phone for update;
  end if;
  if c.id is null then
    insert into public.clients (name, phone) values (v_name, v_phone) returning * into c;
  else
    update public.clients set name = v_name where id = c.id;
  end if;
  insert into public.appointments (client_id, client_name, phone, services, barber_id, date_key, start_time, duration, price, price_final,
                                   status, source, notes, is_new, seen_by_barber)
    values (c.id, v_name, coalesce(v_phone, ''), sv.ids, s.default_barber_id, p_date, p_time::time,
            sv.duration, sv.price, round(final, 2), case when p_already_done then 'atendido' else 'marcado' end, 'painel',
            public._clean_notes(p_notes), false, true)
    returning * into a;
  return jsonb_build_object('ok', true, 'appointment', public._appointment_json(a));
end;
$$;

-- Concluir, falta ou cancelar (só a partir de "marcado").
create or replace function public.panel_set_status(p_id uuid, p_status text)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
declare a public.appointments%rowtype;
begin
  if not public.is_barber() then return jsonb_build_object('ok', false, 'reason', 'acesso'); end if;
  if p_status not in ('atendido', 'faltou', 'cancelado') then return jsonb_build_object('ok', false, 'reason', 'status'); end if;
  update public.appointments set status = p_status, is_new = false, seen_by_barber = true, updated_at = now()
   where id = p_id and status = 'marcado'
   returning * into a;
  if not found then return jsonb_build_object('ok', false, 'reason', 'transicao'); end if;
  return jsonb_build_object('ok', true, 'appointment', public._appointment_json(a));
end;
$$;

create or replace function public.panel_mark_seen(p_id uuid)
returns boolean
language plpgsql volatile security definer
set search_path = public
as $$
begin
  if not public.is_barber() then return false; end if;
  update public.appointments set seen_by_barber = true where id = p_id and seen_by_barber = false;
  return found;
end;
$$;

-- Redefinir a senha do cliente: apaga a senha e desconecta os aparelhos lembrados.
-- O cliente cria uma nova no próximo agendamento.
create or replace function public.reset_client_pin(p_client uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public
as $$
begin
  if not public.is_barber() then return jsonb_build_object('ok', false, 'reason', 'acesso'); end if;
  update public.clients set pin_hash = null, pin_failed = 0, pin_locked_until = null where id = p_client;
  if not found then return jsonb_build_object('ok', false, 'reason', 'nao-encontrado'); end if;
  delete from public.client_sessions where client_id = p_client;
  return jsonb_build_object('ok', true);
end;
$$;

-- Hoje e agora no fuso da barbearia (o painel e o site usam o relógio do banco como referência).
create or replace function public.server_clock()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object('todayKey', to_char(public._local_now(), 'YYYY-MM-DD'), 'time', to_char(public._local_now(), 'HH24:MI'));
$$;

-- ---------------------------------------------------------------------
-- PIN do painel (entrada rápida do barbeiro, sem e-mail).
-- O PIN fica só como hash. 5 erros seguidos travam a entrada por 15 min
-- (pin_max_attempts / pin_lock_minutes de app_settings).
-- Só a Edge Function panel-pin-login (chave service_role, no servidor) confere o PIN;
-- o site e o painel nunca leem esta tabela.
-- Definir ou trocar o PIN (SQL Editor):
--   select public.set_panel_pin('email-do-barbeiro@exemplo.com', '1234');
-- ---------------------------------------------------------------------
create table if not exists public.panel_pin (
  id int primary key default 1 check (id = 1),
  user_id uuid not null references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.panel_pin enable row level security;
revoke all on public.panel_pin from anon, authenticated;

create or replace function public.set_panel_pin(p_email text, p_pin text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_user uuid;
begin
  if coalesce(p_pin, '') !~ '^\d{4,6}$' then raise exception 'O PIN precisa ter de 4 a 6 números.'; end if;
  select u.id into v_user from auth.users u join public.staff st on st.user_id = u.id where lower(u.email) = lower(btrim(p_email));
  if v_user is null then raise exception 'Esse e-mail não está na tabela staff (passo "Liberar o barbeiro" do SETUP.md).'; end if;
  insert into public.panel_pin (id, user_id, pin_hash) values (1, v_user, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (id) do update set user_id = excluded.user_id, pin_hash = excluded.pin_hash, failed = 0, locked_until = null, updated_at = now();
end;
$$;

create or replace function public.panel_pin_check(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.panel_pin;
  s public.app_settings;
  v_email text;
begin
  select * into s from public.app_settings where id = 1;
  select * into r from public.panel_pin where id = 1 for update;
  if not found then return jsonb_build_object('status', 'sem-pin'); end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('status', 'bloqueado', 'minutes', ceil(extract(epoch from r.locked_until - now()) / 60)::int);
  end if;
  if coalesce(p_pin, '') ~ '^\d{4,6}$' and extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
    update public.panel_pin set failed = 0, locked_until = null where id = 1;
    select u.email into v_email from auth.users u join public.staff st on st.user_id = u.id where u.id = r.user_id;
    if v_email is null then return jsonb_build_object('status', 'sem-acesso'); end if;
    return jsonb_build_object('status', 'ok', 'email', v_email);
  end if;
  if r.failed + 1 >= s.pin_max_attempts then
    update public.panel_pin set failed = 0, locked_until = now() + make_interval(mins => s.pin_lock_minutes) where id = 1;
    return jsonb_build_object('status', 'bloqueado', 'minutes', s.pin_lock_minutes);
  end if;
  update public.panel_pin set failed = failed + 1 where id = 1;
  return jsonb_build_object('status', 'errado', 'left', s.pin_max_attempts - r.failed - 1);
end;
$$;

revoke all on function public.set_panel_pin(text, text), public.panel_pin_check(text) from public, anon, authenticated;
grant execute on function public.panel_pin_check(text) to service_role;

-- Quem pode chamar o quê.
revoke all on function public.busy_slots(date, date), public.book_appointment(text[], date, text, text, text, boolean, boolean, text, text, text),
  public.client_login(text, text), public.client_history(text), public.client_logout(text),
  public.panel_create_appointment(text[], date, text, text, text, numeric, boolean, text), public.panel_set_status(uuid, text),
  public.panel_mark_seen(uuid), public.reset_client_pin(uuid), public.server_clock() from public;
grant execute on function public.busy_slots(date, date), public.book_appointment(text[], date, text, text, text, boolean, boolean, text, text, text),
  public.client_login(text, text), public.client_history(text), public.client_logout(text), public.server_clock() to anon, authenticated;
grant execute on function public.panel_create_appointment(text[], date, text, text, text, numeric, boolean, text), public.panel_set_status(uuid, text),
  public.panel_mark_seen(uuid), public.reset_client_pin(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Tempo real: o painel recebe agendamento novo sem recarregar (respeita o RLS acima).
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'appointments') then
    alter publication supabase_realtime add table public.appointments;
  end if;
end;
$$;
