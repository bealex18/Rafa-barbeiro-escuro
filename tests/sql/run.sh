#!/usr/bin/env bash
# Testa supabase/schema.sql num Postgres local (não precisa de conta no Supabase).
# Uso: PGHOST=... PGPORT=... PGUSER=postgres tests/sql/run.sh
# Cria e apaga o banco "barbeiro_teste". Requer psql e um Postgres 15 ou mais novo com pgcrypto.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=barbeiro_teste
P=(psql -v ON_ERROR_STOP=1 -q -X)
"${P[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null 2>&1
"${P[@]}" -d $DB -f tests/sql/supabase_stub.sql >/dev/null 2>&1
"${P[@]}" -d $DB -f supabase/schema.sql >/dev/null 2>&1
"${P[@]}" -d $DB -f supabase/schema.sql >/dev/null 2>&1 # rodar de novo não pode quebrar nem apagar nada
"${P[@]}" -d $DB -f tests/sql/policies.test.sql 2>&1 | grep -E 'ok:|FALHOU|PASSARAM|ERROR' || true

# Dois clientes no mesmo horário ao mesmo tempo: a trava faz um esperar o outro e recusar.
DAY=$("${P[@]}" -d $DB -tAc "select min(x)::date from generate_series((now() at time zone 'America/Sao_Paulo')::date + 2, (now() at time zone 'America/Sao_Paulo')::date + 9, interval '1 day') x where extract(dow from x)::int in (2,3,4,5,6)")
CALL="select coalesce((public.book_appointment('{corte,barba}', '$DAY', '14:00', 'Concorrente', '%s', true, false, '', '1234', null))->>'reason', 'ok')"
OUT_A=$(mktemp); OUT_B=$(mktemp)
"${P[@]}" -d $DB -tA -c "set role anon" -c "begin" -c "$(printf "$CALL" 21977770001)" -c "select pg_sleep(2)" -c "commit" >"$OUT_A" &
sleep 0.5
"${P[@]}" -d $DB -tA -c "set role anon" -c "$(printf "$CALL" 21977770002)" >"$OUT_B"
wait
A=$(grep -v '^$' "$OUT_A" | head -1 || true); B=$(grep -v '^$' "$OUT_B" | head -1 || true)
rm -f "$OUT_A" "$OUT_B"
if [[ "$A" == "ok" && "$B" == "ocupado" ]]; then
  echo "ok: dois clientes ao mesmo tempo no mesmo horário: o segundo recebe 'ocupado'"
else
  echo "FALHOU: concorrência (primeiro: '$A', segundo: '$B')"; exit 1
fi
N=$("${P[@]}" -d $DB -tAc "select count(*) from appointments where date_key = '$DAY' and start_time = '14:00' and status = 'marcado'")
[[ "$N" == "1" ]] && echo "ok: só um agendamento gravado nesse horário" || { echo "FALHOU: $N agendamentos no mesmo horário"; exit 1; }
"${P[@]}" -d postgres -c "drop database $DB" >/dev/null
