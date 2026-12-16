#!/usr/bin/env node
// Teste de ponta a ponta do saldo, da reposição e das movimentações do almoxarifado (melhorias "alm05") no navegador, com o banco
// central simulado (scripts/lib/servidor-falso.mjs) e SÓ dados de exemplo (nada de dado real, nada de estoque verdadeiro movido):
//   - PROPRIEDADE (o mais importante): para todos os produtos, o "saldo depois" do último movimento do extrato (kardexAlm) é igual ao
//     saldo de calcAlm e à conta feita aqui de forma independente, com TODOS os tipos de movimento: entrada (com frete, sem preço,
//     direto para o Combustível), saída (com parte do Combustível), devolução, ajuste de entrada e de saída, acerto de contagem, EPI,
//     ferramenta perdida e danificada, pagamento de lenha, transferência enviada e recebida; mais uma série aleatória (sempre a mesma)
//     de ~30 produtos com quantidades quebradas (0,125, 0,333...) para conferir que a precisão não se perde
//   - reposição: histórico curto (nada de consumo inventado, vale só o mínimo cadastrado) × histórico suficiente (consumo, ponto,
//     sugestão); nada é comprado nem preenchido sozinho; funções reaproveitáveis (reposicaoAlm, reposI, histAlm, semMinimoUsadosAlm)
//   - tela Saldo em tabela: indicadores clicáveis, filtros novos, avisos, colunas honestas, exportação
//   - PENDÊNCIAS: lembretes de reposição e de itens sem mínimo (sem caixa na tela)
//   - Movimentações: saldo antes e depois, filtro de categoria, "Deixaram o saldo negativo", extrato do período (início + entrou − saiu =
//     fim), "Mostrando X de Y" com um único "Mostrar mais", exportação com TODAS as linhas, ir para o lançamento e voltar, ficha do item
//   - nada é gravado só por abrir as telas; celular; sem erros de JavaScript
// Uso: node scripts/construir.mjs && node scripts/testar-almox-saldo-mov-v263.mjs [pasta-das-capturas]
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || join(RAIZ, 'saida');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');

/* ---------- datas e utilidades ---------- */
const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dia = (n) => { const [y, m, d] = hoje.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const ag = (d, h = '10:00:00') => d + 'T' + h + '.000Z';
const mes = hoje.slice(0, 7);
const hashTxt = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const r3 = (x) => Math.round(x * 1000) / 1000;
const prng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const FORMA_LENHA = 'Produto do almoxarifado (EPI, ferramenta, material)';

/* ---------- monta um cenário (só dados de exemplo) e a conta independente do saldo ---------- */
function novoCenario() {
  const alm = {}, mov = {}, cl = {};
  const put = (r) => { if (alm[r.id] || mov[r.id] || cl[r.id]) throw new Error('id repetido no cenário: ' + r.id); alm[r.id] = r; return r; };
  const C = { alm, mov, cl, put, n: 0 };
  C.item = (id, codigo, nome, categoria, unidade, extra = {}) => put({ id, jbt: 'item', codigo, nome, categoria, unidade, ativo: true, data: dia(-90), criadoEm: ag(dia(-90)), ...extra });
  C.entrada = (id, d, itens, frete = 0, h = '10:00:00') => { const sub = itens.reduce((a, l) => a + l.qtd * (+l.preco || 0), 0); return put({ id, jbt: 'entrada', data: d, fornecedorId: 'fa1', nota: '', itens, frete, total: Math.round((sub + frete) * 100) / 100, forma: 'prazo', parcelas: [], finTitulos: [], criadoEm: ag(d, h) }); };
  C.saida = (id, d, itens, h = '10:00:00') => put({ id, jbt: 'saida', numero: ++C.n, data: d, setor: 'Manutenção', solicitante: 'Pessoa Exemplo', finalidade: 'exemplo', itens, criadoEm: ag(d, h) });
  C.devolucao = (id, saidaId, d, itens, h = '11:00:00') => put({ id, jbt: 'devolucao', saidaId, data: d, itens, obs: 'sobrou', criadoEm: ag(d, h) });
  C.ajuste = (id, itemId, tipo, qtd, d, extra = {}, h = '10:00:00') => put({ id, jbt: 'ajuste', itemId, tipo, qtd, data: d, motivo: 'Exemplo', criadoEm: ag(d, h), ...extra });
  C.epi = (id, itemId, qtd, d, h = '10:00:00') => put({ id, jbt: 'epi', funcId: 'func1', itemId, qtd, data: d, motivo: 'Entrega', criadoEm: ag(d, h) });
  C.emprestimo = (id, itemId, qtd, d, extra = {}) => put({ id, jbt: 'emprestimo', funcId: 'func1', itemId, qtd, data: d, previsao: dia(+7), criadoEm: ag(d), ...extra });
  C.transf = (id, itemId, qtd, d, h = '10:00:00') => put({ id, jbt: 'transf', origem: 'almox', destino: 'combustivel', data: d, hora: '10:00', itemId, qtd, produtoId: 'p_oleo', qtdSetor: qtd * 20, motivo: 'Exemplo', criadoEm: ag(d, h) });
  C.recebida = (id, itemId, qtdAlm, d, h = '10:00:00') => { mov[id] = { id, setor: 'combustivel', tipo: 'Transferência entre setores', produtoId: 'p_oleo', quantidade: qtdAlm * 20, delta: -qtdAlm * 20, unidade: 'L', almItemId: itemId, qtdAlm, destino: 'Almoxarifado', motivo: 'Exemplo', data: d, hora: '10:00', criadoEm: ag(d, h) }; return mov[id]; };
  C.lenha = (id, itemId, quantidade, d, h = '10:00:00') => { cl[id] = { id, tipo: 'prod', forma: FORMA_LENHA, origemItem: 'Saiu do estoque do almoxarifado', itemId, quantidade, data: d, valor: 10 * quantidade, fornecedorId: 'fl1', fornecedorNome: 'Fornecedor Exemplo', criadoEm: ag(d, h) }; return cl[id]; };
  /* a conta independente (não usa nenhuma função do programa): a fórmula do manual */
  C.saldo = (itemId) => {
    let s = 0;
    Object.values(alm).forEach((r) => {
      if (r.jbt === 'entrada') (r.itens || []).forEach((l) => { if (l.itemId === itemId && l.destino !== 'combustivel') s += +l.qtd || 0; });
      else if (r.jbt === 'saida') (r.itens || []).forEach((l) => { if (l.itemId === itemId) s -= (+l.qtd || 0) - (+l.qtdSetor || 0); });
      else if (r.jbt === 'devolucao') (r.itens || []).forEach((l) => { if (l.itemId === itemId) s += +l.qtd || 0; });
      else if (r.jbt === 'ajuste' && r.itemId === itemId) { const fora = r.tipo !== 'saida' && r.destino === 'combustivel' && r.produtoSetorId; if (!fora) s += r.tipo === 'saida' ? -r.qtd : r.qtd; }
      else if (r.jbt === 'epi' && r.itemId === itemId) s -= +r.qtd || 0;
      else if (r.jbt === 'emprestimo' && r.itemId === itemId && r.devData && (r.devEstado === 'Perdida' || r.devEstado === 'Danificada')) s -= +r.qtd || 0;
      else if (r.jbt === 'transf' && r.itemId === itemId) s -= +r.qtd || 0;
    });
    Object.values(mov).forEach((m) => { if (m.almItemId === itemId) s += +m.qtdAlm || 0; });
    Object.values(cl).forEach((x) => { if (x.itemId === itemId) s -= +x.quantidade || 0; });
    return r3(s);
  };
  /* o histórico de retiradas (requisição ou EPI com quantidade), calculado à parte */
  C.historia = () => {
    const ds = new Set();
    Object.values(alm).forEach((r) => {
      if (r.jbt === 'saida' && (r.itens || []).some((l) => l.itemId && +l.qtd > 0)) ds.add(r.data);
      if (r.jbt === 'epi' && r.itemId && +r.qtd > 0) ds.add(r.data);
    });
    const v = [...ds].filter((d) => d <= hoje).sort(); if (!v.length) return { inicio: '', dias: 0, diasComSaida: 0 };
    const dias = Math.round((Date.parse(hoje) - Date.parse(v[0])) / 86400000) + 1; return { inicio: v[0], dias, diasComSaida: v.length };
  };
  C.docs = () => {
    const docs = [
      ['funcionarios', 'f1', { id: 'f1', nome: 'Funcionário Exemplo 1', situacao: 'Ativo', departamento: 'Produção' }],
      ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }],
      ['produtos', 'p_oleo', { id: 'p_oleo', setor: 'combustivel', nome: 'Óleo 10W40 Exemplo', unidade: 'L', controlaEstoque: 'Sim', situacao: 'Ativo', tipoItem: 'Óleo lubrificante' }],
    ];
    const gr = {};
    Object.values(alm).forEach((r) => { const k = mes + '-s' + (hashTxt(r.id) % 6); (gr[k] = gr[k] || { chave: k, items: {} }).items[r.id] = r; });
    Object.entries(gr).forEach(([k, d]) => docs.push(['alm', k, d]));
    docs.push(['estoqueMov', mes + '-s0', { chave: mes + '-s0', items: mov }]);
    Object.values(cl).forEach((x) => docs.push(['clCtrl', x.id, x]));
    return docs;
  };
  const f = C.put({ id: 'fa1', jbt: 'fornecedor', nome: 'Fornecedor Exemplo', ativo: true, data: dia(-90), criadoEm: ag(dia(-90)) });
  C.put({ id: 'func1', jbt: 'func', nome: 'Funcionário Exemplo', ativo: true, setor: 'Produção', criadoEm: ag(dia(-90)) });
  return C;
}

/* ---------- cenário A: histórico CURTO (poucos dias de retirada) ---------- */
function cenarioA() {
  const C = novoCenario();
  C.item('a_par', 'ALA-001', 'Parafuso exemplo', 'Peças e manutenção', 'unidade', { minimo: 10, maximo: 50, prazoRep: 7 });
  C.item('a_por', 'ALA-002', 'Porca exemplo', 'Peças e manutenção', 'unidade', { minimo: 5 });
  C.item('a_reb', 'ALA-003', 'Rebite exemplo', 'Peças e manutenção', 'unidade', { minimo: 5 });
  C.item('a_sem', 'ALA-004', 'Arruela exemplo', 'Peças e manutenção', 'unidade');
  C.item('a_cola', 'ALA-005', 'Cola exemplo', 'Peças e manutenção', 'unidade');
  C.item('a_ina', 'ALA-006', 'Item inativo exemplo', 'Peças e manutenção', 'unidade', { minimo: 10, ativo: false });
  C.item('a_dup', 'ALA-007', 'Arruela exemplo repetida', 'Peças e manutenção', 'unidade', { duplicadoDe: 'a_sem' });
  C.entrada('ea1', dia(-5), [{ itemId: 'a_par', qtd: 4, preco: 2 }, { itemId: 'a_por', qtd: 20, preco: 1 }, { itemId: 'a_reb', qtd: 3, preco: 1 }, { itemId: 'a_sem', qtd: 30, preco: 1 }, { itemId: 'a_cola', qtd: 6, preco: 5 }, { itemId: 'a_dup', qtd: 8, preco: 1 }]);
  C.saida('sa1', dia(-3), [{ itemId: 'a_por', qtd: 5 }]);
  C.saida('sa2', dia(-2), [{ itemId: 'a_por', qtd: 4 }]);
  C.saida('sa3', dia(-4), [{ itemId: 'a_sem', qtd: 2 }]);
  C.saida('sa4', dia(-3), [{ itemId: 'a_sem', qtd: 2 }], '14:00:00');
  C.saida('sa5', dia(-1), [{ itemId: 'a_sem', qtd: 2 }, { itemId: 'a_dup', qtd: 3 }, { itemId: 'a_ina', qtd: 0 }]);
  return C;
}

/* ---------- cenário B: TODOS os tipos de movimento + reposição com histórico suficiente + série aleatória ---------- */
function cenarioB() {
  const C = novoCenario();
  /* B1. um produto com todos os tipos de movimento de saldo (o "tipos") */
  C.item('t_oleo', 'TIP-001', 'Óleo exemplo', 'Peças e manutenção', 'L', { custoRef: 10 });
  C.entrada('e1', dia(-70), [{ itemId: 't_oleo', qtd: 10, preco: 10 }]);
  C.entrada('e2', dia(-69), [{ itemId: 't_oleo', qtd: 10, preco: 20 }], 20);
  C.entrada('e3', dia(-68), [{ itemId: 't_oleo', qtd: 5, preco: 8, destino: 'combustivel', produtoSetorId: 'p_oleo' }]);
  C.saida('s1', dia(-60), [{ itemId: 't_oleo', qtd: 6, qtdSetor: 1 }]);
  C.devolucao('dv1', 's1', dia(-59), [{ itemId: 't_oleo', qtd: 1 }]);
  C.ajuste('aj1', 't_oleo', 'entrada', 3, dia(-50));
  C.ajuste('aj2', 't_oleo', 'saida', 2, dia(-49));
  C.ajuste('aj3', 't_oleo', 'entrada', 1, dia(-48), { inventarioId: 'inv1' });
  C.ajuste('aj4', 't_oleo', 'entrada', 4, dia(-47), { destino: 'combustivel', produtoSetorId: 'p_oleo' });
  C.transf('tr1', 't_oleo', 2, dia(-40));
  C.recebida('rc1', 't_oleo', 1, dia(-39));
  C.lenha('pl1', 't_oleo', 1, dia(-30));
  C.saida('s2', dia(-20), [{ itemId: 't_oleo', qtd: 1 }], '10:00:00');
  C.saida('s3', dia(-20), [{ itemId: 't_oleo', qtd: 1 }], '15:00:00');
  C.item('t_luva', 'TIP-002', 'Luva exemplo', 'EPI', 'par');
  C.entrada('e4', dia(-70), [{ itemId: 't_luva', qtd: 20, preco: 15 }]);
  C.epi('ep1', 't_luva', 3, dia(-30)); C.epi('ep2', 't_luva', 2, dia(-10));
  C.item('t_alic', 'TIP-003', 'Alicate exemplo', 'Ferramentas', 'unidade');
  C.entrada('e5', dia(-70), [{ itemId: 't_alic', qtd: 5, preco: 40 }]);
  C.emprestimo('em1', 't_alic', 1, dia(-26), { devData: dia(-25), devEstado: 'Perdida', devObs: 'extraviou' });
  C.emprestimo('em2', 't_alic', 1, dia(-26), { devData: dia(-24), devEstado: 'Danificada', devObs: 'quebrou' });
  C.emprestimo('em3', 't_alic', 1, dia(-5));
  C.emprestimo('em4', 't_alic', 1, dia(-12), { devData: dia(-11), devEstado: 'Boa' });
  C.item('t_neg', 'TIP-004', 'Item que fica negativo exemplo', 'Peças e manutenção', 'unidade');
  C.entrada('e6', dia(-30), [{ itemId: 't_neg', qtd: 2, preco: 3 }]);
  C.saida('s4', dia(-20), [{ itemId: 't_neg', qtd: 5 }]);
  C.item('t_sem', 'TIP-005', 'Item sem movimento exemplo', 'Outros', 'unidade');
  C.item('t_ina', 'TIP-006', 'Item inativo exemplo', 'Outros', 'unidade', { ativo: false });
  C.entrada('e7', dia(-20), [{ itemId: 't_ina', qtd: 4, preco: 1 }]);
  C.item('t_coz', 'COZ-001', 'Arroz exemplo', 'Cozinha', 'kg');
  C.entrada('e8', dia(-15), [{ itemId: 't_coz', qtd: 25, preco: 6 }]); C.saida('s5', dia(-3), [{ itemId: 't_coz', qtd: 7.5 }]);

  /* B2. reposição com histórico suficiente (a primeira retirada de todo o cenário é a de 80 dias atrás) */
  C.item('r_par', 'REP-001', 'Parafuso de reposição', 'Peças e manutenção', 'unidade', { minimo: 20, prazoRep: 10 });
  C.entrada('er1', dia(-85), [{ itemId: 'r_par', qtd: 200, preco: 1 }]);
  [-80, -70, -60, -50, -40, -30, -20].forEach((n, k) => C.saida('sr' + k, dia(n), [{ itemId: 'r_par', qtd: 20 }]));
  C.saida('sr7', dia(-5), [{ itemId: 'r_par', qtd: 30 }]);
  C.item('r_min', 'REP-002', 'Item abaixo do mínimo', 'Peças e manutenção', 'unidade', { minimo: 50, maximo: 200, prazoRep: 5 });
  C.entrada('er2', dia(-70), [{ itemId: 'r_min', qtd: 60, preco: 2 }]);
  [-60, -30, -3].forEach((n, k) => C.saida('sm' + k, dia(n), [{ itemId: 'r_min', qtd: 10 }]));
  C.item('r_ok', 'REP-003', 'Item com saldo de sobra', 'Peças e manutenção', 'unidade', { minimo: 5 });
  C.entrada('er3', dia(-70), [{ itemId: 'r_ok', qtd: 100, preco: 1 }]); C.saida('so0', dia(-10), [{ itemId: 'r_ok', qtd: 3 }]);
  C.item('r_sem', 'REP-004', 'Item sem mínimo que sai muito', 'Peças e manutenção', 'unidade');
  C.entrada('er4', dia(-70), [{ itemId: 'r_sem', qtd: 50, preco: 1 }]);
  [-30, -10, -2].forEach((n, k) => C.saida('ss' + k, dia(n), [{ itemId: 'r_sem', qtd: 2 }]));
  C.item('r_sem2', 'REP-005', 'Item caro sem mínimo que sai', 'Peças e manutenção', 'unidade');
  C.entrada('er5', dia(-70), [{ itemId: 'r_sem2', qtd: 10, preco: 100 }]);
  [-9, -8].forEach((n, k) => C.saida('st' + k, dia(n), [{ itemId: 'r_sem2', qtd: 1 }]));
  C.item('r_ina', 'REP-006', 'Item inativo com mínimo', 'Peças e manutenção', 'unidade', { minimo: 10, ativo: false });
  C.item('r_novo', 'REP-007', 'Item novo abaixo do mínimo', 'Peças e manutenção', 'unidade', { minimo: 10 });
  C.entrada('er6', dia(-1), [{ itemId: 'r_novo', qtd: 3, preco: 1 }]);

  /* B3. série aleatória (sempre a mesma): 30 produtos, 10 a 22 movimentos cada, com quantidades quebradas */
  const R = prng(263); const pick = (a) => a[Math.floor(R() * a.length)]; const QT = [0.125, 0.333, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 7.25, 10, 12.5];
  const hhmm = () => String(8 + Math.floor(R() * 10)).padStart(2, '0') + ':' + String(Math.floor(R() * 60)).padStart(2, '0') + ':' + String(Math.floor(R() * 60)).padStart(2, '0');
  let n = 0; const id = (p) => p + '_' + (++n);
  for (let k = 1; k <= 30; k++) {
    const iid = 'rnd_' + String(k).padStart(2, '0');
    C.item(iid, 'ALE-' + String(k).padStart(3, '0'), 'Item aleatório ' + k, pick(['Peças e manutenção', 'Ferramentas', 'EPI', 'Outros']), pick(['unidade', 'kg', 'L']), { custoRef: R() < 0.3 ? 2 : '' });
    const saidasDele = []; const eventos = 14 + Math.floor(R() * 14);
    for (let j = 0; j < eventos; j++) {
      const t = R(); const q = pick(QT);
      const dRet = dia(-1 - Math.floor(R() * (R() < 0.3 ? 4 : 69))), dQq = dia(-1 - Math.floor(R() * 85)); const h = hhmm();
      if (t < 0.34) C.entrada(id('en'), dQq, [{ itemId: iid, qtd: q * 6, preco: R() < 0.2 ? null : pick([1, 2.5, 7.9, 12]) }], R() < 0.25 ? pick([3, 10.5]) : 0, h);
      else if (t < 0.50) { const s = C.saida(id('sd'), dRet, [{ itemId: iid, qtd: q + (R() < 0.15 ? 0.5 : 0), qtdSetor: R() < 0.15 ? 0.25 : 0 }], h); saidasDele.push(s); }
      else if (t < 0.56 && saidasDele.length) { const s = pick(saidasDele); const l = s.itens[0]; C.devolucao(id('dv'), s.id, s.data > dia(-1) ? s.data : dia(-1), [{ itemId: iid, qtd: Math.min(0.5, +l.qtd || 0.5) }], h); }
      else if (t < 0.66) C.ajuste(id('aj'), iid, R() < 0.5 ? 'entrada' : 'saida', q, dQq, R() < 0.25 ? { inventarioId: 'invx' } : {}, h);
      else if (t < 0.73) C.epi(id('ep'), iid, q, dRet, h);
      else if (t < 0.80) C.emprestimo(id('em'), iid, 1, dRet, pick([{ devData: dRet, devEstado: 'Perdida' }, { devData: dRet, devEstado: 'Danificada' }, { devData: dRet, devEstado: 'Boa' }, {}]));
      else if (t < 0.85) C.transf(id('tr'), iid, q, dQq, h);
      else if (t < 0.90) C.recebida(id('rc'), iid, q, dQq, h);
      else if (t < 0.95) C.lenha(id('pl'), iid, q, dRet, h);
      else C.entrada(id('ef'), dQq, [{ itemId: iid, qtd: q, preco: 5, destino: 'combustivel', produtoSetorId: 'p_oleo' }], 0, h);
    }
  }
  return C;
}

/* o que a tela entregaria à exportação (Excel): intercepta exportar() depois de escolher "Exportar Excel" no menu */
const captura = (page, seletor) => page.evaluate((sel) => new Promise((res) => { const o = window.exportar; const fim = setTimeout(() => { window.exportar = o; res({ semMenu: true }); }, 4000);
  window.exportar = (f, nome, cols, rows, tit, op) => { clearTimeout(fim); window.exportar = o; res({ f, nome, cols: cols.map((c) => c.l), rows, tit, op }); };
  document.querySelector(sel).click();
  setTimeout(() => { const b = [...document.querySelectorAll('[role=menuitem], .dc-pop button, .mais-menu button')].find((x) => /Excel/.test(x.textContent)); if (b) b.click(); }, 400); }), seletor);

/* o campo de data do programa é um campo escondido atrás de um seletor bonito: muda o valor e avisa a tela, como o seletor faz */
const periodo = (page, de, ate) => page.evaluate(([de, ate]) => { const a = document.querySelector('#mvDe'), b = document.querySelector('#mvAte'); a.value = de; b.value = ate; a.dispatchEvent(new Event('change', { bubbles: true })); b.dispatchEvent(new Event('change', { bubbles: true })); }, [de, ate]).then(() => page.waitForTimeout(500));

/* ---------- abre uma página com um cenário ---------- */
const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const erros = [];
async function abrir(C, esperaItens) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(String(e && e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push('console: ' + m.text()); });
  await page.addInitScript(({ codigo, docs }) => {
    const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
    const srv = criar({ admins: ['u_DONO'] }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: C.docs() });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && window.JB_ESTOQUE && window.JB_MOV, null, { timeout: 40000 });
  await page.waitForFunction((n) => DATA.almItens.length >= n, esperaItens, { timeout: 40000 });
  await page.waitForTimeout(800);
  const P = {
    page, ctx,
    ir: async (h, sel) => { await page.evaluate((h) => JBNAV.ir(h), h); await page.waitForTimeout(450); if (sel) await page.waitForSelector(sel, { timeout: 10000, state: 'attached' }); },
    foto: (n) => page.screenshot({ path: join(OUT, 'saldo-mov-' + n + '.png'), fullPage: false }),
    /* tudo o que o banco central (simulado) guarda do almoxarifado, do Combustível ligado a ele e da lenha */
    banco: () => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (/^(alm|estoqueMov|clCtrl)\//.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(Object.entries(o).sort()); }),
    larg: () => page.evaluate(() => document.documentElement.scrollWidth),
  };
  return P;
}

/* ====================================================================================================================== */
console.log('A. Histórico curto (poucos dias de retirada)');
{
  const C = cenarioA(); const P = await abrir(C, 7); const { page, ir } = P;
  try {
    const bd0 = await P.banco();
    const H = await page.evaluate(() => ALMOX_V52.histAlm());
    const hc = C.historia();
    ok(H.ok === false && H.dias === hc.dias && H.diasComSaida === hc.diasComSaida && H.inicio === hc.inicio, `histórico curto: ${H.dias} dia(s) desde a 1ª retirada, ${H.diasComSaida} com retirada, ok=${H.ok} (conta à parte: ${hc.dias}/${hc.diasComSaida})`);
    ok(H.minDias === 30 && H.minDiasComSaida === 5, 'a regra de suficiência fica à vista: 30 dias e retiradas em 5 dias diferentes');
    const R = await page.evaluate(() => { const g = (c) => { const i = DATA.almItens.find((x) => x.codigo === c); return ALMOX_V52.reposI(i); }; return { par: g('ALA-001'), por: g('ALA-002'), reb: g('ALA-003'), sem: g('ALA-004'), cola: g('ALA-005') }; });
    ok(R.par.abaixoMin && R.par.precisa && R.par.sugerido === 46 && R.par.base === 'máximo' && R.par.alvo === 50 && R.par.saldo === 4, `abaixo do mínimo (4 de 10): sugere 46 até o máximo (50): ${R.par.sugerido} até o ${R.par.base}`);
    ok(R.reb.abaixoMin && R.reb.sugerido === 2 && R.reb.base === 'mínimo' && R.reb.alvo === 5, `sem máximo e sem histórico: sugere só até o mínimo (3 de 5 → comprar ${R.reb.sugerido})`);
    ok(R.por.precisa === false && R.por.sugerido === 0 && R.por.saldo === 11, 'item com saldo acima do mínimo não pede reposição');
    ok(R.por.mes === null && R.por.dias === null && R.por.confiavel === false && R.por.n90 === 2, 'consumo por mês NÃO é inventado com pouco histórico (vazio), mesmo o item tendo saído 2 vezes');
    ok(R.sem.mes === null && R.cola.mes === null && R.cola.precisa === false && R.sem.minimo === null, 'item sem mínimo e item que nunca saiu: nada de consumo, nada a repor');
    const lista = await page.evaluate(() => ALMOX_V52.reposicaoAlm().map((x) => x.i.codigo + ':' + x.r.sugerido));
    ok(JSON.stringify(lista) === JSON.stringify(['ALA-001:46', 'ALA-003:2']), 'reposicaoAlm lista só os ativos que precisam repor (inativo e item sem mínimo ficam de fora): ' + lista.join(', '));
    const sm = await page.evaluate(() => ALMOX_V52.semMinimoUsadosAlm().map((i) => i.codigo));
    ok(JSON.stringify(sm) === JSON.stringify(['ALA-004']), 'semMinimoUsadosAlm acha a arruela (saiu 3 vezes, sem mínimo), e não o repetido nem o que nunca saiu: ' + sm.join(', '));
    const leg = await page.evaluate(() => { const i = DATA.almItens.find((x) => x.codigo === 'ALA-004'); const r = ALMOX_V52.repI(i); const c = ALMOX_V52.repI(DATA.almItens.find((x) => x.codigo === 'ALA-002')); return { mes: r.mes, dia: r.dia, n90: r.n90, histOk: r.histOk, comprar: c.comprar }; });
    ok(typeof leg.mes === 'number' && Math.abs(leg.dia - 6 / 90) < 1e-9 && leg.histOk === false, 'repI (o cálculo antigo, que outras telas usam) continua devolvendo os mesmos números de sempre (÷ 90) e agora diz que o histórico não é suficiente');

    /* tela Saldo em tabela */
    await ir('#/almEstoque', '.alm05-ind');
    const T1 = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.alm05-ind > div')].map((d) => [d.querySelector('span').textContent, d.querySelector('b').textContent])));
    ok(T1['Abaixo do mínimo'] === '2' && T1['Para repor agora'] === '2' && T1['Sem mínimo cadastrado'] === '3' && T1['Itens ativos'] === '6', 'indicadores: 2 abaixo do mínimo, 2 para repor, 3 ativos sem mínimo, 6 ativos: ' + JSON.stringify(T1));
    ok(!('Com saldo negativo' in T1), 'o indicador "Com saldo negativo" só aparece quando existe algum');
    const nota = await page.innerText('#a05Nota');
    ok(/3 de 6 itens têm estoque mínimo/.test(nota) && /Sem histórico suficiente/.test(nota) && /5 dias/.test(nota) && /usa só o estoque mínimo/.test(nota), 'a tela diz, em linguagem simples, que ainda não há histórico: ' + nota);
    const linha = async (cod) => page.locator('tr[data-go]', { hasText: cod }).first().innerText();
    ok(/sem histórico suficiente/.test(await linha('ALA-002')), 'na linha do item que já saiu mas com pouco histórico aparece "sem histórico suficiente", e não um número inventado');
    ok(/46/.test(await linha('ALA-001')) && /até o máximo/.test(await linha('ALA-001')) && /até o mínimo/.test(await linha('ALA-003')), 'coluna Comprar: 46 "até o máximo" e 2 "até o mínimo"');
    ok(!/sem histórico suficiente/.test(await linha('ALA-005')), 'item que nunca saiu não diz "sem histórico" (mostra traço)');
    await page.click('[data-a05sit="Repor agora"]'); await page.waitForTimeout(400);
    let cods = await page.evaluate(() => [...document.querySelectorAll('tr[data-go] td:first-child')].map((t) => t.textContent.trim()));
    ok(JSON.stringify(cods) === JSON.stringify(['ALA-001', 'ALA-003']) && (await page.inputValue('#aeS')) === 'Repor agora', 'tocar no indicador "Para repor agora" filtra a lista e acende o filtro: ' + cods.join(', '));
    await page.click('[data-a05sit="Repor agora"]'); await page.waitForTimeout(400);
    ok((await page.locator('tr[data-go]').count()) >= 6 && (await page.inputValue('#aeS')) === '', 'tocar de novo tira o filtro');
    await page.selectOption('#aeS', 'Sem mínimo cadastrado'); await page.waitForTimeout(400);
    cods = await page.evaluate(() => [...document.querySelectorAll('tr[data-go] td:first-child')].map((t) => t.textContent.trim()));
    ok(JSON.stringify(cods) === JSON.stringify(['ALA-004', 'ALA-005', 'ALA-007']) || JSON.stringify(cods) === JSON.stringify(['ALA-004', 'ALA-005', 'ALA-007'].sort()), 'filtro "Sem mínimo cadastrado" mostra os ativos sem mínimo (inclui o repetido, que é ativo): ' + cods.join(', '));
    await page.selectOption('#aeS', ''); await page.waitForTimeout(300);
    /* exportação: as colunas novas */
    const ex = await captura(page, '#aeExp');
    ok(!ex.semMenu && ['Máximo', 'Saldo dura (dias)', 'Comprar'].every((c) => ex.cols.includes(c)) && ex.cols.includes('Comprar até') && ex.rows.length === 7, 'a exportação do Saldo em tabela leva Máximo, Saldo dura (dias), Comprar e Comprar até (' + ex.rows.length + ' linhas)');
    ok(ex.rows.find((r) => r.codigo === 'ALA-002').mes === '' && ex.rows.find((r) => r.codigo === 'ALA-001').comprar === 46, 'na planilha o consumo fica em branco quando não é confiável e a sugestão vai como número');
    /* PENDÊNCIAS */
    const al = await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-(rep|semmin|min)-/.test(a.key)).map((a) => ({ k: a.key.replace(/^v61-/, '').split('-')[0], prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota })));
    const q = (k) => al.find((a) => a.k === k);
    ok(q('min') && q('semmin') && !q('rep'), 'PENDÊNCIAS: aviso de abaixo do mínimo e de itens sem mínimo; sem aviso de "ponto de reposição" (sem histórico não há consumo): ' + al.map((a) => a.k).join(','));
    ok(q('semmin').prio === 'baixa' && /Arruela/.test(q('semmin').det) && q('semmin').rota === '#/almEstoque' && /Cadastre/.test(q('semmin').det), 'o aviso dos itens sem mínimo é de prioridade baixa, cita o item e manda para o Saldo em tabela');
    ok(await page.evaluate(() => document.querySelectorAll('.veu .modal').length) === 0, 'nenhuma caixa de aviso foi aberta na tela');
    /* nada foi preenchido nem gravado sozinho */
    const bd1 = await P.banco();
    ok(bd0 === bd1, 'nada foi gravado no banco só por abrir as telas e os avisos (mínimo, máximo, preço e cadastro continuam como estavam)');
    ok(await page.evaluate(() => { const i = DATA.almItens.find((x) => x.codigo === 'ALA-004'); return i.minimo === undefined || i.minimo === '' || i.minimo === null; }), 'o mínimo do item sem mínimo continua vazio (o sistema não preenche sozinho)');
    ok(await page.evaluate(() => DATA.almEntradas.length === 1), 'nenhuma compra foi criada pela sugestão de reposição');
  } catch (e) { ok(false, 'erro no roteiro A: ' + (e && e.message)); await P.foto('zz-erro-a').catch(() => {}); }
  await P.ctx.close();
}

/* ====================================================================================================================== */
console.log('\nB. Todos os tipos de movimento, reposição com histórico suficiente e as telas');
const CB = cenarioB(); const nItensB = Object.values(CB.alm).filter((r) => r.jbt === 'item').length;
{
  const P = await abrir(CB, nItensB); const { page, ir } = P;
  try {
    const bd0 = await P.banco();
    /* ---- 1. propriedade: o extrato fecha com o saldo do programa e com a conta independente ---- */
    const prop = await page.evaluate(() => {
      const por = ALMOX_V52.kardexAlm(); const out = { n: DATA.almItens.length, comMov: por.size, divSaldo: [], divEnc: [], divSoma: [], tipos: {}, linhas: 0, semNumero: 0, calc: {} };
      DATA.almItens.forEach((i) => { const e = ALMOX_V52.estI(i.id); out.calc[i.id] = e.saldo; });
      por.forEach((ls, id) => {
        const saldo = ALMOX_V52.estI(id).saldo; const ult = ls[ls.length - 1];
        if (Math.abs(ult.depois - saldo) > 1e-9) out.divSaldo.push([id, ult.depois, saldo]);
        const soma = Math.round(ls.reduce((a, m) => a + m.q, 0) * 1000) / 1000; if (Math.abs(soma - saldo) > 1e-9) out.divSoma.push([id, soma, saldo]);
        let ant = 0; ls.forEach((m) => { out.linhas++; out.tipos[m.rot || m.tipo] = (out.tipos[m.rot || m.tipo] || 0) + 1; if (typeof m.antes !== 'number' || typeof m.depois !== 'number') out.semNumero++; if (Math.abs(m.antes - ant) > 1e-9 || Math.abs(Math.round((m.antes + m.q) * 1000) / 1000 - m.depois) > 1e-9) out.divEnc.push([id, m.k]); ant = m.depois; });
      });
      return out;
    });
    const ids = [...Object.values(CB.alm).filter((r) => r.jbt === 'item').map((r) => r.id)];
    const difConta = ids.filter((id) => Math.abs((prop.calc[id] || 0) - CB.saldo(id)) > 1e-9);
    ok(difConta.length === 0, `o saldo do programa (calcAlm) é igual à conta feita à parte para os ${ids.length} produtos${difConta.length ? ' — diferem: ' + difConta.slice(0, 5).join(',') : ''}`);
    ok(prop.divSaldo.length === 0, `PROPRIEDADE: o "saldo depois" do último movimento é igual ao saldo de calcAlm em ${prop.comMov} produtos com movimento${prop.divSaldo.length ? ' — diferem: ' + JSON.stringify(prop.divSaldo.slice(0, 3)) : ''}`);
    ok(prop.divSoma.length === 0 && prop.divEnc.length === 0 && prop.semNumero === 0, `a soma das quantidades é o saldo; cada "saldo antes" é o "depois" do anterior; antes + quantidade = depois (${prop.linhas} movimentos conferidos)`);
    const esperados = ['Entrada (compra)', 'Entrada direto para o Combustível', 'Saída (requisição)', 'Devolução', 'Entrada sem compra', 'Saída por ajuste', 'Acerto de contagem', 'EPI entregue', 'Ferramenta perdida', 'Ferramenta danificada', 'Pagamento de lenha', 'Transferência para o Combustível', 'Transferência do Combustível'];
    const falta = esperados.filter((t) => !Object.keys(prop.tipos).some((k) => k === t || k.startsWith(t.split(' (')[0])));
    ok(falta.length === 0, `todos os tipos de movimento entram no extrato (${esperados.length}): ${falta.length ? 'faltou ' + falta.join(', ') : Object.entries(prop.tipos).map(([k, v]) => k + ' ' + v).join(' · ')}`);
    ok(prop.linhas > 500 && prop.comMov >= 30, `o cenário tem mais de 500 movimentos (${prop.linhas}), mais que o antigo limite de 500 da lista`);
    /* o produto "tipos": o valor conhecido (a conta feita à mão) */
    const ol = await page.evaluate(() => { const i = DATA.almItens.find((x) => x.codigo === 'TIP-001'); const ls = ALMOX_V52.kardexAlm(i.id); return { saldo: ALMOX_V52.estI(i.id).saldo, ls: ls.map((m) => [m.rot, m.q, m.antes, m.depois]) }; });
    ok(ol.saldo === 14 && ol.ls.length === 14 && ol.ls[ol.ls.length - 1][3] === 14, `o óleo com todos os tipos termina com 14 (feito à mão: 10+10−5+1+3−2+1−2+1−1−1−1): ${ol.saldo}, ${ol.ls.length} linhas`);
    const alic = await page.evaluate(() => { const i = DATA.almItens.find((x) => x.codigo === 'TIP-003'); const e = ALMOX_V52.estI(i.id); return { s: e.saldo, emp: e.emp, perda: e.perda, ls: ALMOX_V52.kardexAlm(i.id).map((m) => m.rot) }; });
    ok(alic.s === 3 && alic.emp === 1 && alic.perda === 2 && alic.ls.filter((r) => /^Ferramenta/.test(r)).length === 2, 'ferramenta: perdida e danificada baixam o estoque (3 de 5), a emprestada não baixa e a devolvida em bom estado não aparece');
    const dois = await page.evaluate((d) => { const i = DATA.almItens.find((x) => x.codigo === 'TIP-001'); return ALMOX_V52.kardexAlm(i.id).filter((m) => m.data === d).map((m) => m.k.slice(0, 3) + ':' + m.antes + '>' + m.depois); }, dia(-20));
    ok(dois.length === 2 && dois[0].endsWith('>' + String(ol.ls[ol.ls.length - 2][3])), 'duas saídas no mesmo dia entram na ordem do horário em que foram lançadas e encadeiam: ' + dois.join(' | '));
    const mapa = await page.evaluate(() => { const por = ALMOX_V52.kardexAlm(); const i = DATA.almItens.find((x) => x.codigo === 'TIP-001'); const a = ALMOX_V52.kardexAlm(i.id); const b = por.get(i.id); return { igual: a.length === b.length && a.every((m, k) => m.k === b[k].k && m.depois === b[k].depois), vazio: ALMOX_V52.kardexAlm(DATA.almItens.find((x) => x.codigo === 'TIP-005').id).length, semId: ALMOX_V52.kardexAlm('nao-existe').length }; });
    ok(mapa.igual && mapa.vazio === 0 && mapa.semId === 0, 'kardexAlm(id) e kardexAlm() dão a mesma lista; produto sem movimento ou que não existe dá lista vazia (sem erro)');
    const frac = await page.evaluate(() => { const bad = []; ALMOX_V52.kardexAlm().forEach((ls, id) => ls.forEach((m) => { if (Math.abs(m.depois * 1000 - Math.round(m.depois * 1000)) > 1e-6) bad.push([id, m.depois]); })); return bad; });
    ok(frac.length === 0, 'com quantidades quebradas (0,125, 0,333...) nenhum saldo ganha casa decimal a mais (sem erro de arredondamento acumulado)');
    const sem = await page.evaluate(() => Math.max(...DATA.almItens.map((i) => { const ls = ALMOX_V52.kardexAlm(i.id); const e = ALMOX_V52.estI(i.id); return ls.length ? Math.abs(ls[ls.length - 1].depois - e.saldo) : 0; })));
    ok(sem === 0, 'a diferença máxima entre o extrato e o saldo é exatamente zero: ' + sem);

    /* ---- 2. reposição com histórico suficiente ---- */
    const hc = CB.historia();
    const H = await page.evaluate(() => ALMOX_V52.histAlm());
    ok(H.ok === true && H.inicio === hc.inicio && H.dias === hc.dias && H.diasComSaida === hc.diasComSaida && H.base === Math.min(90, hc.dias), `histórico suficiente: ${H.dias} dias, retiradas em ${H.diasComSaida} dias, o consumo divide por ${H.base} dias (conta à parte: ${hc.dias}/${hc.diasComSaida})`);
    const R = await page.evaluate(() => { const g = (c) => ALMOX_V52.reposI(DATA.almItens.find((x) => x.codigo === c)); return { par: g('REP-001'), min: g('REP-002'), ok: g('REP-003'), novo: g('REP-007'), sem: g('REP-004') }; });
    const base = Math.min(90, hc.dias); const dia1 = 170 / base; const ponto1 = r3(dia1 * 10 + 20); const alvo1 = r3(ponto1 + dia1 * 30);
    ok(R.par.confiavel === true && Math.abs(R.par.mes - r3(dia1 * 30)) < 0.002 && R.par.dias === Math.floor(30 / dia1), `consumo do parafuso = 170 retirados ÷ ${base} dias → ${R.par.mes} por mês, o saldo (30) dura ${R.par.dias} dias`);
    ok(Math.abs(R.par.ponto - ponto1) < 0.002 && R.par.noPonto === true && R.par.abaixoMin === false && R.par.precisa === true, `ponto de reposição = consumo por dia × prazo (10) + mínimo (20) = ${R.par.ponto}; saldo 30 está abaixo dele, mas acima do mínimo`);
    ok(R.par.base === 'consumo' && Math.abs(R.par.alvo - alvo1) < 0.003 && Math.abs(R.par.sugerido - r3(alvo1 - 30)) < 0.003, `sem máximo, a sugestão leva ao ponto + 30 dias de consumo: comprar ${R.par.sugerido} (alvo ${R.par.alvo})`);
    ok(R.min.abaixoMin && R.min.base === 'máximo' && R.min.sugerido === 170 && R.min.saldo === 30 && R.min.confiavel === true, 'abaixo do mínimo com máximo cadastrado: sugere 170 (30 → 200)');
    ok(R.ok.precisa === false && R.ok.confiavel === false && R.ok.mes === null && R.ok.n90 === 1, 'saiu só 1 vez em 90 dias: mesmo com histórico geral suficiente, o consumo dele NÃO é calculado');
    ok(R.novo.abaixoMin && R.novo.sugerido === 7 && R.novo.base === 'mínimo' && R.novo.mes === null, 'item novo abaixo do mínimo, sem retirada: sugere só até o mínimo (3 → 10) e não inventa consumo');
    ok(R.sem.minimo === null && R.sem.ponto === null && R.sem.precisa === false, 'item sem mínimo e sem prazo: sem ponto de reposição, sem aviso (o sistema não decide o mínimo por ele)');
    const lista = await page.evaluate(() => ALMOX_V52.reposicaoAlm().map((x) => x.i.codigo));
    ok(JSON.stringify(lista) === JSON.stringify(['REP-002', 'REP-007', 'REP-001']), 'reposicaoAlm: abaixo do mínimo primeiro (o que dura menos antes), depois os que chegaram no ponto; inativo fora: ' + lista.join(', '));
    const sm = await page.evaluate(() => ALMOX_V52.semMinimoUsadosAlm().map((i) => i.codigo).filter((c) => /^REP-/.test(c)));
    ok(JSON.stringify(sm) === JSON.stringify(['REP-005', 'REP-004']), 'semMinimoUsadosAlm: o de maior valor consumido vem primeiro (REP-005 antes de REP-004): ' + sm.join(', '));
    const aRepor = await page.evaluate(() => ALMOX_V52.aRepor ? ALMOX_V52.aRepor().map((i) => i.codigo) : null);
    ok(aRepor === null || aRepor.includes('REP-001'), 'a lista antiga de reposição (aRepor) continua funcionando');

    /* ---- 3. Saldo em tabela ---- */
    await ir('#/almEstoque', '.alm05-ind');
    const T = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.alm05-ind > div')].map((d) => [d.querySelector('span').textContent, d.querySelector('b').textContent])));
    const nAtivos = await page.evaluate(() => DATA.almItens.filter((i) => i.ativo !== false).length); const nComMin = await page.evaluate(() => DATA.almItens.filter((i) => i.ativo !== false && i.minimo !== '' && i.minimo != null && !isNaN(+i.minimo)).length);
    ok(T['Abaixo do mínimo'] === '2' && T['Para repor agora'] === '3' && T['Sem mínimo cadastrado'] === String(nAtivos - nComMin) && T['Com saldo negativo'] !== undefined, 'indicadores: 2 abaixo do mínimo, 3 para repor, ' + (nAtivos - nComMin) + ' sem mínimo, "Com saldo negativo" aparece: ' + JSON.stringify(T));
    const nNeg = await page.evaluate(() => DATA.almItens.filter((i) => ALMOX_V52.estI(i.id).saldo < 0).length);
    ok(+T['Com saldo negativo'] === nNeg && nNeg >= 1, `o indicador de saldo negativo bate com a conta (${nNeg} produtos)`);
    const nota = await page.innerText('#a05Nota');
    ok(new RegExp('últimos ' + base + ' dias').test(nota), 'com histórico suficiente a tela diz que usa as retiradas dos últimos ' + base + ' dias');
    await page.click('[data-a05sit="Repor agora"]'); await page.waitForTimeout(400);
    let cods = await page.evaluate(() => [...document.querySelectorAll('tr[data-go] td:first-child')].map((t) => t.textContent.trim()));
    ok(JSON.stringify(cods) === JSON.stringify(['REP-002', 'REP-007', 'REP-001']), 'filtro "Repor agora": mesma lista e mesma ordem de urgência de reposicaoAlm: ' + cods.join(', '));
    const linha = (cod) => page.locator('tr[data-go]', { hasText: cod }).first().innerText();
    const l1 = await linha('REP-001');
    ok(/dura 1[0-9] dia/.test(l1) || new RegExp('dura ' + R.par.dias + ' dia').test(l1), 'na linha do parafuso aparece "dura ' + R.par.dias + ' dia(s)" e a sugestão: ' + l1.replace(/\s+/g, ' ').slice(0, 120));
    ok(/no ponto de reposição/.test(l1) && /até o consumo/.test(l1), 'e a situação "no ponto de reposição" com a base da sugestão ("até o consumo")');
    ok(/170/.test(await linha('REP-002')) && /até o máximo/.test(await linha('REP-002')) && /Abaixo do mínimo/.test(await linha('REP-002')), 'abaixo do mínimo: comprar 170 até o máximo');
    await P.foto('01-saldo-repor');
    await page.click('[data-a05sit="Repor agora"]'); await page.waitForTimeout(300);
    await page.selectOption('#aeS', 'Saldo negativo'); await page.waitForTimeout(400);
    cods = await page.evaluate(() => [...document.querySelectorAll('tr[data-go] td:first-child')].map((t) => t.textContent.trim()));
    ok(cods.includes('TIP-004') && cods.length === nNeg, 'filtro "Saldo negativo" mostra os produtos com saldo menor que zero (inclui o item de teste): ' + cods.length);
    await page.selectOption('#aeS', ''); await page.waitForTimeout(300);
    const l5 = await page.evaluate(() => [...document.querySelectorAll('tr[data-go]')].find((t) => /REP-003/.test(t.textContent)).textContent);
    ok(/sem histórico suficiente/.test(l5), 'o item que saiu só 1 vez diz "sem histórico suficiente", e não um consumo');
    /* PENDÊNCIAS */
    const al = await page.evaluate(() => LEMBRETES_V61().filter((a) => /^v61-(rep|semmin|min)-/.test(a.key)).map((a) => ({ k: a.key.replace(/^v61-/, '').split('-')[0], prio: a.prio, titulo: a.titulo, det: a.det, rota: a.rota })));
    const q = (k) => al.find((a) => a.k === k);
    ok(q('min') && q('rep') && q('semmin'), 'PENDÊNCIAS: abaixo do mínimo, ponto de reposição e itens sem mínimo: ' + al.map((a) => a.k).join(','));
    ok(q('rep').prio === 'baixa' && /Parafuso de reposição/.test(q('rep').det) && !/Item abaixo do mínimo/.test(q('rep').det) && /nada é comprado sozinho/.test(q('rep').det) && q('rep').rota === '#/almEstoque', 'o aviso de ponto de reposição cita só quem ainda não está abaixo do mínimo, diz que é orientação e leva ao Saldo em tabela');
    ok(/^2 itens que saem com frequência/.test(q('semmin').titulo) || /itens que saem com frequência/.test(q('semmin').titulo), 'o aviso dos itens sem mínimo diz quantos são: ' + q('semmin').titulo);

    /* ---- 4. Movimentações ---- */
    await ir('#/almMov', '#mvI');
    const t0 = await page.innerText('[data-a05cont]'); const nTot = (await page.evaluate(() => JB_MOV.linhas('almox').length));
    /* alm11 (16/12/2026, pedido do dono: Histórico mais leve): no Almoxarifado a lista mostra 30 por vez (antes 120); o resto da conferência é o mesmo */
    ok(new RegExp('^Mostrando 30 de ' + nTot + ' ').test(t0) && nTot > 500, `a lista mostra 30 de ${nTot} movimentações e diz que Exportar leva todas`);
    ok(await page.locator('button', { hasText: /^Mostrar mais/ }).count() === 1 && await page.locator('[data-mvmais]').count() === 1, 'um único botão "Mostrar mais" (sem a divisão dupla do programa)');
    await page.click('[data-mvmais]'); await page.waitForTimeout(400);
    ok(/^Mostrando 60 de /.test(await page.innerText('[data-a05cont]')) && (await page.locator('tr.mv-ln').count()) === 60, '"Mostrar mais" acrescenta 30 e o contador acompanha (60)');   /* alm11: era 120 → 240 */
    ok(await page.evaluate(() => /Movimentações|movimenta/i.test(document.querySelector('h1').textContent)), 'o título da tela é o de Movimentações');
    /* filtro por produto: modo extrato */
    const oleoId = await page.evaluate(() => DATA.almItens.find((x) => x.codigo === 'TIP-001').id);
    await page.selectOption('#mvI', oleoId); await page.waitForTimeout(500);
    const cab = await page.evaluate(() => [...document.querySelectorAll('.mv-tab thead th')].map((t) => t.textContent));
    ok(JSON.stringify(cab.slice(0, 6)) === JSON.stringify(['Data', 'Tipo', 'Item', 'Saldo antes', 'Quantidade', 'Saldo depois']), 'ao escolher um produto a tabela vira extrato: Saldo antes | Quantidade | Saldo depois');
    const lns = await page.evaluate(() => [...document.querySelectorAll('tr.mv-ln')].map((tr) => [...tr.querySelectorAll('td')].slice(0, 6).map((t) => t.textContent.trim())));
    const ult = lns[0]; const prim = lns[lns.length - 1];
    ok(lns.length === 14 && /^14\b/.test(ult[5]) && /^0\b/.test(prim[3]), `mais recente primeiro; o último "saldo depois" é 14 e o primeiro "saldo antes" é 0 (${lns.length} linhas)`);
    const tiles = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.resumo > div')].map((d) => [d.querySelector('span').textContent, d.querySelector('b').textContent])));
    ok(/^Saldo de hoje/.test(Object.keys(tiles).find((k) => /^Saldo de hoje/.test(k)) || '') && parseFloat(tiles['Saldo no início (antes do 1º movimento)']) === 0 && parseFloat(tiles['Saldo no fim (hoje)']) === 14, 'indicadores do extrato: saldo no início 0, saldo no fim 14: ' + JSON.stringify(tiles));
    await P.foto('02-extrato-oleo');
    /* extrato em período: início + entrou − saiu = fim, em várias janelas */
    const ex = await page.evaluate((ds) => { const U = JB_MOV.estado('almox'); const id = U.item; const R = []; const jan = [['', ''], [ds.a, ds.b], [ds.b, ds.b], [ds.c, ''], ['', ds.a], [ds.vazioDe, ds.vazioAte], [ds.futuro, '']];
      jan.forEach(([de, ate]) => { const e = JB_MOV.extrato('almox', id, de, ate); R.push({ de, ate, e, conta: e ? Math.round((e.ini + e.entrou - e.saiu) * 1000) / 1000 : null }); }); return R; },
      { a: dia(-60), b: dia(-39), c: dia(-30), vazioDe: dia(-65), vazioAte: dia(-62), futuro: dia(+5) });
    ok(ex.every((r) => r.e && Math.abs(r.conta - r.e.fim) < 1e-9), 'extrato: saldo no início + entrou − saiu = saldo no fim em todas as janelas de datas (inclusive janela sem movimento e janela no futuro): ' + ex.map((r) => r.e.ini + '+' + r.e.entrou + '-' + r.e.saiu + '=' + r.e.fim).join(' | '));
    ok(ex[0].e.ini === 0 && ex[0].e.fim === 14 && ex[5].e.ini === ex[5].e.fim && ex[6].e.ini === 14 && ex[6].e.n === 0, 'o período inteiro vai de 0 a 14; janela sem movimento mantém o saldo; no futuro o saldo é o de hoje');
    await periodo(page, dia(-47), dia(-30));
    const t2 = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.resumo > div')].map((d) => [d.querySelector('span').textContent, d.querySelector('b').textContent])));
    const eP = await page.evaluate(([a, b]) => JB_MOV.extrato('almox', JB_MOV.estado('almox').item, a, b), [dia(-47), dia(-30)]);
    ok(Object.entries(t2).some(([k, v]) => /^Saldo no início \(antes de/.test(k) && parseFloat(v) === eP.ini) && Object.entries(t2).some(([k, v]) => /^Saldo no fim \(em /.test(k) && parseFloat(v) === eP.fim), `com período escolhido os indicadores trazem o saldo no início (${eP.ini}) e no fim (${eP.fim}) daquele período`);
    await periodo(page, '', '');
    /* origem, comprovante, ir para o lançamento e voltar */
    const origem = await page.evaluate(() => { const U = JB_MOV.estado('almox'); return U.rows.filter((r) => r.pid === U.item).map((r) => r.ref || ''); });
    ok(origem.filter((r) => /^#\/almSaida\//.test(r)).length === 4 && origem.filter((r) => /^#\/almAjustes\//.test(r)).length === 4 && origem.every((r) => r), 'cada movimento do produto sabe de que documento veio (requisição, ajuste, entrada, transferência, lenha...)');
    const rowS = page.locator('tr.mv-ln', { hasText: 'Saída (requisição)' }).first();
    const uid = await rowS.getAttribute('data-mv');
    await rowS.locator('[data-mva="ver"]').evaluate((b) => b.click()); await page.waitForTimeout(600);
    const comp = await page.evaluate(() => document.body.innerText);
    ok(/Saldo antes/.test(comp) && /Saldo depois/.test(comp), 'o comprovante do movimento mostra o saldo antes e o saldo depois');
    ok((await page.evaluate(() => location.hash)) === '#/documento', 'o comprovante abre na tela de documento (com imprimir e PDF)');
    await page.evaluate(() => JBNAV.voltar()); await page.waitForSelector('tr.mv-ln', { timeout: 8000 }); await page.waitForTimeout(400);
    const docj = await page.evaluate((u) => { const U = JB_MOV.estado('almox'); const r = U.rows.find((x) => x.uid === u); return { d: JSON.stringify(JB_MOV.docMov(r)), a: r.sAntes, p: r.sDepois }; }, uid);
    ok(docj.d.includes('Saldo antes') && docj.d.includes('Saldo depois'), 'o documento do comprovante (docMov) leva "Saldo antes" e "Saldo depois"');
    const ir1 = page.locator('tr.mv-ln', { hasText: 'Saída (requisição)' }).first().locator('[data-mva="ir"]');
    ok(await ir1.count() === 1, 'a linha tem o botão "Ir para o lançamento"');
    const refS = await page.evaluate((u) => JB_MOV.estado('almox').rows.find((x) => x.uid === u).ref, uid);
    await ir1.evaluate((b) => b.click()); await page.waitForTimeout(700);
    ok((await page.evaluate(() => location.hash)) === refS && /^#\/almSaida\//.test(refS), 'o botão leva ao documento de origem (' + refS + ')');
    await page.evaluate(() => JBNAV.voltar()); await page.waitForTimeout(700);
    ok((await page.evaluate(() => location.hash)) === '#/almMov' && (await page.locator('tr.mv-ln').count()) === 14, 'voltar traz de volta às Movimentações, ainda filtradas no mesmo produto (14 linhas)');
    /* tipos, categoria, "saldo negativo" */
    await page.selectOption('#mvI', ''); await page.waitForTimeout(400);
    const cats = await page.evaluate(() => [...document.querySelectorAll('#mvK option')].map((o) => o.value).filter(Boolean));
    ok(cats.length >= 3 && cats.includes('EPI') && cats.includes('Ferramentas') && cats.includes('Cozinha'), 'filtro de Categoria lista só as categorias que têm movimento: ' + cats.join(', '));
    await page.selectOption('#mvK', 'Cozinha'); await page.waitForTimeout(500);
    const kc = await page.evaluate(() => [...document.querySelectorAll('tr.mv-ln')].map((tr) => tr.querySelector('td[data-l="Item"]').textContent.trim()));
    ok(kc.length === 2 && kc.every((t) => /Arroz/.test(t)), 'categoria Cozinha mostra só as 2 movimentações do arroz');
    ok(/^Mostrando 2 de 2 /.test(await page.innerText('[data-a05cont]')) && (await page.locator('[data-mvmais]').count()) === 0, 'poucas linhas: sem botão "Mostrar mais"');
    await page.selectOption('#mvK', ''); await page.waitForTimeout(300);
    await page.selectOption('#mvK', 'Ferramentas'); await page.waitForTimeout(500);
    const nFer = await page.evaluate(() => JB_MOV.linhas('almox').filter((r) => r.cat === 'Ferramentas').length);
    ok((await page.locator('[data-a05cont]').innerText()).includes(' de ' + nFer + ' '), 'categoria Ferramentas: contador bate com a lista (' + nFer + ')');
    await page.selectOption('#mvK', ''); await page.waitForTimeout(300);
    const chip = page.locator('[data-mvgr="neg"]');
    ok(await chip.count() === 1, 'existe o botão "Deixaram o saldo negativo"');
    const nNegEsperado = await page.evaluate(() => { let n = 0; ALMOX_V52.kardexAlm().forEach((ls) => ls.forEach((m) => { if (m.depois < 0 && m.q < 0) n++; })); return n; });
    const nChip = +(await chip.locator('em').innerText());
    ok(nChip === nNegEsperado && nChip >= 1, `o botão conta ${nChip} movimentos que deixaram o saldo abaixo de zero (conferido pelo extrato: ${nNegEsperado})`);
    await chip.click(); await page.waitForTimeout(500);
    const negRows = await page.evaluate(() => [...document.querySelectorAll('tr.mv-ln')].map((tr) => tr.querySelector('.alm05-sd') ? tr.querySelector('.alm05-sd').textContent : ''));
    ok(negRows.length === Math.min(30, nChip) &&   /* alm11: 30 por vez (era 120) */ negRows.every((t) => /→ −/.test(t)), 'o botão mostra só esses movimentos, com "saldo X → −Y" (o sinal de menos aparece)');
    await P.foto('03-saldo-negativo');
    await page.click('[data-mvgr=""]'); await page.waitForTimeout(400);
    const sub = await page.evaluate(() => { const R = JB_MOV.estado('almox').rows; const l = [...document.querySelectorAll('tr.mv-ln')].map((tr) => ({ tr, r: R.find((x) => x.uid === tr.dataset.mv), sd: tr.querySelector('.alm05-sd') }));
      return { n: l.length, c: l.filter((x) => x.sd).length, faltam: l.filter((x) => x.r.est && x.r.sDepois != null && !x.sd).length, falsos: l.filter((x) => !x.r.est && x.sd).length, t: (l.find((x) => x.sd) || { sd: { textContent: '' } }).sd.textContent }; });
    /* alm11 (16/12/2026): a lista do Almoxarifado mostra 30 por vez (era 120), então na tela há menos de 60 movimentos; a regra conferida é a mesma */
    ok(sub.c >= 20 && sub.faltam === 0 && sub.falsos === 0 && /^saldo .+ → .+$/.test(sub.t), `sem produto escolhido, cada movimento de estoque mostra "saldo antes → depois" embaixo da quantidade (${sub.c} de ${sub.n} linhas; empréstimo, que não mexe no estoque, fica sem saldo): ${sub.t}`);
    /* exportação: TODAS as linhas */
    const dx = await page.evaluate(() => { const D = JB_MOV.dadosExport('almox'); const V = JB_MOV.linhas('almox'); return { n: D.rows.length, tot: V.length, cols: D.cols.map((c) => c.l), tipos: [...new Set(D.rows.map((r) => r.tipo))], antes: D.rows.filter((r) => typeof r.antes === 'number').length, nums: D.rows.every((r) => r.qtd === '' || typeof r.qtd === 'number'), filtros: D.filtros, nome: D.nome }; });
    ok(dx.n === dx.tot && dx.n > 500, `a exportação leva TODAS as ${dx.n} linhas (a tela mostra 120 por vez; não há corte em 500)`);
    ok(['Data', 'Hora', 'Tipo', 'Item', 'Categoria', 'Unidade', 'Saldo antes', 'Quantidade', 'Saldo depois', 'Valor', 'Origem / destino', 'Lançado por', 'Documento', 'Situação'].every((c, k) => dx.cols[k] === c) && dx.nums && dx.antes >= dx.n * 0.9, 'colunas da planilha: ' + dx.cols.join(' | ') + ' (quantidade e saldos como número)');
    ok(/Período: todo o período/.test(dx.filtros) && /^Movimentacoes_/.test(dx.nome), 'a planilha diz os filtros usados: ' + dx.filtros);
    await page.selectOption('#mvK', 'EPI'); await page.waitForTimeout(400);
    const dx2 = await page.evaluate(() => { const D = JB_MOV.dadosExport('almox'); return { n: D.rows.length, ok: D.rows.every((r) => r.cat === 'EPI'), f: D.filtros }; });
    const nEpi = await page.evaluate(() => JB_MOV.linhas('almox').filter((r) => r.cat === 'EPI').length);
    ok(dx2.n === nEpi && dx2.ok && /Categoria: EPI/.test(dx2.f), `exportar com filtro de categoria leva só ela (${dx2.n} linhas) e escreve o filtro na planilha`);
    await page.selectOption('#mvK', ''); await page.waitForTimeout(300);
    await page.selectOption('#mvI', oleoId); await page.waitForTimeout(500);
    const dx3 = await page.evaluate(() => { const D = JB_MOV.dadosExport('almox'); const nova = D.rows[0], velha = D.rows[D.rows.length - 1]; return { n: D.rows.length, depois: nova.depois, ini: velha.antes, soma: Math.round(D.rows.reduce((a, r) => a + (r.qtd === '' ? 0 : r.qtd), 0) * 1000) / 1000 }; });
    ok(dx3.n === 14 && dx3.depois === 14 && dx3.ini === 0 && dx3.soma === 14, 'extrato do óleo exportado (mais recente primeiro, como na tela): 14 linhas, de 0 a 14, soma das quantidades 14');
    const bx = await captura(page, '[data-mvexp]');
    ok(!bx.semMenu && bx.f === 'xlsx' && bx.rows.length === 14 && bx.cols.length === 14, 'o botão Exportar › Excel chama a exportação com as 14 linhas e as 14 colunas do extrato: ' + (bx.semMenu ? 'menu não abriu' : bx.rows.length + ' linhas, ' + bx.cols.length + ' colunas'));
    /* ficha do produto */
    await ir('#/almProdutos', '#prL');
    await page.fill('#prQ', 'TIP-001'); await page.waitForTimeout(500);
    await page.locator('#prL .apr-card').first().locator('[data-ver]').first().click(); await page.waitForSelector('.apr-mv', { timeout: 8000 });
    const fi = await page.innerText('.apr-mv');
    ok(/saldo depois: 14/.test(fi) && fi.split('saldo depois:').length - 1 === 8, 'na ficha do produto os 8 últimos lançamentos mostram "saldo depois" (o mais recente: 14)');
    await P.foto('04-ficha');
    await page.locator('[data-f="mov"]').click(); await page.waitForTimeout(800);
    ok((await page.evaluate(() => location.hash)) === '#/almMov' && (await page.locator('tr.mv-ln').count()) === 14 && (await page.inputValue('#mvI')) === oleoId, '"Todas as movimentações" da ficha abre a tela já no extrato do produto (14 linhas)');
    /* nada foi gravado pelas telas */
    const bd1 = await P.banco();
    ok(bd0 === bd1, 'nada foi gravado no banco só por abrir e usar as telas, os filtros, as exportações e os avisos');
    /* celular */
    await page.setViewportSize({ width: 390, height: 820 });
    await ir('#/almEstoque', '.alm05-ind'); await page.waitForTimeout(300); await P.foto('05-celular-saldo');
    ok(await P.larg() <= 392, 'Saldo em tabela cabe na tela do celular');
    await ir('#/almMov', '#mvI'); await page.waitForTimeout(300); await P.foto('06-celular-mov');
    ok(await P.larg() <= 392, 'Movimentações cabe na tela do celular');
    /* alm11 (16/12/2026): no celular os filtros das Movimentações recolhem atrás do botão de filtros, como nas outras abas do Histórico: abre antes de escolher */
    if (await page.locator('.lc-fbt').count()) { await page.click('.lc-fbt'); await page.waitForTimeout(300); }
    await page.selectOption('#mvI', oleoId); await page.waitForTimeout(500);
    ok(await P.larg() <= 392, 'o extrato de um produto cabe na tela do celular');
  } catch (e) { ok(false, 'erro no roteiro B: ' + (e && e.message)); await P.foto('zz-erro-b').catch(() => {}); }
  await P.ctx.close();
}
const rel = erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));
ok(rel.length === 0, `sem erros de JavaScript${rel.length ? ': ' + rel.slice(0, 4).join(' | ') : ''}`);
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
