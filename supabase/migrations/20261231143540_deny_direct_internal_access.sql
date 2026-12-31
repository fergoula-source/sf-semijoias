create policy internal_only on sf_internal.data_audit as restrictive for all to public using(false) with check(false);
create policy internal_only on sf_internal.home_history as restrictive for all to public using(false) with check(false);
create policy internal_only on sf_internal.test_flags as restrictive for all to public using(false) with check(false);
