-- O esquema sf_internal deve permanecer fora da lista de esquemas expostos.
create schema if not exists sf_internal;
revoke create on schema sf_internal from public, anon, authenticated;
grant usage on schema sf_internal to anon, authenticated;
create or replace view sf_internal.available_products with (security_barrier=true) as
select id,name,sku,description,category_id,sale_price,
 (stock>0)::integer as stock, 0::integer as min_stock,
 photo_urls,active,created_at,true as availability_only
from public.products where active;
revoke all on sf_internal.available_products from public, anon, authenticated;
grant select on sf_internal.available_products to anon, authenticated;
create or replace view public.catalog_products with (security_invoker=true) as
select * from sf_internal.available_products;
revoke all on public.catalog_products from public, anon, authenticated;
grant select on public.catalog_products to anon, authenticated;
create index if not exists cash_entries_receivable_id_fkey_idx on public.cash_entries(receivable_id);
create index if not exists cash_entries_sale_id_fkey_idx on public.cash_entries(sale_id);
create index if not exists online_order_items_order_id_fkey_idx on public.online_order_items(order_id);
create index if not exists online_order_items_product_id_fkey_idx on public.online_order_items(product_id);
create index if not exists receivables_customer_id_fkey_idx on public.receivables(customer_id);
create index if not exists receivables_sale_id_fkey_idx on public.receivables(sale_id);
create index if not exists sale_items_product_id_fkey_idx on public.sale_items(product_id);
create index if not exists sale_items_sale_id_fkey_idx on public.sale_items(sale_id);
create index if not exists sales_customer_id_fkey_idx on public.sales(customer_id);
create index if not exists stock_movements_product_id_fkey_idx on public.stock_movements(product_id);
create index if not exists products_active_catalog_idx on public.products(created_at desc,id) where active;
notify pgrst, 'reload schema';
