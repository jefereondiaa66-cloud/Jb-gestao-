#!/usr/bin/env node
// Teste da V283 · Produção no padrão da planilha diária: módulos Enforna, Desenforna, Embarcado, Tijolos prontos (paletes) e
// Relatório diário, no programa REAL (saida/claude.html), com banco simulado e nomes inventados. FOTOS=pasta guarda as telas.
// Uso: node scripts/construir.mjs && node scripts/testar-producao-v283.mjs
import { writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { gerarDadosSinteticos } from './lib/dados-sinteticos.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
if (!existsSync(join(RAIZ, 'saida/claude.html'))) { console.log('✘ falta saida/claude.html (rode node scripts/construir.mjs)'); process.exit(1); }

const http = createServer((rq, res) => {
  const u = decodeURIComponent(rq.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;

const DONO = 'u_DONO';
const hojeIso = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);   // hora de Brasília
const mes = hojeIso.slice(0, 7);
const d = (n) => `${mes}-${String(n).padStart(2, '0')}`;
const DOCS = gerarDadosSinteticos(1, 7).filter((x) => x[0] !== 'prodFab');
{
  const R = { criadoEm: d(1) + 'T12:00:00.000Z', criadoPor: DONO };
  DOCS.push(['locais', 'fz-1', { id: 'fz-1', nome: 'Forno Z1', tipo: 'Forno', setor: 'lenha', situacao: 'Ativo', capacidade: 60, ...R }]);
  const it = [
    { id: 'm1', tipo: 'maromba', data: d(1), turno: '1º turno', operador: 'Op', situacao: 'Confirmado', grades: 58, porGrade: 1000, incompleta: 0, perdas: 0, ...R },
    { id: 'e1', tipo: 'fornada', data: d(1), hora: '08:00', numero: 1, fornoId: 'fz-1', quantidade: 58000, situacao: 'Em queima', confirmacao: 'Confirmada', responsavel: 'A', ...R },
    { id: 'd1', tipo: 'desenforna', data: d(1), hora: '10:00', fornoId: 'fz-1', fornadaId: 'e1', total: 56000, primeira: 55000, segunda: 1000, quebrados: 0, trincados: 0, outras: 0, situacao: 'Confirmado', responsavel: 'B', fimDes: 'nao', ...R },
    { id: 'c0', tipo: 'pronto', mov: 'Contagem inicial', data: d(1), hora: '00:00', contado1: 0, contado2: 0, delta: 0, responsavel: 'X', ...R }];
  DOCS.push(['prodFab', mes + '-s0', { chave: mes + '-s0', items: Object.fromEntries(it.map((x) => [x.id, x])) }]);
}

const iniciar = ({ codigo, docs, dono }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: [dono] }); docs.forEach(([c, i, x]) => srv.estado.gravarDireto(c, i, x)); window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: dono, name: 'Dono Teste', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => dono, isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries((ids || []).map((i) => [i, { name: 'Usuário ' + i }])) };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : null) };
};

const browser = await chromium.launch();
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const esperar = (page, ms) => page.waitForTimeout(ms || 500);
const ir = async (page, h) => { await page.evaluate((x) => JBNAV.ir(x), h); await esperar(page, 700); };
const txt = (page, sel) => page.evaluate((s) => ((document.querySelector(s) || {}).innerText || '').replace(/[  ]/g, ' '), sel);
const cabe = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 2);
const registroNoBanco = (page, id) => page.evaluate((id) => { for (const [k, v] of window.__srv.estado.docs.entries()) { if (!/^prodFab\//.test(k)) continue; const x = v.dados && v.dados.items && v.dados.items[id]; if (x) return x; } return null; }, id);

try {
  for (const [nome, vp] of [['computador', { width: 1366, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
    console.log(`  · ${nome}`);
    const ctx = await browser.newContext({ locale: 'pt-BR', viewport: vp, timezoneId: 'America/Fortaleza' });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(String(e && e.message)));
    await page.addInitScript(iniciar, { codigo: servidorFalso, docs: DOCS, dono: DONO });
    await page.goto(base + '/saida/claude.html');
    await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 90000 });
    await esperar(page, 600);

    const foto = async (n) => { if (process.env.FOTOS) await page.screenshot({ path: join(process.env.FOTOS, nome + '-' + n + '.png') }); };
    await ir(page, '#/setor-producao');
    const abas = await page.evaluate(() => [...document.querySelectorAll('.sv-abas .dir-aba')].map((a) => a.textContent.trim()));
    ok(['Relatório diário', 'Maromba', 'Secador', 'Enforna', 'Queima', 'Desenforna', 'Tijolos prontos', 'Embarcado'].every((x) => abas.includes(x)), 'módulos: ' + abas.join(' | '));
    ok(/Embarcado/.test(await txt(page, '.v265-etapas')), 'Painel geral: o fluxo termina no Embarcado');
    const bm = await page.evaluate(() => { const b = [...document.querySelectorAll('button,a')].find((x) => /^M[óo]dulos$/.test(x.textContent.trim()) && x.offsetParent); if (b) b.click(); return !!b; });
    await esperar(page, 600); await foto('modulos'); if (bm) { await page.keyboard.press('Escape'); await esperar(page, 300); }

    /* embarque pelo formulário */
    await ir(page, '#/pembarque/novo'); await page.waitForSelector('#camada [data-acao="salvar"]', { timeout: 8000 });
    await page.fill('#camada #c_caminhao', 'Motorista Um'); await page.fill('#camada #c_milheiros', '13'); await page.fill('#camada #c_data', d(1)); await esperar(page, 300); await foto('embarque-form');
    await page.click('#camada [data-acao="salvar"]'); await esperar(page, 1500);
    const e1 = await page.evaluate(() => { const r = DATA.pembarque[0]; const p = PRODUCAO_SETOR.pronto(); return r ? { id: r.id, q: r.quantidade, mov: r.mov, tipo: r.tipo, s: p.saldo1, n: DATA.pembarque.length } : null; });
    ok(e1 && e1.q === 13000 && e1.mov === 'Saída' && e1.s === 42000, 'embarque de 13 milheiros gravado e baixado do pátio: ' + JSON.stringify(e1));
    const bd = e1 && await registroNoBanco(page, e1.id); ok(!!bd && bd.tipo === 'pronto' && bd.embarque === true, 'gravado no banco central');
    const outros = await page.evaluate(async (x) => { const g = async (mod, o) => gravarRegistro(mod, { ...MODS[mod].padrao(), id: novoId(), ...o }, null, true);
      await g('pembarque', { data: x, caminhao: 'motorista um', milheiros: 4.5 }); await g('pembarque', { data: x, caminhao: 'Caminhão Dois', milheiros: 13, qualidade: '1ª qualidade' });
      const s = PRODUCAO_SETOR.pronto().saldo1; await g('ppatio', { data: x, abobada1: 40, continuo1: 116, abobada2: 8, continuo2: 4 });
      return { emb: DATA.pembarque.length, pat: DATA.ppatio.length, antes: s, depois: PRODUCAO_SETOR.pronto().saldo1, q: DATA.ppatio[0].quantidade, pr: DATA.pprontomov.length }; }, d(1));
    ok(outros.emb === 3 && outros.pat === 1 && outros.q === 84000 && outros.antes === outros.depois, 'contagem de paletes (84.000) guardada sem mexer no saldo: ' + JSON.stringify(outros));
    const val = await page.evaluate(() => [MODS.pembarque.validar({ id: 'x', data: hoje(), milheiros: 13000, qualidade: '1ª qualidade', caminhao: 'a' }).milheiros, MODS.pembarque.validar({ id: 'x', data: hoje(), milheiros: 100, qualidade: '1ª qualidade', caminhao: 'a' })._aviso]);
    ok(/milheiros/.test(val[0]) && /negativo/.test(val[1]), 'avisa quem digita tijolos no lugar de milheiros e quando o pátio não tem saldo (sem travar)');

    await ir(page, '#/pembarque'); await esperar(page, 500); const te = await txt(page, '#svCorpo');
    ok(/30\.500/.test(te) && /Motorista Um/i.test(te) && /17\.500/.test(te), 'Embarcado: total 30.500 e as duas viagens do mesmo motorista somadas (17.500)'); ok(await cabe(page), 'Embarcado cabe na tela'); await foto('embarcado');
    await ir(page, '#/ppronto'); ok(/84\.000/.test(await txt(page, '.v283-pat')) && await cabe(page), 'Tijolos prontos com os paletes do pátio'); await foto('prontos');
    await ir(page, '#/pfornadas'); await foto('enforna'); await ir(page, '#/pdesenf'); await foto('desenforna');
    await ir(page, '#/movProducao'); await page.click('[data-mvgr="emb"]'); await esperar(page, 400);
    ok(/Embarque/.test(await txt(page, '#svCorpo')), 'Movimentações: filtro Embarcado');
    await ir(page, '#/pembarque/' + e1.id); await esperar(page, 900); await foto('comprovante');
    ok(await page.evaluate(() => /13\.000/.test(document.body.innerText) && /Motorista Um/i.test(document.body.innerText)), 'tocar no embarque abre o comprovante'); await ir(page, '#/setor-producao');

    /* relatório diário */
    await ir(page, '#/pdiario'); await page.fill('[data-data]', d(1)); await page.dispatchEvent('[data-data]', 'change'); await esperar(page, 400);
    const tr = await txt(page, '#svCorpo .v283-f');
    ok(['58.000', '56.000', '20.000', '78.000', '84.000', '17.500', '30.500', 'MOTORISTA UM', 'PROJEÇÃO', 'MÉDIA/DIA'].every((x) => tr.includes(x)) && await cabe(page), 'Relatório diário com as contas da planilha'); await foto('diario');
    const dz = await page.evaluate(() => [PROD_V283.diasEntreP('2026-12-01', '2026-12-21'), PROD_V283.diasEntreP('2026-12-01', '2026-12-31')]);
    ok(dz[0] === 16.5 && dz[1] === 24, 'dias da planilha de dezembro: 16,5 até o dia 21 e 24 no mês (' + dz.join(' e ') + ')');
    await page.evaluate((x) => { const D = PROD_V283.docDiario(x); D.respRel = 'Teste'; verDoc(D); }, d(1)); await esperar(page, 900);
    ok(await page.evaluate(() => !!document.querySelector('#fvdDoc .v283-f') && !!document.querySelector('#dxPdf')), 'visualizar: a folha com Imprimir, Exportar PDF e Compartilhar'); await foto('documento');
    if (process.env.LIBS) { /* bibliotecas locais: gera o PDF e o Excel de verdade */
      for (const f of process.env.LIBS.split(',')) await page.addScriptTag({ path: f });
      const arq = await page.evaluate(async (x) => { const D = PROD_V283.docDiario(x); D.respRel = 'Teste'; const s = (b) => { let r = ''; new Uint8Array(b).forEach((c) => { r += String.fromCharCode(c); }); return btoa(r); };
        const pdf = s(pdfDoDoc(D).output('arraybuffer')); let xl = null; const s0 = salvarArquivo; salvarArquivo = async (n, b) => { xl = await b.arrayBuffer(); return true; }; await PROD_V283.excelDiario(x); salvarArquivo = s0; return { pdf, xl: xl && s(xl) }; }, d(1));
      ok(arq.pdf.length > 2000 && arq.xl && arq.xl.length > 2000, 'PDF e Excel gerados');
      if (process.env.FOTOS) { writeFileSync(join(process.env.FOTOS, 'r.pdf'), Buffer.from(arq.pdf, 'base64')); writeFileSync(join(process.env.FOTOS, 'r.xlsx'), Buffer.from(arq.xl, 'base64')); }
    }
    const rel = await page.evaluate(() => ['rp_mov_dia', 'rp_embarque'].map((id) => PRODUCAO_SETOR.RELS_P.find((x) => x.id === id).b({ ini: hoje().slice(0, 8) + '01', fim: hoje() }).rows.length));
    ok(rel[0] === 1 && rel[1] === 3, 'relatórios dia a dia e por caminhão');
    /* cancelar com motivo devolve ao pátio */
    const can = await page.evaluate(async (id) => { const r = DATA.pembarque.find((x) => x.id === id); const a = PRODUCAO_SETOR.pronto().saldo1; await gravarRegistro('pembarque', { ...r, cancelado: true, motivoCancelamento: 'teste' }, r, false); return { a, b: PRODUCAO_SETOR.pronto().saldo1, n: DATA.pembarque.length }; }, e1.id);
    ok(can.b - can.a === 13000 && can.n === 2, 'embarque cancelado volta para o pátio');

    ok(erros.length === 0, 'sem erro de JavaScript' + (erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
} catch (e) { console.error(e); falhas++; }
await browser.close(); http.close();
console.log(falhas ? `\n${falhas} falha(s).` : '\nProdução no padrão da planilha (V283): tudo certo.');
process.exit(falhas ? 1 : 0);
