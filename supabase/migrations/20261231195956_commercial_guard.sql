-- A troca é comprovada pelo Auth, nunca por um pedido do navegador.
create function sf_internal.password_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.encrypted_password is distinct from old.encrypted_password and nullif(new.encrypted_password,'') is not null then
 update public.admin_users set must_change_password=false where user_id=new.id and must_change_password;
 end if;
 return new;
end $$;
revoke all on function sf_internal.password_changed() from public,anon,authenticated;
create trigger sf_password_changed after update of encrypted_password on auth.users for each row execute function sf_internal.password_changed();

create function sf_internal.admin_ready() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.admin_users where user_id=auth.uid() and not must_change_password)
 and (coalesce(auth.jwt()->>'aal','aal1')='aal2' or not exists(select from auth.mfa_factors where user_id=auth.uid() and status='verified' and factor_type='totp'))
$$;
revoke all on function sf_internal.admin_ready() from public,anon;
grant execute on function sf_internal.admin_ready() to authenticated;
create or replace function public.is_admin() returns boolean language sql stable security invoker set search_path='' as $$select sf_internal.admin_ready()$$;
create or replace function sf_internal.complete_initial_password_change() returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.admin_users where user_id=auth.uid() and not must_change_password) then raise exception 'Troca de senha pendente'; end if;
end $$;
do $patch$
declare def text;
begin
 def=pg_get_functiondef('sf_internal.sf_manage(text,uuid[],text,text,text)'::regprocedure);
 if strpos(def,'if auth.uid() is null or not exists')=0 then raise exception 'sf_manage divergente';end if;
 execute replace(def,'if auth.uid() is null or not exists','if not public.is_admin() or not exists');
end $patch$;
-- Mantém o vínculo de teste após o cancelamento, sem mudar os registros.
create or replace function sf_internal.sf_marks() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(ref),'[]') from (
 select ref from sf_internal.test_flags union select ref from sf_internal.data_audit where entity='sales' and action='remove'
 ) t where public.is_admin()
$$;
create index sf_test_cancelled on sf_internal.data_audit(ref) where action='remove' and entity='sales';

-- O estoque físico só muda na venda. Reservas expiradas deixam de contar imediatamente.
alter table public.online_orders add column reserved_until timestamptz;
alter table public.online_orders alter column reserved_until set default (clock_timestamp()+interval '15 minutes');
create index sf_reserve_item on public.online_order_items(product_id,order_id);
create function sf_internal.held(p uuid,except_id uuid) returns bigint language sql volatile security definer set search_path='' as $$
 select coalesce(sum(i.quantity),0) from public.online_order_items i join public.online_orders o on o.id=i.order_id
 where i.product_id=p and o.id is distinct from except_id and o.reserved_until>clock_timestamp()
 and o.status='aguardando_pagamento' and coalesce(o.payment_state,'') not in ('rejected','cancelled','refunded','charged_back')
$$;
revoke all on function sf_internal.held(uuid,uuid) from public,anon,authenticated;
grant usage on schema sf_internal to service_role;
grant execute on function sf_internal.held(uuid,uuid) to service_role;
create function sf_internal.protect_stock() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.stock<old.stock and new.stock<sf_internal.held(new.id,null) then raise exception 'Unidades reservadas em pagamento. Confira novamente em alguns minutos.';end if;return new;
end $$;
revoke all on function sf_internal.protect_stock() from public,anon,authenticated;
create trigger sf_stock_reserved before update of stock on public.products for each row execute function sf_internal.protect_stock();
do $patch$
declare def text;
begin
 def=pg_get_functiondef('public.prepare_checkout(uuid,uuid,jsonb,jsonb,numeric)'::regprocedure);
 if strpos(def,'between 1 and item.stock')=0 or strpos(def,'then o.checkout_url')=0 then raise exception 'prepare divergente';end if;
 execute replace(replace(def,'between 1 and item.stock','between 1 and (item.stock-sf_internal.held(item.id,null))'),'then o.checkout_url','and o.reserved_until>clock_timestamp() and coalesce(o.payment_state,'''') not in (''rejected'',''cancelled'') then o.checkout_url');
 def=pg_get_functiondef('public.finalize_online_order(uuid,text,numeric)'::regprocedure);
 if strpos(def,'v_stock<v_item.quantity')=0 or strpos(def,'insert into public.sales(')=0 then raise exception 'finalize divergente';end if;
 execute replace(replace(def,'v_stock<v_item.quantity','v_stock-sf_internal.held(v_item.product_id,p_order_id)<v_item.quantity'),'insert into public.sales(','update public.online_orders set reserved_until=null where id=p_order_id; insert into public.sales(');
end $patch$;
notify pgrst,'reload schema';
create function public.sf_results(first_day date,last_day date) returns jsonb language sql stable security invoker set search_path='' as $$
with marks as materialized(select jsonb_array_elements_text(public.sf_marks())::uuid id),
s as materialized(select id,total,origin,(created_at at time zone 'America/Sao_Paulo')::date d from public.sales where status<>'cancelada' and id not in (select id from marks)),
period as materialized(select * from s where d between first_day and last_day),
cash as materialized(select *, (occurred_at at time zone 'America/Sao_Paulo')::date d, case when kind='entrada' then amount else -amount end signed from public.cash_entries where id not in (select id from marks) and (sale_id is null or sale_id not in (select id from marks))),
lines as (select * from public.sale_items where sale_id in (select id from period)),
mp as (select * from public.mp_settlements where sale_id is null or sale_id not in(select id from marks)),
today as (select (now() at time zone 'America/Sao_Paulo')::date d),
paid as (select sale_id,sum(signed) n from cash group by sale_id),
pending as (select sale_id,sum(amount-paid_amount) n from public.receivables where status='pendente' group by sale_id)
select jsonb_build_object(
'today',(select sum(total) from s where d=(select d from today)),
'sold',(select sum(total) from period),'count',(select count(*) from period),
'cost',(select sum(quantity*unit_cost) from lines),
'ranking',(select jsonb_agg(jsonb_build_array(name_snapshot,n) order by n desc,name_snapshot) from (select name_snapshot,sum(quantity) n from lines group by name_snapshot order by n desc,name_snapshot limit 5) t),
'fees',(select sum(fee+advance) from mp where sale_id in(select id from period)),
'retained',(select sum(fee+advance) from mp where (sale_id is null or sale_id not in(select id from s)) and (changed_at at time zone 'America/Sao_Paulo')::date between first_day and last_day),
'refunds',(select sum(refunded) from mp where sale_id in(select id from period)),
'expected',(select sum(net) from mp where sale_id in(select id from s) and net>0 and (release_at at time zone 'America/Sao_Paulo')::date>(select d from today)),
'unmatched',exists(select from period where origin='online' and not exists(select from mp where mp.sale_id=period.id)),
'mismatch',(select jsonb_agg(left(p.id::text,8)) from period p left join paid a on a.sale_id=p.id left join pending b on b.sale_id=p.id left join mp m on m.sale_id=p.id where abs(coalesce(m.net,p.total)-coalesce(a.n,0)-coalesce(b.n,0))>=0.005),
'balance',sum(signed),'expenses',sum(amount) filter(where kind='saida' and sale_id is null and category not in ('Taxas MP','MP pendente') and category not ilike '%compra%'),
'income',sum(amount) filter(where kind='entrada'),'outcome',sum(amount) filter(where kind='saida'),
'allIn',(select sum(amount) from cash where kind='entrada'),'allOut',(select sum(amount) from cash where kind='saida'),
'chart',(select jsonb_object_agg(mon,jsonb_build_array(i,o)) from (select to_char(d,'YYYY-MM') as mon,sum(amount) filter(where kind='entrada') i,sum(amount) filter(where kind='saida') o from cash where d>=date_trunc('month',(select d from today))-interval '5 months' group by 1) c)
) from cash where d between first_day and last_day having public.is_admin()
$$;
revoke all on function public.sf_results(date,date) from public,anon;
grant execute on function public.sf_results(date,date) to authenticated;
notify pgrst,'reload schema';
