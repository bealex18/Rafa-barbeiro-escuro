// Edge Function: entrada do painel só com PIN.
// Recebe { pin }, confere no banco (public.panel_pin_check, com trava de tentativas)
// e, se estiver certo, devolve um token de uso único que o painel troca por uma
// sessão do barbeiro (auth.verifyOtp). A chave service_role fica só aqui, no servidor.
// Publicar: supabase functions deploy panel-pin-login --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, message: 'Método não aceito.' });

  let pin = '';
  try {
    pin = String((await req.json())?.pin ?? '');
  } catch {
    /* corpo inválido */
  }
  if (!/^\d{4,6}$/.test(pin)) return json({ ok: false, message: 'Digite o PIN de 4 números.' });

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await admin.rpc('panel_pin_check', { p_pin: pin });
  if (error) {
    console.error('panel_pin_check', error.message);
    return json({ ok: false, message: 'Não deu para conferir o PIN agora. Tente de novo.' });
  }
  if (data?.status === 'bloqueado') return json({ ok: false, message: `Muitas tentativas erradas. Tente de novo em ${data.minutes} min.` });
  if (data?.status === 'sem-pin') return json({ ok: false, message: 'O PIN do painel ainda não foi definido (veja SETUP.md).' });
  if (data?.status === 'sem-acesso') return json({ ok: false, message: 'Este barbeiro não tem acesso à agenda.' });
  if (data?.status !== 'ok') {
    const left = Number(data?.left);
    return json({ ok: false, message: left > 0 ? `PIN errado. Restam ${left} tentativa${left > 1 ? 's' : ''}.` : 'PIN errado.' });
  }

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: data.email });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    console.error('generateLink', linkError?.message);
    return json({ ok: false, message: 'Não deu para entrar agora. Tente de novo.' });
  }
  return json({ ok: true, token_hash: tokenHash });
});
