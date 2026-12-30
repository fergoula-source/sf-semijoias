-- Funções expostas respeitam RLS. A atualização inicial fica em esquema privado.
revoke insert,update,delete on public.admin_users from authenticated,anon,public;
alter function public.is_admin() security invoker;
revoke execute on function public.is_admin() from public,anon;
alter function public.register_purchase(uuid,integer,numeric,boolean,text) security invoker;
alter function public.record_payment(uuid,numeric) security invoker;
alter function public.complete_initial_password_change() set schema sf_internal;
create function public.complete_initial_password_change() returns void language sql security invoker set search_path='' as $$select sf_internal.complete_initial_password_change()$$;
revoke all on function public.complete_initial_password_change() from public,anon;
grant execute on function public.complete_initial_password_change() to authenticated;
alter table public.products add column variant text,add column regular_price numeric(12,2),
 add constraint valid_regular_price check(regular_price is null or regular_price>sale_price);
create or replace view sf_internal.available_products with(security_barrier=true) as
 select id,name,sku,description,category_id,sale_price,(stock>0)::integer as stock,0::integer as min_stock,
 photo_urls,active,created_at,true as availability_only,variant,regular_price from public.products where active;
create or replace view public.catalog_products with(security_invoker=true) as select * from sf_internal.available_products;
create or replace function public.register_sale(
 p_customer_id uuid,p_lines jsonb,p_discount numeric,p_paid numeric,p_installments integer,
 p_method text,p_notes text default null,p_first_due_date date default current_date
) returns uuid language plpgsql security invoker set search_path='' as $$
declare v_sale_id uuid; v_line jsonb; v_product public.products%rowtype;
 v_subtotal numeric(12,2):=0; v_total numeric(12,2); v_remaining numeric(12,2);
 v_part numeric(12,2); v_i integer; v_paid_rest numeric(12,2);
begin
 if not public.is_admin() then raise exception 'Sem permissão'; end if;
 if p_lines is null or p_paid is null or p_discount is null or p_installments is null or (select count(distinct x->>'id') from jsonb_array_elements(p_lines) x)<>jsonb_array_length(p_lines) then raise exception 'Confira os itens da venda'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)=0 or jsonb_array_length(p_lines)>100 then raise exception 'Carrinho inválido'; end if;
 if p_installments not between 1 and 24 then raise exception 'Parcelamento inválido'; end if;
 if p_discount<0 or p_paid<0 then raise exception 'Valores inválidos'; end if;
 -- bloquear sempre em ordem definida para reduzir chance de deadlock.
 for v_product in select * from public.products where id in (select (a.value->>'id')::uuid from jsonb_array_elements(p_lines) a) order by id for update loop
   null;
 end loop;
 for v_line in select value from jsonb_array_elements(p_lines) loop
   select * into v_product from public.products where id=(v_line->>'id')::uuid;
   if not found or not v_product.active or (v_line->>'qty')::integer<=0 or (v_line->>'qty')::integer>v_product.stock then raise exception 'Produto sem estoque suficiente'; end if;
   v_subtotal:=v_subtotal+v_product.sale_price*(v_line->>'qty')::integer;
 end loop;
 v_total:=round(v_subtotal-p_discount,2);
 if v_total<=0 or p_paid>v_total then raise exception 'Desconto ou pagamento inválido'; end if;
 v_remaining:=v_total-p_paid;
 if v_remaining>0 and (p_customer_id is null or p_first_due_date is null or v_remaining*100<p_installments) then raise exception 'Confira cliente, vencimento e valor das parcelas'; end if;
 insert into public.sales(customer_id,origin,status,subtotal,discount,total,payment_method,installments,notes,stock_applied)
 values(p_customer_id,'balcao',case when v_remaining=0 then 'concluida' else 'parcial' end,
 v_subtotal,p_discount,v_total,left(coalesce(p_method,'outro'),60),p_installments,p_notes,true) returning id into v_sale_id;
 for v_line in select value from jsonb_array_elements(p_lines) loop
   select * into v_product from public.products where id=(v_line->>'id')::uuid;
   insert into public.sale_items(sale_id,product_id,name_snapshot,quantity,unit_price,unit_cost)
   values(v_sale_id,v_product.id,v_product.name,(v_line->>'qty')::integer,v_product.sale_price,v_product.cost_price);
   update public.products set stock=stock-(v_line->>'qty')::integer where id=v_product.id;
 end loop;
 if p_paid>0 then
   insert into public.cash_entries(kind,category,description,amount,sale_id)
   values('entrada','Venda presencial','Recebimento na venda',p_paid,v_sale_id);
 end if;
 if v_remaining>0 then
  v_paid_rest:=v_remaining;
  for v_i in 1..p_installments loop
   v_part:=case when v_i=p_installments then v_paid_rest else trunc(v_remaining/p_installments,2) end;
   insert into public.receivables(sale_id,customer_id,amount,paid_amount,due_date,installment_number)
   values(v_sale_id,p_customer_id,v_part,0,(p_first_due_date+(v_i-1)*interval '1 month')::date,v_i);
   v_paid_rest:=v_paid_rest-v_part;
  end loop;
 end if;
 return v_sale_id;
end $$;
revoke all on function public.register_sale(uuid,jsonb,numeric,numeric,integer,text,text,date) from public,anon;
grant execute on function public.register_sale(uuid,jsonb,numeric,numeric,integer,text,text,date) to authenticated;


create function public.adjust_inventory(p_id uuid,p_expected integer,p_delta integer,p_reason text) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if not public.is_admin() or coalesce(length(trim(p_reason)),0)<3 or coalesce(p_delta,0)=0 then raise exception 'Informe a quantidade e o motivo';end if;
 update public.products set stock=stock+p_delta where id=p_id and stock=p_expected and stock+p_delta>=0;
 if not found then raise exception 'Confira o saldo atualizado do produto';end if;
 insert into public.stock_movements(product_id,kind,quantity,notes) values(p_id,'ajuste',p_delta,trim(p_reason));
end $$;

create function public.cancel_counter_sale(p_id uuid,p_reason text,p_refund numeric) returns void
language plpgsql security invoker set search_path='' as $$
declare s public.sales%rowtype; line record; paid numeric;
begin
 if not public.is_admin() or coalesce(length(trim(p_reason)),0)<3 then raise exception 'Informe o motivo';end if;
 select * into s from public.sales where id=p_id and origin='balcao' for update;
 if not found or s.status='cancelada' or not s.stock_applied then raise exception 'Venda indisponível ou já cancelada';end if;
 perform 1 from public.receivables where sale_id=p_id order by id for update;
 select coalesce(sum(case when kind='entrada' then amount else -amount end),0) into paid from public.cash_entries where sale_id=p_id;
 if paid is distinct from p_refund or paid<0 then raise exception 'Recebimentos alterados. Atualize a página';end if;
 for line in select product_id,sum(quantity)::int qty from public.sale_items where sale_id=p_id group by product_id order by product_id loop
  update public.products set stock=stock+line.qty where id=line.product_id;
  if not found then raise exception 'Produto ausente. Verifique o histórico';end if;
  insert into public.stock_movements(product_id,kind,quantity,notes) values(line.product_id,'ajuste',line.qty,'Cancelamento '||p_id||' · '||p_reason);
 end loop;
 if paid>0 then insert into public.cash_entries(kind,category,description,amount,sale_id) values('saida','Estorno',p_reason,paid,p_id);end if;
 update public.receivables set status='cancelado' where sale_id=p_id;
 update public.sales set status='cancelada',stock_applied=false,notes=concat_ws(' · ',notes,p_reason) where id=p_id;
end $$;
revoke all on function public.adjust_inventory(uuid,integer,integer,text),public.cancel_counter_sale(uuid,text,numeric) from public,anon;
grant execute on function public.adjust_inventory(uuid,integer,integer,text),public.cancel_counter_sale(uuid,text,numeric) to authenticated;
