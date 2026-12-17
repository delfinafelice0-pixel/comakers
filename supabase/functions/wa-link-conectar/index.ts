// ═══════════════════════════════════════════════════════════════
//  Edge Function · wa-link-conectar   (PÚBLICA, la usa el cliente)
//  La llama conectar.html, sin login. La protección es el token del
//  link: se busca SIEMPRE por sha256(t), y el cliente es SIEMPRE el
//  del link (cualquier cliente que venga en el body se ignora).
//
//  Deploy:
//    npx supabase functions deploy wa-link-conectar \
//      --project-ref ggcstolnadkkqhsqpzql --no-verify-jwt
//
//  Recibe:
//    { accion:"validar",  t }
//      → { ok:true, estado, cliente_nombre?, expira_at? }
//        (nombre y vencimiento SOLO si estado = "valido")
//    { accion:"conectar", t, code, waba_id, phone_number_id }
//      → { ok:true } | { ok:false, estado?, error }
//
//  Estados: valido · vencido · usado · anulado · inexistente.
//
//  conectar:
//    1. Link no válido → error con el estado, sin llamar a Meta.
//    2. Corre la lógica de wa-conectar (copiada en
//       _shared/conectar-numero.ts) para el cliente_id DEL LINK.
//    3. Bien → usado_at = now(), ultimo_error = null.
//    4. Mal  → ultimo_error, NO se marca usado (puede reintentar con
//       el mismo link), error legible.
// ═══════════════════════════════════════════════════════════════

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS, json } from '../_shared/meta.ts';
import { estadoDe, sha256Hex, TOKEN_RE, type FilaLink } from '../_shared/link-conexion.ts';
import { conectarNumero } from '../_shared/conectar-numero.ts';

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const MENSAJE_ESTADO: Record<string, string> = {
  vencido: 'Este link venció. Pedile a CoMakers uno nuevo.',
  anulado: 'Este link venció. Pedile a CoMakers uno nuevo.',
  usado: 'Este WhatsApp ya quedó conectado. No tenés que hacer nada más.',
  inexistente: 'Link inválido. Pedile a CoMakers uno nuevo.',
};

const limpio = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);

async function buscar(t: string): Promise<{ fila: FilaLink | null; falla: boolean }> {
  if (!TOKEN_RE.test(t)) return { fila: null, falla: false };
  const { data, error } = await admin
    .from('wa_link_conexion')
    .select('id, cliente_id, expira_at, usado_at, anulado_at')
    .eq('token_hash', await sha256Hex(t))
    .maybeSingle();
  if (error) {
    console.error('[wa-link-conectar] buscar:', error.message);
    return { fila: null, falla: true };
  }
  return { fila: (data as FilaLink) ?? null, falla: false };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method Not Allowed' }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { /* vacío */ }
  const accion = limpio(body?.accion, 20);
  const t = limpio(body?.t, 100);

  if (accion !== 'validar' && accion !== 'conectar') {
    return json({ ok: false, error: 'Acción desconocida.' }, 400);
  }

  const { fila, falla } = await buscar(t);
  if (falla) return json({ ok: false, error: 'No pudimos revisar el link. Probá de nuevo en un rato.' }, 500);
  const estado = estadoDe(fila);

  // ── validar ───────────────────────────────────────────────────
  if (accion === 'validar') {
    if (estado !== 'valido') return json({ ok: true, estado });
    const { data: cli } = await admin
      .from('clientes').select('nombre').eq('id', fila!.cliente_id).maybeSingle();
    return json({ ok: true, estado, cliente_nombre: cli?.nombre ?? '', expira_at: fila!.expira_at });
  }

  // ── conectar ──────────────────────────────────────────────────
  if (estado !== 'valido') {
    return json({ ok: false, estado, error: MENSAJE_ESTADO[estado] }, 409);
  }

  const code = limpio(body?.code, 2000);
  const waba_id = limpio(body?.waba_id, 40).replace(/\D/g, '');
  const phone_number_id = limpio(body?.phone_number_id, 40).replace(/\D/g, '');
  if (!code) {
    return json({ ok: false, estado, error: 'Meta no devolvió el código de conexión. Probá de nuevo.' }, 400);
  }

  const linkId = fila!.id;
  let r;
  try {
    // El cliente es el DEL LINK. body.cliente_id, si viniera, se ignora.
    r = await conectarNumero(admin, fila!.cliente_id, { code, waba_id, phone_number_id });
  } catch (e) {
    r = { ok: false as const, error: 'No se pudo completar la conexión con Meta.', detalle: String(e) };
  }

  if (!r.ok) {
    const det = (r.detalle ? `${r.error} · ${r.detalle}` : r.error).slice(0, 1000);
    const { error: eErr } = await admin
      .from('wa_link_conexion').update({ ultimo_error: det }).eq('id', linkId);
    if (eErr) console.error('[wa-link-conectar] ultimo_error:', eErr.message);
    return json({ ok: false, estado, error: r.error }, 502);
  }

  // Solo si sigue sin usar (dos pestañas a la vez no lo marcan dos veces).
  const { error: eUso } = await admin
    .from('wa_link_conexion')
    .update({ usado_at: new Date().toISOString(), ultimo_error: null })
    .eq('id', linkId)
    .is('usado_at', null);
  if (eUso) console.error('[wa-link-conectar] usado_at:', eUso.message);

  return json({ ok: true });
});
