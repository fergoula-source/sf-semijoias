create function public.catalog_page(p_query text,p_category uuid,p_sort text,p_offset integer)
returns setof public.catalog_products language sql stable security invoker set search_path='' as $$
 select c.* from public.catalog_products c
 where (p_category is null or c.category_id=p_category)
 and (coalesce(trim(p_query),'')='' or strpos(
 translate(lower(concat_ws(' ',c.name,c.sku,c.description,c.variant)),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),
 translate(lower(trim(p_query)),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'))>0)
 order by case when p_sort='low' then sale_price end,
 case when p_sort='high' then sale_price end desc,
 case when p_sort='name' then name end,created_at desc,id
 limit 25 offset greatest(p_offset,0)
$$;
revoke all on function public.catalog_page(text,uuid,text,integer) from public;
grant execute on function public.catalog_page(text,uuid,text,integer) to authenticated,anon;
