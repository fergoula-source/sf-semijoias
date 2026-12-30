-- Aplicar apenas no banco definitivo após aprovação e backup verificado.
do $$ begin
 if exists(select 1 from pg_constraint where conrelid='public.store_settings'::regclass and conname='stage_no_checkout') or exists(select 1 from public.store_settings where checkout_enabled) then raise exception 'Ambiente inválido ou checkout ativo';end if;
end $$;
create or replace function public.apply_sf_order(p_order uuid,p_payment text,p_state text,p_amount numeric,p_refund numeric)
returns text language plpgsql security invoker set search_path='' as $$
declare o public.online_orders%rowtype; result text; sale uuid;
begin
 select * into o from public.online_orders where id=p_order for update;
 if not found or o.total is distinct from p_amount or p_payment is null or p_payment!~'^ORD(?!TST)[A-Z0-9]+$'
 or p_refund is null or p_refund<0 or p_refund>p_amount then raise exception 'Pagamento divergente';end if;
 -- Recuperação após perda da resposta do POST. O serviço já conferiu a Order no provedor.
 if o.mp_order_id is null and o.checkout_key is not null and o.preference_id is null
    and o.preference_state in ('processing','review') and o.payment_id is null and o.status='aguardando_pagamento' then
   update public.online_orders set mp_order_id=p_payment,preference_state='linked' where id=p_order;
 elsif o.mp_order_id is distinct from p_payment then
   raise exception 'Order divergente';
 end if;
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
