-- Venta por unidad (agujas, mercería) y 10% de descuento en efectivo o transferencia.
-- Se corre UNA vez, después de 01_esquema.sql y 02_fotos.sql.
-- No crea tablas ni funciones nuevas y no cambia ningún permiso.

begin;

-- ---------------------------------------------------------------------------
-- 1. Venta por unidad. En ese caso `precio_kilo` guarda el precio de UNA unidad.
-- ---------------------------------------------------------------------------
comment on column public.presentaciones.precio_kilo is 'Precio por kilo. Si tipo = unidad, precio de una unidad.';
comment on column public.venta_renglones.precio_kilo is 'Precio por kilo. Si tipo = unidad, precio de una unidad.';

alter table public.presentaciones
  drop constraint presentaciones_tipo_check,
  drop constraint presentaciones_check,
  add constraint presentaciones_tipo_check check (tipo in ('ovillo', 'madeja', 'peso', 'unidad')),
  add constraint presentaciones_check check ((tipo in ('peso', 'unidad')) = (gramos is null));

alter table public.venta_renglones
  drop constraint venta_renglones_tipo_check,
  drop constraint venta_renglones_gramos_check,
  drop constraint venta_renglones_check,
  add constraint venta_renglones_tipo_check check (tipo in ('ovillo', 'madeja', 'peso', 'unidad')),
  add constraint venta_renglones_gramos_check check (
    case when tipo = 'unidad' then gramos = 0 else gramos between 1 and 1000000 end),
  add constraint venta_renglones_check check (
    importe = case when tipo = 'unidad' then cantidad::numeric * precio_kilo
                   else round(cantidad::numeric * gramos * precio_kilo / 1000) end);

alter table public.stock_colores
  drop constraint stock_colores_tipo_check,
  add constraint stock_colores_tipo_check check (tipo in ('ovillo', 'madeja', 'peso', 'unidad'));

-- ---------------------------------------------------------------------------
-- 2. Descuento. `total` es lo que se cobró: renglones menos descuento.
-- ---------------------------------------------------------------------------
alter table public.productos add column sin_descuento boolean not null default false;
alter table public.ventas add column descuento integer not null default 0 check (descuento >= 0);

create or replace function public.guardar_venta(v jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid := (v ->> 'id')::uuid;
  v_total integer := (v ->> 'total')::integer;
  v_desc  integer := coalesce((v ->> 'descuento')::integer, 0);
  v_hora  timestamptz := (v ->> 'fecha_hora')::timestamptz;
  v_local timestamp;
  v_filas integer;
  v_suma  bigint;
begin
  perform privado.exigir_admin();
  if v_id is null or v_total is null or v_hora is null then
    raise exception 'Faltan datos de la venta' using errcode = '22023';
  end if;
  -- Un reloj adelantado no puede mandar ventas al futuro.
  if v_hora > now() + interval '5 minutes' then v_hora := now(); end if;
  v_local := v_hora at time zone 'America/Argentina/Cordoba';

  insert into public.ventas (id, fecha_hora, fecha, turno, total, descuento, origen, usuario_id)
  values (v_id, v_hora, v_local::date,
          case when extract(hour from v_local) < 14 then 'mañana' else 'tarde' end,
          v_total, v_desc, 'sistema', auth.uid())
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

  select coalesce(sum(importe), 0) into v_suma from public.venta_renglones where venta_id = v_id;
  if v_suma - v_desc <> v_total then
    raise exception 'Los renglones no suman el total' using errcode = '22023';
  end if;
  if (select coalesce(sum(monto), 0) from public.venta_pagos where venta_id = v_id) <> v_total then
    raise exception 'Los pagos no suman el total' using errcode = '22023';
  end if;
  -- Hasta el 10%, más lo que mueve redondear a $100, y nunca si hay QR o tarjeta.
  if v_desc > 0 and (v_desc > round(v_suma * 0.10) + 50 or exists (
    select 1 from public.venta_pagos where venta_id = v_id and medio not in ('efectivo', 'transferencia'))) then
    raise exception 'El descuento no corresponde' using errcode = '22023';
  end if;
  return 'guardada';
end $$;

create or replace function public.guardar_producto(p jsonb) returns text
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

  insert into public.productos as x (id, nombre, descripcion, foto, novedad, sin_descuento, actualizado_en)
  values (v_id, btrim(p ->> 'nombre'), coalesce(p ->> 'descripcion', ''), p ->> 'foto',
          coalesce((p ->> 'novedad')::boolean, false), coalesce((p ->> 'sin_descuento')::boolean, false), v_cuando)
  on conflict (id) do update set
    nombre = excluded.nombre, descripcion = excluded.descripcion, foto = excluded.foto,
    novedad = excluded.novedad, sin_descuento = excluded.sin_descuento, actualizado_en = excluded.actualizado_en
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

commit;
