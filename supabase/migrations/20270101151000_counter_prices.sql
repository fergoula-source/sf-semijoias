-- Inverso da regra de formação de preço. O catálogo expõe somente preços de venda.
create or replace view sf_internal.available_products with (security_barrier=true) as
select p.id,p.name,p.sku,p.description,p.category_id,p.sale_price,(p.stock>0)::integer as stock,
 0 as min_stock,p.photo_urls,p.active,p.created_at,true as availability_only,p.variant,p.regular_price,
 case when p.sale_price>fees.fixed then least(floor(p.sale_price*(10000-fees.rate)/100)/100,p.sale_price-fees.fixed) else p.sale_price end as counter_price,
 case when p.regular_price>fees.fixed then least(floor(p.regular_price*(10000-fees.rate)/100)/100,p.regular_price-fees.fixed) else p.regular_price end as counter_regular
from public.products p cross join
 (select (select max(x) from unnest(rates[1:7]) x) as rate,rates[8]/100.0 as fixed
 from sf_internal.checkout_rates where singleton) fees
where p.active;
create or replace view public.catalog_products with (security_invoker=true) as
select id,name,sku,description,category_id,sale_price,stock,min_stock,photo_urls,active,created_at,
 availability_only,variant,regular_price,counter_price,counter_regular from sf_internal.available_products;
CREATE OR REPLACE FUNCTION public.register_sale(p_customer_id uuid, p_lines jsonb, p_discount numeric, p_paid numeric, p_installments integer, p_method text, p_notes text DEFAULT NULL::text, p_first_due_date date DEFAULT CURRENT_DATE)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
   select counter_price into strict v_product.sale_price from public.catalog_products where id=v_product.id;
   if (v_line->>'counter_price')::numeric is distinct from v_product.sale_price then
     raise exception 'Preço de balcão mudou. Atualize a página antes de receber.';
   end if;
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
   values(v_sale_id,v_product.id,v_product.name,(v_line->>'qty')::integer,(v_line->>'counter_price')::numeric,v_product.cost_price);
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
end $function$;
