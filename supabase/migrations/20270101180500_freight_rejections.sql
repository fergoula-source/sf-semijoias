create or replace function public.sf_shipping(op text, payload jsonb default '{}') returns jsonb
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
 elsif op='rejected' and v.state='gerando' and v.remote is null then v.state='aguardando';
 elsif op='unpaid' and v.state='comprando' and v.remote is not null then v.state='pendente';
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

