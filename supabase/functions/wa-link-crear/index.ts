// ═══════════════════════════════════════════════════════════════
//  Edge Function · wa-link-crear   (solo equipo)
//  Genera el link de un solo uso para que UN cliente conecte su
//  WhatsApp al CRM propio desde conectar.html, sin login.
//
//  Deploy:
//    npx supabase functions deploy wa-link-crear \
//      --project-ref ggcstolnadkkqhsqpzql --no-verify-jwt
//
//  Auth (antes de cualquier otra cosa, sin escribir nada si falla):
//    x-user-token → getUser(publishable) → 401 si no hay sesión válida.
//    Chequeo de equipo con es_equipo() corrido con el token del usuario
//    → 403 si no es equipo.
//
//  Recibe:   { cliente_id: uuid }
//  Devuelve: { ok:true, url, expira_at, cliente_nombre } | { ok:false, error }
//
//  Efectos (con service_role):
//    1. Anula los links del cliente no usados y no vencidos
//       (anulado_at = now()) → queda uno solo vivo por cliente.
//    2. Inserta el nuevo con el SHA-256 del token. El token en claro
//       sale solo en la respuesta, nunca se guarda.
// ═══════════════════════════════════════════════════════════════

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS, json } from '../_shared/meta.ts';
import { sha256Hex, tokenNuevo, URL_BASE, VENCE_HORAS } from '../_shared/link-conexion.ts';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const PUBLISHABLE = 'sb_publishable_XQsl345-6ALOLuHksEpeJA_7hxfr9LO';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const err = (error: string, status: number) => json({ ok: false, error }, status);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return err('Method Not Allowed', 405);

  // ── 1. Auth: sesión válida ────────────────────────────────────
  // El anon legacy que manda el navegador en Authorization NUNCA autoriza.
  const userToken = (req.headers.get('x-user-token') ?? '').trim();
  if (!userToken) return err('Sin sesión', 401);
  const authClient = createClient(SB_URL, PUBLISHABLE);
  const { data: { user }, error: eUser } = await authClient.auth.getUser(userToken);
  if (eUser || !user) return err('Sesión inválida', 401);

  // ── 2. Auth: equipo (es_equipo(), con el token del usuario) ──
  const comoUsuario = createClient(SB_URL, PUBLISHABLE, {
    global: { headers: { Authorization: 'Bearer ' + userToken } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: esEquipo, error: eEquipo } = await comoUsuario.rpc('es_equipo');
  if (eEquipo) {
    console.error('[wa-link-crear] es_equipo falló:', eEquipo.message);
    return err('No se pudo verificar que seas del equipo.', 403);
  }
  if (esEquipo !== true) return err('Solo el equipo puede generar links de conexión.', 403);

  // ── 3. Input ──────────────────────────────────────────────────
  let body: any = {};
  try { body = await req.json(); } catch { /* vacío */ }
  const clienteId = String(body?.cliente_id ?? '').trim();
  if (!UUID_RE.test(clienteId)) return err('Elegí un cliente.', 400);

  const admin = createClient(SB_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: cliente, error: eCli } = await admin
    .from('clientes').select('id, nombre').eq('id', clienteId).maybeSingle();
  if (eCli) return err('No se pudo leer el cliente.', 500);
  if (!cliente) return err('Ese cliente no existe.', 404);

  // ── 4. Anular los vivos de este cliente ──────────────────────
  const ahora = new Date().toISOString();
  const { error: eAnular } = await admin
    .from('wa_link_conexion')
    .update({ anulado_at: ahora })
    .eq('cliente_id', clienteId)
    .is('usado_at', null)
    .is('anulado_at', null)
    .gt('expira_at', ahora);
  if (eAnular) {
    console.error('[wa-link-crear] anular:', eAnular.message);
    return err('No se pudo anular el link anterior.', 500);
  }

  // ── 5. Link nuevo ─────────────────────────────────────────────
  const token = tokenNuevo();
  const expira_at = new Date(Date.now() + VENCE_HORAS * 3600_000).toISOString();
  const { error: eIns } = await admin.from('wa_link_conexion').insert({
    token_hash: await sha256Hex(token),
    cliente_id: clienteId,
    creado_por: user.id,
    expira_at,
  });
  if (eIns) {
    console.error('[wa-link-crear] insert:', eIns.message);
    return err('No se pudo guardar el link.', 500);
  }

  return json({
    ok: true,
    url: `${URL_BASE}?t=${token}`,
    expira_at,
    cliente_nombre: cliente.nombre,
  });
});
