begin;
do $$ begin if not exists(select from pg_constraint where conname='stage_no_checkout' and conrelid='public.store_settings'::regclass) then raise exception 'Somente homologação'; end if; end $$;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where not must_change_password limit 1),true);
set local role authenticated;
do $test$ declare p uuid; c uuid; s uuid; r jsonb;before_sale jsonb;begin
 before_sale=public.sf_results(current_date-1,current_date+1);
 insert into public.products(name,stock,cost_price,sale_price,active) values('Teste transacional',10,4,15,true) returning id into p;
 insert into public.customers(name) values('Cliente transacional') returning id into c;
 s=public.register_sale(c,jsonb_build_array(jsonb_build_object('id',p,'qty',2)),0,10,2,'Pix');
 perform public.record_payment((select id from public.receivables where sale_id=s order by installment_number limit 1),3);
 r=public.sf_manage('sales',array[s],'mark','teste');
 perform public.sf_manage('sales',array[s],'mark','teste',r->>'proof');
 if before_sale is distinct from public.sf_results(current_date-1,current_date+1) then raise exception 'mark';end if;
 r=public.sf_manage('sales',array[s],'remove','teste');
 if (r->'rows'->0->'details'->>'caixa')::numeric<>13 then raise exception 'preview';end if;
 perform public.sf_manage('sales',array[s],'remove','teste',r->>'proof');
 if (select stock from public.products where id=p)<>10 or exists(select from public.receivables where sale_id=s and status<>'cancelado') or (select sum(case kind when 'entrada' then amount else -amount end) from public.cash_entries where sale_id=s)<>0 or (select unit_cost from public.sale_items where sale_id=s)<>4 then raise exception 'inconsistent'; end if;
 begin perform public.sf_manage('sales',array[s],'remove','teste',r->>'proof');raise exception 'duplicate';exception when others then if sqlerrm='duplicate' then raise;end if;end;
 if before_sale is distinct from public.sf_results(current_date-1,current_date+1) then raise exception 'cancel';end if;
 end $test$;
reset role;
select count(*) audit from sf_internal.data_audit;
rollback;


