-- ═══════════════════════════════════════════════════════════════
--  CRM · CoMakers — Parte 10
--  Link de conexión de WhatsApp para clientes (camino propio, Meta).
--
--  ── Qué es ──────────────────────────────────────────────────
--  El equipo genera un link de un solo uso para UN cliente fijo
--  (wa-link-crear). El cliente lo abre sin login en conectar.html y
--  hace el Embedded Signup desde su navegador (wa-link-conectar).
--  Esta tabla guarda esos links.
--
--  ── Seguridad ───────────────────────────────────────────────
--   · El token en claro NO se guarda: solo su SHA-256 (token_hash).
--   · RLS prendida. Sin policies para anon. El equipo solo LEE
--     (es_equipo(), mismo criterio que crm-02). No hay policy de
--     escritura: escriben las dos functions con service_role.
--
--  ── Aislado ─────────────────────────────────────────────────
--  Aditiva. No toca cliente_whatsapp, conversacion, evento_capi ni
--  nada de wa-conectar / wa-webhook / wa-enviar / enviar-capi.
--
--  SIN transacción envolvente. Correr entera. Idempotente.
-- ═══════════════════════════════════════════════════════════════


-- ── 0 ── Que estén clientes y el helper de rol ─────────────────
do $$
begin
  if to_regclass('public.clientes') is null then
    raise exception 'CRM parte 10: falta la tabla clientes. No corro nada.';
  end if;
  if to_regprocedure('public.es_equipo()') is null then
    raise exception 'CRM parte 10: falta es_equipo(). No corro nada.';
  end if;
end $$;


-- ── 1 ── La tabla ───────────────────────────────────────────────
create table if not exists public.wa_link_conexion (
  id            uuid primary key default gen_random_uuid(),
  token_hash    text not null unique,          -- SHA-256 hex del token
  cliente_id    uuid not null references public.clientes(id) on delete cascade,
  creado_por    uuid,                          -- usuario del equipo (auth.users.id)
  creado_at     timestamptz not null default now(),
  expira_at     timestamptz not null default (now() + interval '72 hours'),
  usado_at      timestamptz,                   -- solo cuando la conexión salió bien
  anulado_at    timestamptz,                   -- se generó otro para el mismo cliente
  ultimo_error  text                           -- último error al conectar (diagnóstico)
);

comment on table public.wa_link_conexion is
  'Links de un solo uso (72 h) para que un cliente conecte su WhatsApp al CRM propio sin login. Solo se guarda el SHA-256 del token. Escriben wa-link-crear y wa-link-conectar con service_role; el equipo solo lee.';
comment on column public.wa_link_conexion.token_hash is
  'SHA-256 (hex) del token que va en ?t= del link. El token en claro no se guarda en ningún lado.';

-- wa-link-crear anula los vivos de un cliente: busca por cliente_id
-- entre los no usados y no anulados.
create index if not exists wa_link_conexion_cliente_vivo_idx
  on public.wa_link_conexion (cliente_id)
  where usado_at is null and anulado_at is null;


-- ── 2 ── RLS ────────────────────────────────────────────────────
alter table public.wa_link_conexion enable row level security;

-- Sin nada para anon. Ni insert/update/delete para authenticated.
revoke all on public.wa_link_conexion from anon;

drop policy if exists wa_link_conexion_equipo_lee on public.wa_link_conexion;
create policy wa_link_conexion_equipo_lee on public.wa_link_conexion
  for select
  to authenticated
  using ( public.es_equipo() );


-- ── 3 ── Verificación ───────────────────────────────────────────
-- No llama a es_equipo(): en el SQL Editor auth.uid() es null.
-- Tiene que dar: existe=true · filas=0 · rls=true · policies=1
select 'wa_link_conexion · existe=' || (to_regclass('public.wa_link_conexion') is not null)::text ||
       ' · filas=' || (select count(*) from public.wa_link_conexion) ||
       ' · rls=' || (select relrowsecurity::text from pg_class where oid = 'public.wa_link_conexion'::regclass) ||
       ' · policies=' || (select count(*) from pg_policy where polrelid = 'public.wa_link_conexion'::regclass)
       as resultado;
