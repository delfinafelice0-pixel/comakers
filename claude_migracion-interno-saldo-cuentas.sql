-- ═══════════════════════════════════════════════════════════════
--  migracion-interno · Saldo de las cuentas
--  17/12/2026
--
--  Una tabla para la caja "Plata en las cuentas" del dashboard de
--  Contabilidad (administracion.html):
--
--    cuenta_banco — una fila por cuenta de CoMakers (Marti, Lari,
--                   Delfi) con lo que hay hoy en ella. El saldo se
--                   carga a mano desde el panel; los movimientos no
--                   guardan de qué cuenta salen, así que no se calcula.
--
--  Va sin número: la secuencia interno-NN se lleva en otro chat.
--
--  Permisos: SOLO socias y super admin ven y editan (es_super() OR
--  es_socia()), igual que gasto, fondo_inicial y el resto de la plata.
--
--  Todo en una transacción. Idempotente (if not exists / on conflict
--  do nothing / drop policy if exists): correrla dos veces no pisa los
--  saldos ya cargados. Correr en: Supabase → SQL Editor.
-- ═══════════════════════════════════════════════════════════════

begin;

create table if not exists public.cuenta_banco (
  clave           text primary key,
  nombre          text not null,
  orden           int  not null default 0,
  saldo           numeric not null default 0,
  actualizado_en  timestamptz,
  actualizado_por uuid default auth.uid() references public.profiles(id) on delete set null
);

-- Las tres cuentas. actualizado_en queda vacío hasta que alguien cargue
-- el primer saldo: así el panel dice "Sin cargar todavía" en vez de $0.
insert into public.cuenta_banco (clave, nombre, orden) values
  ('marti', 'CoMakers Marti', 1),
  ('lari',  'CoMakers Lari',  2),
  ('delfi', 'CoMakers Delfi', 3)
on conflict (clave) do nothing;

alter table public.cuenta_banco enable row level security;

drop policy if exists cuenta_banco_socias on public.cuenta_banco;
create policy cuenta_banco_socias on public.cuenta_banco
  for all to authenticated
  using      ( public.es_super() or public.es_socia() )
  with check ( public.es_super() or public.es_socia() );

commit;

-- ── Verificación ────────────────────────────────────────────────
-- Tienen que salir las tres cuentas, y la tabla con rls_on = true y una
-- policy ALL cuyo predicado sea (es_super() OR es_socia()).
select clave, nombre, orden, saldo, actualizado_en from public.cuenta_banco order by orden;

select
  c.relname as tabla,
  c.relrowsecurity as rls_on,
  p.polname as policy,
  case p.polcmd when '*' then 'ALL' else p.polcmd::text end as cmd,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expr
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'public' and c.relname = 'cuenta_banco';
