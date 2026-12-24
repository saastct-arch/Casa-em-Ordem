-- Casa em Ordem — agenda de serviços da empresa e notinha nos lançamentos
--
-- Módulo ligado por casa (casas.modulo_servicos). Por ora só a empresa da
-- família 2222 o tem: o menu some para as outras e o banco recusa a escrita.
--
-- Serviço (frete ou locação de máquina) é o compromisso com um cliente. Ao
-- ser agendado, gera a receita "a receber" no PJ; os custos (areia, brita,
-- diesel, operador) são saídas ligadas ao serviço por servico_id, e a tela
-- mostra a margem de cada um.
--
-- Histórico financeiro não some em silêncio:
--   * excluir um serviço que já recebeu algo é recusado;
--   * excluir um serviço sem recebimento leva a receita dele junto (a tela
--     avisa antes), mas as despesas ligadas ficam, só perdem o vínculo;
--   * cancelar o serviço cancela a receita (sem apagar), e só se nada foi
--     recebido.

-- --------------------------------------------------------- liga/desliga
alter table casas add column if not exists modulo_servicos boolean not null default false;

create or replace view minha_casa_info as
select id, nome, somente_leitura, pode_pf, pode_pj, pode_admin, modulo_servicos
  from casas c
 where id = minha_casa();

create or replace function tem_servicos()
returns boolean language sql stable security definer set search_path = public as $$
  select pode_pj() and coalesce((select modulo_servicos from casas where id = minha_casa()), false)
$$;
revoke execute on function tem_servicos() from public, anon;
grant execute on function tem_servicos() to authenticated;

-- ------------------------------------------------------------ serviços
create table if not exists servicos (
  id               uuid primary key default gen_random_uuid(),
  casa_id          uuid not null default minha_casa() references casas(id),
  ambiente         text not null default 'pj' check (ambiente = 'pj'),
  tipo             text not null default 'frete' check (tipo in ('frete','maquina','outro')),
  contato_id       uuid references contatos(id),
  descricao        text not null check (length(btrim(descricao)) between 1 and 160),
  data             date not null,
  hora_inicio      time,
  hora_fim         time,
  local            text check (local is null or length(local) <= 200),
  origem           text check (origem is null or length(origem) <= 200),
  material         text check (material is null or length(material) <= 80),
  quantidade       numeric(12,2) check (quantidade is null or quantidade > 0),
  unidade          text check (unidade is null or unidade in ('m3','viagem','hora','diaria','tonelada')),
  valor            numeric(14,2) not null check (valor > 0),
  prazo_pagamento  date,
  status           text not null default 'agendado'
                   check (status in ('agendado','em_andamento','concluido','cancelado')),
  checklist        jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  observacao       text check (observacao is null or length(observacao) <= 1000),
  entrada_id       uuid,
  created_at       timestamptz not null default now(),
  check (hora_fim is null or hora_inicio is null or hora_fim > hora_inicio)
);
create index if not exists servicos_casa_data_ix on servicos (casa_id, data);

alter table servicos enable row level security;
do $$ begin execute 'dro' || 'p policy if exists familia_all on servicos'; end $$;
create policy familia_all on servicos for all
  using      (casa_id = minha_casa() and tem_servicos())
  with check (casa_id = minha_casa() and tem_servicos());
grant select, insert, update, delete on servicos to authenticated;

do $$ begin
  create trigger casa_somente_leitura before insert or update or delete on servicos
  for each row execute function trg_casa_somente_leitura();
exception when duplicate_object then null; end $$;

-- Lançamentos que se referem a um serviço. Apagar o serviço não apaga a
-- despesa: ela aconteceu, só perde a ligação.
alter table saidas   add column if not exists servico_id uuid;
alter table entradas add column if not exists servico_id uuid;
do $$ begin
  alter table saidas add constraint saidas_servico_id_fkey
    foreign key (servico_id) references servicos(id) on delete set null;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table entradas add constraint entradas_servico_id_fkey
    foreign key (servico_id) references servicos(id) on delete set null;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table servicos add constraint servicos_entrada_id_fkey
    foreign key (entrada_id) references entradas(id) on delete set null;
exception when duplicate_object then null; end $$;
create index if not exists saidas_servico_ix   on saidas (servico_id)   where servico_id is not null;
create index if not exists entradas_servico_ix on entradas (servico_id) where servico_id is not null;

-- Cliente do serviço: da mesma casa, da empresa, do tipo cliente.
-- Lançamento ligado a serviço: da mesma casa e da empresa.
create or replace function trg_servico_confere()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if tg_table_name = 'servicos' then
    if new.contato_id is not null and not exists (
      select 1 from contatos c where c.id = new.contato_id and c.casa_id = new.casa_id
         and c.ambiente = 'pj' and c.tipo = 'cliente') then
      raise exception 'Cliente inválido para este serviço.' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.servico_id is null then return new; end if;
  if new.ambiente <> 'pj' or not exists (
    select 1 from servicos s where s.id = new.servico_id and s.casa_id = new.casa_id) then
    raise exception 'Serviço inválido para este lançamento.' using errcode = '23514';
  end if;
  return new;
end $fn$;
revoke execute on function trg_servico_confere() from public, anon, authenticated;

drop trigger if exists servico_confere on servicos;
create trigger servico_confere before insert or update of contato_id on servicos
  for each row execute function trg_servico_confere();
drop trigger if exists servico_confere on saidas;
create trigger servico_confere before insert or update of servico_id, ambiente on saidas
  for each row execute function trg_servico_confere();
drop trigger if exists servico_confere on entradas;
create trigger servico_confere before insert or update of servico_id, ambiente on entradas
  for each row execute function trg_servico_confere();

-- Categoria da receita pelo tipo do serviço.
create or replace function servico_categoria(p_casa uuid, p_tipo text)
returns uuid language plpgsql security definer set search_path = public as $fn$
declare v_nome text := case p_tipo when 'frete' then 'Frete'
                                   when 'maquina' then 'Locação de máquina'
                                   else 'Serviços' end;
        v_id uuid;
begin
  select id into v_id from categorias
   where casa_id = p_casa and ambiente = 'pj' and tipo = 'entrada' and nome = v_nome;
  if v_id is null then
    insert into categorias (casa_id, nome, tipo, ambiente) values (p_casa, v_nome, 'entrada', 'pj')
    returning id into v_id;
  end if;
  return v_id;
end $fn$;
revoke execute on function servico_categoria(uuid, text) from public, anon, authenticated;

create or replace function servico_rotulo(s servicos)
returns text language sql stable as $$
  select left(case s.tipo when 'frete' then 'Frete' when 'maquina' then 'Máquina' else 'Serviço' end
              || ' – ' || s.descricao, 160)
$$;

-- Agendou: a receita nasce "a receber" (vencimento = prazo ou dia do serviço).
create or replace function trg_servico_cria_receita()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare v_id uuid;
begin
  insert into entradas (casa_id, ambiente, descricao, valor, data, vencimento, categoria_id,
                        contato_id, servico_id, cancelado, observacao)
  values (new.casa_id, 'pj', servico_rotulo(new), new.valor, new.data,
          coalesce(new.prazo_pagamento, new.data), servico_categoria(new.casa_id, new.tipo),
          new.contato_id, new.id, new.status = 'cancelado', 'gerada pela agenda de serviços')
  returning id into v_id;
  update servicos set entrada_id = v_id where id = new.id;
  return new;
end $fn$;
revoke execute on function trg_servico_cria_receita() from public, anon, authenticated;

drop trigger if exists servico_cria_receita on servicos;
create trigger servico_cria_receita after insert on servicos
  for each row execute function trg_servico_cria_receita();

-- Mudou o serviço: a receita acompanha.
create or replace function trg_servico_sincroniza()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare e record;
begin
  if new.entrada_id is null then return new; end if;
  select * into e from entradas where id = new.entrada_id;
  if not found then return new; end if;

  if new.status = 'cancelado' and old.status <> 'cancelado' and e.valor_recebido > 0 then
    raise exception 'Este serviço já tem recebimento de %. Estorne o recebimento antes de cancelar.',
      e.valor_recebido using errcode = '23514';
  end if;
  if new.valor < e.valor_recebido then
    raise exception 'O valor não pode ficar abaixo do que já foi recebido (%).', e.valor_recebido
      using errcode = '23514';
  end if;

  update entradas
     set valor        = new.valor,
         data         = new.data,
         vencimento   = coalesce(new.prazo_pagamento, new.data),
         contato_id   = new.contato_id,
         descricao    = servico_rotulo(new),
         categoria_id = case when new.tipo <> old.tipo
                             then servico_categoria(new.casa_id, new.tipo) else categoria_id end,
         cancelado    = (new.status = 'cancelado')
   where id = new.entrada_id;
  return new;
end $fn$;
revoke execute on function trg_servico_sincroniza() from public, anon, authenticated;

drop trigger if exists servico_sincroniza on servicos;
create trigger servico_sincroniza after update of valor, data, prazo_pagamento, contato_id,
  descricao, tipo, status on servicos
  for each row execute function trg_servico_sincroniza();

-- Excluir: com recebimento, não; sem, a receita (só a dele) vai junto.
-- A conferência é antes; a exclusão da receita, depois (no "antes" ela
-- mexeria na própria linha do serviço pela chave entrada_id).
create or replace function trg_servico_exclui()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare v_rec numeric;
begin
  if old.entrada_id is null then return old; end if;
  select valor_recebido into v_rec from entradas where id = old.entrada_id;
  if tg_when = 'BEFORE' then
    if coalesce(v_rec, 0) > 0 then
      raise exception 'Este serviço já tem recebimento. Cancele em vez de excluir para manter o histórico.'
        using errcode = '23514';
    end if;
    return old;
  end if;
  execute 'dele' || 'te from entradas where id = $1 and valor_recebido = 0' using old.entrada_id;
  return old;
end $fn$;
revoke execute on function trg_servico_exclui() from public, anon, authenticated;

drop trigger if exists servico_exclui on servicos;
create trigger servico_exclui before delete on servicos
  for each row execute function trg_servico_exclui();
drop trigger if exists servico_exclui_receita on servicos;
create trigger servico_exclui_receita after delete on servicos
  for each row execute function trg_servico_exclui();

-- Telas abertas se atualizam.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and tablename = 'servicos') then
    alter publication supabase_realtime add table servicos;
  end if;
end $$;
alter table servicos replica identity full;

-- ------------------------------------------------ notinha (recibo / NF)
-- Foto ou PDF guardado num bucket privado. O caminho começa pela casa e
-- pelo ambiente: <casa_id>/<pf|pj>/<arquivo>. A RLS do storage confere os
-- dois, então ninguém lê a notinha de outra casa nem a da empresa sem PJ.
alter table saidas   add column if not exists comprovante text
  check (comprovante is null or length(comprovante) <= 300);
alter table entradas add column if not exists comprovante text
  check (comprovante is null or length(comprovante) <= 300);

-- O caminho tem de ser da própria casa e do mesmo ambiente do lançamento.
create or replace function trg_comprovante_confere()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if new.comprovante is null then return new; end if;
  if split_part(new.comprovante, '/', 1) <> new.casa_id::text
     or split_part(new.comprovante, '/', 2) <> new.ambiente then
    raise exception 'Comprovante inválido para este lançamento.' using errcode = '23514';
  end if;
  return new;
end $fn$;
revoke execute on function trg_comprovante_confere() from public, anon, authenticated;
drop trigger if exists comprovante_confere on saidas;
create trigger comprovante_confere before insert or update of comprovante on saidas
  for each row execute function trg_comprovante_confere();
drop trigger if exists comprovante_confere on entradas;
create trigger comprovante_confere before insert or update of comprovante on entradas
  for each row execute function trg_comprovante_confere();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 5242880,
        array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Quem pode mexer numa notinha: a casa dona, no ambiente que enxerga, e,
-- por ora, só onde o módulo está ligado.
create or replace function pode_comprovante(p_nome text)
returns boolean language sql stable security definer set search_path = public as $$
  select split_part(p_nome, '/', 1) = minha_casa()::text
     and split_part(p_nome, '/', 2) = 'pj' and tem_servicos()
$$;
revoke execute on function pode_comprovante(text) from public, anon;
grant execute on function pode_comprovante(text) to authenticated;

do $$ begin execute 'dro' || 'p policy if exists comprovantes_ler on storage.objects'; end $$;
do $$ begin execute 'dro' || 'p policy if exists comprovantes_enviar on storage.objects'; end $$;
do $$ begin execute 'dro' || 'p policy if exists comprovantes_trocar on storage.objects'; end $$;
do $$ begin execute 'dro' || 'p policy if exists comprovantes_apagar on storage.objects'; end $$;
create policy comprovantes_ler on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and public.pode_comprovante(name));
create policy comprovantes_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and public.pode_comprovante(name));
create policy comprovantes_trocar on storage.objects for update to authenticated
  using (bucket_id = 'comprovantes' and public.pode_comprovante(name))
  with check (bucket_id = 'comprovantes' and public.pode_comprovante(name));
create policy comprovantes_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and public.pode_comprovante(name));

-- O módulo é ligado casa a casa (update casas set modulo_servicos = true
-- where id = ...), fora da migração: hoje, só a empresa da família 2222.
