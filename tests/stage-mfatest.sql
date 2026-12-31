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
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(gen_random_uuid(),auth.uid(),'totp','verified',now(),now());
set local role authenticated;
do $$begin
 if public.is_admin() or exists(select from public.sales) then raise exception 'AAL1'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',auth.uid(),'aal','aal2')::text,true);
 if not public.is_admin() then raise exception 'AAL2'; end if;
end$$;
select 'aal ok' result;
rollback;
