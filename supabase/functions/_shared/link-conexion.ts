// ═══════════════════════════════════════════════════════════════
//  _shared/link-conexion.ts
//  Lo que comparten wa-link-crear y wa-link-conectar: el hash del
//  token, el token nuevo y el estado de un link.
// ═══════════════════════════════════════════════════════════════

export const VENCE_HORAS = 72;
export const URL_BASE = 'https://comakers.com.ar/conectar.html';

// 32 bytes en base64url sin padding → 43 caracteres.
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function tokenNuevo(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(texto: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export type Estado = 'valido' | 'vencido' | 'usado' | 'anulado' | 'inexistente';

export type FilaLink = {
  id: string;
  cliente_id: string;
  expira_at: string;
  usado_at: string | null;
  anulado_at: string | null;
};

// Orden a propósito: "usado" gana (el cliente ya conectó, no tiene que
// hacer nada), después anulado, después vencido.
export function estadoDe(fila: FilaLink | null, ahora = Date.now()): Estado {
  if (!fila) return 'inexistente';
  if (fila.usado_at) return 'usado';
  if (fila.anulado_at) return 'anulado';
  if (new Date(fila.expira_at).getTime() <= ahora) return 'vencido';
  return 'valido';
}
