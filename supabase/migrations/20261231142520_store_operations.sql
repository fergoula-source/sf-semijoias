-- Expansão compatível com a vitrine anterior. Não altera registros existentes.
create index if not exists sf_catalog_recent on public.products(created_at desc,id) where active;
create index if not exists sf_catalog_category on public.products(category_id,created_at desc,id) where active;
create index if not exists sf_catalog_price on public.products(sale_price,created_at desc,id) where active;
create function public.sf_catalog(q text,cat uuid,sorting text,pg int,qty int)
returns jsonb language sql stable security invoker set search_path='' as $$
 with f as not materialized (select c.* from public.catalog_products c
 where (cat is null or c.category_id=cat) and (coalesce(trim(q),'')='' or strpos(
 translate(lower(concat_ws(' ',c.name,c.sku,c.description,c.variant)),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),
 translate(lower(trim(left(q,180))),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'))>0)),
 p as (select case when qty in (25,50,100) then qty else 25 end n)
 select jsonb_build_object('total',(select count(*) from f),'items',coalesce((
 select jsonb_agg(x) from (select * from f order by
 case when sorting='low' then sale_price end,case when sorting='high' then sale_price end desc,
 case when sorting='name' then name end,created_at desc,id
 limit (select n from p) offset (greatest(1,least(pg,100000))-1)*(select n from p)) x),'[]'::jsonb))
$$;
revoke all on function public.sf_catalog(text,uuid,text,int,int) from public;
grant execute on function public.sf_catalog(text,uuid,text,int,int) to anon,authenticated;

alter table public.store_settings add column home jsonb not null default '{}',
 add column revision bigint not null default 0;
create table sf_internal.home_history(revision bigint primary key, previous jsonb not null, actor uuid, changed timestamptz default now());
create table sf_internal.data_audit(id bigint generated always as identity primary key,actor uuid not null,changed timestamptz default now(),action text not null,entity text not null,ref uuid not null,reason text not null,record_before jsonb not null);
create table sf_internal.test_flags(entity text,ref uuid,primary key(entity,ref));
alter table sf_internal.home_history enable row level security;
alter table sf_internal.data_audit enable row level security;
alter table sf_internal.test_flags enable row level security;
revoke all on sf_internal.home_history,sf_internal.data_audit,sf_internal.test_flags from public,anon,authenticated;
create function sf_internal.version_home() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if jsonb_typeof(new.home)<>'object' or octet_length(new.home::text)>16000 or exists(
 select from jsonb_each_text(new.home) where key in ('banner','portrait','story') and value<>'' and value!~'^home/[0-9a-f-]{36}\.webp$') then raise exception 'Conteúdo inválido';end if;
 insert into sf_internal.home_history values(old.revision,jsonb_build_object('home',old.home,'hero_title',old.hero_title,'hero_subtitle',old.hero_subtitle,'about_text',old.about_text),auth.uid(),now());
 new.revision=old.revision+1;return new;
end $$;
revoke all on function sf_internal.version_home() from public,anon,authenticated;
create trigger sf_version_home before update on public.store_settings for each row execute function sf_internal.version_home();
create function sf_internal.sf_previous_home() returns jsonb language sql stable security definer set search_path='' as $$
 select previous from sf_internal.home_history where public.is_admin() order by revision desc limit 1
$$;
revoke all on function sf_internal.sf_previous_home() from public,anon;
grant execute on function sf_internal.sf_previous_home() to authenticated;

-- Alterações destrutivas passam exclusivamente por prévia e confirmação.
revoke delete on public.products,public.customers,public.sales,public.sale_items,public.receivables,public.cash_entries,public.stock_movements,public.online_orders,public.online_order_items from authenticated,anon;
create function sf_internal.sf_manage(entity_name text,ids uuid[],mode_name text,reason_text text,proof text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rid uuid; item jsonb; linked boolean; marked boolean; balance numeric; effect text; report jsonb='[]'; ticket text; details jsonb;
begin
 if auth.uid() is null or not exists(select from public.admin_users where user_id=auth.uid() and not must_change_password) then raise exception 'Sem autorização';end if;
 if entity_name is null or entity_name not in ('products','customers','sales','cash_entries') or mode_name is null or mode_name not in ('mark','unmark','remove') or coalesce(cardinality(ids),0) not between 1 and 50 or cardinality(ids)<>(select count(distinct x) from unnest(ids) x) or coalesce(length(trim(reason_text)),0) not between 4 and 200 then raise exception 'Seleção ou motivo inválido';end if;
 perform pg_advisory_xact_lock(79203845);
 for rid in select unnest(ids) order by 1 loop
  execute format('select to_jsonb(t) from public.%I t where t.id=$1 for update',entity_name) into item using rid;
  if item is null then raise exception 'Registro indisponível. Atualize a página.';end if;
  marked=exists(select from sf_internal.test_flags where entity=entity_name and ref=rid);
  balance=0;details='{}';linked=false;
  if entity_name='sales' then
   if item->>'origin' is distinct from 'balcao' or exists(select from public.mp_settlements where sale_id=rid) then raise exception 'Pedido online protegido. Use o estorno no provedor e preserve o histórico.';end if;
   perform 1 from public.receivables where sale_id=rid order by id for update;
   perform 1 from public.cash_entries where sale_id=rid order by id for update;
   select coalesce(sum(case when kind='entrada' then amount else -amount end),0) into balance from public.cash_entries where sale_id=rid;
   select jsonb_build_object('parcelas',(select count(*) from public.receivables where sale_id=rid),'caixa',balance,'itens',(select jsonb_agg(jsonb_build_object('nome',name_snapshot,'qtde',quantity,'custo',unit_cost,'produto',product_id) order by id) from public.sale_items where sale_id=rid)) into details;
   if mode_name='remove' and (item->>'status'='cancelada' or not (item->>'stock_applied')::boolean or balance<0) then raise exception 'Venda já cancelada ou sem baixa válida';end if;
  elsif entity_name='products' then
   linked=exists(select from public.sale_items where product_id=rid) or exists(select from public.online_order_items where product_id=rid) or exists(select from public.stock_movements where product_id=rid);
  elsif entity_name='customers' then
   linked=exists(select from public.sales where customer_id=rid) or exists(select from public.receivables where customer_id=rid);
  else
   linked=item->>'sale_id' is not null or item->>'receivable_id' is not null or item->>'category' in ('Compra de estoque','Estorno');
   if linked then raise exception 'Lançamento vinculado. Corrija a operação de origem.';end if;
  end if;
  if mode_name='remove' and (not marked or linked) then raise exception 'Marque como teste e remova somente registros sem dependências. Para produtos com histórico, use Inativar.';end if;
  if (mode_name='mark' and marked) or (mode_name='unmark' and not marked) then raise exception 'Marcação já alterada';end if;
  effect=case when mode_name='mark' then 'Marcar como teste' when mode_name='unmark' then 'Desmarcar teste' when entity_name='sales' then 'Cancelar, devolver estoque e estornar caixa mantendo histórico' else 'Excluir cadastro sem vínculos' end;
  report=report||jsonb_build_array(jsonb_build_object('id',rid,'title',coalesce(item->>'name',item->>'description',item->>'created_at'),'effect',effect,'details',details,'amount',item->>'amount','stock',item->>'stock','stamp',md5(item::text)));
 end loop;
 ticket=encode(sha256(convert_to(jsonb_build_array(auth.uid(),entity_name,reason_text,mode_name,report)::text,'UTF8')),'hex');
 if proof is null then return jsonb_build_object('rows',report,'proof',ticket);end if;
 if ticket<>proof then raise exception 'Os registros mudaram. Gere uma nova prévia.';end if;
 for rid in select unnest(ids) order by 1 loop
  execute format('select to_jsonb(t) from public.%I t where t.id=$1',entity_name) into item using rid;
  insert into sf_internal.data_audit(actor,action,entity,ref,reason,record_before) values(auth.uid(),mode_name,entity_name,rid,trim(reason_text),item);
  if mode_name='mark' then insert into sf_internal.test_flags values(entity_name,rid);
  else
   delete from sf_internal.test_flags where entity=entity_name and ref=rid;
   if mode_name='remove' then
    if entity_name='sales' then
     select (e->'details'->>'caixa')::numeric into balance from jsonb_array_elements(report) e where e->>'id'=rid::text;
     perform public.cancel_counter_sale(rid,'Teste · '||reason_text,balance);
    else execute format('delete from public.%I where id=$1',entity_name) using rid;end if;
   end if;
  end if;
 end loop;
 return jsonb_build_object('done',cardinality(ids));
end $$;
create function sf_internal.sf_marks() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(ref),'[]') from sf_internal.test_flags where public.is_admin()
$$;
revoke all on function sf_internal.sf_manage(text,uuid[],text,text,text),sf_internal.sf_marks() from public,anon;
grant execute on function sf_internal.sf_manage(text,uuid[],text,text,text),sf_internal.sf_marks() to authenticated;
create function public.sf_manage(entity_name text,ids uuid[],mode_name text,reason_text text,proof text default null) returns jsonb language sql security invoker set search_path='' as $$select sf_internal.sf_manage($1,$2,$3,$4,$5)$$;
create function public.sf_marks() returns jsonb language sql stable security invoker set search_path='' as $$select sf_internal.sf_marks()$$;
create function public.sf_previous_home() returns jsonb language sql stable security invoker set search_path='' as $$select sf_internal.sf_previous_home()$$;
revoke all on function public.sf_manage(text,uuid[],text,text,text),public.sf_marks(),public.sf_previous_home() from public,anon;
grant execute on function public.sf_manage(text,uuid[],text,text,text),public.sf_marks(),public.sf_previous_home() to authenticated;
notify pgrst,'reload schema';
