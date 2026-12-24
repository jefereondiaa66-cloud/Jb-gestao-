#!/usr/bin/env node
// Teste do passo 3 (jbcore 12, 23/12/2026): dois aparelhos criando o MESMO bloco no mesmo instante, em TODOS os setores.
// Programa REAL (saida/claude.html), dois aparelhos, um banco simulado só (fora das páginas), dados fictícios.
//
// Para cada coleção guardada em blocos (as que o programa registra em BUCKET), os dois aparelhos gravam o primeiro
// lançamento de um mês (ou dia) que ainda não existe. Uma "barreira" segura a leitura do bloco até os dois chegarem:
// cada um vê que o bloco não existe e só então os dois criam. Confere que:
//   · os DOIS lançamentos ficam no banco, cada um como foi digitado, num bloco só;
//   · nenhum aparelho fica com gravação presa nem com erro;
//   · cada aparelho passa a ter o lançamento do outro, sem recarregar a página.
//
// JB_BANCO_DE_ANTES=1 roda com o banco da jbcore 11 (regra só no Almoxarifado), para provar que o roteiro enxerga o
// defeito: nesse banco, fora do Almoxarifado, sobra um lançamento só e o roteiro reprova.
//
// Uso (um teste por vez; a máquina é pequena):
//   node scripts/construir.mjs && node scripts/testar-criacao-junta-setores.mjs
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { criarServidorFalso } from './lib/servidor-falso.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const DE_ANTES = process.env.JB_BANCO_DE_ANTES === '1';

let falhas = 0, total = 0;
const ok = (c, m) => { total++; console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) falhas++; };
const nota = (m) => console.log(`  • (nota) ${m}`);
const titulo = (t) => console.log('\n' + t);

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!p.startsWith(RAIZ) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch();
const erros = [];

/* o banco simulado, um só para os dois aparelhos. Sem opções ele tem a regra do banco de verdade depois da jbcore 12 */
const srv = criarServidorFalso(Object.assign({ admins: ['u_A', 'u_B'] }, DE_ANTES ? { emBlocos: ['alm'] } : {}));
['u_A', 'u_B'].forEach((u) => srv.estado.gravarDireto('acesso', u, { id: u, nome: 'Usuário ' + u, papel: 'admin', ativo: true }));

/* a ponte: todas as chamadas dos dois aparelhos passam por aqui; a barreira segura a LEITURA de um bloco até os dois chegarem */
const decodificar = (q) => [...String(q || '').matchAll(/convert_from\(decode\('([A-Za-z0-9+/=]*)','base64'\),'UTF8'\)/g)].map((m) => Buffer.from(m[1], 'base64').toString('utf8'));
/* cada bloco testado tem a SUA barreira (com o seu próprio prazo de 5 s): o prazo de um bloco que já passou não pode
   marcar "liberado por tempo" no bloco seguinte */
let barreira = { col: null, chave: null, n: 0, soltar: null, espera: null, porTempo: false };
const armar = (col, chave) => {
  const esta = { col, chave, n: 0, soltar: null, espera: null, porTempo: false };
  esta.espera = new Promise((r) => { esta.soltar = r; setTimeout(() => { if (esta.n < 2) esta.porTempo = true; r(); }, 5000); });
  barreira = esta;
};
const ponte = async (c) => c.exposeBinding('__srvCall', async (_src, s, f, e) => {
  const q = (e && e.query) || '';
  const b = barreira;
  if (b.chave && /from public\.docs d where d\.colecao = /.test(q)) { const [col, id] = decodificar(q); if (col === b.col && id === b.chave) { b.n++; if (b.n >= 2) b.soltar(); await b.espera; } }
  try { return { r: await srv.mcp.callTool(s, f, e) }; } catch (err) { return { err: { message: err.message, code: err.code, retryable: err.retryable } }; }
});

async function abrir(ctx, uid) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erros.push(uid + ': ' + String(e && e.stack || e.message).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load|_blob/.test(m.text())) erros.push(uid + ' console: ' + m.text().slice(0, 300)); });
  page.on('dialog', (d) => d.accept());
  await page.addInitScript(({ uid }) => {
    const mcp = { callTool: async (s, f, e) => { const x = await window.__srvCall(s, f, e); if (x && x.err) { const er = new Error(x.err.message); er.code = x.err.code; er.retryable = x.err.retryable; throw er; } return x.r; } };
    const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
    const user = { me: async () => ({ id: uid, name: 'Usuário ' + uid, avatarUrl: '', isOwner: true, canEdit: true }), id: async () => uid, isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: '' }])) };
    const leitor = { ler: async () => ({ texto: '{}' }) };
    window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? mcp : n === 'leitor' ? leitor : null) };
  }, { uid });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado, null, { timeout: 30000 });
  return page;
}

try {
  titulo('Dois aparelhos criando o mesmo bloco no mesmo instante, setor por setor' + (DE_ANTES ? '  [BANCO DA JBCORE 11: regra só no Almoxarifado]' : ''));
  const ctxA = await browser.newContext({ viewport: { width: 1100, height: 800 } }), ctxB = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  for (const c of [ctxA, ctxB]) { await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); await ponte(c); }
  const A = await abrir(ctxA, 'u_A'), B = await abrir(ctxB, 'u_B');

  /* as coleções em blocos que o PROGRAMA conhece (as dos setores; a trilha ccAuditoria tem gravação própria e é
     conferida no verificar.mjs e no ensaio do banco de verdade) */
  const colecoes = await A.evaluate(() => Object.keys(BUCKET).map((c) => ({ col: c, tipo: BUCKET[c], partes: PARTES[c] || 0, campo: CAMPO_DATA[c] || 'data' })));
  const noBanco = srv.estado.todosOsBlocos || [];
  ok(colecoes.length >= 20, `o programa guarda ${colecoes.length} coleções em blocos: ${colecoes.map((c) => c.col).join(', ')}`);
  const semRegra = colecoes.map((c) => c.col).filter((c) => !noBanco.includes(c));
  ok(semRegra.length === 0, `toda coleção em blocos do programa está na lista em que o banco aplica a regra (fora da lista: ${semRegra.join(', ') || 'nenhuma'})`);

  const itensDo = (col, chave) => { const d = srv.estado.docs.get(col + '/' + chave); return d ? (d.dados.items || {}) : {}; };
  const esperarServidor = async (fn, t = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < t) { if (fn()) return true; await new Promise((r) => setTimeout(r, 80)); } return false; };
  const MES = '2025-03', DIA = '2025-03-10';
  let juntou = 0, perdeu = 0;

  for (const c of colecoes) {
    /* dois códigos que caem na MESMA parte do mesmo mês (ou no mesmo dia), calculados pela função do próprio programa */
    const plano = await A.evaluate(({ c, DIA, MES }) => {
      const valor = (CAMPO_DATA[c.col] === 'competencia') ? MES : (CAMPO_DATA[c.col] === 'ts' ? DIA + 'T12:00:00.000Z' : DIA);
      const rec = (id) => ({ id, [c.campo]: valor });
      const chave = chaveBucket(c.col, rec('zzA1'));
      let idB = null; for (let k = 1; k < 2000 && !idB; k++) { if (chaveBucket(c.col, rec('zzB' + k)) === chave) idB = 'zzB' + k; }
      return { chave, idA: 'zzA1', idB, valor };
    }, { c, DIA, MES });
    if (!plano.idB) { ok(false, `${c.col}: não achei dois códigos na mesma parte`); continue; }
    if (srv.estado.docs.get(c.col + '/' + plano.chave)) { ok(false, `${c.col}: o bloco ${plano.chave} já existia antes do teste`); continue; }

    armar(c.col, plano.chave);
    const gravarNo = (pg, id, nome, n) => pg.evaluate(async ({ col, campo, valor, id, nome, n }) => {
      try { await gravar(col, { id, [campo]: valor, descricao: nome, nome, valor: n, quantidade: n, obs: 'teste de criação ao mesmo tempo', criadoEm: new Date().toISOString(), criadoPor: APP.uid }, null); return 'ok'; }
      catch (e) { return 'erro: ' + (e && e.message); }
    }, { col: c.col, campo: c.campo, valor: plano.valor, id, nome, n });
    const [ra, rb] = await Promise.all([gravarNo(A, plano.idA, 'Lançamento do aparelho A', 10), gravarNo(B, plano.idB, 'Lançamento do aparelho B', 20)]);
    await esperarServidor(() => [plano.idA, plano.idB].every((i) => itensDo(c.col, plano.chave)[i]), 3000);
    await new Promise((r) => setTimeout(r, 300));
    const it = itensDo(c.col, plano.chave), doc = srv.estado.docs.get(c.col + '/' + plano.chave);
    const quantos = [plano.idA, plano.idB].filter((i) => it[i]).length;
    const juntos = barreira.n >= 2 && !barreira.porTempo;
    const inteiros = !!(it[plano.idA] && it[plano.idA].descricao === 'Lançamento do aparelho A' && it[plano.idA].valor === 10 && it[plano.idB] && it[plano.idB].descricao === 'Lançamento do aparelho B' && it[plano.idB].valor === 20);
    /* cada aparelho passa a ter o lançamento do outro na cópia dele (a que as telas usam), sem recarregar */
    const veDois = (pg) => pg.evaluate(async ({ col, chave, ids }) => {
      try { JB_CORE_PONTE.api.sincronizar(); } catch (e) {}
      const t0 = Date.now(); let tem = [];
      while (Date.now() - t0 < 8000) {
        const g = await APP.db.doc(col + '/' + chave).get(); tem = g.exists ? Object.keys(g.data().items || {}) : [];
        if (ids.every((i) => tem.includes(i))) return true;
        await new Promise((r) => setTimeout(r, 120));
      }
      return tem.filter((i) => ids.includes(i)).join(',') || 'nenhum';
    }, { col: c.col, chave: plano.chave, ids: [plano.idA, plano.idB] });
    const va = quantos === 2 ? await veDois(A) : '-', vb = quantos === 2 ? await veDois(B) : '-';
    /* o programa também grava por conta própria (registro de uso, trilha): espera a fila esvaziar antes de olhar, até 4 s */
    const quieto = (pg) => pg.evaluate(async () => { const t0 = Date.now(); while (Date.now() - t0 < 4000) { const e = APP.central.estado(); if (e.pendentes === 0) return e; await new Promise((r) => setTimeout(r, 100)); } return APP.central.estado(); });
    const estA = await quieto(A), estB = await quieto(B);
    const limpo = estA.pendentes === 0 && estB.pendentes === 0 && estA.falhas.length === 0 && estB.falhas.length === 0;
    if (quantos === 2) juntou++; else perdeu++;
    ok(juntos && quantos === 2 && ra === 'ok' && rb === 'ok' && inteiros && doc && doc.versao === 2 && va === true && vb === true && limpo,
      `${c.col} (bloco ${plano.chave}): os dois chegaram juntos à criação (${barreira.n} leituras${barreira.porTempo ? ', LIBERADO POR TEMPO' : ''}); ficaram ${quantos} de 2 no banco, ` +
      `versão ${doc ? doc.versao : '-'}, cada um como foi digitado: ${inteiros ? 'sim' : 'NÃO'}; aparelho A vê os dois: ${va === true ? 'sim' : va}; B: ${vb === true ? 'sim' : vb}; ` +
      `respostas ${ra}/${rb}; presas ${estA.pendentes}/${estB.pendentes}; erros ${estA.falhas.length}/${estB.falhas.length}`);
  }
  barreira = { col: null, chave: null, n: 0, soltar: null, espera: null, porTempo: false };
  ok(perdeu === 0, `em ${juntou} de ${colecoes.length} coleções os dois lançamentos ficaram; em ${perdeu} um deles se perdeu`);
  ok(erros.length === 0, `nenhum erro nas telas dos dois aparelhos durante o teste (${erros.length}${erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''})`);
  nota('o banco simulado não tem as regras próprias de cada setor (ponto, refeições, numeração): essas foram conferidas no banco de verdade, em transação desfeita no fim (docs/criacao-ao-mesmo-tempo-setores.md)');
  await ctxA.close(); await ctxB.close();
} catch (e) { ok(false, 'erro no roteiro: ' + (e && e.stack || e.message)); }

await browser.close(); http.close();
console.log(`\n${total - falhas} de ${total} conferências passaram.` + (falhas ? ` ${falhas} FALHARAM.` : ' Tudo certo.'));
process.exit(falhas ? 1 : 0);
