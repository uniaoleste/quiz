-- =============================================================================
-- Quiz: esquema do banco (Supabase / PostgreSQL)
--
-- Execute este arquivo inteiro no SQL Editor do Supabase. Ele pode ser
-- executado de novo sem perder dados (as funções são recriadas).
--
-- Hierarquia: trimestre > tipo (adolescentes / pré-adolescentes) > lição.
-- Todo trimestre tem os dois tipos; o tipo é uma propriedade da lição.
--
-- O acesso é compartilhado só por link (#/v/CÓDIGO); o código do link é
-- chamado de "voucher" no banco.
--
-- Modelo de acesso:
--   * As tabelas ficam fechadas (RLS ligado, sem políticas, sem permissões).
--   * Todo acesso passa pelas funções abaixo (RPC), que conferem quem chama:
--       - administrador: usuário do Supabase Auth cadastrado em public.admins;
--       - voucher de trimestre: gerencia e preenche as lições do trimestre (dos dois tipos);
--       - voucher de tipo: gerencia e preenche as lições de um tipo do trimestre;
--       - voucher de lição: preenche apenas aquela lição.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Tabelas

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.trimestres (
  id         uuid primary key default gen_random_uuid(),
  numero     int  not null check (numero between 1 and 4),
  ano        int  not null check (ano between 2000 and 2100),
  voucher    text unique,  -- null: link revogado
  criado_em  timestamptz not null default now(),
  unique (numero, ano)
);

-- Um voucher para cada tipo de cada trimestre.
create table if not exists public.trimestre_tipos (
  trimestre_id  uuid not null references public.trimestres (id) on delete cascade,
  tipo          text not null check (tipo in ('adolescentes', 'pre_adolescentes')),
  voucher       text unique,  -- null: link revogado
  primary key (trimestre_id, tipo)
);

create table if not exists public.licoes (
  id              uuid primary key default gen_random_uuid(),
  trimestre_id    uuid not null references public.trimestres (id) on delete cascade,
  tipo            text not null check (tipo in ('adolescentes', 'pre_adolescentes')),
  numero          int  not null,
  titulo          text not null default '',
  conteudo        jsonb not null default '{}'::jsonb,
  voucher         text unique,  -- null: link revogado
  versao          int  not null default 0,
  atualizado_em   timestamptz not null default now(),
  atualizado_por  text
);
create index if not exists licoes_trimestre_idx on public.licoes (trimestre_id, tipo, numero);

create table if not exists public.licao_historico (
  id         bigint generated always as identity primary key,
  licao_id   uuid not null references public.licoes (id) on delete cascade,
  versao     int  not null,
  titulo     text,
  conteudo   jsonb not null,
  salvo_em   timestamptz not null default now(),
  salvo_por  text
);
create index if not exists licao_historico_licao_idx on public.licao_historico (licao_id, id desc);

-- Links revogados ficam sem código (bancos criados antes disso).
alter table public.trimestres      alter column voucher drop not null;
alter table public.trimestre_tipos alter column voucher drop not null;
alter table public.licoes          alter column voucher drop not null;

alter table public.admins          enable row level security;
alter table public.trimestres      enable row level security;
alter table public.trimestre_tipos enable row level security;
alter table public.licoes          enable row level security;
alter table public.licao_historico enable row level security;

revoke all on public.admins, public.trimestres, public.trimestre_tipos, public.licoes, public.licao_historico
  from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Funções internas

-- Formato canônico: "T-ABCDE-FGHJK" (trimestre), "A-…" / "P-…" (tipo:
-- adolescentes / pré-adolescentes) ou "L-…" (lição).
-- Aceita minúsculas, espaços e com ou sem hífens.
create or replace function public._norm_voucher(p text)
returns text language sql immutable set search_path = '' as $$
  select case when length(s) = 11 then left(s, 1) || '-' || substr(s, 2, 5) || '-' || substr(s, 7, 5) end
  from (select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')) as s) x
$$;

-- 10 caracteres de um alfabeto de 32 símbolos (sem 0/O, 1/I): 50 bits.
create or replace function public._gerar_voucher(prefixo text)
returns text language plpgsql volatile set search_path = '' as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea;
  s text;
begin
  loop
    b := extensions.gen_random_bytes(10);
    s := '';
    for i in 0..9 loop
      s := s || substr(alfabeto, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    s := prefixo || '-' || substr(s, 1, 5) || '-' || substr(s, 6, 5);
    exit when not exists (select 1 from public.trimestres where voucher = s)
          and not exists (select 1 from public.trimestre_tipos where voucher = s)
          and not exists (select 1 from public.licoes where voucher = s);
  end loop;
  return s;
end $$;

create or replace function public._prefixo_tipo(p_tipo text)
returns text language sql immutable set search_path = '' as $$
  select case p_tipo when 'adolescentes' then 'A' else 'P' end
$$;

create or replace function public._is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- Papel de quem chama: 'admin', 'trimestre', 'tipo', 'licao' ou null (sem acesso).
-- p_tipo: tipo das lições em questão (quando não vem de p_licao_id).
drop function if exists public._papel(text, uuid, uuid);
create or replace function public._papel(p_voucher text, p_trimestre_id uuid, p_licao_id uuid, p_tipo text default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text := public._norm_voucher(p_voucher);
  t uuid := p_trimestre_id;
  tp text := p_tipo;
begin
  if public._is_admin() then return 'admin'; end if;
  if v is null then return null; end if;
  if p_licao_id is not null then
    select trimestre_id, tipo into t, tp from public.licoes where id = p_licao_id;
    if t is null then return null; end if;
    if exists (select 1 from public.licoes where id = p_licao_id and voucher = v) then
      return 'licao';
    end if;
  end if;
  if t is null then return null; end if;
  if exists (select 1 from public.trimestres where id = t and voucher = v) then
    return 'trimestre';
  end if;
  if exists (select 1 from public.trimestre_tipos where trimestre_id = t and voucher = v and (tp is null or tipo = tp)) then
    return 'tipo';
  end if;
  return null;
end $$;

create or replace function public._exigir(p_papel text, permitidos text[])
returns void language plpgsql set search_path = '' as $$
begin
  if p_papel is null or not (p_papel = any (permitidos)) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
end $$;

create or replace function public._rotulo_autor(p_papel text, p_autor text)
returns text language sql immutable set search_path = '' as $$
  select left(
    coalesce(nullif(trim(p_autor), '') || ' · ', '') ||
    case p_papel when 'admin' then 'administrador'
                 when 'trimestre' then 'link do trimestre'
                 when 'tipo' then 'link do tipo'
                 else 'link da lição' end,
    120)
$$;

create or replace function public._validar_tipo(p_tipo text)
returns void language plpgsql set search_path = '' as $$
begin
  if p_tipo is null or p_tipo not in ('adolescentes', 'pre_adolescentes') then raise exception 'Tipo inválido.'; end if;
end $$;

-- Trimestres criados antes do voucher de tipo recebem os seus.
insert into public.trimestre_tipos (trimestre_id, tipo, voucher)
select t.id, tp, public._gerar_voucher(public._prefixo_tipo(tp))
from public.trimestres t cross join unnest(array['adolescentes', 'pre_adolescentes']) tp
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Funções públicas: gerais

create or replace function public.ping()
returns text language sql stable security definer set search_path = '' as $$
  select 'ok' from (select count(*) from public.trimestres) x
$$;

create or replace function public.sou_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select public._is_admin()
$$;

create or replace function public.entrar_voucher(p_voucher text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare
  v text := public._norm_voucher(p_voucher);
  r record;
begin
  if v is not null then
    select id into r from public.trimestres where voucher = v;
    if found then
      return json_build_object('tipo', 'trimestre', 'trimestre_id', r.id);
    end if;
    select trimestre_id, tipo into r from public.trimestre_tipos where voucher = v;
    if found then
      return json_build_object('tipo', 'tipo', 'trimestre_id', r.trimestre_id, 'tipo_licoes', r.tipo);
    end if;
    select id, trimestre_id into r from public.licoes where voucher = v;
    if found then
      return json_build_object('tipo', 'licao', 'licao_id', r.id, 'trimestre_id', r.trimestre_id);
    end if;
  end if;
  perform pg_sleep(0.5); -- atrasa tentativas de adivinhação
  raise exception 'Link inválido.';
end $$;

-- -----------------------------------------------------------------------------
-- Funções públicas: trimestres (administrador)

create or replace function public.listar_trimestres()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._exigir(public._papel(null, null, null), array['admin']);
  return coalesce((
    select json_agg(json_build_object(
      'id', t.id, 'numero', t.numero, 'ano', t.ano,
      'voucher', t.voucher, 'criado_em', t.criado_em,
      'qtd_adolescentes', (select count(*) from public.licoes l where l.trimestre_id = t.id and l.tipo = 'adolescentes'),
      'qtd_pre_adolescentes', (select count(*) from public.licoes l where l.trimestre_id = t.id and l.tipo = 'pre_adolescentes')
    ) order by t.ano desc, t.numero desc)
    from public.trimestres t
  ), '[]'::json);
end $$;

create or replace function public._validar_trimestre(p_numero int, p_ano int)
returns void language plpgsql set search_path = '' as $$
begin
  if p_numero is null or p_numero not between 1 and 4 then raise exception 'O trimestre deve ser de 1 a 4.'; end if;
  if p_ano is null or p_ano not between 2000 and 2100 then raise exception 'Ano inválido.'; end if;
end $$;

-- Todo trimestre nasce com 13 lições de cada tipo (dá para excluir ou acrescentar depois).
create or replace function public.criar_trimestre(p_numero int, p_ano int)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare
  novo uuid;
  tp text;
begin
  perform public._exigir(public._papel(null, null, null), array['admin']);
  perform public._validar_trimestre(p_numero, p_ano);
  if exists (select 1 from public.trimestres where numero = p_numero and ano = p_ano) then
    raise exception 'Esse trimestre já existe.';
  end if;
  insert into public.trimestres (numero, ano, voucher)
    values (p_numero, p_ano, public._gerar_voucher('T'))
    returning id into novo;
  foreach tp in array array['adolescentes', 'pre_adolescentes'] loop
    insert into public.trimestre_tipos (trimestre_id, tipo, voucher)
      values (novo, tp, public._gerar_voucher(public._prefixo_tipo(tp)));
    for i in 1..13 loop
      insert into public.licoes (trimestre_id, tipo, numero, voucher) values (novo, tp, i, public._gerar_voucher('L'));
    end loop;
  end loop;
  return json_build_object('id', novo);
end $$;

create or replace function public.editar_trimestre(p_id uuid, p_numero int, p_ano int)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  t public.trimestres;
begin
  perform public._exigir(public._papel(null, null, null), array['admin']);
  select * into t from public.trimestres where id = p_id;
  if not found then raise exception 'Trimestre não encontrado.'; end if;
  perform public._validar_trimestre(p_numero, p_ano);
  if exists (select 1 from public.trimestres where numero = p_numero and ano = p_ano and id <> p_id) then
    raise exception 'Esse trimestre já existe.';
  end if;
  update public.trimestres set numero = p_numero, ano = p_ano where id = p_id;
end $$;

create or replace function public.excluir_trimestre(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._exigir(public._papel(null, null, null), array['admin']);
  delete from public.trimestres where id = p_id;
end $$;

create or replace function public.novo_voucher_trimestre(p_id uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v text := public._gerar_voucher('T');
begin
  perform public._exigir(public._papel(null, null, null), array['admin']);
  update public.trimestres set voucher = v where id = p_id;
  if not found then raise exception 'Trimestre não encontrado.'; end if;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- Funções públicas: lições de um trimestre
-- (administrador, voucher do trimestre ou voucher do tipo; este só vê o seu tipo)

create or replace function public.obter_trimestre(p_voucher text, p_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  papel text := public._papel(p_voucher, p_id, null);
  t public.trimestres;
  so_tipo text;  -- preenchido quando quem chama tem o voucher de um tipo
begin
  perform public._exigir(papel, array['admin', 'trimestre', 'tipo']);
  select * into t from public.trimestres where id = p_id;
  if not found then raise exception 'Trimestre não encontrado.'; end if;
  if papel = 'tipo' then
    select tipo into so_tipo from public.trimestre_tipos
     where trimestre_id = p_id and voucher = public._norm_voucher(p_voucher);
  end if;
  return json_build_object(
    'id', t.id, 'numero', t.numero, 'ano', t.ano, 'papel', papel, 'tipo_acesso', so_tipo,
    'voucher', case when papel = 'tipo' then null else t.voucher end,
    'tipos', coalesce((
      select json_agg(json_build_object('tipo', tt.tipo, 'voucher', tt.voucher) order by tt.tipo)
      from public.trimestre_tipos tt
      where tt.trimestre_id = t.id and (so_tipo is null or tt.tipo = so_tipo)
    ), '[]'::json),
    'licoes', coalesce((
      select json_agg(json_build_object(
        'id', l.id, 'tipo', l.tipo, 'numero', l.numero, 'titulo', l.titulo, 'voucher', l.voucher,
        'versao', l.versao, 'atualizado_em', l.atualizado_em, 'atualizado_por', l.atualizado_por,
        'preenchidas', (
          select count(*) from jsonb_array_elements(
            case when jsonb_typeof(l.conteudo -> 'questoes') = 'array' then l.conteudo -> 'questoes' else '[]'::jsonb end
          ) q where coalesce(trim(q ->> 'texto'), '') <> '')
      ) order by l.tipo, l.numero, l.titulo)
      from public.licoes l where l.trimestre_id = t.id and (so_tipo is null or l.tipo = so_tipo)
    ), '[]'::json));
end $$;

-- Novo link de um tipo: administrador ou link do trimestre.
create or replace function public.novo_voucher_tipo(p_voucher text, p_trimestre_id uuid, p_tipo text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v text;
begin
  perform public._exigir(public._papel(p_voucher, p_trimestre_id, null, p_tipo), array['admin', 'trimestre']);
  perform public._validar_tipo(p_tipo);
  v := public._gerar_voucher(public._prefixo_tipo(p_tipo));
  update public.trimestre_tipos set voucher = v where trimestre_id = p_trimestre_id and tipo = p_tipo;
  if not found then raise exception 'Trimestre não encontrado.'; end if;
  return v;
end $$;

create or replace function public.criar_licao(p_voucher text, p_trimestre_id uuid, p_tipo text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare
  novo uuid;
  n int;
begin
  perform public._validar_tipo(p_tipo);
  perform public._exigir(public._papel(p_voucher, p_trimestre_id, null, p_tipo), array['admin', 'trimestre', 'tipo']);
  if not exists (select 1 from public.trimestres where id = p_trimestre_id) then
    raise exception 'Trimestre não encontrado.';
  end if;
  select coalesce(max(numero), 0) + 1 into n from public.licoes where trimestre_id = p_trimestre_id and tipo = p_tipo;
  insert into public.licoes (trimestre_id, tipo, numero, voucher)
    values (p_trimestre_id, p_tipo, n, public._gerar_voucher('L'))
    returning id into novo;
  return json_build_object('id', novo, 'numero', n);
end $$;

create or replace function public.excluir_licao(p_voucher text, p_licao_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._exigir(public._papel(p_voucher, null, p_licao_id), array['admin', 'trimestre', 'tipo']);
  delete from public.licoes where id = p_licao_id;
end $$;

create or replace function public.novo_voucher_licao(p_voucher text, p_licao_id uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v text := public._gerar_voucher('L');
begin
  perform public._exigir(public._papel(p_voucher, null, p_licao_id), array['admin', 'trimestre', 'tipo']);
  update public.licoes set voucher = v where id = p_licao_id;
  return v;
end $$;

-- Revogar um link: o código some e o link deixa de funcionar, sem criar outro.
-- "Novo link" (novo_voucher_*) volta a gerar um.
create or replace function public.revogar_voucher_trimestre(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._exigir(public._papel(null, null, null), array['admin']);
  update public.trimestres set voucher = null where id = p_id;
  if not found then raise exception 'Trimestre não encontrado.'; end if;
end $$;

create or replace function public.revogar_voucher_tipo(p_voucher text, p_trimestre_id uuid, p_tipo text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._exigir(public._papel(p_voucher, p_trimestre_id, null, p_tipo), array['admin', 'trimestre']);
  perform public._validar_tipo(p_tipo);
  update public.trimestre_tipos set voucher = null where trimestre_id = p_trimestre_id and tipo = p_tipo;
  if not found then raise exception 'Trimestre não encontrado.'; end if;
end $$;

create or replace function public.revogar_voucher_licao(p_voucher text, p_licao_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public._exigir(public._papel(p_voucher, null, p_licao_id), array['admin', 'trimestre', 'tipo']);
  update public.licoes set voucher = null where id = p_licao_id;
end $$;

-- -----------------------------------------------------------------------------
-- Funções públicas: preenchimento da lição (qualquer papel com acesso)

create or replace function public.obter_licao(p_voucher text, p_licao_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  papel text := public._papel(p_voucher, null, p_licao_id);
  l public.licoes;
  t public.trimestres;
begin
  perform public._exigir(papel, array['admin', 'trimestre', 'tipo', 'licao']);
  select * into l from public.licoes where id = p_licao_id;
  if not found then raise exception 'Lição não encontrada.'; end if;
  select * into t from public.trimestres where id = l.trimestre_id;
  return json_build_object(
    'id', l.id, 'tipo', l.tipo, 'numero', l.numero, 'titulo', l.titulo, 'conteudo', l.conteudo,
    'voucher', l.voucher, 'versao', l.versao,
    'atualizado_em', l.atualizado_em, 'atualizado_por', l.atualizado_por, 'papel', papel,
    'trimestre', json_build_object('id', t.id, 'numero', t.numero, 'ano', t.ano));
end $$;

-- p_versao: versão que o editor carregou; se outra pessoa salvou antes,
-- devolve o erro CONFLITO. Passe null para sobrescrever mesmo assim.
create or replace function public.salvar_licao(
  p_voucher text, p_licao_id uuid, p_numero int, p_titulo text, p_conteudo jsonb, p_versao int, p_autor text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare
  papel text := public._papel(p_voucher, null, p_licao_id);
  autor text := public._rotulo_autor(papel, p_autor);
  l public.licoes;
  ult public.licao_historico;
begin
  perform public._exigir(papel, array['admin', 'trimestre', 'tipo', 'licao']);
  if p_conteudo is null or jsonb_typeof(p_conteudo) <> 'object'
     or jsonb_typeof(coalesce(p_conteudo -> 'questoes', '[]'::jsonb)) <> 'array' then
    raise exception 'Conteúdo inválido.';
  end if;
  if octet_length(p_conteudo::text) > 200000 then raise exception 'Conteúdo muito grande.'; end if;
  if p_numero is not null and p_numero not between 1 and 999 then raise exception 'Número da lição inválido.'; end if;

  select * into l from public.licoes where id = p_licao_id for update;
  if not found then raise exception 'Lição não encontrada.'; end if;
  if p_versao is not null and p_versao <> l.versao then
    raise exception 'CONFLITO' using detail = coalesce(l.atualizado_por, '');
  end if;

  update public.licoes
     set numero = coalesce(p_numero, l.numero), titulo = left(coalesce(p_titulo, ''), 300), conteudo = p_conteudo,
         versao = l.versao + 1, atualizado_em = now(), atualizado_por = autor
   where id = l.id
   returning * into l;

  -- Histórico: salvamentos seguidos da mesma pessoa (15 min) viram uma entrada só.
  select * into ult from public.licao_historico where licao_id = l.id order by id desc limit 1;
  if found and ult.salvo_por is not distinct from autor and ult.salvo_em > now() - interval '15 minutes' then
    update public.licao_historico
       set versao = l.versao, titulo = l.titulo, conteudo = l.conteudo, salvo_em = now()
     where id = ult.id;
  else
    insert into public.licao_historico (licao_id, versao, titulo, conteudo, salvo_por)
      values (l.id, l.versao, l.titulo, l.conteudo, autor);
  end if;

  return json_build_object('versao', l.versao, 'atualizado_em', l.atualizado_em, 'atualizado_por', l.atualizado_por);
end $$;

create or replace function public.listar_historico(p_voucher text, p_licao_id uuid)
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._exigir(public._papel(p_voucher, null, p_licao_id), array['admin', 'trimestre', 'tipo', 'licao']);
  return coalesce((
    select json_agg(json_build_object('id', h.id, 'versao', h.versao, 'salvo_em', h.salvo_em, 'salvo_por', h.salvo_por)
                    order by h.id desc)
    from (select * from public.licao_historico where licao_id = p_licao_id order by id desc limit 200) h
  ), '[]'::json);
end $$;

create or replace function public.obter_historico(p_voucher text, p_licao_id uuid, p_id bigint)
returns json language plpgsql stable security definer set search_path = '' as $$
declare
  h public.licao_historico;
begin
  perform public._exigir(public._papel(p_voucher, null, p_licao_id), array['admin', 'trimestre', 'tipo', 'licao']);
  select * into h from public.licao_historico where id = p_id and licao_id = p_licao_id;
  if not found then raise exception 'Versão não encontrada.'; end if;
  return json_build_object('id', h.id, 'versao', h.versao, 'titulo', h.titulo, 'conteudo', h.conteudo,
                           'salvo_em', h.salvo_em, 'salvo_por', h.salvo_por);
end $$;

-- -----------------------------------------------------------------------------
-- Permissões de execução

revoke execute on function
  public._norm_voucher(text), public._gerar_voucher(text), public._prefixo_tipo(text), public._is_admin(),
  public._papel(text, uuid, uuid, text), public._exigir(text, text[]), public._rotulo_autor(text, text),
  public._validar_trimestre(int, int), public._validar_tipo(text)
  from public, anon, authenticated;

grant execute on function
  public.ping(), public.sou_admin(), public.entrar_voucher(text),
  public.obter_trimestre(text, uuid), public.novo_voucher_tipo(text, uuid, text),
  public.criar_licao(text, uuid, text), public.excluir_licao(text, uuid),
  public.novo_voucher_licao(text, uuid), public.obter_licao(text, uuid),
  public.revogar_voucher_tipo(text, uuid, text), public.revogar_voucher_licao(text, uuid),
  public.salvar_licao(text, uuid, int, text, jsonb, int, text),
  public.listar_historico(text, uuid), public.obter_historico(text, uuid, bigint)
  to anon, authenticated;

revoke execute on function
  public.listar_trimestres(), public.criar_trimestre(int, int), public.editar_trimestre(uuid, int, int),
  public.excluir_trimestre(uuid), public.novo_voucher_trimestre(uuid), public.revogar_voucher_trimestre(uuid)
  from public, anon;
grant execute on function
  public.listar_trimestres(), public.criar_trimestre(int, int), public.editar_trimestre(uuid, int, int),
  public.excluir_trimestre(uuid), public.novo_voucher_trimestre(uuid), public.revogar_voucher_trimestre(uuid)
  to authenticated;

-- -----------------------------------------------------------------------------
-- Depois de criar o seu usuário em Authentication > Users, torne-o administrador:
--
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'seu-email@exemplo.com';
