-- 소식(news_posts). 테이블오더와 같은 Supabase DB에 표 하나와 함수 하나만 더한다.
-- 먼저 있어야 하는 것: public.stores, public.owners (table-order/supabase/migrations/001_orders.sql)
-- 웹 서버는 service role 키를 쓰지 않는다. 방문자는 anon, 사장님은 본인 토큰으로 들어오고 권한은 여기 RLS가 정한다.
-- 여러 번 실행해도 된다.

create table if not exists public.news_posts (
  id uuid primary key default gen_random_uuid(),
  store_id text not null references public.stores(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  -- 길이는 공백까지 센다. 공백만 있는 글은 따로 막는다.
  title_ko text not null check (length(title_ko) <= 80 and title_ko ~ '\S'),
  body_ko text not null check (length(body_ko) <= 4000 and body_ko ~ '\S'),
  title_en text check (length(title_en) <= 120 and title_en ~ '\S'),
  body_en text check (length(body_en) <= 6000 and body_en ~ '\S'),
  status text not null default 'draft' check (status in ('draft', 'published')),
  -- '-infinity'나 기원전 날짜는 자바스크립트 Date로 읽을 수 없어 화면이 깨진다
  published_at timestamptz check (published_at between '2020-01-01' and '2100-01-01'),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, slug),
  -- 영어는 제목과 본문이 같이 있거나 같이 없다
  constraint news_english_pair check ((title_en is null) = (body_en is null)),
  constraint news_published_has_date check (status = 'draft' or published_at is not null)
);
create index if not exists news_posts_public
  on public.news_posts (store_id, published_at desc, id) where status = 'published';

-- version·날짜는 요청이 보낸 값을 믿지 않고 여기서 정한다
create or replace function public.news_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- 공개 데모라 글이 끝없이 쌓이지 않게 매장당 30개. 동시에 들어와도 세는 동안 줄을 세운다.
    perform pg_advisory_xact_lock(hashtext('news_posts:' || new.store_id));
    if (select count(*) from public.news_posts where store_id = new.store_id) >= 30 then
      raise exception 'news_limit' using errcode = 'P0001';
    end if;
    new.version := 1;
    new.created_at := now();
  else
    new.version := old.version + 1;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  if tg_op = 'INSERT' and new.status = 'draft' then
    new.published_at := null;
  end if;
  if new.status = 'published' and (new.published_at is null or new.published_at > now()) then
    new.published_at := now();
  end if;
  return new;
end $$;

drop trigger if exists news_before_write on public.news_posts;
create trigger news_before_write before insert or update on public.news_posts
  for each row execute function public.news_before_write();

-- ---------- 권한 ----------
revoke all on public.news_posts from public, anon, authenticated;
grant select on public.news_posts to anon, authenticated;
-- id·version·store_id·published_at은 만든 뒤 바꿀 수 없다 (컬럼 단위 권한). 그래서 처음 공개한 날짜가 유지된다.
grant insert (store_id, slug, title_ko, body_ko, title_en, body_en, status, published_at) on public.news_posts to authenticated;
grant update (slug, title_ko, body_ko, title_en, body_en, status) on public.news_posts to authenticated;
grant delete on public.news_posts to authenticated;

alter table public.news_posts enable row level security;

drop policy if exists news_public_read on public.news_posts;
create policy news_public_read on public.news_posts
  for select to anon, authenticated using (status = 'published');

drop policy if exists news_owner_all on public.news_posts;
create policy news_owner_all on public.news_posts
  for all to authenticated
  using (exists (select 1 from public.owners o where o.user_id = (select auth.uid()) and o.store_id = news_posts.store_id))
  with check (exists (select 1 from public.owners o where o.user_id = (select auth.uid()) and o.store_id = news_posts.store_id));

-- 데모 되돌리기: 지우기와 다시 넣기를 한 번에 한다 (중간에 실패하면 아무것도 바뀌지 않는다).
-- security invoker라서 부른 사람의 RLS가 그대로 적용된다 — 자기 매장 글만 바뀐다.
create or replace function public.replace_news(p_store_id text, p_posts jsonb)
returns int language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  if not exists (select 1 from public.owners where user_id = (select auth.uid()) and store_id = p_store_id) then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  -- 두 번이 겹치면 뒤의 것이 앞의 글과 주소가 부딪힌다. 지우기 전부터 줄을 세운다.
  perform pg_advisory_xact_lock(hashtext('news_posts:' || p_store_id));
  delete from public.news_posts where store_id = p_store_id;
  insert into public.news_posts (store_id, slug, title_ko, body_ko, title_en, body_en, status, published_at)
  select p_store_id, p->>'slug', p->>'title_ko', p->>'body_ko', p->>'title_en', p->>'body_en',
         p->>'status', (p->>'published_at')::timestamptz
  from jsonb_array_elements(p_posts) p;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.replace_news(text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_news(text, jsonb) to authenticated;
revoke all on function public.news_before_write() from public, anon, authenticated;
