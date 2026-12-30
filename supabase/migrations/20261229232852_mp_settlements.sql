-- Uma liquidação por pedido. O comprador não vê tarifas nem margem.
create table public.mp_settlements(
 id uuid primary key references public.online_orders(id),
 sale_id uuid unique references public.sales(id),
 ref text not null unique check(ref ~ '^[0-9]+$'),
 gross numeric(14,2) not null check(gross>0),
 refunded numeric(14,2) not null check(refunded between 0 and gross),
 fee numeric(14,2) not null check(fee>=0),
 advance numeric(14,2) not null check(advance>=0),
 net numeric(14,2) generated always as (gross-refunded-fee-advance) stored,
 installments integer not null check(installments between 1 and 24),
 release_at timestamptz,
 changed_at timestamptz not null
);
alter table public.mp_settlements enable row level security;
revoke all on public.mp_settlements from public,anon,authenticated;
grant select on public.mp_settlements to authenticated;
create policy mp_read on public.mp_settlements for select to authenticated using ((select public.is_admin()));
grant select,insert,update on public.mp_settlements to service_role;
grant update(installments) on public.sales to service_role;
create function public.settle_sf_order(p_order uuid,p_payment text,p_state text,p_amount numeric,p_refund numeric,
 p_ref text,p_fee numeric,p_advance numeric,p_installments int,p_release timestamptz,p_changed timestamptz)
returns text language plpgsql security invoker set search_path='' as $$
declare o public.online_orders%rowtype; oldrow public.mp_settlements%rowtype; sid uuid; delta numeric; result text;
begin
 select * into strict o from public.online_orders where id=p_order for update;
 if p_state is null or p_state not in ('approved','refunded','charged_back') or p_changed is null or
 p_amount is distinct from o.total or p_payment is null or (o.mp_order_id is not null and o.mp_order_id<>p_payment)
 or p_fee is null or p_advance is null or p_fee<0 or p_advance<0 or p_fee+p_advance>p_amount
 or p_refund is null or p_refund<0 or p_refund>p_amount or p_fee<>round(p_fee,2) or p_advance<>round(p_advance,2)
 or p_refund<>round(p_refund,2) then raise exception 'Liquidação divergente';end if;
 if p_state in ('refunded','charged_back') then p_refund:=p_amount; end if;
 select * into oldrow from public.mp_settlements where id=p_order;
 if oldrow.ref is not null and oldrow.ref<>p_ref then raise exception 'Conferir referência';end if;
 if p_changed<oldrow.changed_at or p_refund<o.refunded_amount or p_refund<oldrow.refunded then return 'antigo';end if;
 if p_state='approved' and o.status='cancelado' and o.payment_id is null then
   update public.online_orders set status='revisao_estoque' where id=p_order;
 end if;
 result:=public.apply_sf_order(p_order,p_payment,p_state,p_amount,p_refund);
 select id into sid from public.sales where origin='online' and notes='Pedido online '||p_order::text;
 if sid is not null then
   update public.sales set installments=p_installments where id=sid;
 else
   -- Pagamento sem entrega é uma obrigação, nunca receita de venda.
   if oldrow.id is null then
    insert into public.cash_entries(kind,category,description,amount) values('entrada','MP pendente',p_order::text,p_amount);
   end if;
   if p_refund>coalesce(oldrow.refunded,0) then
    insert into public.cash_entries(kind,category,description,amount) values('saida','MP pendente',p_order::text,p_refund-coalesce(oldrow.refunded,0));
   end if;
 end if;
 delta:=p_fee+p_advance-coalesce(oldrow.fee+oldrow.advance,0);
 if delta<>0 then
   insert into public.cash_entries(kind,category,description,amount,sale_id)
   values(case when delta>0 then 'saida' else 'entrada' end,'Taxas MP',p_order::text,abs(delta),sid);
 end if;
 insert into public.mp_settlements(id,sale_id,ref,gross,refunded,fee,advance,installments,release_at,changed_at)
 values(p_order,sid,p_ref,p_amount,p_refund,p_fee,p_advance,p_installments,p_release,p_changed)
 on conflict(id) do update set refunded=excluded.refunded,fee=excluded.fee,advance=excluded.advance,
 release_at=excluded.release_at,changed_at=excluded.changed_at,installments=excluded.installments;
 return result;
end $$;
revoke all on function public.settle_sf_order(uuid,text,text,numeric,numeric,text,numeric,numeric,int,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.settle_sf_order(uuid,text,text,numeric,numeric,text,numeric,numeric,int,timestamptz,timestamptz) to service_role;
notify pgrst,'reload schema';
