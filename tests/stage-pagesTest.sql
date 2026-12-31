begin;
do $$ begin if not exists(select from pg_constraint where conname='stage_no_checkout' and conrelid='public.store_settings'::regclass) then raise exception 'Somente homologação'; end if; end $$;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where not must_change_password limit 1),true);
set local role authenticated;
do $test$ declare t text;begin
foreach t in array array['products','customers','sales','receivables','stock_movements','cash_entries','online_orders'] loop
 perform public.sf_admin_page(t,'teste','',1,25);
end loop;
end $test$;
select 'OK' pages;
rollback;
