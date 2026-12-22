-- Mundo Lana: esquema de la base.
-- Se corre UNA vez, entero, en el SQL Editor de un proyecto de Supabase nuevo.
--
-- Idea general de la seguridad:
--   1. Todo está cerrado. Un visitante solo puede leer la vista `catalogo`.
--   2. Haber iniciado sesión no alcanza: hay que estar en `administradores`,
--      con una sesión que siga abierta y, si activó los dos pasos, con el código puesto.
--   3. Por la API nadie escribe directo en las tablas, ni siquiera un administrador.
--      Se escribe con las funciones de abajo, que controlan los datos.

begin;

-- ---------------------------------------------------------------------------
-- 1. Cerrar los permisos que Supabase da por defecto a lo que se cree en `public`
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;

create schema privado;
revoke all on schema privado from public, anon, authenticated;
grant usage on schema privado to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Quién puede entrar
-- ---------------------------------------------------------------------------
create table public.administradores (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  nombre     text not null check (length(nombre) between 1 and 60)
);

create function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select
    exists (select 1 from public.administradores a where a.usuario_id = auth.uid())
    -- La sesión tiene que seguir abierta: al cerrar un dispositivo perdido
    -- queda afuera en el momento, sin esperar a que venza su permiso.
    and exists (
      select 1 from auth.sessions s
      where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
        and s.user_id = auth.uid()
        and (s.not_after is null or s.not_after > now())
    )
    -- Quien activó la verificación en dos pasos tiene que haber puesto el código.
    and (
      coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      )
    );
$$;

create function privado.exigir_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if privado.es_admin() is not true then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Tablas. Montos en pesos enteros y pesos en gramos enteros.
-- ---------------------------------------------------------------------------
create table public.productos (
  id             uuid primary key,
  nombre         text not null check (length(btrim(nombre)) between 1 and 80),
  descripcion    text not null default '' check (length(descripcion) <= 1000),
  foto           text check (length(foto) <= 200),
  novedad        boolean not null default false,
  actualizado_en timestamptz not null default now(),
  eliminado_en   timestamptz
);

create table public.presentaciones (
  id          uuid primary key default gen_random_uuid(),
  producto_id uuid not null references public.productos (id) on delete cascade,
  tipo        text not null check (tipo in ('ovillo', 'madeja', 'peso')),
  gramos      integer check (gramos between 1 and 100000),
  precio_kilo integer not null check (precio_kilo between 1 and 100000000),
  unique (producto_id, tipo),
  check ((tipo = 'peso') = (gramos is null))
);

create table public.colores (
  id          uuid primary key,
  producto_id uuid not null references public.productos (id) on delete cascade,
  nombre      text not null check (length(btrim(nombre)) between 1 and 40),
  hex         text not null check (hex ~ '^#[0-9A-Fa-f]{6}$'),
  foto        text check (length(foto) <= 200),
  orden       smallint not null default 0
);
create index on public.colores (producto_id);

create table public.importaciones (
  id           uuid primary key default gen_random_uuid(),
  huella       text not null,
  cantidad     integer not null,
  total        bigint not null,
  creado_en    timestamptz not null default now(),
  usuario_id   uuid references auth.users (id) on delete set null,
  eliminado_en timestamptz
);
-- Una sola importación vigente: el historial no puede entrar dos veces.
create unique index importacion_unica on public.importaciones ((true)) where eliminado_en is null;

create table public.ventas (
  id             uuid primary key,
  fecha_hora     timestamptz,
  fecha          date not null,
  turno          text not null check (turno in ('mañana', 'tarde', 'sin_anotar')),
  total          integer not null check (total > 0),
  origen         text not null check (origen in ('sistema', 'excel')),
  usuario_id     uuid references auth.users (id) on delete set null,
  importacion_id uuid references public.importaciones (id),
  eliminado_en   timestamptz,
  check ((origen = 'excel') = (fecha_hora is null)),
  check ((origen = 'excel') = (importacion_id is not null))
);
create index on public.ventas (fecha);
create index on public.ventas (importacion_id);

-- producto_id no tiene clave foránea a propósito: una venta nunca se rechaza
-- porque falte el producto. El renglón ya guarda nombre, precio y gramos.
create table public.venta_renglones (
  id              uuid primary key default gen_random_uuid(),
  venta_id        uuid not null references public.ventas (id) on delete cascade,
  producto_id     uuid,
  producto_nombre text not null check (length(producto_nombre) between 1 and 80),
  tipo            text not null check (tipo in ('ovillo', 'madeja', 'peso')),
  color           text not null default '' check (length(color) <= 40),
  cantidad        integer not null check (cantidad between 1 and 10000),
  gramos          integer not null check (gramos between 1 and 1000000),
  precio_kilo     integer not null check (precio_kilo > 0),
  importe         integer not null check (importe > 0),
  check (importe = round(cantidad::numeric * gramos * precio_kilo / 1000)),
  check (tipo <> 'peso' or cantidad = 1)
);
create index on public.venta_renglones (venta_id);

create table public.venta_pagos (
  id       uuid primary key default gen_random_uuid(),
  venta_id uuid not null references public.ventas (id) on delete cascade,
  medio    text not null check (medio in ('efectivo', 'transferencia', 'qr', 'debito', 'credito')),
  monto    integer not null check (monto > 0),
  unique (venta_id, medio)
);

create table public.salidas (
  id           uuid primary key,
  fecha        date not null,
  tipo         text not null check (tipo in ('proveedores', 'alquiler', 'expensas', 'epec', 'agua',
                 'municipalidad', 'monotributo', 'contadora', 'envios', 'otros')),
  monto        integer not null check (monto > 0),
  medio        text not null check (medio in ('efectivo', 'transferencia', 'qr', 'debito', 'credito')),
  detalle      text not null default '' check (length(detalle) <= 300),
  creado_en    timestamptz not null default now(),
  usuario_id   uuid references auth.users (id) on delete set null,
  eliminado_en timestamptz
);
create index on public.salidas (fecha);

create table public.copias (
  id         uuid primary key default gen_random_uuid(),
  fecha_hora timestamptz not null default now(),
  usuario_id uuid references auth.users (id) on delete set null
);

-- Tablas de la etapa 3. Se crean ahora, cerradas, para que las pruebas de
-- intruso las cubran desde el principio. Todavía no hay cómo escribirlas.
create table public.reservas (
  id           uuid primary key,
  nombre       text not null check (length(btrim(nombre)) between 1 and 80),
  whatsapp     text check (length(whatsapp) <= 30),
  detalle      text not null check (length(detalle) between 1 and 500),
  fecha        date not null,
  vence        date not null,
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'vendida')),
  eliminado_en timestamptz
);

create table public.encargos (
  id           uuid primary key,
  nombre       text not null check (length(btrim(nombre)) between 1 and 80),
  whatsapp     text check (length(whatsapp) <= 30),
  detalle      text not null check (length(detalle) between 1 and 500),
  fecha        date not null,
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'avisado')),
  eliminado_en timestamptz
);

create table public.talleres (
  id             uuid primary key,
  nombre         text not null check (length(btrim(nombre)) between 1 and 80),
  dia_horario    text not null default '' check (length(dia_horario) <= 120),
  clases_por_mes smallint not null default 5 check (clases_por_mes between 1 and 31),
  eliminado_en   timestamptz
);

create table public.alumnas (
  id           uuid primary key,
  taller_id    uuid not null references public.talleres (id),
  nombre       text not null check (length(btrim(nombre)) between 1 and 80),
  telefono     text check (length(telefono) <= 30),
  forma_pago   text not null check (forma_pago in ('mes', 'clase')),
  eliminado_en timestamptz
);
create index on public.alumnas (taller_id);

create table public.taller_pagos (
  id               uuid primary key,
  alumna_id        uuid not null references public.alumnas (id),
  fecha            date not null,
  clases_compradas smallint not null check (clases_compradas > 0),
  monto            integer not null check (monto >= 0),
  pagado           boolean not null default false
);
create index on public.taller_pagos (alumna_id);

create table public.asistencias (
  id        uuid primary key,
  alumna_id uuid not null references public.alumnas (id),
  fecha     date not null,
  vino      boolean not null,
  unique (alumna_id, fecha)
);

-- Stock por color: previsto, apagado y sin pantalla.
create table public.stock_colores (
  color_id uuid not null references public.colores (id) on delete cascade,
  tipo     text not null check (tipo in ('ovillo', 'madeja', 'peso')),
  cantidad integer not null default 0,
  primary key (color_id, tipo)
);

-- ---------------------------------------------------------------------------
-- 4. RLS: la misma regla en todas las tablas. Solo lectura y solo administradores.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy solo_administradores on public.%I for select to authenticated using ((select privado.es_admin()))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Lo único público: el catálogo. Sin precios, sin gramos, sin stock.
-- ---------------------------------------------------------------------------
-- La vista corre con los permisos de su dueño, por eso puede leer `productos`
-- aunque el visitante no pueda. Mostrar un dato nuevo exige sumarlo acá a mano.
create view public.catalogo with (security_barrier = true) as
select p.id, p.nombre, p.descripcion, p.foto, p.novedad,
       coalesce((select jsonb_agg(jsonb_build_object('nombre', c.nombre, 'hex', c.hex, 'foto', c.foto)
                                  order by c.orden, c.nombre)
                 from public.colores c where c.producto_id = p.id), '[]'::jsonb) as colores
from public.productos p
where p.eliminado_en is null;

revoke all on public.catalogo from public, anon, authenticated;
grant select on public.catalogo to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Funciones para escribir. Todas empiezan por exigir_admin().
--    Todas devuelven algo: así el navegador distingue una respuesta de verdad
--    de la página de un wifi que intercepta la conexión.
-- ---------------------------------------------------------------------------
create function public.soy_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(privado.es_admin(), false);
$$;

-- Repetir la misma venta no la duplica: el id lo crea el dispositivo.
create function public.guardar_venta(v jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid := (v ->> 'id')::uuid;
  v_total integer := (v ->> 'total')::integer;
  v_hora  timestamptz := (v ->> 'fecha_hora')::timestamptz;
  v_local timestamp;
  v_filas integer;
begin
  perform privado.exigir_admin();
  if v_id is null or v_total is null or v_hora is null then
    raise exception 'Faltan datos de la venta' using errcode = '22023';
  end if;
  -- Un reloj adelantado no puede mandar ventas al futuro.
  if v_hora > now() + interval '5 minutes' then v_hora := now(); end if;
  v_local := v_hora at time zone 'America/Argentina/Cordoba';

  insert into public.ventas (id, fecha_hora, fecha, turno, total, origen, usuario_id)
  values (v_id, v_hora, v_local::date,
          case when extract(hour from v_local) < 14 then 'mañana' else 'tarde' end,
          v_total, 'sistema', auth.uid())
  on conflict (id) do nothing;
  get diagnostics v_filas = row_count;
  if v_filas = 0 then return 'ya_estaba'; end if;

  insert into public.venta_renglones
    (venta_id, producto_id, producto_nombre, tipo, color, cantidad, gramos, precio_kilo, importe)
  select v_id, r.producto_id, r.producto_nombre, r.tipo, coalesce(r.color, ''), r.cantidad, r.gramos,
         r.precio_kilo, r.importe
  from jsonb_to_recordset(v -> 'renglones') as r
    (producto_id uuid, producto_nombre text, tipo text, color text, cantidad integer, gramos integer,
     precio_kilo integer, importe integer);

  insert into public.venta_pagos (venta_id, medio, monto)
  select v_id, p.medio, p.monto
  from jsonb_to_recordset(v -> 'pagos') as p (medio text, monto integer);

  if (select coalesce(sum(importe), 0) from public.venta_renglones where venta_id = v_id) <> v_total then
    raise exception 'Los renglones no suman el total' using errcode = '22023';
  end if;
  if (select coalesce(sum(monto), 0) from public.venta_pagos where venta_id = v_id) <> v_total then
    raise exception 'Los pagos no suman el total' using errcode = '22023';
  end if;
  return 'guardada';
end $$;

create function public.guardar_salida(s jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_admin();
  insert into public.salidas (id, fecha, tipo, monto, medio, detalle, usuario_id)
  values ((s ->> 'id')::uuid, (s ->> 'fecha')::date, s ->> 'tipo', (s ->> 'monto')::integer,
          s ->> 'medio', coalesce(s ->> 'detalle', ''), auth.uid())
  on conflict (id) do nothing;
  return 'guardada';
end $$;

-- Si dos dispositivos editan el mismo producto, gana el último cambio.
create function public.guardar_producto(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id     uuid := (p ->> 'id')::uuid;
  v_cuando timestamptz := least((p ->> 'actualizado_en')::timestamptz, now());
  v_filas  integer;
begin
  perform privado.exigir_admin();
  if jsonb_array_length(coalesce(p -> 'presentaciones', '[]')) = 0 then
    raise exception 'Falta cómo se vende' using errcode = '22023';
  end if;

  insert into public.productos as x (id, nombre, descripcion, foto, novedad, actualizado_en)
  values (v_id, btrim(p ->> 'nombre'), coalesce(p ->> 'descripcion', ''), p ->> 'foto',
          coalesce((p ->> 'novedad')::boolean, false), v_cuando)
  on conflict (id) do update set
    nombre = excluded.nombre, descripcion = excluded.descripcion, foto = excluded.foto,
    novedad = excluded.novedad, actualizado_en = excluded.actualizado_en
  where x.actualizado_en <= excluded.actualizado_en;
  get diagnostics v_filas = row_count;
  if v_filas = 0 then return 'habia_uno_mas_nuevo'; end if;

  delete from public.presentaciones where producto_id = v_id;
  insert into public.presentaciones (producto_id, tipo, gramos, precio_kilo)
  select v_id, r.tipo, r.gramos, r.precio_kilo
  from jsonb_to_recordset(p -> 'presentaciones') as r (tipo text, gramos integer, precio_kilo integer);

  delete from public.colores c where c.producto_id = v_id and c.id not in (
    select (e ->> 'id')::uuid from jsonb_array_elements(coalesce(p -> 'colores', '[]')) e);
  insert into public.colores as c (id, producto_id, nombre, hex, foto, orden)
  select r.id, v_id, btrim(r.nombre), r.hex, r.foto, coalesce(r.orden, 0)
  from jsonb_to_recordset(coalesce(p -> 'colores', '[]')) as r
    (id uuid, nombre text, hex text, foto text, orden smallint)
  on conflict (id) do update set
    nombre = excluded.nombre, hex = excluded.hex, foto = excluded.foto, orden = excluded.orden
  where c.producto_id = v_id;
  return 'guardado';
end $$;

-- Eliminar y deshacer. Nunca borra de verdad.
create function public.marcar_eliminado(p_tabla text, p_id uuid, p_eliminado boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_cuando timestamptz := case when p_eliminado then now() end;
begin
  perform privado.exigir_admin();
  case p_tabla
    when 'ventas'    then update public.ventas    set eliminado_en = v_cuando where id = p_id and origen = 'sistema';
    when 'salidas'   then update public.salidas   set eliminado_en = v_cuando where id = p_id;
    when 'productos' then update public.productos set eliminado_en = v_cuando where id = p_id;
    else raise exception 'Tabla desconocida' using errcode = '22023';
  end case;
  return 'listo';
end $$;

create function public.importar_historial(p_huella text, p_filas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_imp      uuid;
  v_cantidad integer;
  v_total    bigint;
begin
  perform privado.exigir_admin();
  if exists (select 1 from public.importaciones where eliminado_en is null) then
    raise exception 'El historial ya está importado' using errcode = '23505';
  end if;
  select count(*), sum((f ->> 'total')::integer) into v_cantidad, v_total
  from jsonb_array_elements(p_filas) f;
  if v_cantidad = 0 then raise exception 'No hay ventas para importar' using errcode = '22023'; end if;

  insert into public.importaciones (huella, cantidad, total, usuario_id)
  values (p_huella, v_cantidad, v_total, auth.uid()) returning id into v_imp;

  with filas as materialized (
    select gen_random_uuid() as id, f from jsonb_array_elements(p_filas) f
  ), nuevas as (
    insert into public.ventas (id, fecha, turno, total, origen, usuario_id, importacion_id)
    select id, (f ->> 'fecha')::date, f ->> 'turno', (f ->> 'total')::integer, 'excel', auth.uid(), v_imp
    from filas
  )
  insert into public.venta_pagos (venta_id, medio, monto)
  select filas.id, m.key, m.value::integer
  from filas, jsonb_each_text(filas.f -> 'pagos') m
  where m.value::integer > 0;

  return jsonb_build_object('id', v_imp, 'cantidad', v_cantidad, 'total', v_total);
end $$;

create function public.eliminar_importacion(p_id uuid, p_eliminado boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_cuando timestamptz := case when p_eliminado then now() end;
begin
  perform privado.exigir_admin();
  update public.importaciones set eliminado_en = v_cuando where id = p_id;
  update public.ventas set eliminado_en = v_cuando where importacion_id = p_id;
  return 'listo';
end $$;

create function public.registrar_copia() returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_admin();
  insert into public.copias (usuario_id) values (auth.uid());
  return 'listo';
end $$;

-- Lo más vendido en 90 días, para ordenar los botones de Nueva venta.
-- Corre con los permisos de quien la llama, así que RLS la limita sola.
create function public.mas_vendidos() returns table (producto_id uuid, veces bigint)
language sql stable security invoker set search_path = '' as $$
  select r.producto_id, count(*)
  from public.venta_renglones r join public.ventas v on v.id = r.venta_id
  where v.eliminado_en is null and r.producto_id is not null
    and v.fecha > (now() at time zone 'America/Argentina/Cordoba')::date - 90
  group by r.producto_id;
$$;

-- Dispositivos con la sesión abierta, para poder cerrar uno perdido.
create function public.dispositivos()
returns table (id uuid, quien text, navegador text, desde timestamptz, ultimo_uso timestamptz, es_este boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.exigir_admin();
  return query
    select s.id, a.nombre, s.user_agent::text, s.created_at::timestamptz,
           coalesce(s.refreshed_at at time zone 'UTC', s.created_at)::timestamptz,
           s.id = (auth.jwt() ->> 'session_id')::uuid
    from auth.sessions s join public.administradores a on a.usuario_id = s.user_id
    order by 5 desc;
end $$;

create function public.cerrar_dispositivo(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_admin();
  delete from auth.sessions s using public.administradores a
  where s.id = p_id and a.usuario_id = s.user_id;
  return 'listo';
end $$;

-- ---------------------------------------------------------------------------
-- 7. Permisos de las funciones
-- ---------------------------------------------------------------------------
revoke all on all functions in schema privado from public, anon, authenticated;
grant execute on function privado.es_admin() to authenticated;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.soy_admin(), public.guardar_venta(jsonb), public.guardar_salida(jsonb),
  public.guardar_producto(jsonb), public.marcar_eliminado(text, uuid, boolean),
  public.importar_historial(text, jsonb), public.eliminar_importacion(uuid, boolean),
  public.registrar_copia(), public.mas_vendidos(), public.dispositivos(), public.cerrar_dispositivo(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Control final: si algo quedó abierto, no se crea nada.
-- ---------------------------------------------------------------------------
do $$
declare v_mal text;
begin
  select string_agg(tablename, ', ') into v_mal from pg_tables where schemaname = 'public' and not rowsecurity;
  if v_mal is not null then raise exception 'Tablas sin RLS: %', v_mal; end if;

  select string_agg(c.relname || ' (' || r.rol || ', ' || p.permiso || ')', ', ') into v_mal
  from pg_class c
  cross join (values ('anon'), ('authenticated')) r (rol)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p (permiso)
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p', 'f')
    and has_table_privilege(r.rol, c.oid, p.permiso)
    and not (p.permiso = 'SELECT' and (r.rol = 'authenticated' or c.relname = 'catalogo'));
  if v_mal is not null then raise exception 'Permisos de más: %', v_mal; end if;

  select string_agg(f.proname, ', ') into v_mal
  from pg_proc f where f.pronamespace in ('public'::regnamespace, 'privado'::regnamespace)
    and has_function_privilege('anon', f.oid, 'EXECUTE');
  if v_mal is not null then raise exception 'Funciones abiertas a visitantes: %', v_mal; end if;
end $$;

commit;
