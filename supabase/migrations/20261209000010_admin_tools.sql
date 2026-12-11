-- MAHKOTA TAHFIDZ 010: alat admin. Hanya menambah fungsi; tidak menghapus apa pun.
-- Hak admin SELALU dari tabel public.user_roles (role admin/super_admin), tidak pernah dari username
-- atau dari karakter NPC. Fitur admin tidak menyentuh Hifzh Points, hasil pertandingan, atau jawaban.

-- Catatan audit tindakan admin dari server game (dipanggil dengan token admin itu sendiri).
create or replace function public.admin_audit(p_action text, p_detail jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_roles where user_id = v_uid and role in ('admin', 'super_admin')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_action is null or p_action !~ '^admin_[a-z_]{1,40}$' then raise exception 'action_invalid' using errcode = '22023'; end if;
  insert into private.audit_log (actor_id, action, detail) values (v_uid, p_action, coalesce(p_detail, '{}'::jsonb));
end $$;

-- Admin: buka semua item kustomisasi (termasuk bundle 100/200/300) dan semua pet untuk akunnya sendiri.
-- Poin Hifzh TIDAK berubah. Aman dipanggil berulang.
create or replace function public.admin_unlock_all()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_items integer; v_pets integer;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_roles where user_id = v_uid and role in ('admin', 'super_admin')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.player_inventory (user_id, item_id) select v_uid, c.id from public.item_catalog c on conflict do nothing;
  insert into public.player_pets (user_id, pet_id) select v_uid, p.id from public.pets p on conflict do nothing;
  select count(*) into v_items from public.player_inventory where user_id = v_uid;
  select count(*) into v_pets from public.player_pets where user_id = v_uid;
  insert into private.audit_log (actor_id, action, detail) values (v_uid, 'admin_unlock_all', jsonb_build_object('items', v_items, 'pets', v_pets));
  return jsonb_build_object('items', v_items, 'pets', v_pets);
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.admin_audit(text, jsonb)', 'public.admin_unlock_all()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
