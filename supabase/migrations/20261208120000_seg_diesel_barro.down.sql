-- Reverte V210: volta as duas funções ao texto da V176 (20261126000000_seg_estoque_integrado_setores.sql).
-- Os registros barro/jbt='dsl' já gravados não são apagados; só deixam de ser lidos e gravados por quem tem apenas compras.

create or replace function seg.leitura_item(p_raiz text, p_item jsonb)
 returns text[]
 language sql
 immutable
 set search_path to ''
as $function$
  select case
    when p_item is null or jsonb_typeof(p_item) <> 'object' then '{}'::text[]
    when p_raiz = 'fin' then case p_item->>'tipo'
      -- Combustível › Terceiros que abastecem
      when 'terceiro' then array['compras']
      -- responsáveis da aba do setor; o responsável do Financeiro vai no compromisso que o
      -- Almoxarifado, os Paletes e o Barro lançam
      when 'responsavel' then case
        when p_item->>'aba' = 'Financeiro' then array['almox', 'paletes', 'barro']
        when seg.modulo_da_aba(p_item->>'aba') is not null then array[seg.modulo_da_aba(p_item->>'aba')]
        else '{}'::text[] end
      -- conta em que se paga ou recebe na hora (Caixa, bancos): só o nome (o saldo inicial sai na entrega)
      when 'conta' then array['compras', 'vendas', 'almox', 'paletes', 'barro']
      -- categorias do Financeiro, usadas no compromisso que o setor lança
      when 'config' then array['compras', 'almox', 'paletes', 'barro']
      -- compromisso lançado pelo setor; despesa com combustível aparece no Setor de Combustível
      when 'titulo' then case
        when seg.modulo_da_origem(p_item->>'setorOrigem') is not null then array[seg.modulo_da_origem(p_item->>'setorOrigem')]
        when coalesce(p_item->>'categoria', '') ~* 'combust' then array['compras']
        else '{}'::text[] end
      -- V168: fila e agenda do pagamento que a Produção conferiu (Pagamentos da Produção)
      when 'meta' then case
        when coalesce(p_item->>'ref', '') like 'pp:%' then array['producao']
        else '{}'::text[] end
      else '{}'::text[] end
    -- configuração do barro (valor e parâmetros), usada no lançamento da maromba
    when p_raiz = 'barro' then case when p_item->>'jbt' = 'config' then array['producao'] else '{}'::text[] end
    -- V176: estoque integrado: o Almoxarifado vê as entradas, compras e usos do Setor de Combustível (saldo e custo médio)
    when p_raiz in ('estoqueMov', 'compras', 'consumos') then
      case when p_item->>'setor' = 'combustivel' then array['almox'] else '{}'::text[] end
    else '{}'::text[]
  end
$function$;

create or replace function seg.escrita_item(p_raiz text, p_item jsonb)
 returns text
 language sql
 immutable
 set search_path to ''
as $function$
  select case
    when p_item is null or jsonb_typeof(p_item) <> 'object' then null
    when p_raiz = 'fin' then case p_item->>'tipo'
      when 'terceiro' then 'compras'
      when 'responsavel' then case
        when p_item->>'aba' in ('Óleo e combustível', 'Lenha', 'Almoxarifado / Cozinha', 'Barro', 'Paletes')
          then seg.modulo_da_aba(p_item->>'aba') end
      when 'titulo' then seg.modulo_da_origem(p_item->>'setorOrigem')
    end
    when p_raiz = 'alm' and p_item->>'jbt' = 'item' and p_item->>'origemCadastro' = 'Setor da Lenha'
      and coalesce(p_item->>'categoria', '') <> 'Cozinha' then 'compras'
    when p_raiz = 'alm' and p_item->>'jbt' = 'saida' and jsonb_typeof(p_item->'pagLenha') = 'object'
      and coalesce(p_item->'pagLenha'->>'fornecedorId', '') <> '' then 'compras'
    when p_raiz = 'alm' and p_item->>'jbt' = 'entrada' and coalesce(p_item->>'paraFornLenha', '') <> '' then 'compras'
    -- V176: código mestre (item CMB) do Setor de Combustível e entrada que o Almoxarifado mandou para lá
    when p_raiz = 'alm' and p_item->>'jbt' = 'item' and p_item->>'categoria' = 'Combustíveis e lubrificantes' then 'compras'
    when p_raiz = 'alm' and p_item->>'jbt' = 'ajuste' and p_item->>'destino' = 'combustivel' then 'compras'
    -- V176: entrada de produtos do Combustível lançada pelo Almoxarifado (estoque integrado)
    when p_raiz = 'estoqueMov' and p_item->>'integrado' = 'true' and p_item->>'setor' = 'combustivel'
      and p_item->>'tipo' = 'Entrada' then 'almox'
    -- V176: produto do Combustível criado a partir do item mestre do Almoxarifado
    when p_raiz = 'produtos' and p_item->>'setor' = 'combustivel' and coalesce(p_item->>'almItemId', '') <> '' then 'almox'
    -- V156: pagamento por grade registrado pelo Setor Financeiro
    when p_raiz = 'prodGrade' and p_item->>'tipo' = 'pag' then 'financeiro'
    -- V160: lançamento de almoço corrigido pelo Setor Pessoal
    when p_raiz = 'almoco' then 'folha'
  end
$function$;
