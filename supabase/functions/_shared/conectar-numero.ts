// ═══════════════════════════════════════════════════════════════
//  _shared/conectar-numero.ts
//
//  La lógica de conexión de un número por Embedded Signup
//  (coexistencia), para que la use SOLO wa-link-conectar:
//    1. canje del `code` por el token,
//    2. suscripción del WABA a la app,
//    3. resolución del phone_number_id cuando viene vacío,
//    4. upsert en cliente_whatsapp para el cliente_id que se le pasa.
//
//  ⚠️ DUPLICACIÓN A PROPÓSITO, PARA UNIFICAR DESPUÉS
//  Esto es una COPIA de la lógica de wa-conectar (17/12/2026, tomada
//  del código deployado; wa-conectar no está en el repo). wa-conectar
//  no se toca: anda en producción con el número de CoMakers y es
//  autocontenida a propósito. Cuando se unifique, wa-conectar debería
//  importar este módulo y borrar su copia.
//
//  Diferencias con wa-conectar, todas a propósito:
//   · No chequea sesión ni RLS del cliente: acá la autorización es el
//     link (wa-link-conectar ya validó el token y pasa el cliente_id
//     DEL LINK).
//   · Si phone_number_id viene vacío (pasa en coexistencia), lo resuelve
//     con GET /{waba_id}/phone_numbers usando el token del canje. Si el
//     WABA tiene un solo número, usa ese; si tiene varios, no adivina y
//     devuelve error. wa-conectar en cambio lo exige y corta.
//   · Devuelve { ok, error, detalle } en vez de una Response: `error` es
//     legible para el cliente final, `detalle` (lo que dijo Meta) va a
//     wa_link_conexion.ultimo_error.
//
//  Secrets (los mismos que ya usa wa-conectar, solo por env):
//    WHATSAPP_APP_SECRET   para canjear el code por el token.
// ═══════════════════════════════════════════════════════════════

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const GRAPH = 'https://graph.facebook.com/v26.0';
// App ID público de CoMakers WS (el mismo que wa-conectar y las páginas).
const APP_ID = '2055227465355347';
// waba_id y phone_number_id son IDs numéricos de Meta (largos).
const ID_RE = /^[0-9]{5,}$/;
const TIMEOUT_MS = 20_000;

export type DatosSignup = {
  code: string;
  waba_id: string;
  phone_number_id: string;   // puede venir vacío en coexistencia
};

export type ResultadoConexion =
  | { ok: true; phone_number_id: string; waba_id: string }
  | { ok: false; error: string; detalle?: string };

const REINTENTAR = 'Probá de nuevo y, si vuelve a pasar, avisale a CoMakers.';

async function pedir(url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = await r.json().catch(() => null);
  return { r, body };
}

export async function conectarNumero(
  admin: SupabaseClient,
  clienteId: string,
  datos: DatosSignup,
): Promise<ResultadoConexion> {
  const APP_SECRET = Deno.env.get('WHATSAPP_APP_SECRET') ?? '';
  if (!APP_SECRET) {
    return { ok: false, error: 'La conexión no está disponible en este momento. Avisale a CoMakers.', detalle: 'Falta WHATSAPP_APP_SECRET en el servidor.' };
  }

  const code = (datos.code || '').trim();
  const wabaId = String(datos.waba_id || '').replace(/\D/g, '');
  let phoneId = String(datos.phone_number_id || '').replace(/\D/g, '');

  if (!code) return { ok: false, error: 'Meta no devolvió el código de conexión. ' + REINTENTAR, detalle: 'sin code' };
  if (!ID_RE.test(wabaId)) {
    return { ok: false, error: 'Meta no nos pasó la cuenta de WhatsApp Business. ' + REINTENTAR, detalle: 'sin waba_id' };
  }

  // ── 1. Cambiar el code por un token ───────────────────────────
  // Tiene acceso al WABA que el cliente compartió. Se usa solo acá y no
  // se guarda.
  const tokenUrl = `${GRAPH}/oauth/access_token`
    + `?client_id=${APP_ID}`
    + `&client_secret=${encodeURIComponent(APP_SECRET)}`
    + `&code=${encodeURIComponent(code)}`;
  const tok = await pedir(tokenUrl);
  const accessToken = tok.body?.access_token;
  if (!tok.r.ok || !accessToken) {
    const det = tok.body?.error?.message || `Meta rechazó el código (${tok.r.status}).`;
    console.log('[conectar-numero] fallo code→token:', JSON.stringify(tok.body?.error ?? tok.body));
    return { ok: false, error: 'Meta no validó la conexión. ' + REINTENTAR, detalle: 'code→token: ' + det };
  }

  // ── 2. Resolver phone_number_id si vino vacío (coexistencia) ──
  if (!ID_RE.test(phoneId)) {
    const nums = await pedir(`${GRAPH}/${wabaId}/phone_numbers?fields=id,display_phone_number`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const lista: any[] = Array.isArray(nums.body?.data) ? nums.body.data : [];
    if (!nums.r.ok) {
      const det = nums.body?.error?.message || `HTTP ${nums.r.status}`;
      return { ok: false, error: 'No pudimos leer el número en Meta. ' + REINTENTAR, detalle: 'phone_numbers: ' + det };
    }
    if (lista.length !== 1 || !ID_RE.test(String(lista[0]?.id ?? ''))) {
      return {
        ok: false,
        error: lista.length > 1
          ? 'Tu cuenta de WhatsApp Business tiene más de un número y no sabemos cuál conectar. Avisale a CoMakers.'
          : 'Meta no nos pasó el número. ' + REINTENTAR,
        detalle: `phone_numbers devolvió ${lista.length} números`,
      };
    }
    phoneId = String(lista[0].id);
  }

  // ── 3. Suscribir el WABA a nuestra app ────────────────────────
  // Es lo que "enciende" wa-webhook para ese número.
  const sub = await pedir(`${GRAPH}/${wabaId}/subscribed_apps`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
  });
  if (!sub.r.ok || !(sub.body?.success === true)) {
    const det = sub.body?.error?.message || `Meta rechazó la suscripción (${sub.r.status}).`;
    console.log('[conectar-numero] fallo subscribed_apps:', JSON.stringify(sub.body?.error ?? sub.body));
    return { ok: false, error: 'No pudimos terminar de conectar el número en Meta. ' + REINTENTAR, detalle: 'subscribed_apps: ' + det };
  }

  // ── 4. Guardar el mapeo (service_role) ────────────────────────
  // Igual que wa-conectar: phone_number_id es UNIQUE global; do-update
  // pisa cliente_id y waba_id y lo deja activo. Las demás columnas
  // (moneda, dataset_id, …) no se tocan.
  const { error: errUp } = await admin.from('cliente_whatsapp').upsert(
    { cliente_id: clienteId, phone_number_id: phoneId, waba_id: wabaId, activo: true },
    { onConflict: 'phone_number_id' },
  );
  if (errUp) {
    console.log('[conectar-numero] fallo upsert cliente_whatsapp:', errUp.message);
    return { ok: false, error: 'Se conectó en Meta pero no pudimos guardarlo. Avisale a CoMakers.', detalle: 'upsert cliente_whatsapp: ' + errUp.message };
  }

  return { ok: true, waba_id: wabaId, phone_number_id: phoneId };
}
