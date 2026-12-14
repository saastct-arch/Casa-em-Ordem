-- Categoria de entrada PF que, ao ser usada, já lança a retirada no PJ.
-- Ex.: "Pro labore" no pessoal vira automaticamente uma retirada (pró-labore)
-- saindo da empresa, pelo mesmo caminho dos vínculos da 0025.

alter table categorias
  add column if not exists retirada_natureza text
  check (retirada_natureza is null
         or retirada_natureza in ('pro_labore','lucros','reembolso','outra'));

-- Só faz sentido em categoria de entrada do pessoal.
alter table categorias drop constraint if exists categorias_retirada_so_pf_entrada;
alter table categorias add constraint categorias_retirada_so_pf_entrada
  check (retirada_natureza is null or (ambiente = 'pf' and tipo = 'entrada'));

-- BEFORE (nome começa com "c" para rodar antes de vinculo_antes, que é alfabético).
create or replace function trg_categoria_retirada()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_nat text; v_id uuid;
begin
  if new.ambiente <> 'pf' or coalesce(new.tipo, 'normal') <> 'normal'
     or new.vinculo_id is not null or new.vinculo_tipo is not null
     or new.categoria_id is null then
    return new;
  end if;
  -- Editar outra coisa numa entrada antiga não cria retirada retroativa.
  if tg_op = 'UPDATE' and new.categoria_id is not distinct from old.categoria_id then
    return new;
  end if;
  select retirada_natureza into v_nat from categorias
   where id = new.categoria_id and casa_id = new.casa_id;
  if v_nat is null then return new; end if;
  -- Quem não enxerga a empresa não cria nada nela: fica só a entrada PF.
  if auth.uid() is not null and not pode_pj() then return new; end if;

  new.vinculo_tipo := 'retirada';
  new.natureza := v_nat;
  if tg_op = 'UPDATE' then
    -- No insert quem cria o vínculo é vinculo_antes; no update, criamos aqui
    -- e vinculo_depois_update monta a saída no PJ.
    insert into vinculos_pf_pj (casa_id, tipo, natureza, valor, data, descricao)
    values (new.casa_id, 'retirada', v_nat, new.valor, new.data, new.descricao)
    returning id into v_id;
    new.vinculo_id := v_id;
  end if;
  return new;
end $$;

drop trigger if exists categoria_retirada on entradas;
create trigger categoria_retirada
  before insert or update of categoria_id on entradas
  for each row execute function trg_categoria_retirada();

-- Entrada já existente que passou a ter vínculo (troca de categoria): cria a
-- contraparte do mesmo jeito que no insert. Sem "of vinculo_id": essa forma
-- só dispara quando a coluna está no SET, e aqui quem a preenche é o trigger.
drop trigger if exists vinculo_depois_update on entradas;
create trigger vinculo_depois_update
  after update on entradas
  for each row when (old.vinculo_id is null and new.vinculo_id is not null)
  execute function trg_vinculo_depois();
