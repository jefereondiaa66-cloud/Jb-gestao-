# Controle de jornada (V280, 22/12/2026)

Tela `#/jornada` (Setor Pessoal › Ponto). Regra central: 8h24 por dia (504 min), 42 h por semana (2.520 min), segunda a sexta.
Horário padrão: 07:00–11:00 e 13:00–17:24.

## Antes
Nenhuma jornada cadastrada, então atraso e falta não eram calculados. A folha descontava "Falta não justificada" do Diário sozinha
e "Atrasos" por uma caixinha, sem aprovação. Não havia semana, abono em minutos, compensação, DSR nem fechamento da jornada.

## Regras de cálculo
- Déficit bruto = 504 − trabalhado (manhã + tarde; o almoço não conta). Um dia nunca compensa outro sozinho.
- Sem tolerância no controle (V352, pedido do dono em 28/12/2026): atraso e saída antecipada aparecem desde o primeiro minuto. Faltou = bruto − abonos − compensações.
- Desconto no salário (CLT, art. 58, § 1º): nenhuma marcação passa de 5 min e a soma não passa de 10 min → nada a descontar. Passou → déficit inteiro.
- Descontável = o que faltou, menos os dias dentro do limite da CLT.
- Marcação faltando → pendência, sem desconto. Almoço < 60 min → aviso (CLT, art. 71).
- Hora = salário ÷ 210 (Decreto 13.173/2026; 200 a partir de 16/12/2027). Falta = salário ÷ 30. DSR = salário ÷ 30, no máximo um por semana, só com falta sem justificativa.
- Só mensalista tem desconto em valor. Tempo além da jornada fica guardado e vai para conferência.
- Desconto aprovado que perde o motivo (atestado depois, marcação corrigida) deixa de valer sozinho.
- A folha e o holerite dos meses controlados usam só o que foi aprovado; com o mês fechado, usam os itens travados no fechamento.

## Dados
`jorCfg`, `jorAjustes` (módulo dp), `jorDescontos`, `jorFech` (módulo folha). O código do desconto é fixo (`<pessoa>-<dia>` e `dsr-<pessoa>-<segunda>`): não duplica.

## Voltar atrás
1. Só desligar: apagar o documento `jorCfg/cfg` (com autorização do dono). Sem ele, folha, espelho e ponto voltam à regra anterior.
2. Programa: publicar o commit anterior, `e8701ad3310cdb1efa0930e725eaa2932b0def02`.
3. Banco: `20261222100000_seg_jornada.down.sql`. Cópia de antes: `seg.copias` nº 154. Conferir com `scripts/testar-confere-recuperacao-banco.sql`; restaurar só o documento necessário, nunca o banco inteiro por cima do atual.

Teste: `node scripts/testar-jornada.mjs`.
