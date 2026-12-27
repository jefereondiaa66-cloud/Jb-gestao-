#!/usr/bin/env node
// Teste de ponta a ponta da V343: em toda lista em cartões, cada campo fica no mesmo lugar em todas as linhas (pedido do Jeferson, 26/12/2026,
// com foto das Movimentações do Combustível: "tem um nome na frente, o outro está mais pro lado"). No navegador, com o programa REAL
// (saida/claude.html), o visual Vidro claro e o banco central simulado. Dados fictícios, em memória; confere no fim que nada foi gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-lista-colunas-v343.mjs      (FOTOS=<pasta> guarda as telas)
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const p2 = (n) => String(n).padStart(2, '0'); const d0 = new Date(); const H = `${d0.getFullYear()}-${p2(d0.getMonth() + 1)}-${p2(d0.getDate())}`; const M = H.slice(0, 7);

/* valores de tamanhos bem diferentes, linhas sem valor, nomes em maiúscula e normais: o que desalinhava */
const cr = { criadoEm: M + '-01T10:00:00.000Z', criadoPor: 'u_DONO' }; const fin = {}, mov = {}, comp = {}, cons = {};
[[387, 'COMBUSTÍVEL (50% DE FRETE + COMBUSTÍVEL)', 'FULANO', 1226], [386, 'POSTO EXEMPLO', 'POSTO EXEMPLO', 567.48], [385, 'COMBUSTÍVEL - CARRO', 'CARRO TESTE', 28], [384, 'ABASTECIMENTO - BELTRANO', 'BELTRANO', 114900.5]]
  .forEach(([n, desc, ben, v]) => { fin['t' + n] = { id: 't' + n, tipo: 'titulo', numero: n, data: M + '-01', descricao: desc, categoria: 'Combustível para entrega', setorOrigem: 'Setor de Combustível', beneficiarioTipo: 'Outro', beneficiario: ben, valor: v, vencimento: M + '-01', formaPrevista: 'Dinheiro', pagamentos: [], situacao: 'Aprovado', ...cr }; });
[['Óleo', 'oleo', 4], ['Graxa', 'graxa', 2]].forEach(([, p, q], i) => { mov['m' + i] = { id: 'm' + i, setor: 'combustivel', tipo: 'Entrada', produtoId: p, data: M + '-01', hora: '07:0' + i, quantidade: q, delta: q, unidade: 'L', motivo: 'Saldo inicial (cadastro por foto)', integrado: true, ...cr }; });
comp.c1 = { id: 'c1', tipoOp: 'compra', setor: 'combustivel', numero: 1, data: M + '-01', vencimento: M + '-01', status: 'Concluída', fornecedorId: 'f1', fornecedor: { nome: 'Posto Exemplo' }, itens: [{ produtoId: 's10', nome: 'Diesel S10', unidade: 'L', qtd: 5000, preco: 6, total: 30000, baixaEstoque: true }], subtotal: 30000, total: 30000, forma: 'PIX', condicao: 'A prazo', ...cr };
for (let i = 0; i < 12; i++) cons['a' + i] = { id: 'a' + i, setor: 'combustivel', produtoId: 's10', data: M + '-01', hora: p2(6 + i) + ':00', quantidade: 5 + i * 9, unidade: 'L', custoTotal: (5 + i * 9) * 6.1, custoUnit: 6.1, origem: 'Estoque da fábrica', abastecidoEm: 'Máquina da fábrica', localId: 'v1', operador: 'Motorista Um', ...cr };
const P = (id, nome, x = {}) => ['produtos', id, { id, setor: 'combustivel', nome, unidade: 'L', tipoItem: 'Combustível', tipoComb: 'Diesel', controlaEstoque: 'Sim', situacao: 'Ativo', ...x }];
const fatia = (c, items) => [c, M + '-s0', { chave: M + '-s0', items }];
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Usuário de Teste', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'Empresa Exemplo LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  P('s10', 'Diesel S10'), P('oleo', 'Óleo para engrenagens ISO 680', { tipoItem: 'Lubrificante', tipoComb: '' }), P('graxa', 'Graxa de teste', { tipoItem: 'Lubrificante', tipoComb: '' }),
  ['fornecedores', 'f1', { id: 'f1', setor: 'combustivel', nome: 'Posto Exemplo', tipoPessoa: 'Jurídica', cnpj: '11222333000181', situacao: 'Ativo' }],
  ['locais', 'v1', { id: 'v1', setor: 'combustivel', nome: 'Caminhão Teste', tipo: 'Caminhão', identificacao: 'ABC1D23', situacao: 'Ativo', controleUso: 'Hodômetro (km)' }],
  fatia('compras', comp), fatia('consumos', cons), fatia('estoqueMov', mov), fatia('fin', fin),
];
const http = createServer((q, r) => { const p = join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(readFileSync(p)); });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch(); let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };

async function abrir(vp, cel) {
  const ctx = await browser.newContext({ viewport: vp, ...(cel ? { isMobile: true, hasTouch: true } : {}) }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); page.erros = []; page.on('pageerror', (e) => page.erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const srv = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')')({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Usuário de Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && DATA.consumos.length > 5 && document.documentElement.classList.contains('vis-vc'), null, { timeout: 40000 });
  return page;
}
const retrato = (page) => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (!/^diagnostico\b/.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(o); });
const ir = async (page, r) => { await page.evaluate((r) => JBNAV.ir('#/' + r), r); await page.waitForTimeout(1200); };
/* quanto cada campo anda de uma linha para outra: detalhes, título e situação pela esquerda; valor e botões pela direita */
const medir = (page) => page.evaluate(() => [...document.querySelectorAll('#conteudo table.lc')].map((t) => {
  const L = [...t.tBodies[0].rows].filter((r) => r.dataset.lc && !r.classList.contains('lc-msg')); let pior = 0, qual = '', rot = 0;
  [...t.tHead.rows[0].cells].forEach((h, i) => { const cs = L.map((r) => r.cells[i]).filter((c) => c && getComputedStyle(c).display !== 'none'); if (cs.length < 2) return; const dir = cs[0].matches('.lc-v,.lc-a'); const xs = cs.map((c) => c.getBoundingClientRect()[dir ? 'right' : 'left']); const v = Math.max(...xs) - Math.min(...xs); if (v > pior) { pior = v; qual = h.textContent.trim(); } });
  L.forEach((r) => { const ys = [...r.querySelectorAll(':scope>td.lc-d')].filter((c) => getComputedStyle(c).display !== 'none').map((c) => c.getBoundingClientRect().top); if (ys.length > 1) rot = Math.max(rot, Math.max(...ys) - Math.min(...ys)); });
  return { n: L.length, compacto: t.classList.contains('lc-estreito'), pior: Math.round(pior * 10) / 10, qual, rot, passa: L.some((r) => r.scrollWidth > r.clientWidth + 1) };
}));

try {
  for (const w of [1366, 1920]) {
    console.log(`\nCOMPUTADOR (${w})`); const page = await abrir({ width: w, height: 900 }); const antes = await retrato(page);
    for (const r of ['movCombustivel', 'consumos', 'dieselCentral', 'fpagar', 'fcentral']) {
      await ir(page, r); const m = (await medir(page)).filter((t) => t.n > 1); if (FOTOS) await page.screenshot({ path: join(FOTOS, `v343-${w}-${r}.png`), fullPage: true });
      ok(m.length > 0 && m.every((t) => !t.compacto && t.pior <= 1 && !t.passa), `${r}: cada campo no mesmo lugar em todas as linhas (${m.map((t) => `${t.n} linhas, diferença ${t.pior} px${t.compacto ? ', compacta' : ''}${t.passa ? ', passa da borda' : ''}${t.pior > 1 ? ' em ' + t.qual : ''}`).join('; ')})`);
      if (r === 'movCombustivel') ok(m.every((t) => t.rot <= 1), 'os nomes dos campos (Quantidade, Origem / destino…) ficam na mesma altura dentro da linha');
    }
    await ir(page, 'movCombustivel');
    const tx = await page.evaluate(() => document.querySelector('#conteudo table.lc').innerText);
    ok(tx.includes('Posto Exemplo') && tx.includes('Combustível - Carro') && tx.includes('Abastecimento - Beltrano') && tx.includes('Óleo para engrenagens ISO 680') && !/POSTO EXEMPLO|BELTRANO/.test(tx), 'nome digitado todo em maiúscula aparece como os outros; siglas ficam (ISO 680)');
    ok(await page.evaluate(() => (DATA.fTitulos || []).some((t) => t.descricao === 'POSTO EXEMPLO')), 'o que está gravado continua como foi digitado');
    /* um valor muda de tamanho com a lista aberta */
    await page.evaluate(() => { const v = [...document.querySelectorAll('#conteudo table.lc td.lc-v')][3]; v.textContent = 'R$ 9.999.999,99'; }); await page.waitForTimeout(400);
    ok((await medir(page)).every((t) => t.pior <= 1), 'se um valor cresce com a lista aberta, a lista inteira acompanha');
    ok(page.erros.length === 0, 'nenhum erro na página' + (page.erros.length ? ': ' + page.erros.join(' | ') : ''));
    ok((await retrato(page)) === antes, 'nada foi gravado no banco');
    if (w === 1366) { const s = await page.evaluate(() => ['POSTO EXEMPLO LTDA', 'CIDADE EXEMPLO - PI', 'FRETE CIDADE/MA', 'ABC1D23', 'DAS SIMPLES NACIONAL', 'PAGAMENTO DAS PEÇAS', 'DIESEL S10', 'Já normal S10', 'PIX'].map(JB_LISTAS_V343.nome).join('|'));
      ok(s === 'Posto Exemplo LTDA|Cidade Exemplo - PI|Frete Cidade/MA|ABC1D23|DAS Simples Nacional|Pagamento das Peças|Diesel S10|Já normal S10|PIX', 'siglas, estados, placa e S10 preservados (' + s + ')'); }
    await page.context().close();
  }
  console.log('\nCELULAR (390)'); const cel = await abrir({ width: 390, height: 844 }, true);
  for (const r of ['movCombustivel', 'fpagar']) { await ir(cel, r); if (FOTOS) await cel.screenshot({ path: join(FOTOS, `v343-cel-${r}.png`) });
    ok(await cel.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('#conteudo table.lc>tbody>tr')].every((t) => t.scrollWidth <= t.clientWidth + 1)), `${r}: cabe na tela do celular, sem rolar para o lado`); }
  ok(cel.erros.length === 0, 'nenhum erro no celular');
} catch (e) { console.error(e); falhas++; } finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} conferência(s) falharam` : '\nTudo certo: todas as conferências passaram'); process.exit(falhas ? 1 : 0);
