begin;
do $$ begin if not exists(select from pg_constraint where conname='stage_no_checkout' and conrelid='public.store_settings'::regclass) then raise exception 'Somente homologação'; end if; end $$;
select set_config('request.jwt.claim.sub',(select id::text from auth.users where id not in (select user_id from public.admin_users) limit 1),true);
set local role authenticated;
do $test$ declare tab text;n int;begin
 if auth.uid() is null or public.is_admin() then raise exception 'role';end if;
 foreach tab in array array['products','sales','sale_items','receivables','cash_entries','customers','admin_users','stock_movements','mp_settlements'] loop
 begin execute format('select count(*) from public.%I',tab) into n;
 if n<>0 then raise exception 'visibility %',tab;end if;exception when insufficient_privilege then null;end;
 end loop;
 if exists(select from public.online_orders where shopper_user_id is distinct from auth.uid()) or exists(select from public.shopper_profiles where user_id<>auth.uid()) or public.sf_previous_home() is not null or public.sf_marks()<>'[]'::jsonb then raise exception 'privacy';end if;
 begin perform public.sf_manage('products',array[gen_random_uuid()],'mark','ensaio');raise exception 'allowed';exception when others then if sqlerrm not like 'Sem autorização%' then raise;end if;end;
 begin update public.store_settings set home='{}';if found then raise exception 'write';end if;exception when insufficient_privilege then null;end;
 end $test$;
reset role;
select 'cliente isolado' result;
rollback;
