#!/usr/bin/env node
// Teste de ponta a ponta da V344: nome digitado todo em maiúscula sai com a escrita dos outros na janela do comprovante, no cupom, na folha A4,
// no Word, no Excel e nas tabelas dos relatórios; títulos, totais, razão social, contratos e o que está gravado não mudam (pedido do Jeferson, 26/12/2026).
// No navegador, com o programa REAL (saida/claude.html) e o banco central simulado. Dados fictícios; confere no fim que nada foi gravado.
// Uso: node scripts/construir.mjs && node scripts/testar-nomes-documentos-v344.mjs     (o PDF e o Excel de verdade entram se JB_LIBS apontar para jspdf e xlsx)
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const lib = (n) => { for (const b of [RAIZ, process.cwd(), process.env.JB_LIBS || '']) { const p = b && join(b, 'node_modules', n); if (p && existsSync(p)) return readFileSync(p, 'utf8'); } return ''; };
const LIBS = { pdf: lib('jspdf/dist/jspdf.umd.min.js'), tab: lib('jspdf-autotable/dist/jspdf.plugin.autotable.min.js'), xls: lib('xlsx/dist/xlsx.full.min.js') };
const d0 = new Date(), M = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}`, D1 = M + '-01';
const cr = { criadoEm: D1 + 'T10:00:00.000Z', criadoPor: 'u_DONO' };
const tit = (n, desc, ben, v) => ({ id: 't' + n, tipo: 'titulo', numero: n, data: D1, descricao: desc, categoria: 'Combustível para entrega', setorOrigem: 'Setor de Combustível', beneficiarioTipo: 'Outro', beneficiario: ben, valor: v, vencimento: D1, formaPrevista: 'Dinheiro', pagamentos: [], situacao: 'Aprovado', ...cr });
const fin = { t387: tit(387, 'COMBUSTÍVEL (50% DE FRETE + COMBUSTÍVEL)', 'FULANO DE TAL', 1226), t386: tit(386, 'ABASTECIMENTO - CARRO TESTE', 'POSTO EXEMPLO', 567.48), t385: tit(385, 'Lavagem do carro', 'Maria de Teste', 50) };
const DOCS = [
  ['acesso', 'u_DONO', { id: 'u_DONO', nome: 'Usuário de Teste', papel: 'admin', ativo: true }],
  ['config', 'aparencia', { id: 'aparencia', dono: 'u_DONO', vidroTodos: true, tema: JSON.stringify({ m: 'claro', p: 'azulclaro', v: 'cc' }), versao: { menu: 'simples', modelo: 'm3', visual3: 'cc', compacto: false } }],
  ['config', 'empresa', { empresa: { razao: 'EMPRESA EXEMPLO LTDA', cnpj: '11.222.333/0001-81', cidade: 'Cidade Exemplo/MA' } }],
  ['fornecedores', 'f1', { id: 'f1', setor: 'lenha', nome: 'MADEIREIRA EXEMPLO', tipoPessoa: 'Física', situacao: 'Ativo', ...cr }],
  ['fin', M + '-s0', { chave: M + '-s0', items: fin }],
];
const http = createServer((q, r) => { const p = join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); r.end(readFileSync(p)); });
await new Promise((r) => http.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch(); let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const retrato = (page) => page.evaluate(() => { const o = {}; window.__srv.estado.docs.forEach((d, k) => { if (!/^diagnostico\b/.test(k)) o[k] = JSON.stringify(d.dados); }); return JSON.stringify(o); });
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(({ codigo, docs }) => {
    const srv = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')')({ admins: ['u_DONO'], fiscal: () => ({ status: 503, corpo: {} }) }); docs.forEach(([c, i, d]) => srv.estado.gravarDireto(c, i, d)); window.__srv = srv;
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: 'u_DONO', name: 'Usuário de Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
  }, { codigo: servidorFalso, docs: DOCS });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado === true && (DATA.fTitulos || []).length > 2 && document.documentElement.classList.contains('vis-vc'), null, { timeout: 40000 });
  for (const c of Object.values(LIBS)) if (c) await page.addScriptTag({ content: c });
  const antes = await retrato(page);
  const CAPS = /FULANO DE TAL|POSTO EXEMPLO|COMBUSTÍVEL \(50|ABASTECIMENTO - CARRO/;

  console.log('Comprovante');
  await page.evaluate(() => JBNAV.ir('#/movCombustivel')); await page.waitForTimeout(1300);
  await page.evaluate(() => [...document.querySelectorAll('#conteudo table.lc tbody tr')].find((r) => /387/.test(r.textContent)).click()); await page.waitForTimeout(800);
  const jan = await page.evaluate(() => document.querySelector('.cpv-papel').textContent);
  ok(jan.includes('Fulano de Tal') && jan.includes('Combustível (50% de Frete + Combustível)') && !CAPS.test(jan), 'janela que abre ao tocar: nomes com a escrita normal');
  ok(/EMPRESA EXEMPLO LTDA/.test(jan) && /COMPROVANTE DE MOVIMENTAÇÃO|COMPROVANTE/.test(jan), 'razão social e título continuam em maiúscula');
  await page.evaluate(() => document.querySelector('[data-cpv-doc]').click()); await page.waitForTimeout(900);
  const cup = await page.evaluate(() => document.querySelector('.cupom').textContent);
  ok(cup.includes('Combustível (50% de Frete + Combustível)') && !CAPS.test(cup), 'cupom: nomes com a escrita normal');
  const a4 = await page.evaluate(() => { const D = JB_MOV.docMov(JB_MOV.montar('combustivel').find((r) => /387/.test(r.doc || ''))); const t = (h) => { const e = document.createElement('div'); e.innerHTML = h.replace(/<style[\s\S]*?<\/style>/g, ''); return e.textContent; }; return { a4: t(htmlDoc(D)), word: t(wordDoc(D)), orig: JSON.stringify(D.quadros) }; });
  ok(a4.a4.includes('Fulano de Tal') && !CAPS.test(a4.a4) && a4.a4.includes('COMPROVANTE DE MOVIMENTAÇÃO'), 'folha A4: nomes com a escrita normal, título igual');
  ok(a4.word.includes('Fulano de Tal') && !CAPS.test(a4.word), 'Word: nomes com a escrita normal');
  ok(/FULANO DE TAL/.test(a4.orig), 'o documento original não é alterado (só a cópia desenhada)');

  console.log('Relatórios');
  const R = await page.evaluate(() => {
    const cols = [{ k: 'q', l: 'Beneficiário' }, { k: 'd', l: 'Descrição' }, { k: 'r', l: 'Razão social' }, { k: 's', l: 'Situação' }, { k: 'v', l: 'Valor', t: 'moeda' }];
    const rows = [{ q: 'FULANO DE TAL', d: 'ABASTECIMENTO - CARRO TESTE', r: 'POSTO EXEMPLO', s: 'PAGO', v: 10 }, { q: 'FULANO DE TAL, POSTO EXEMPLO', d: 'Lavagem do carro', r: '', s: 'EM ABERTO', v: 5 }, { q: 'TOTAL GERAL', v: 15 }];
    const D = exportar('ver', 'teste', cols, rows, 'Relatório de teste', { devolver: true }); const e = document.createElement('div'); e.innerHTML = htmlDoc(D);
    return { cel: [...e.querySelectorAll('.fvd-tb tbody tr')].map((t) => [...t.cells].map((c) => c.textContent)), tit: e.querySelector('.fvd-tit').textContent, linhas: JB_NOMES_DOC.linhas(cols, rows), rows };
  });
  const c0 = R.cel.find((l) => l.includes('PAGO')) || [], c1 = R.cel.find((l) => l.includes('EM ABERTO')) || [];
  ok(c0[0] === 'Fulano de Tal' && c0[1] === 'Abastecimento - Carro Teste' && c1[0] === 'Fulano de Tal, Posto Exemplo', 'tabela do relatório: nomes com a escrita normal, também dois nomes no mesmo campo');
  ok(c0[2] === 'POSTO EXEMPLO' && c0[3] === 'PAGO' && R.cel.some((l) => l[0] === 'TOTAL GERAL') && /RELATÓRIO/.test(R.tit), 'razão social, situação, TOTAL GERAL e título não mudam');
  ok(R.linhas[0].q === 'Fulano de Tal' && R.linhas[0].r === 'POSTO EXEMPLO' && R.rows[0].q === 'FULANO DE TAL', 'Excel: linhas copiadas com os nomes normais, sem mexer nas originais');
  const arq = await page.evaluate(async (tem) => { const out = {}; const s0 = salvarArquivo; salvarArquivo = async (n, b) => { out[n.split('.').pop()] = n.endsWith('xlsx') ? XLSX.utils.sheet_to_csv(XLSX.read(await b.arrayBuffer()).Sheets['Relatório']) : await b.text(); return true; };
    const cols = [{ k: 'q', l: 'Beneficiário' }, { k: 'v', l: 'Valor', t: 'moeda' }], rows = [{ q: 'POSTO EXEMPLO', v: 10 }]; await exportar('csv', 'teste', cols, rows, 'Teste'); if (tem) await exportar('xlsx', 'teste', cols, rows, 'Teste'); await new Promise((r) => setTimeout(r, 300)); salvarArquivo = s0; return out; }, !!LIBS.xls);
  ok(/POSTO EXEMPLO/.test(arq.csv || ''), 'CSV (arquivo para outro sistema) sai como foi digitado');
  if (LIBS.xls) ok(/Posto Exemplo/.test(arq.xlsx || '') && !/POSTO EXEMPLO/.test(arq.xlsx), 'planilha do Excel de verdade com os nomes normais');
  if (LIBS.pdf && LIBS.tab) { const p = await page.evaluate(() => { const D = JB_MOV.docMov(JB_MOV.montar('combustivel').find((r) => /386/.test(r.doc || ''))); garantirCupom(D); const T = []; const P = jspdf.jsPDF.API, t0 = P.text; const espia = (d) => { }; const o = window.jspdf.jsPDF; window.jspdf = { ...window.jspdf, jsPDF: function (x) { const d = new o(x); const t = d.text.bind(d); d.text = (s, ...a) => { T.push([].concat(s).join(' ')); return t(s, ...a); }; return d; } }; window.jspdf.jsPDF.API = o.API; pdfDoc(D); const f = T.join('\n'); T.length = 0; pdfCupom(D.cupom, 80); return { f, c: T.join('\n') }; });
    ok(/Posto Exemplo/.test(p.f) && !/POSTO EXEMPLO/.test(p.f) && /Abastecimento - Carro/.test(p.c), 'PDF da folha A4 e do cupom com os nomes normais'); }

  console.log('O que fica de fora');
  const F = await page.evaluate(() => { const mk = (tipo) => { const D = baseRel(tipo, '', []); D.quadros = [{ rot: 'CONTRATADO', campos: [['Nome', 'FULANO DE TAL', 1]] }]; const e = document.createElement('div'); e.innerHTML = htmlDoc(D); return e.textContent; };
    return { contrato: mk('CONTRATO DE PRESTAÇÃO DE SERVIÇOS'), termo: mk('TERMO DE RESPONSABILIDADE'), rec: mk('RECIBO DE PAGAMENTO'), obs: JB_NOMES_DOC.valor('FULANO DE TAL', 'Observações'), livre: JB_NOMES_DOC.valor('LANÇAMENTO CANCELADO', 'Aviso'), pagoa: JB_NOMES_DOC.valor('Pago a FULANO DE TAL em 02/12') }; });
  ok(/FULANO DE TAL/.test(F.contrato) && /FULANO DE TAL/.test(F.termo) && /Fulano de Tal/.test(F.rec), 'contrato e termo ficam como foram escritos; recibo segue o padrão');
  ok(F.obs === 'FULANO DE TAL' && F.livre === 'LANÇAMENTO CANCELADO' && F.pagoa === 'Pago a Fulano de Tal em 02/12', 'observação e texto do sistema não mudam; nome no meio da frase muda');
  ok(!erros.length, 'nenhum erro na página' + (erros.length ? ': ' + erros.join(' | ') : ''));
  ok((await retrato(page)) === antes && await page.evaluate(() => DATA.fTitulos.some((t) => t.beneficiario === 'FULANO DE TAL')), 'nada foi gravado: o cadastro continua como foi digitado');
} catch (e) { console.error(e); falhas++; } finally { await browser.close(); http.close(); }
console.log(falhas ? `\n${falhas} conferência(s) falharam` : '\nTudo certo: todas as conferências passaram'); process.exit(falhas ? 1 : 0);
