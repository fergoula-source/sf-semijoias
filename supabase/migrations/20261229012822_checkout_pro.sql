alter table public.online_orders add column checkout_key uuid,add column checkout_url text,
 add column payment_state text, add column refunded_amount numeric(12,2) not null default 0,
 add constraint checkout_per_customer unique(shopper_user_id,checkout_key);
create function public.apply_mp_payment(p_order uuid,p_payment text,p_state text,p_amount numeric,p_refund numeric)
returns text language plpgsql security invoker set search_path='' as $$
declare o public.online_orders%rowtype; result text; sale uuid;
begin
 select * into o from public.online_orders where id=p_order for update;
 if not found or o.preference_id is null or o.total is distinct from p_amount or p_payment is null or p_payment!~'^[0-9]+$'
 or p_refund is null or p_refund<0 or p_refund>p_amount then raise exception 'Pagamento divergente';end if;
 if o.payment_id is not null and o.payment_id<>p_payment then raise exception 'Pagamento adicional exige conferência';end if;
 if p_state in ('pending','in_process','authorized','rejected','cancelled','in_mediation') then
  if o.payment_id is null then update public.online_orders set payment_state=p_state where id=p_order;end if;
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
revoke all on function public.apply_mp_payment(uuid,text,text,numeric,numeric) from public,anon,authenticated;
grant execute on function public.apply_mp_payment(uuid,text,text,numeric,numeric) to service_role;
-- O retorno físico de itens online requer conferência antes de ajustar estoque.
