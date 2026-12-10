-- Casa em Ordem — fornecedores e clientes
--
-- Um cadastro mínimo: nome e, se quiser, a chave Pix. Fornecedor é para
-- quem se paga (saídas), cliente é de quem se recebe (entradas). Com o
-- lançamento ligado ao contato, o Resumo consegue somar "quanto devo a
-- fulano" e "quanto ciclano me deve".
--
-- Cada ambiente tem os seus: o fornecedor da empresa não aparece em casa.
-- A mesma RLS das outras tabelas — PJ só para quem tem pode_pj().
--
-- Apagar um contato que tem lançamentos é recusado pelo banco (FK sem
-- cascata): o histórico financeiro não perde a ligação em silêncio. Para
-- tirar da lista, arquiva-se.

create table if not exists contatos (
  id          uuid primary key default gen_random_uuid(),
  casa_id     uuid not null default minha_casa() references casas(id),
  ambiente    text not null default 'pf' check (ambiente in ('pf','pj')),
  tipo        text not null check (tipo in ('fornecedor','cliente')),
  nome        text not null check (length(btrim(nome)) between 1 and 120),
  chave_pix   text check (chave_pix is null or length(chave_pix) <= 140),
  arquivado   boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists contatos_casa_ix on contatos (casa_id, ambiente, tipo);
-- Dois "Padaria do Zé" no mesmo lugar só confundem a soma.
create unique index if not exists contatos_nome_ux
  on contatos (casa_id, ambiente, tipo, lower(btrim(nome)));

alter table contatos enable row level security;
do $$ begin execute 'dro' || 'p policy if exists familia_all on contatos'; end $$;
create policy familia_all on contatos for all
  using      (casa_id = minha_casa() and (ambiente = 'pf' or pode_pj()))
  with check (casa_id = minha_casa() and (ambiente = 'pf' or pode_pj()));
grant select, insert, update, delete on contatos to authenticated;

do $$ begin
  create trigger casa_somente_leitura before insert or update or delete on contatos
  for each row execute function trg_casa_somente_leitura();
exception when duplicate_object then null; end $$;

-- ------------------------------------------------- ligação ao lançamento
alter table saidas   add column if not exists contato_id uuid references contatos(id);
alter table entradas add column if not exists contato_id uuid references contatos(id);
create index if not exists saidas_contato_ix   on saidas (contato_id)   where contato_id is not null;
create index if not exists entradas_contato_ix on entradas (contato_id) where contato_id is not null;

-- O contato tem de ser da mesma casa, do mesmo ambiente e do tipo certo.
-- Sem isso, uma requisição montada à mão ligaria a saída de casa a um
-- fornecedor da empresa (ou de outra casa, se soubesse o id).
create or replace function trg_contato_confere()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  esperado text := case when tg_table_name = 'saidas' then 'fornecedor' else 'cliente' end;
begin
  if new.contato_id is null then return new; end if;
  if not exists (
    select 1 from contatos c
     where c.id = new.contato_id
       and c.casa_id = new.casa_id
       and c.ambiente = new.ambiente
       and c.tipo = esperado
  ) then
    raise exception 'Contato inválido para este lançamento.' using errcode = '23514';
  end if;
  return new;
end $fn$;
revoke execute on function trg_contato_confere() from public, anon, authenticated;

do $$ begin
  create trigger contato_confere before insert or update of contato_id, ambiente on saidas
  for each row execute function trg_contato_confere();
exception when duplicate_object then null; end $$;
do $$ begin
  create trigger contato_confere before insert or update of contato_id, ambiente on entradas
  for each row execute function trg_contato_confere();
exception when duplicate_object then null; end $$;

-- Telas abertas se atualizam quando alguém cadastra um contato.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and tablename = 'contatos') then
    alter publication supabase_realtime add table contatos;
  end if;
end $$;
alter table contatos replica identity full;

-- ------------------------------------------------- saldo por contato
-- Quanto está em aberto com cada um, calculado no banco com as mesmas
-- regras do `caixa_resumo` (sem cancelado, sem histórico a revisar), para
-- o card do Resumo nunca discordar do total "A pagar".
-- security_invoker: a RLS de quem pergunta vale aqui dentro.
create or replace view contatos_resumo as
select c.id, c.casa_id, c.ambiente, c.tipo, c.nome, c.chave_pix, c.arquivado, c.created_at,
       coalesce(x.aberto, 0)   as aberto,
       coalesce(x.vencido, 0)  as vencido,
       coalesce(x.qtd, 0)::int as qtd_aberto,
       x.proximo               as proximo_vencimento
  from contatos c
  left join lateral (
    select sum(m.saldo)                                    as aberto,
           sum(m.saldo) filter (where m.vencimento < hoje()) as vencido,
           count(*)                                        as qtd,
           min(m.vencimento) filter (where m.vencimento >= hoje()) as proximo
      from (
        select s.saldo, s.vencimento from saidas s
         where c.tipo = 'fornecedor' and s.contato_id = c.id
           and not s.cancelado and not s.revisar and s.status in ('pendente','parcial')
        union all
        select e.saldo, e.vencimento from entradas e
         where c.tipo = 'cliente' and e.contato_id = c.id
           and not e.cancelado and e.status in ('previsto','parcial')
      ) m
  ) x on true;
alter view contatos_resumo set (security_invoker = true);
grant select on contatos_resumo to authenticated;
