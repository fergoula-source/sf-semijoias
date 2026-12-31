begin;
do $$ begin if not exists(select from pg_constraint where conname='stage_no_checkout' and conrelid='public.store_settings'::regclass) then raise exception 'Somente homologação'; end if; end $$;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where not must_change_password limit 1),true);
update public.admin_users set must_change_password=true where user_id=auth.uid();
set local role authenticated;
do $$begin
 if public.is_admin() or exists(select from public.sales) then raise exception 'exposed';end if;
 begin perform public.complete_initial_password_change();raise exception 'bypass';exception when others then if sqlerrm='bypass' then raise;end if;end;
end$$;
reset role;
update public.admin_users set must_change_password=false where user_id=auth.uid();
do $$declare
 p uuid; a uuid; b uuid; customer uuid=(select id from auth.users where id<>auth.uid() limit 1);
 buyer jsonb='{"name":"Ensaio","phone":"11999999999","email":"test@example.invalid","mode":"retirada"}'; lines jsonb;
begin
 insert into public.products(name,stock,cost_price,sale_price,active) values('Teste de reserva',1,4,15,true) returning id into p;
 lines=jsonb_build_array(jsonb_build_object('product_id',p,'quantity',1,'unit_price',15,'name_snapshot','Teste'));
 a=(public.prepare_checkout(customer,gen_random_uuid(),buyer,lines,0)->>'id')::uuid;
 begin perform public.prepare_checkout(auth.uid(),gen_random_uuid(),buyer,lines,0);raise exception 'duplicou';exception when others then if sqlerrm not like '%estoque mudou%' then raise;end if;end;
 update public.online_orders set reserved_until=now()-interval '1 minute' where id=a;
 b=(public.prepare_checkout(auth.uid(),gen_random_uuid(),buyer,lines,0)->>'id')::uuid;
 if public.finalize_online_order(a,'ORDTSTLATE',15)<>'revisao_estoque' then raise exception 'late';end if;
 perform public.finalize_online_order(b,'ORDTSTNEW',15);
 if (select stock from public.products where id=p)<>0 then raise exception 'estoque';end if;
end$$;
select 'guard-ok' result;
rollback;
