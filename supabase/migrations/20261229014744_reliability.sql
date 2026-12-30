create or replace function public.post_operation(p_key uuid,p_action text,p_body jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare actor_id uuid:=auth.uid(); prior sf_internal.operation_keys%rowtype;
begin
 if not public.is_admin() then raise exception 'Sem permissão';end if;
 insert into sf_internal.operation_keys(actor,request_id,operation,payload)
 values(actor_id,p_key,p_action,p_body) on conflict do nothing;
 if not found then
  select * into prior from sf_internal.operation_keys where actor=actor_id and request_id=p_key;
  if prior.operation is distinct from p_action or prior.payload is distinct from p_body then raise exception 'Operação divergente';end if;
  return 'registrada';
 end if;
 case p_action
 when 'cash' then
  insert into public.cash_entries(kind,category,description,amount,occurred_at)
  values(p_body->>'kind',p_body->>'category',p_body->>'description',(p_body->>'amount')::numeric,(p_body->>'occurred_at')::timestamptz);
 when 'register_sale' then
  perform public.register_sale((p_body->>'p_customer_id')::uuid,p_body->'p_lines',(p_body->>'p_discount')::numeric,(p_body->>'p_paid')::numeric,
    (p_body->>'p_installments')::integer,p_body->>'p_method',p_body->>'p_notes',(p_body->>'p_first_due_date')::date);
 when 'register_purchase' then
  perform public.register_purchase((p_body->>'p_product_id')::uuid,(p_body->>'p_quantity')::integer,(p_body->>'p_unit_cost')::numeric,(p_body->>'p_paid')::boolean,p_body->>'p_notes');
 when 'record_payment' then
  perform public.record_payment((p_body->>'p_receivable_id')::uuid,(p_body->>'p_amount')::numeric);
 else raise exception 'Operação inválida';end case;
 return 'ok';
end $$;

-- Objetos continuam acessíveis por URL pública. Listagem restrita.
alter policy product_images_public_read on storage.objects to authenticated using(bucket_id='product-images' and (select public.is_admin()));
revoke insert,update,delete on public.online_orders,public.online_order_items from authenticated,anon;
revoke all on function public.finalize_online_order(uuid,text,numeric) from public,anon,authenticated;
alter table public.online_orders add column request_body jsonb,add column preference_state text;
create function public.prepare_checkout(p_user uuid,p_key uuid,p_buyer jsonb,p_lines jsonb,p_shipping numeric)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare o public.online_orders%rowtype; line record; item public.products%rowtype; subtotal_value numeric:=0;
 payload jsonb:=jsonb_build_array(p_buyer,p_lines,p_shipping);
begin
 if p_user is null or p_key is null or coalesce(jsonb_array_length(p_lines),0) not between 1 and 15 or p_shipping is null or p_shipping<0 then raise exception 'Pedido inválido';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||p_key::text,0));
 select * into o from public.online_orders where shopper_user_id=p_user and checkout_key=p_key for update;
 if found then
  if o.request_body is distinct from payload then raise exception 'Pedido divergente';end if;
  return jsonb_build_object('id',o.id,'created',false,'url',case when o.status='aguardando_pagamento' then o.checkout_url end);
 end if;
 if (select count(distinct x->>'product_id') from jsonb_array_elements(p_lines) x)<>jsonb_array_length(p_lines) then raise exception 'Itens repetidos';end if;
 for line in select * from jsonb_to_recordset(p_lines) as t(product_id uuid,quantity int,unit_price numeric) order by product_id loop
  select * into item from public.products where id=line.product_id and active for update;
  if not found or line.unit_price is distinct from item.sale_price or coalesce(line.quantity,0) not between 1 and item.stock or item.sale_price<=0 then raise exception 'Preço ou estoque mudou';end if;
  subtotal_value:=subtotal_value+line.quantity*line.unit_price;
 end loop;
 insert into public.online_orders(shopper_user_id,checkout_key,buyer_name,buyer_phone,buyer_email,address,zip_code,shipping_mode,shipping_amount,subtotal,total,request_body,preference_state)
 values(p_user,p_key,p_buyer->>'name',p_buyer->>'phone',p_buyer->>'email',p_buyer->>'address',p_buyer->>'zip',p_buyer->>'mode',p_shipping,subtotal_value,subtotal_value+p_shipping,payload,'processing') returning * into o;
 insert into public.online_order_items(order_id,product_id,name_snapshot,quantity,unit_price)
 select o.id,t.* from jsonb_to_recordset(p_lines) as t(product_id uuid,name_snapshot text,quantity int,unit_price numeric);
 return jsonb_build_object('id',o.id,'created',true);
end $$;
revoke all on function public.prepare_checkout(uuid,uuid,jsonb,jsonb,numeric) from public,anon,authenticated;
grant execute on function public.prepare_checkout(uuid,uuid,jsonb,jsonb,numeric) to service_role;
-- Serializa a validação de novos cadastros. Nenhuma linha antiga é removida.
create function sf_internal.check_product_identity() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.name,old.variant,old.sku) is not distinct from (new.name,new.variant,new.sku) then return new;end if;
 perform pg_advisory_xact_lock(77230814);
 if exists(select 1 from public.products p where p.id<>new.id and (
  (nullif(trim(new.sku),'') is not null and lower(trim(p.sku))=lower(trim(new.sku))) or
  (lower(trim(p.name))=lower(trim(new.name)) and lower(trim(coalesce(p.variant,'')))=lower(trim(coalesce(new.variant,'')))) )
 ) then raise exception 'Produto ou código já cadastrado';end if;
 return new;
end $$;
create trigger unique_new_products before insert or update of name,variant,sku on public.products
 for each row execute function sf_internal.check_product_identity();
revoke execute on function sf_internal.check_product_identity(),sf_internal.sale_variant() from public,anon,authenticated;
