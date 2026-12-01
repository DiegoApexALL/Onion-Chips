-- Onion Cost — Pagamento de freelas
-- Cole este arquivo em: Supabase > SQL Editor > New query > Run. Precisa de todos os outros .sql antes (inclusive contas.sql).
--
-- Cada freela pertence a uma unidade e recebe por semana (segunda a domingo) ou por mês.
-- A loja marca os dias trabalhados e o que o freela consumiu; o pagamento do período é
-- (dias × diária) − consumos. Ao pagar, os lançamentos do período ficam travados.
--
-- Quem faz o quê (módulo "freelas"):
--   master  → tudo: cadastra freelas, diária, itens de consumo, marca como pago e desfaz
--   gerente → lança e apaga dias e consumos das unidades dele (enquanto o período não foi pago)
--             e cadastra itens de consumo

-- ---------- Tabelas ----------
create table if not exists freelancers (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null default app_conta() references contas (id),
  unit_id uuid not null references units (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  telefone text,
  pix text,
  periodicidade text not null default 'semanal' check (periodicidade in ('semanal', 'mensal')),
  valor_diaria numeric not null default 0 check (valor_diaria >= 0),
  ativo boolean not null default true,
  obs text,
  created_at timestamptz not null default now()
);
create index if not exists freelancers_unit on freelancers (unit_id);
create index if not exists freelancers_conta on freelancers (conta_id);

create table if not exists freela_pagamentos (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references freelancers (id) on delete cascade,
  inicio date not null,
  fim date not null check (fim >= inicio),
  dias int not null,
  valor_dias numeric not null,
  valor_consumos numeric not null,
  total numeric not null,
  obs text,
  pago_em timestamptz not null default now(),
  pago_por uuid default auth.uid() references auth.users (id) on delete set null,
  pago_por_nome text,
  unique (freelancer_id, inicio, fim)
);

create table if not exists freela_dias (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references freelancers (id) on delete cascade,
  data date not null,
  valor_diaria numeric not null check (valor_diaria >= 0), -- diária do dia (não muda se a diária do freela mudar depois)
  pagamento_id uuid references freela_pagamentos (id) on delete set null,
  lancado_por uuid default auth.uid() references auth.users (id) on delete set null,
  lancado_por_nome text,
  created_at timestamptz not null default now(),
  unique (freelancer_id, data)
);
create index if not exists freela_dias_data on freela_dias (freelancer_id, data);

create table if not exists freela_itens (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null default app_conta() references contas (id),
  nome text not null check (length(trim(nome)) > 0),
  preco numeric not null check (preco >= 0),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists freela_itens_conta on freela_itens (conta_id);

create table if not exists freela_consumos (
  id uuid primary key default gen_random_uuid(),
  freelancer_id uuid not null references freelancers (id) on delete cascade,
  data date not null,
  item_id uuid references freela_itens (id) on delete set null,
  descricao text not null check (length(trim(descricao)) > 0),
  quantidade numeric not null default 1 check (quantidade > 0),
  valor_unit numeric not null check (valor_unit >= 0),
  total numeric generated always as (round(quantidade * valor_unit, 2)) stored,
  pagamento_id uuid references freela_pagamentos (id) on delete set null,
  lancado_por uuid default auth.uid() references auth.users (id) on delete set null,
  lancado_por_nome text,
  created_at timestamptz not null default now()
);
create index if not exists freela_consumos_data on freela_consumos (freelancer_id, data);

alter table freelancers enable row level security;
alter table freela_pagamentos enable row level security;
alter table freela_dias enable row level security;
alter table freela_itens enable row level security;
alter table freela_consumos enable row level security;

-- ---------- Funções de permissão ----------
-- Pode ver o freela: módulo freelas + unidade dele (app_has_unit já limita à própria conta)
create or replace function public.app_freela(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from freelancers where id = f and app_has_module('freelas') and app_has_unit(unit_id))
$$;
-- Pode lançar dias/consumos: master ou gerente com o módulo freelas na unidade do freela
create or replace function public.app_freela_lanca(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from freelancers where id = f and ativo and app_gerencia(unit_id, 'freelas'))
$$;
revoke execute on function public.app_freela(uuid), public.app_freela_lanca(uuid) from public, anon;

-- ---------- Regras de acesso (RLS) ----------
drop policy if exists "ver freelas" on freelancers;
drop policy if exists "master cadastra freelas" on freelancers;
create policy "ver freelas" on freelancers for select to authenticated
  using (conta_id = app_conta() and app_has_module('freelas') and app_has_unit(unit_id));
create policy "master cadastra freelas" on freelancers for all to authenticated
  using (conta_id = app_conta() and app_is_master() and app_has_unit(unit_id))
  with check (conta_id = app_conta() and app_is_master() and app_has_unit(unit_id));

drop policy if exists "ver dias" on freela_dias;
drop policy if exists "lancar dias" on freela_dias;
drop policy if exists "apagar dias" on freela_dias;
create policy "ver dias" on freela_dias for select to authenticated using (app_freela(freelancer_id));
create policy "lancar dias" on freela_dias for insert to authenticated
  with check (app_freela_lanca(freelancer_id) and pagamento_id is null and lancado_por = auth.uid());
create policy "apagar dias" on freela_dias for delete to authenticated
  using (app_freela_lanca(freelancer_id) and pagamento_id is null);

drop policy if exists "ver consumos" on freela_consumos;
drop policy if exists "lancar consumos" on freela_consumos;
drop policy if exists "apagar consumos" on freela_consumos;
create policy "ver consumos" on freela_consumos for select to authenticated using (app_freela(freelancer_id));
create policy "lancar consumos" on freela_consumos for insert to authenticated
  with check (app_freela_lanca(freelancer_id) and pagamento_id is null and lancado_por = auth.uid());
create policy "apagar consumos" on freela_consumos for delete to authenticated
  using (app_freela_lanca(freelancer_id) and pagamento_id is null);

drop policy if exists "ver itens consumo" on freela_itens;
drop policy if exists "cadastrar itens consumo" on freela_itens;
create policy "ver itens consumo" on freela_itens for select to authenticated
  using (conta_id = app_conta() and app_has_module('freelas'));
create policy "cadastrar itens consumo" on freela_itens for all to authenticated
  using (conta_id = app_conta() and app_gerente_de('freelas'))
  with check (conta_id = app_conta() and app_gerente_de('freelas'));

drop policy if exists "ver pagamentos" on freela_pagamentos;
create policy "ver pagamentos" on freela_pagamentos for select to authenticated using (app_freela(freelancer_id));
-- pagar/desfazer só pelas funções abaixo (só o master)

-- ---------- Não deixa mexer em dia/consumo de período já pago ----------
create or replace function private.freela_periodo_aberto() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date := coalesce(new.data, old.data); f uuid := coalesce(new.freelancer_id, old.freelancer_id);
begin
  if exists (select 1 from freela_pagamentos p where p.freelancer_id = f and d between p.inicio and p.fim) then
    raise exception 'Este período já foi pago. Desfaça o pagamento para alterar.';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function private.freela_periodo_aberto() from public, anon, authenticated;
drop trigger if exists freela_dias_aberto on freela_dias;
create trigger freela_dias_aberto before insert or delete on freela_dias
  for each row when (pg_trigger_depth() = 0) execute function private.freela_periodo_aberto();
drop trigger if exists freela_consumos_aberto on freela_consumos;
create trigger freela_consumos_aberto before insert or delete on freela_consumos
  for each row when (pg_trigger_depth() = 0) execute function private.freela_periodo_aberto();

-- ---------- Pagar e desfazer (só o master) ----------
create or replace function public.freela_pagar(p_freela uuid, p_inicio date, p_fim date, p_obs text default null)
returns freela_pagamentos
language plpgsql security definer set search_path = public as $$
declare
  fr freelancers;
  pg freela_pagamentos;
  n int; vd numeric; vc numeric;
begin
  select * into fr from freelancers where id = p_freela;
  if not found or fr.conta_id is distinct from app_conta() or not app_is_master() then
    raise exception 'Só o master pode marcar pagamentos.';
  end if;
  if p_fim < p_inicio then raise exception 'Período inválido.'; end if;
  if exists (select 1 from freela_pagamentos where freelancer_id = p_freela and inicio <= p_fim and fim >= p_inicio) then
    raise exception 'Já existe pagamento neste período.';
  end if;
  select count(*), coalesce(sum(valor_diaria), 0) into n, vd
    from freela_dias where freelancer_id = p_freela and data between p_inicio and p_fim;
  select coalesce(sum(total), 0) into vc
    from freela_consumos where freelancer_id = p_freela and data between p_inicio and p_fim;
  insert into freela_pagamentos (freelancer_id, inicio, fim, dias, valor_dias, valor_consumos, total, obs, pago_por_nome)
  values (p_freela, p_inicio, p_fim, n, vd, vc, vd - vc, nullif(trim(p_obs), ''),
          (select nome from profiles where user_id = auth.uid()))
  returning * into pg;
  update freela_dias set pagamento_id = pg.id where freelancer_id = p_freela and data between p_inicio and p_fim;
  update freela_consumos set pagamento_id = pg.id where freelancer_id = p_freela and data between p_inicio and p_fim;
  return pg;
end $$;

create or replace function public.freela_desfazer_pagamento(p_pagamento uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from freela_pagamentos p join freelancers f on f.id = p.freelancer_id
    where p.id = p_pagamento and f.conta_id = app_conta() and app_is_master()
  ) then
    raise exception 'Só o master pode desfazer pagamentos.';
  end if;
  delete from freela_pagamentos where id = p_pagamento; -- dias e consumos voltam a ficar abertos (on delete set null)
end $$;
revoke execute on function public.freela_pagar(uuid, date, date, text), public.freela_desfazer_pagamento(uuid) from public, anon;
grant execute on function public.freela_pagar(uuid, date, date, text), public.freela_desfazer_pagamento(uuid) to authenticated;

-- O master já tem acesso a todos os módulos (app_has_module); gerentes recebem "freelas" pela tela de Usuários.
