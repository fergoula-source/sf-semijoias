begin;
do $$ begin if not exists(select from pg_constraint where conname='stage_no_checkout' and conrelid='public.store_settings'::regclass) then raise exception 'Somente homologação'; end if; end $$;
insert into public.products(name,sku,description,category_id,stock,sale_price,cost_price,active) select 'Ensaio SF '||i,'SFCARGA-'||i,'Coleção Pérola '||i,(select id from public.categories where enabled limit 1),100,501-i,5,true from generate_series(1,500) i;
set local role anon;
do $test$ declare started timestamptz=clock_timestamp(); n int; page jsonb; ids uuid[]='{}';cat uuid=(select id from public.categories where enabled limit 1);
begin
 foreach n in array array[25,50,100] loop
 ids='{}';
 for i in 1..(500/n) loop
 select public.sf_catalog('colecao perola',cat,'low',i,n) into page;
 if jsonb_array_length(page->'items')<>n or (page->>'total')::int<>500 or (page->'items'->0->>'sale_price')::numeric<>(i-1)*n+1 or (page->'items'->0->>'stock')::int<>1 or page->'items'->0 ?|array['supplier','cost_price','last_purchase_cost'] then raise exception 'page % size %',i,n;end if;
 ids=ids||array(select (x->>'id')::uuid from jsonb_array_elements(page->'items') x);
 end loop;
 if (select count(distinct x) from unnest(ids)x)<>500 then raise exception 'duplicates'; end if;
 end loop;
 perform set_config('sf.elapsed',extract(milliseconds from clock_timestamp()-started)::text,true);
end $test$;
select current_setting('sf.elapsed') ms,public.sf_catalog('SFCARGA-',null,'high',1,100)->'items'->0->>'sale_price' highest;
rollback;
