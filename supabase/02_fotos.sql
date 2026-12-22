-- Depósitos de archivos. Se corre después de 01_esquema.sql.
--
-- `catalogo` es público: cualquiera con la dirección de una foto la puede ver.
-- Nadie de afuera puede pedir la lista de fotos, ni subir, cambiar o borrar.
-- `privado` es para cualquier otro archivo.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalogo', 'catalogo', true, 400000, array['image/webp', 'image/jpeg']),
       ('privado', 'privado', false, 5000000, null);

create policy "admin lee archivos" on storage.objects for select to authenticated
  using (bucket_id in ('catalogo', 'privado') and (select privado.es_admin()));
create policy "admin sube archivos" on storage.objects for insert to authenticated
  with check (bucket_id in ('catalogo', 'privado') and (select privado.es_admin()));
create policy "admin cambia archivos" on storage.objects for update to authenticated
  using (bucket_id in ('catalogo', 'privado') and (select privado.es_admin()))
  with check (bucket_id in ('catalogo', 'privado') and (select privado.es_admin()));
create policy "admin borra archivos" on storage.objects for delete to authenticated
  using (bucket_id in ('catalogo', 'privado') and (select privado.es_admin()));

commit;
