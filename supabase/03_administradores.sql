-- Suma las tres cuentas a la lista de administradores.
-- Antes hay que crearlas a mano en Authentication > Users > Add user.
--
-- Cambiá los correos EN EL SQL EDITOR de Supabase. No guardes los correos
-- reales en este archivo: el repositorio es público.

insert into public.administradores (usuario_id, nombre)
select u.id, x.nombre
from (values
  ('negocio@ejemplo.com', 'Negocio'),
  ('maximo@ejemplo.com',  'Máximo'),
  ('papa@ejemplo.com',    'Papá')
) as x (correo, nombre)
join auth.users u on lower(u.email) = lower(x.correo)
on conflict (usuario_id) do update set nombre = excluded.nombre;

-- Tienen que aparecer exactamente las tres:
select a.nombre, u.email from public.administradores a join auth.users u on u.id = a.usuario_id;
