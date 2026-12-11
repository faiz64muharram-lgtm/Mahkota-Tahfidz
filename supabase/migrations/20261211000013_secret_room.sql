-- MAHKOTA TAHFIDZ 013: ruang rahasia di bawah kolam. HANYA MENAMBAH tabel baru + fungsi; tidak menyentuh data lama. Aman dijalankan ulang.
-- Klaim relik hanya ditulis oleh server game (service_role) setelah posisi pemain diperiksa; pemain hanya bisa MEMBACA miliknya sendiri.
create table if not exists public.player_secret_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null check (item_id in ('sepatu_angin', 'jimat_kilat', 'mutiara_laut')),
  claimed_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.player_secret_items enable row level security;
drop policy if exists own_select on public.player_secret_items;
create policy own_select on public.player_secret_items for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.player_secret_items from anon, authenticated;

create or replace function public.secret_claim(p_user uuid, p_item text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_rows integer;
begin
  if p_item not in ('sepatu_angin', 'jimat_kilat', 'mutiara_laut') then raise exception 'relik tidak dikenal'; end if;
  insert into public.player_secret_items (user_id, item_id) values (p_user, p_item) on conflict do nothing;
  get diagnostics v_rows = row_count;
  return jsonb_build_object('claimed', v_rows > 0, 'items', (select coalesce(jsonb_agg(item_id order by item_id), '[]'::jsonb) from public.player_secret_items where user_id = p_user));
end $$;
revoke execute on function public.secret_claim(uuid, text) from public, anon, authenticated;
grant execute on function public.secret_claim(uuid, text) to service_role;
