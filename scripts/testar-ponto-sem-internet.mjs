#!/usr/bin/env node
// V279 · Marcação do ponto facial sem internet. Dados fictícios; os rostos são as fotos de exemplo da biblioteca face-api.
// O banco das marcações é simulado com as mesmas regras do gatilho seg.ponto_proteger: junta o igual, recusa o diferente (JB409).
// Uso: igual ao testar-ponto-facial.mjs
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const AQUI = dirname(fileURLToPath(import.meta.url));
const fonte = readFileSync(join(AQUI, 'testar-ponto-facial.mjs'), 'utf8');
const corte = fonte.indexOf('const browser = await chromium.launch(');
if (corte < 0) { console.log('não achei a preparação'); process.exit(1); }
const corpo = String.raw`
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 414, height: 860 }, hasTouch: true, isMobile: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await ctx.route(/rosto-1\.7\.15\//, (r) => { const n = r.request().url().split('/').pop(); return r.fulfill({ status: 200, contentType: n.endsWith('.js') ? 'text/javascript' : n.endsWith('.json') ? 'application/json' : n.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', body: readFileSync(join(RAIZ, 'nuvem/rosto', n)) }); });
  let horaServidor = 0;
  await ctx.route(/versao\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { date: new Date(Date.now() + horaServidor).toUTCString() }, body: '{}' }));
  await ctx.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; });
  const page = await ctx.newPage(); const erros = []; page.on('pageerror', (e) => erros.push(e.message));
  await page.addInitScript(iniciar, { codigo: servidorFalso, funcs: FUNCS, quadros });
  const abrir = async () => {
    await page.goto(base + '/saida/claude.html');
    await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.funcionarios.length >= 5, null, { timeout: 60000 });
    await page.evaluate(() => {
      window.JB_NUVEM = {}; window.__rede = window.__rede || 'ok'; let nsr = 100;
      const doc0 = APP.db.doc.bind(APP.db), col = /^ponto(Marcacoes|Eventos)\//, ig = (a, b) => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(b).sort());
      const err = (c) => Object.assign(new Error(c), { code: c });
      const lido = (p) => { const d = window.__srv.estado.docs.get(p); return d ? d.dados : null; };
      const aplicar = (p, novo, inteiro) => { const ant = (lido(p) || {}).items || {}, it = {};
        if (inteiro) for (const k in ant) if (!novo[k]) throw err('JB409');
        for (const k in novo) { const m = ant[k] ? { ...ant[k], ...novo[k] } : { ...novo[k], ...(p.startsWith('pontoMarc') ? { nsr: ++nsr, srv: new Date().toISOString() } : {}) }; if (ant[k] && !ig(ant[k], m)) throw err('JB409'); it[k] = m; }
        const [c, i] = p.split('/'), d = { chave: i, items: { ...ant, ...it } }; window.__srv.estado.gravarDireto(c, i, d);
        const base = 'ponto' + (c === 'pontoMarcacoes' ? 'Marcacoes' : 'Eventos'); const t = DATA[base].filter((x) => !it[x.id]).concat(Object.values(it)); DATA[base] = t; };
      const porta = (f) => async (...a) => { if (window.__rede === 'fora') throw err('unavailable'); if (window.__rede === 'muda') { f(...a); return new Promise(() => {}); } return f(...a); };
      APP.db = { collection: (c) => APP.db0.collection(c), doc: (p) => !col.test(p) ? doc0(p) : { get: async () => ({ exists: !!lido(p), data: () => lido(p) }),
        update: porta((d) => { if (!lido(p)) throw err('invalid_argument'); aplicar(p, d.items); }), set: porta((d) => aplicar(p, d.items, true)) }, db0: APP.db };
      APP.db0 = APP.db.db0;
    });
  };
  const ponto = async () => { await page.evaluate(() => { location.hash = '#/pontoFacial'; }); await page.waitForSelector('#pzReabrir'); await page.click('#pzReabrir'); await page.waitForFunction(() => JB_PONTO.pronta() && JB_PONTO.camera().ligada, null, { timeout: 60000 }); };
  const rosto = (r) => page.evaluate((r) => { window.__cam.rosto = r; }, r);
  const marcs = () => page.evaluate(() => Array.from(window.__srv.estado.docs.values()).filter((d) => d.colecao === 'pontoMarcacoes').flatMap((d) => Object.values(d.dados.items)));
  const evs = (t) => page.evaluate((t) => Array.from(window.__srv.estado.docs.values()).filter((d) => d.colecao === 'pontoEventos').flatMap((d) => Object.values(d.dados.items)).filter((e) => e.tipo === t), t);
  const fila = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('jb-ponto-fila:')).length);
  const texto = (re, ms) => page.waitForFunction((re) => new RegExp(re).test((document.querySelector('.pz') || document.body).innerText), re, { timeout: ms || 20000 }).then(() => true, () => false);
  const marcar = async (r, nome) => { await rosto(r); await page.waitForFunction((n) => { const c = document.getElementById('pzCard'); return c && !c.hidden && c.innerText.includes(n); }, nome, { timeout: 40000 }); await page.click('#pzConf'); };

  await abrir(); await rosto('vazio'); await ponto();
  await page.evaluate(async (ids) => { for (let r = 0; r < 3; r++) { window.__cam.rosto = r; await new Promise((x) => setTimeout(x, 700)); const v = document.querySelector('.pz video'); let m = null;
    for (let i = 0; i < 8 && !(m && m.desc); i++) m = await JB_PONTO.ver(v); const c = JB_PONTO.codificar(m.desc);
    window.__srv.estado.gravarDireto('rostos', ids[r], { id: ids[r], funcionarioId: ids[r], cods: [c, c, c], fotos: 3, ativo: true, termo: { em: new Date().toISOString(), por: 'u_DONO' } }); } window.__cam.rosto = 'vazio'; }, FUNCS.map((f) => f.id));
  await page.waitForTimeout(32000);

  console.log('1. sem internet');
  await ctx.setOffline(true); await page.evaluate(() => { window.__rede = 'fora'; });
  ok(await texto('pode marcar normalmente'), 'a tela avisa que está sem internet e que pode marcar');
  await marcar(0, 'Ana Teste Souza');
  ok(await texto('Ponto guardado. Falta enviar'), 'diz "Ponto guardado. Falta enviar.", e não "registrado"'); await page.waitForTimeout(500); await page.screenshot({ path: join(TELAS, 'semnet-1.png') });
  ok((await fila()) === 1 && (await marcs()).length === 0, 'ficou guardado no aparelho e nada chegou ao banco');
  const em = await page.evaluate(() => JB_PONTO.fila()[0].em);
  ok(await page.evaluate(() => { const c = JB_PONTO.conferir('f1', new Date()); return c.cod === 'duplicada'; }), 'a mesma pessoa em seguida: não repete a marcação');
  ok(await page.evaluate(() => { const st = JB_PONTO.estadoDia('f1', JB_PONTO.fila()[0].data); return !!st.entrada; }), 'a próxima marcação já conta com a entrada guardada (não oferece Entrada de novo)');
  await rosto('vazio'); await page.waitForTimeout(5000); await page.screenshot({ path: join(TELAS, 'semnet-2.png') });

  console.log('2. fechou a página antes de enviar');
  await ctx.setOffline(false); await page.evaluate(() => { window.__rede = 'fora'; }); await page.waitForTimeout(600);
  await abrir(); await page.evaluate(() => { window.__rede = 'fora'; });
  ok((await page.evaluate(() => JB_PONTO.fila().length)) === 1, 'depois de fechar e abrir a página, a marcação continua guardada');
  await page.evaluate(() => { location.hash = '#/pontoGestao/hoje'; }); await page.waitForTimeout(900);
  ok(await page.locator('[data-a="enviarFila"]').isVisible(), 'a Gestão do ponto mostra o que falta enviar'); await page.screenshot({ path: join(TELAS, 'semnet-3.png') });
  await page.evaluate(() => { window.__rede = 'ok'; }); await page.click('[data-a="enviarFila"]'); await page.waitForFunction(() => !JB_PONTO.fila().length, null, { timeout: 15000 }).catch(() => {});
  let ms = await marcs(); ok(ms.length === 1 && ms[0].em === em && ms[0].semNet === true && (await fila()) === 0, 'a internet voltou: enviou sozinho, com a hora do toque e a marca "sem internet"');
  await page.waitForTimeout(1500); ok((await evs('foto')).length === 1, 'a foto guardada foi junto');
  ok((await evs('relogio')).length === 0, 'relógio certo: não vai para a conferência');

  console.log('3. o banco gravou, mas a resposta se perdeu');
  await rosto('vazio'); await ponto(); await page.evaluate(() => { window.__rede = 'muda'; });
  await marcar(1, 'Bruna Teste Lima');
  ok(await texto('Ponto guardado. Falta enviar', 20000), 'sem resposta em 10 segundos: fica guardado, sem mandar a pessoa marcar de novo');
  await rosto('vazio'); ms = await marcs(); const b1 = ms.find((m) => m.funcionarioId === 'f2');
  const p2 = await ctx.newPage(); await p2.close();
  await page.evaluate(() => { window.__rede = 'ok'; }); await abrir(); await page.evaluate(() => JB_PONTO.enviarFila()); await page.waitForTimeout(500);
  ms = await marcs(); ok(ms.filter((m) => m.funcionarioId === 'f2').length === 1 && ms.find((m) => m.funcionarioId === 'f2').nsr === b1.nsr && (await fila()) === 0, 'reenviou e NÃO duplicou: continua uma marcação só');

  console.log('4. outro aparelho já tinha a entrada; e o relógio do celular foi mexido');
  await rosto('vazio'); await ponto(); await ctx.setOffline(true); await page.evaluate(() => { window.__rede = 'fora'; });
  await marcar(2, 'Carla Teste Dias'); ok(await texto('Ponto guardado'), 'Carla marcou sem internet'); await rosto('vazio');
  const c0 = await page.evaluate(() => { const m = { ...JB_PONTO.fila()[0] }; m.em = new Date(Date.parse(m.em) - 1800000).toISOString(); m.hora = '00:01'; delete m.semNet; const k = m.data.slice(0, 7) + '-s' + (hashTxt(m.id) % 4), a = window.__srv.estado.docs.get('pontoMarcacoes/' + k);
    window.__srv.estado.gravarDireto('pontoMarcacoes', k, { chave: k, items: { ...(a ? a.dados.items : {}), [m.id]: { ...m, nsr: 50, srv: m.em } } }); DATA.pontoMarcacoes = DATA.pontoMarcacoes.concat([{ ...m, nsr: 50, srv: m.em }]); return m; });
  horaServidor = 900000;
  await page.evaluate(() => { window.__rede = 'ok'; }); await ctx.setOffline(false);
  await page.waitForFunction(() => !JB_PONTO.fila().length, null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(800);
  ms = (await marcs()).filter((m) => m.funcionarioId === 'f3');
  ok(ms.length === 2 && ms.some((m) => m.rep) && ms.some((m) => m.id === c0.id && m.nsr === 50), 'as duas marcações ficam guardadas: a primeira vale e a outra não some');
  ok(await page.evaluate(() => { const m = DATA.pontoMarcacoes.find((x) => x.funcionarioId === 'f3' && x.rep); return JB_PONTO.pendente(m) && JB_PONTO.estadoDia('f3', m.data).entrada === '00:01'; }), 'a repetida vai para a conferência e não muda o horário do dia');
  ok((await evs('relogio')).length === 1, 'relógio 15 minutos diferente do servidor: vai para a conferência');
  ok(!erros.length, 'nenhum erro de programa ' + erros.join(' | '));
} catch (e) { ok(false, 'erro no teste: ' + (e.stack || e)); }
await browser.close(); http.close(); console.log(falhas ? falhas + ' falha(s)' : 'Ponto sem internet: tudo certo'); process.exit(falhas ? 1 : 0);
`;
const tmp = join(AQUI, '.iphone-net-' + process.pid + '.mjs');
writeFileSync(tmp, fonte.slice(0, corte) + corpo);
process.on('exit', () => { try { unlinkSync(tmp); } catch {} });
await import(pathToFileURL(tmp).href);
