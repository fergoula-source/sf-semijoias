-- Only the backend role, never anon or authenticated.
grant select on public.store_settings, public.products, public.online_orders, public.online_order_items, public.sales to service_role;
grant update(stock) on public.products to service_role;
grant insert on public.online_orders, public.online_order_items, public.cash_entries to service_role;
grant update(mp_order_id,preference_state,checkout_url,status,payment_id,payment_state,refunded_amount) on public.online_orders to service_role;
grant update(status) on public.sales to service_role;
notify pgrst,'reload schema';
