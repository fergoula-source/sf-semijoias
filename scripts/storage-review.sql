-- Relatório somente leitura. Executar como postgres após migrações.
begin read only;
with candidates as (
 select o.id,o.name,o.created_at,(o.metadata->>'size')::bigint bytes
 from storage.objects o
 where o.bucket_id='product-images' and o.name ~ '^(home/)?[0-9a-f-]{36}\.(jpg|jpeg|webp|png)$'
 and greatest(o.created_at,o.updated_at)<now()-interval '30 days'
 and not exists (select from public.products p where strpos(to_jsonb(p.photo_urls)::text,o.name)>0)
 and not exists (select from public.store_settings s where strpos(to_jsonb(s)::text,o.name)>0)
 and not exists (select from sf_internal.home_history h where strpos(h.previous::text,o.name)>0)
 and not exists (select from sf_internal.data_audit a where strpos(a.record_before::text,o.name)>0)
)
select id,name,bytes,created_at from candidates order by created_at;
rollback;
