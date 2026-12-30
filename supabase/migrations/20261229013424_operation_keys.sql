create table sf_internal.operation_keys(
 actor uuid not null, request_id uuid not null, operation text not null, payload jsonb not null,
 created_at timestamptz not null default now(),primary key(actor,request_id));
alter table sf_internal.operation_keys enable row level security;
grant select,insert on sf_internal.operation_keys to authenticated;
create policy own_keys on sf_internal.operation_keys for select to authenticated using(actor=(select auth.uid()) and (select public.is_admin()));
create policy new_keys on sf_internal.operation_keys for insert to authenticated with check(actor=(select auth.uid()) and (select public.is_admin()));
create function public.post_operation(p_key uuid,p_action text,p_body jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare actor_id uuid:=auth.uid(); prior sf_internal.operation_keys%rowtype;
begin
 if not public.is_admin() then raise exception 'Sem permissão';end if;
 insert into sf_internal.operation_keys(actor,request_id,operation,payload)
 values(actor_id,p_key,p_action,p_body) on conflict do nothing;
 if not found then
  select * into prior from sf_internal.operation_keys where actor=actor_id and request_id=p_key;
  if prior.operation is distinct from p_action or prior.payload is distinct from p_body then raise exception 'Operação divergente';end if;
  return 'registrada';
 end if;
 case p_action
 when 'register_sale' then
  perform public.register_sale((p_body->>'p_customer_id')::uuid,p_body->'p_lines',(p_body->>'p_discount')::numeric,(p_body->>'p_paid')::numeric,
    (p_body->>'p_installments')::integer,p_body->>'p_method',p_body->>'p_notes',(p_body->>'p_first_due_date')::date);
 when 'register_purchase' then
  perform public.register_purchase((p_body->>'p_product_id')::uuid,(p_body->>'p_quantity')::integer,(p_body->>'p_unit_cost')::numeric,(p_body->>'p_paid')::boolean,p_body->>'p_notes');
 when 'record_payment' then
  perform public.record_payment((p_body->>'p_receivable_id')::uuid,(p_body->>'p_amount')::numeric);
 else raise exception 'Operação inválida';end case;
 return 'ok';
end $$;
revoke all on function public.post_operation(uuid,text,jsonb) from public,anon;
grant execute on function public.post_operation(uuid,text,jsonb) to authenticated;
-- Registra a opção vendida mesmo se o cadastro mudar mais tarde.
create function sf_internal.sale_variant() returns trigger language plpgsql security invoker set search_path='' as $$
declare p public.products%rowtype;
begin
 select * into p from public.products where id=new.product_id;
 if new.name_snapshot=p.name and nullif(trim(p.variant),'') is not null then new.name_snapshot:=p.name||' · '||p.variant;end if;
 return new;
end $$;
create trigger snapshot_variant before insert on public.sale_items for each row execute function sf_internal.sale_variant();
