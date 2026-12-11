-- Categoria com o mesmo nome no PF e no PJ: antes o nome era único por
-- casa e tipo, sem olhar o ambiente. No PJ, criar "Combustível" quando o PF
-- já tinha uma dava erro de duplicidade (o app procura só no ambiente atual
-- e tenta inserir). Agora a unicidade é por ambiente.
alter table public.categorias drop constraint if exists categorias_casa_nome_tipo_key;
alter table public.categorias add constraint categorias_casa_nome_tipo_key
  unique (casa_id, ambiente, nome, tipo);

drop index if exists public.categorias_casa_slug_tipo_idx;
create unique index categorias_casa_slug_tipo_idx
  on public.categorias (casa_id, ambiente, slug, tipo);

-- A categoria automática da dívida nasce no ambiente da dívida (antes ia
-- sempre para o PF, e a dívida do PJ ficava sem categoria no PJ).
create or replace function public.trg_divida_categoria()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    insert into categorias (nome, tipo, divida_id, casa_id, ambiente)
    values (new.nome, 'saida', new.id, new.casa_id, new.ambiente)
    on conflict (casa_id, ambiente, nome, tipo) do update set divida_id = new.id;
  elsif new.nome <> old.nome then
    update categorias set nome = new.nome where divida_id = new.id;
  end if;
  return new;
end $$;

-- Cofrinho é só do PF; o alvo do on conflict acompanha o novo índice.
create or replace function public.trg_cofrinho_categoria()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    insert into categorias (nome, tipo, cofrinho_id, casa_id, ambiente)
    values (new.nome, 'saida', new.id, new.casa_id, 'pf')
    on conflict (casa_id, ambiente, nome, tipo) do update set cofrinho_id = new.id;
  elsif new.nome <> old.nome then
    update categorias set nome = new.nome where cofrinho_id = new.id;
  end if;
  return new;
end $$;
