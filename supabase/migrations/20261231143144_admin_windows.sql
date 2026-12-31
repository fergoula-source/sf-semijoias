-- A lista usa as mesmas políticas das tabelas e nunca confia no nome recebido.
create function public.sf_admin_page(entity text,q text,facet text,pg int,qty int)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare grouping text; terms text; ordering text; joined text='';result jsonb;
begin
 if not public.is_admin() then raise exception 'Sem autorização';end if;
 ordering='t.created_at desc,t.id';
 case entity
 when 'products' then grouping='coalesce(c.name,''Sem categoria'')';terms='t.name,t.description,t.sku,t.supplier,t.variant';joined='left join public.categories c on c.id=t.category_id';
 when 'customers' then grouping='case when coalesce(t.email,'''')='''' then ''Sem e-mail'' else ''Com e-mail'' end';terms='t.name,t.phone,t.email,t.notes';
 when 'sales','receivables' then grouping='t.status';terms='c.name,t.status';joined='left join public.customers c on c.id=t.customer_id';
 if entity='receivables' then ordering='t.due_date,t.id';terms=terms||',t.amount,t.due_date';else terms=terms||',t.total,t.payment_method,t.notes';end if;
 when 'stock_movements' then grouping='t.kind';terms='p.name,t.kind,t.notes';joined='left join public.products p on p.id=t.product_id';
 when 'cash_entries' then grouping='t.category';terms='t.category,t.description,t.amount,t.kind';ordering='t.occurred_at desc,t.id';
 when 'online_orders' then grouping='t.status';terms='t.buyer_name,t.buyer_phone,t.buyer_email,t.status';
 else raise exception 'Lista inválida';
 end case;
 execute format($query$
 with filtered as not materialized (select t.* from public.%I t %s
 where ($1='' or %s=$1) and ($2='' or strpos(translate(lower(concat_ws(' ',t.id,%s)),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),$2)>0))
 select jsonb_build_object('total',(select count(*) from filtered),'items',coalesce((select jsonb_agg(x) from (select t.* from filtered t order by %s limit $3 offset $4) x),'[]'::jsonb))
 $query$,entity,joined,grouping,terms,ordering)
 into result using coalesce(facet,''),translate(lower(trim(left(coalesce(q,''),180))),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),case when qty in(25,50,100) then qty else 25 end,(least(greatest(pg,1),100000)-1)*(case when qty in(25,50,100) then qty else 25 end);
 return result;
end $$;
revoke all on function public.sf_admin_page(text,text,text,int,int) from public,anon;
grant execute on function public.sf_admin_page(text,text,text,int,int) to authenticated;
create index if not exists sf_cash_order on public.cash_entries(occurred_at desc,id);
create index if not exists sf_sales_order on public.sales(created_at desc,id);
create index if not exists sf_customer_order on public.customers(created_at desc,id);
create index if not exists sf_movements_order on public.stock_movements(created_at desc,id);
create index if not exists sf_receivable_order on public.receivables(due_date,id);
create index if not exists sf_orders_order on public.online_orders(created_at desc,id);
notify pgrst,'reload schema';
