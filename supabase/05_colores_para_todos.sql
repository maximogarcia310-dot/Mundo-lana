-- Una sola lista de colores para todos los productos.
-- Se corre UNA vez, después de 04_unidad_y_descuento.sql.

begin;

-- El catálogo dependía de los colores de cada producto. Se vuelve a crear más abajo.
drop view public.catalogo;

-- ---------------------------------------------------------------------------
-- 1. `colores` pasa a ser la lista general. Si un color estaba repetido, queda uno.
-- ---------------------------------------------------------------------------
delete from public.colores c using public.colores d
where lower(btrim(c.nombre)) = lower(btrim(d.nombre)) and c.id > d.id;

alter table public.colores
  drop column producto_id,
  drop column orden,
  add column eliminado_en timestamptz;

-- Para arrancar. Se suman y se eliminan desde Productos.
insert into public.colores (id, nombre, hex)
select gen_random_uuid(), x.nombre, x.hex
from (values ('Rojo', '#C4283B'), ('Azul', '#2F5DA8'), ('Verde', '#5F8A5B'), ('Crudo', '#E8DCC3'), ('Lila', '#B79AD6'),
             ('Mostaza', '#D49A2A'), ('Rosa', '#E3A0B4'), ('Gris', '#9A9AA3'), ('Negro', '#2B2B30'), ('Natural', '#CDB48A')
) as x (nombre, hex)
where not exists (select 1 from public.colores c where lower(btrim(c.nombre)) = lower(x.nombre));

-- Agujas y otras cosas que no llevan color.
alter table public.productos add column sin_color boolean not null default false;

-- El stock por color (previsto, apagado y vacío) ahora también tiene que decir de qué producto es.
alter table public.stock_colores
  drop constraint stock_colores_pkey,
  add column producto_id uuid not null references public.productos (id) on delete cascade,
  add primary key (producto_id, color_id, tipo);

-- ---------------------------------------------------------------------------
-- 2. El catálogo: lo mismo que antes, sin precios, gramos ni stock.
-- ---------------------------------------------------------------------------
create view public.catalogo with (security_barrier = true) as
select p.id, p.nombre, p.descripcion, p.foto, p.novedad,
       case when p.sin_color then '[]'::jsonb else
         coalesce((select jsonb_agg(jsonb_build_object('nombre', c.nombre, 'hex', c.hex, 'foto', c.foto) order by c.nombre)
                   from public.colores c where c.eliminado_en is null), '[]'::jsonb) end as colores
from public.productos p
where p.eliminado_en is null;

revoke all on public.catalogo from public, anon, authenticated;
grant select on public.catalogo to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Funciones
-- ---------------------------------------------------------------------------
create function public.guardar_color(c jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.exigir_admin();
  insert into public.colores (id, nombre, hex)
  values ((c ->> 'id')::uuid, btrim(c ->> 'nombre'), c ->> 'hex')
  on conflict (id) do update set nombre = excluded.nombre, hex = excluded.hex;
  return 'guardado';
end $$;
revoke all on function public.guardar_color(jsonb) from public, anon, authenticated;
grant execute on function public.guardar_color(jsonb) to authenticated;

create or replace function public.marcar_eliminado(p_tabla text, p_id uuid, p_eliminado boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_cuando timestamptz := case when p_eliminado then now() end;
begin
  perform privado.exigir_admin();
  case p_tabla
    when 'ventas'    then update public.ventas    set eliminado_en = v_cuando where id = p_id and origen = 'sistema';
    when 'salidas'   then update public.salidas   set eliminado_en = v_cuando where id = p_id;
    when 'productos' then update public.productos set eliminado_en = v_cuando where id = p_id;
    when 'colores'   then update public.colores   set eliminado_en = v_cuando where id = p_id;
    else raise exception 'Tabla desconocida' using errcode = '22023';
  end case;
  return 'listo';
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

  insert into public.productos as x (id, nombre, descripcion, foto, novedad, sin_descuento, sin_color, actualizado_en)
  values (v_id, btrim(p ->> 'nombre'), coalesce(p ->> 'descripcion', ''), p ->> 'foto',
          coalesce((p ->> 'novedad')::boolean, false), coalesce((p ->> 'sin_descuento')::boolean, false),
          coalesce((p ->> 'sin_color')::boolean, false), v_cuando)
  on conflict (id) do update set
    nombre = excluded.nombre, descripcion = excluded.descripcion, foto = excluded.foto, novedad = excluded.novedad,
    sin_descuento = excluded.sin_descuento, sin_color = excluded.sin_color, actualizado_en = excluded.actualizado_en
  where x.actualizado_en <= excluded.actualizado_en;
  get diagnostics v_filas = row_count;
  if v_filas = 0 then return 'habia_uno_mas_nuevo'; end if;

  delete from public.presentaciones where producto_id = v_id;
  insert into public.presentaciones (producto_id, tipo, gramos, precio_kilo)
  select v_id, r.tipo, r.gramos, r.precio_kilo
  from jsonb_to_recordset(p -> 'presentaciones') as r (tipo text, gramos integer, precio_kilo integer);
  return 'guardado';
end $$;

commit;
