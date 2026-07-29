-- Supabase schema for storing recommended lottery numbers
-- Run this in the Supabase SQL editor.

create extension if not exists "pgcrypto";

create table if not exists public.recommended_numbers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  birth_date date not null,
  birth_time time null,
  nickname text null,
  zodiac text not null,
  numbers int[] not null,
  bonus int not null,
  explanation text null,
  extra_context text null,
  model text null,
  request_payload jsonb null,
  response_payload jsonb null
);

create index if not exists recommended_numbers_created_at_idx
  on public.recommended_numbers (created_at desc);

create index if not exists recommended_numbers_birth_date_idx
  on public.recommended_numbers (birth_date);

create index if not exists recommended_numbers_zodiac_idx
  on public.recommended_numbers (zodiac);

alter table public.recommended_numbers enable row level security;

-- If you later access this table from a client with Supabase Auth, keep the policies below.
-- When using the service role key on the server, RLS is bypassed.
create policy "service role can insert recommended numbers"
  on public.recommended_numbers
  for insert
  to authenticated
  with check (true);

create policy "service role can read recommended numbers"
  on public.recommended_numbers
  for select
  to authenticated
  using (true);

comment on table public.recommended_numbers is 'Stores generated lottery recommendations and their input context.';
comment on column public.recommended_numbers.numbers is '6 recommended numbers, stored as an int array.';
comment on column public.recommended_numbers.bonus is 'Bonus number paired with the recommendation.';
