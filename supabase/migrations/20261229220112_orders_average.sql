alter table public.products add column last_purchase_cost numeric(12,2),alter column cost_price type numeric(18,6);
alter table public.sale_items alter column unit_cost type numeric(18,6);
update public.products p set last_purchase_cost=(select unit_cost from public.stock_movements where product_id=p.id and kind='compra' order by created_at desc,id desc limit 1);
alter table public.online_orders add column mp_order_id text unique;
create or replace function public.register_purchase(p_product_id uuid,p_quantity integer,p_unit_cost numeric,p_paid boolean,p_notes text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare v_name text;
begin
 if not public.is_admin() then raise exception 'Sem permissão'; end if;
 if p_unit_cost is null or p_unit_cost<>round(p_unit_cost,2) or p_quantity is null or p_quantity<=0 or p_quantity>100000 or p_unit_cost<0 then raise exception 'Compra inválida'; end if;
 update public.products set stock=stock+p_quantity,last_purchase_cost=p_unit_cost,cost_price=round((stock*cost_price+p_quantity*p_unit_cost)/(stock+p_quantity),6) where id=p_product_id returning name into v_name;
 if v_name is null then raise exception 'Produto não encontrado'; end if;
 insert into public.stock_movements(product_id,kind,quantity,unit_cost,notes)
 values(p_product_id,'compra',p_quantity,p_unit_cost,p_notes);
 if p_paid and p_unit_cost*p_quantity>0 then
 insert into public.cash_entries(kind,category,description,amount)
 values('saida','Compra de estoque','Reposição: '||v_name,p_unit_cost*p_quantity);
 end if;
end $$;

create or replace function public.cancel_counter_sale(p_id uuid,p_reason text,p_refund numeric) returns void
language plpgsql security invoker set search_path='' as $$
declare s public.sales%rowtype; line record; paid numeric;
begin
 if not public.is_admin() or coalesce(length(trim(p_reason)),0)<3 then raise exception 'Informe o motivo';end if;
 select * into s from public.sales where id=p_id and origin='balcao' for update;
 if not found or s.status='cancelada' or not s.stock_applied then raise exception 'Venda indisponível ou já cancelada';end if;
 perform 1 from public.receivables where sale_id=p_id order by id for update;
 select coalesce(sum(case when kind='entrada' then amount else -amount end),0) into paid from public.cash_entries where sale_id=p_id;
 if paid is distinct from p_refund or paid<0 then raise exception 'Recebimentos alterados. Atualize a página';end if;
 for line in select product_id,sum(quantity)::int qty,sum(quantity*unit_cost) valuation from public.sale_items where sale_id=p_id group by product_id order by product_id loop
  update public.products set cost_price=round((stock*cost_price+line.valuation)/(stock+line.qty),6),stock=stock+line.qty where id=line.product_id;
  if not found then raise exception 'Produto ausente. Verifique o histórico';end if;
  insert into public.stock_movements(product_id,kind,quantity,notes) values(line.product_id,'ajuste',line.qty,'Cancelamento '||p_id||' · '||p_reason);
 end loop;
 if paid>0 then insert into public.cash_entries(kind,category,description,amount,sale_id) values('saida','Estorno',p_reason,paid,p_id);end if;
 update public.receivables set status='cancelado' where sale_id=p_id;
 update public.sales set status='cancelada',stock_applied=false,notes=concat_ws(' · ',notes,p_reason) where id=p_id;
end $$;

create function public.apply_sf_order(p_order uuid,p_payment text,p_state text,p_amount numeric,p_refund numeric)
returns text language plpgsql security invoker set search_path='' as $$
declare o public.online_orders%rowtype; result text; sale uuid;
begin
 select * into o from public.online_orders where id=p_order for update;
 if not found or o.mp_order_id is distinct from p_payment or o.total is distinct from p_amount or p_payment is null or p_payment!~'^ORDTST[A-Z0-9]+$'
 or p_refund is null or p_refund<0 or p_refund>p_amount then raise exception 'Pagamento divergente';end if;
 if o.payment_id is not null and o.payment_id<>p_payment then raise exception 'Pagamento adicional exige conferência';end if;
 if p_state in ('pending','in_process','authorized','rejected','cancelled','in_mediation') then
  if o.payment_id is null and o.status='aguardando_pagamento' then update public.online_orders set payment_state=p_state,status=case when p_state='cancelled' then 'cancelado' else status end where id=p_order;end if;
  return p_state;
 end if;
 if p_state is null or p_state not in ('approved','refunded','charged_back') then raise exception 'Situação desconhecida';end if;
 if o.payment_state in ('refunded','charged_back') then return 'encerrado';end if;
 if not exists(select 1 from public.online_order_items where order_id=p_order) then raise exception 'Pedido vazio';end if;
 if p_state='approved' and o.status='aguardando_pagamento' then
  result:=public.finalize_online_order(p_order,p_payment,p_amount);
 end if;
 if p_state in ('refunded','charged_back') then p_refund:=p_amount;end if;
 if p_refund>o.refunded_amount then
  select id into sale from public.sales where origin='online' and notes='Pedido online '||p_order::text;
  if sale is not null then
   insert into public.cash_entries(kind,category,description,amount,sale_id) values('saida','Estorno','Mercado Pago '||p_payment,p_refund-o.refunded_amount,sale);
   if p_refund=p_amount then update public.sales set status='cancelada' where id=sale;end if;
  end if;
 end if;
 update public.online_orders set payment_id=p_payment,payment_state=case when p_refund=p_amount then
 case when p_state='charged_back' then p_state else 'refunded' end else p_state end,
 refunded_amount=greatest(refunded_amount,p_refund),status=case when p_refund=p_amount then 'cancelado' else status end where id=p_order;
 return coalesce(result,p_state);
end $$;
revoke all on function public.apply_sf_order(uuid,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.apply_sf_order(uuid,text,text,numeric,numeric) to service_role;

revoke execute on function public.apply_mp_payment(uuid,text,text,numeric,numeric) from service_role;
notify pgrst,'reload schema';
