-- Percentuais em pontos-base. Última posição em centavos (boleto).
create table sf_internal.checkout_rates (
 singleton boolean primary key default true check(singleton),
 revision integer not null default 0,
 rates integer[] not null
);
alter table sf_internal.checkout_rates enable row level security;
revoke all on sf_internal.checkout_rates from public, anon, authenticated, service_role;
insert into sf_internal.checkout_rates(rates) values(array[0,0,0,0,0,0,0,0]);

-- O inverso inteiro de ceil(líquido / (1-taxa)) impede capitalizar a tarifa a cada publicação.
create function sf_internal.reprice(price numeric, old_rates integer[], new_rates integer[])
returns numeric language sql immutable strict set search_path='' as $$
 with base as (
 select least(floor(price*100*(10000-(select max(v) from unnest(old_rates[1:7]) v))/10000),
              price*100-old_rates[8]) as cents)
 select greatest(ceil(cents*10000/(10000-(select max(v) from unnest(new_rates[1:7]) v))),
                 cents+new_rates[8])/100 from base
$$;
revoke all on function sf_internal.reprice(numeric,integer[],integer[]) from public,anon,authenticated;

create function sf_internal.publish_rates(expected integer, proposed integer[]) returns jsonb
language plpgsql set search_path='' as $$
declare cfg sf_internal.checkout_rates%rowtype; changed integer:=0;
begin
 if expected is null or proposed is null or array_dims(proposed) is distinct from '[1:8]'
 or exists(select from unnest(proposed) v where v is null or v<0 or v>5000)
 then raise exception 'Tarifas inválidas'; end if;
 select * into strict cfg from sf_internal.checkout_rates where singleton for update;
 if expected<>cfg.revision then raise exception 'Atualize as tarifas antes de publicar'; end if;
 if cfg.rates<>proposed then
   lock table public.products in share row exclusive mode;
   if exists(select from public.products where sale_price>0 and sale_price*100<=cfg.rates[8])
   then raise exception 'Revise os preços abaixo da tarifa fixa'; end if;
   update public.products set
     sale_price=sf_internal.reprice(sale_price,cfg.rates,proposed),
     regular_price=sf_internal.reprice(regular_price,cfg.rates,proposed)
   where sale_price>0 and (sale_price<>sf_internal.reprice(sale_price,cfg.rates,proposed)
     or regular_price is distinct from sf_internal.reprice(regular_price,cfg.rates,proposed));
   get diagnostics changed=row_count;
   update sf_internal.checkout_rates set revision=revision+1,rates=proposed where singleton returning * into cfg;
 end if;
 return jsonb_build_object('rates',cfg.rates,'revision',cfg.revision,'changed',changed);
end $$;
revoke all on function sf_internal.publish_rates(integer,integer[]) from public,anon,authenticated,service_role;
create function public.sf_checkout_rates(expected integer default null, proposed integer[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() is not true then raise insufficient_privilege; end if;
 if proposed is null then
   return (select jsonb_build_object('rates',rates,'revision',revision) from sf_internal.checkout_rates where singleton);
 end if;
 return sf_internal.publish_rates(expected,proposed);
end $$;
revoke all on function public.sf_checkout_rates(integer,integer[]) from public,anon;
grant execute on function public.sf_checkout_rates(integer,integer[]) to authenticated;
-- Pix, crédito à vista, crédito parcelado comprador, saldo, Mercado Parcelado, pré-pago, Open Finance, boleto.
select sf_internal.publish_rates(0,array[99,498,498,499,499,499,0,349]);
