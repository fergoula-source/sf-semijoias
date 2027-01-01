create table sf_internal.quote_budget(singleton boolean primary key default true check(singleton),slot timestamptz,n int);
alter table sf_internal.quote_budget enable row level security;
revoke all on sf_internal.quote_budget from public,anon,authenticated,service_role;
insert into sf_internal.quote_budget values(true,now(),0);
create table sf_internal.freight_config(
 singleton boolean primary key default true check(singleton), rev integer not null default 0, cfg jsonb not null default '{}');
insert into sf_internal.freight_config default values;
create table sf_internal.parcels(
 id uuid primary key references public.online_orders(id), spec jsonb not null,
 state text not null default 'aguardando', remote text unique, tracking text, price numeric(12,2), cost numeric(12,2), updated timestamptz default now());
alter table sf_internal.parcels enable row level security;
alter table sf_internal.freight_config enable row level security;
revoke all on sf_internal.parcels,sf_internal.freight_config from public,anon,authenticated,service_role;
alter table public.cash_entries add column shipment uuid references public.online_orders(id);
create unique index sf_shipping_expense on public.cash_entries(shipment,category) where shipment is not null;
-- Inserção da reserva e da instrução de expedição na mesma transação.
create function public.sf_prepare_shipping(p_user uuid,p_key uuid,p_buyer jsonb,p_lines jsonb,p_shipping numeric,spec jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; cfg sf_internal.freight_config%rowtype;
begin
 select * into strict cfg from sf_internal.freight_config where singleton for share;
 if cfg.rev is distinct from (spec->>'rev')::integer or (spec->>'charge')::numeric is distinct from p_shipping
 or p_buyer->>'mode'<>'entrega' then raise exception 'Atualize o frete'; end if;
 r=public.prepare_checkout(p_user,p_key,p_buyer||jsonb_build_object('service',spec->>'service'),p_lines,p_shipping);
 if (r->>'created')::boolean then
 insert into sf_internal.parcels(id,spec) values((r->>'id')::uuid,spec||jsonb_build_object('sender',cfg.cfg->'sender'));
 end if;
 return r;
end $$;
create function public.sf_shipping(op text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare v sf_internal.parcels%rowtype; ord public.online_orders%rowtype; q uuid; amt numeric; pack numeric; cfg jsonb;
begin
 if op='budget' then
 update sf_internal.quote_budget set n=case when slot=date_trunc('minute',now()) then n+1 else 1 end,slot=date_trunc('minute',now()) where singleton and (slot<>date_trunc('minute',now()) or n<90);
 if not found then raise exception 'Limite';end if;
 return jsonb_build_object('ok',true);
 elsif op='config' then
 return (select jsonb_build_object('cfg',c.cfg,'rev',c.rev,'rate',(select max(x) from unnest(r.rates[1:7]) x),'rates',r.rates) from sf_internal.freight_config c cross join sf_internal.checkout_rates r);
 elsif op='save' then
 update sf_internal.freight_config set cfg=payload->'cfg',rev=rev+1 where singleton and rev=(payload->>'rev')::int returning to_jsonb(freight_config) into strict cfg;
 return cfg;
 elsif op='list' then
 return (select coalesce(jsonb_agg(x),'[]') from (select p.id,p.state,p.remote,p.tracking,p.price,p.cost,p.spec-'sender' as spec,o.buyer_name,o.shipping_amount,o.subtotal,o.created_at,o.status,o.payment_state
 from sf_internal.parcels p join public.online_orders o on p.id=o.id where (o.payment_state='approved' and o.status='pago' or p.state<>'aguardando')
 order by o.created_at desc,p.id limit 25 offset greatest(0,coalesce((payload->>'page')::int,0))*25) x);
 end if;
 q=(payload->>'id')::uuid;
 select * into strict ord from public.online_orders where id=q for update;
 select * into strict v from sf_internal.parcels where id=q for update;
 if op in ('create','buy','send') and (ord.status is distinct from 'pago' or ord.payment_state is distinct from 'approved' or ord.refunded_amount>0 or not exists(select from public.mp_settlements where id=q and sale_id is not null and refunded=0)) then raise exception 'Pagamento pendente'; end if;
 if op='create' and v.state='aguardando' and v.spec->>'service' in ('1','2') then v.state='gerando';
 elsif op='created' and v.state='gerando' then
 v.remote=payload->>'remote';v.price=(payload->>'price')::numeric;v.state='pendente';
 elsif op='buy' and v.state='pendente' and v.remote is not null and v.price=(payload->>'price')::numeric then v.state='comprando';
 elsif op='settled' and v.state='comprando' and v.remote=payload->>'remote' or op='send' and v.state='aguardando' and v.spec->>'service'='local' then
 amt=(payload->>'cost')::numeric;pack=(v.spec->>'pack')::numeric;
 if amt is null or amt<0 or amt>100000 or pack is null or pack<0 then raise exception 'Custo inválido';end if;
 v.state=case when op='send' then 'enviado' else 'etiqueta' end;
 v.cost=amt;v.tracking=payload->>'tracking';
 if amt>0 then insert into public.cash_entries(kind,category,description,amount,shipment) values('saida','Frete de venda','Pedido '||left(q::text,8),amt,q);end if;
 if pack>0 then insert into public.cash_entries(kind,category,description,amount,shipment) values('saida','Embalagem de venda','Pedido '||left(q::text,8),pack,q);end if;
 elsif op='sync' and v.remote=payload->>'remote' and v.state in ('etiqueta','enviado','entregue') then
 v.tracking=coalesce(nullif(payload->>'tracking',''),v.tracking);
 if payload->>'state'='delivered' then v.state='entregue';
 elsif payload->>'state'='posted' and v.state='etiqueta' then v.state='enviado';end if;
 elsif op='deliver' and v.state='enviado' and v.spec->>'service'='local' then v.state='entregue';
 elsif op='inspect' then return to_jsonb(v);
 else raise exception 'Etapa indisponível ou já iniciada';end if;
 update sf_internal.parcels set state=v.state,remote=v.remote,tracking=v.tracking,price=v.price,cost=v.cost,updated=now() where id=q;
 return to_jsonb(v);
end $$;
revoke all on function public.sf_shipping(text,jsonb),public.sf_prepare_shipping(uuid,uuid,jsonb,jsonb,numeric,jsonb) from public,anon,authenticated;
grant execute on function public.sf_shipping(text,jsonb),public.sf_prepare_shipping(uuid,uuid,jsonb,jsonb,numeric,jsonb) to service_role;
create function public.sf_my_freight() returns table(id uuid, service text, state text, tracking text, days integer)
language sql stable security definer set search_path='' as $$
 select p.id,p.spec->>'label',case when p.state in ('enviado','entregue') then p.state else 'aguardando envio' end,p.tracking,(p.spec->>'days')::int
 from sf_internal.parcels p join public.online_orders o on o.id=p.id where o.shopper_user_id=auth.uid() and o.payment_state='approved' order by o.created_at desc limit 100
$$;
revoke all on function public.sf_my_freight() from public,anon;
grant execute on function public.sf_my_freight() to authenticated;
CREATE OR REPLACE FUNCTION public.sf_results(first_day date, last_day date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with marks as materialized(select jsonb_array_elements_text(public.sf_marks())::uuid id),
s as materialized(select id,total,origin,(created_at at time zone 'America/Sao_Paulo')::date d from public.sales where status<>'cancelada' and id not in (select id from marks)),
period as materialized(select * from s where d between first_day and last_day),
cash as materialized(select *, (occurred_at at time zone 'America/Sao_Paulo')::date d, case when kind='entrada' then amount else -amount end signed from public.cash_entries where id not in (select id from marks) and (sale_id is null or sale_id not in (select id from marks)) and not exists(select from public.mp_settlements ms where ms.id=shipment and ms.sale_id in (select id from marks))),
lines as (select * from public.sale_items where sale_id in (select id from period)),
mp as (select * from public.mp_settlements where sale_id is null or sale_id not in(select id from marks)),
today as (select (now() at time zone 'America/Sao_Paulo')::date d),
paid as (select sale_id,sum(signed) n from cash group by sale_id),
pending as (select sale_id,sum(amount-paid_amount) n from public.receivables where status='pendente' group by sale_id)
select jsonb_build_object(
'today',(select sum(total) from s where d=(select d from today)),
'freight',(select sum(o.shipping_amount) from public.online_orders o join mp on mp.id=o.id where mp.sale_id in(select id from period)),
'transport',(select sum(amount) from cash where shipment is not null and category='Frete de venda' and d between first_day and last_day),
'packing',(select sum(amount) from cash where shipment is not null and category='Embalagem de venda' and d between first_day and last_day),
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
$function$
;

