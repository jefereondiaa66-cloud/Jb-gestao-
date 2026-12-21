#!/usr/bin/env node
// Medição de desempenho do Ponto facial (V273), no programa REAL num Chromium, com banco central simulado e câmera
// simulada mostrando rostos de verdade (fotos de exemplo da biblioteca face-api). Nada sai para a internet e nada é
// gravado no banco de verdade.
// Mede:
//   A. abertura: do toque em "Abrir a câmera" até a imagem aparecer, e até o reconhecimento ficar pronto
//   B. N ciclos seguidos de identificação (modo "Testar o reconhecimento": identifica, responde, próxima pessoa),
//      com memória, travadas da tela (tarefas longas), câmeras ligadas e pessoa trocada em 10, 30, 50 e 100 ciclos
//   C. marcações de verdade no banco simulado (3 pessoas × 4 marcações): tempo da confirmação e da troca de pessoa
//   D. sair do módulo: nenhuma câmera fica ligada
// ATENÇÃO: este computador de teste não tem placa de vídeo nem câmera de verdade. Os tempos servem para comparar uma
// versão com a outra e para achar travamento e vazamento de memória; os tempos do aparelho real aparecem em
// Gestão do ponto › Implantação › "Desempenho neste aparelho".
// Uso: node scripts/construir.mjs && JB_FACEAPI=<pasta do face-api> node scripts/medir-ponto-facial.mjs
//      JB_PAGINA=/saida/outra.html mede outra versão já construída; JB_CICLOS=30 encurta a parte B.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
// a preparação (servidor local, câmera simulada, banco simulado) é a mesma do teste de ponta a ponta: uma fonte só
const fonte = readFileSync(join(AQUI, 'testar-ponto-facial.mjs'), 'utf8');
const corte = fonte.indexOf('const browser = await chromium.launch(');
if (corte < 0) { console.log('medir-ponto-facial: não achei a preparação em testar-ponto-facial.mjs'); process.exit(1); }

const corpo = String.raw`
const PAG = process.env.JB_PAGINA || '/saida/claude.html', N = Math.max(3, +(process.env.JB_CICLOS || 100));
const MARCOS = [10, 30, 50, 100].filter((n) => n <= N);
const media = (a) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null);
const pct = (a, p) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const R = { pagina: PAG, ciclosPedidos: N, quando: new Date().toISOString() };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await rotas(ctx);
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, funcs: FUNCS, quadros });
  await page.addInitScript(() => { window.__lt = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] }); } catch (e) {} });
  const abrir = async () => { await page.goto(base + PAG); await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.funcionarios.length >= 5, null, { timeout: 30000 }); };
  const rosto = (r) => page.evaluate((r) => { window.__cam.rosto = r; }, r);
  const memoria = () => page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null));
  const abrirPonto = async (hash) => {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForSelector('#pzReabrir', { timeout: 10000 });
    const t0 = Date.now(); await page.click('#pzReabrir');
    await page.waitForFunction(() => { const v = document.querySelector('.pz video'); return !!v && v.videoWidth > 0; }, null, { timeout: 20000 });
    const cam = Date.now() - t0;
    await page.waitForFunction(() => JB_PONTO.pronta(), null, { timeout: 120000 });
    return { cam, ia: Date.now() - t0 };
  };

  /* ---------- A. abertura (a primeira é a fria: carrega a biblioteca e os modelos) ---------- */
  await abrir(); await rosto('vazio');
  const fria = await abrirPonto('#/pontoFacial');
  R.abertura = { camFria: fria.cam, reconhecimentoFrio: fria.ia, modo: await page.evaluate(() => JB_PONTO.modoIA()) };

  /* cadastro dos três rostos direto no banco simulado (o cadastro pela tela é conferido no teste de ponta a ponta) */
  for (let r = 0; r < 3; r++) {
    await rosto(r); await page.waitForTimeout(700);
    const okc = await page.evaluate(async ({ fid }) => {
      const v = document.querySelector('.pz video'); let m = null;
      for (let i = 0; i < 8 && !(m && m.desc); i++) { m = await JB_PONTO.ver(v); if (!(m && m.desc)) await new Promise((x) => setTimeout(x, 300)); }
      if (!(m && m.desc)) return false; const c = JB_PONTO.codificar(m.desc);
      window.__srv.estado.gravarDireto('rostos', fid, { id: fid, funcionarioId: fid, cods: [c, c, c], fotos: 3, ativo: true, termo: { em: new Date().toISOString(), por: 'u_DONO' } }); return true;
    }, { fid: FUNCS[r].id });
    if (!okc) throw new Error('não consegui o código do rosto ' + r);
  }
  await rosto('vazio'); await page.waitForTimeout(900);
  await abrir();
  await page.waitForFunction(() => { try { return JB_PONTO.rostos().filter((x) => x.ativo).length === 3; } catch (e) { return false; } }, null, { timeout: 20000 }).catch(() => {});
  const aberturas = [];
  for (let i = 0; i < 5; i++) {
    const a = await abrirPonto('#/pontoFacial/teste'); aberturas.push(a.cam);
    if (i < 4) { await page.evaluate(() => { JB_PONTO.fechar(); location.hash = '#/pontoGestao'; }); await page.waitForTimeout(400); }
  }
  R.abertura.camSeguintes = aberturas; R.abertura.camMedia = media(aberturas);
  await page.waitForFunction(() => JB_PONTO.rostos().filter((x) => x.ativo).length === 3, null, { timeout: 20000 });

  /* ---------- B. N ciclos seguidos de identificação ---------- */
  const ident = [], ciclo = [], marcos = []; let trocadas = 0, semIdentificar = 0;
  const mem0 = await memoria(), tB = Date.now();
  await page.evaluate(() => { window.__lt.length = 0; });
  for (let i = 0; i < N; i++) {
    const r = i % 3, fid = FUNCS[r].id, t0 = Date.now();
    await rosto(r);
    const achou = await page.waitForFunction(() => { const e = JB_PONTO.estado(); return e.pronto ? e.pronto.fid : null; }, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
    if (!achou) { semIdentificar++; continue; }
    if (achou !== fid) trocadas++;
    ident.push(Date.now() - t0);
    await page.evaluate(() => document.querySelector('#pzCard [data-c="acerto"]').click());   // toque direto: sem a espera do robô pelo fim da animação
    await page.waitForFunction(() => !JB_PONTO.estado().pronto, null, { timeout: 10000 });
    await page.waitForFunction(() => document.getElementById('pzRes').hidden, null, { timeout: 15000 }).catch(() => {});
    ciclo.push(Date.now() - t0);
    if (MARCOS.includes(i + 1)) marcos.push({ ciclos: i + 1, memoriaMB: await memoria(), segundos: Math.round((Date.now() - tB) / 1000), identMedia: media(ident), cicloMedio: media(ciclo),
      camerasLigadas: await page.evaluate(() => window.__cam.vivas.size), tarefasLongas: await page.evaluate(() => window.__lt.length), maiorTravada: await page.evaluate(() => Math.max(0, ...window.__lt)) });
  }
  const med = await page.evaluate(() => JB_PONTO.medidas());
  R.ciclos = { feitos: ident.length, semIdentificar, pessoaTrocada: trocadas, memoriaInicialMB: mem0, identMedia: media(ident), identP90: pct(ident, .9), identMax: Math.max(...ident), cicloMedio: media(ciclo), marcos,
    olhadaLeveMs: media(med.achar), codigoDoRostoMs: media(med.ver), rostoNaTelaAteNomeMs: media(med.identificar), quedasDoOperario: med.quedasOperario, modo: med.modo,
    eventosDeTeste: await page.evaluate(() => Array.from(window.__srv.estado.docs.values()).filter((d) => d.colecao === 'pontoEventos').flatMap((d) => Object.values(d.dados.items || {})).filter((e) => e.tipo === 'teste').length) };

  /* ---------- C. marcações de verdade (banco simulado): 3 pessoas × 4 marcações ---------- */
  await page.evaluate(() => { JB_PONTO.fechar(); location.hash = '#/pontoGestao'; }); await page.waitForTimeout(400);
  await rosto('vazio'); await abrirPonto('#/pontoFacial');
  const relogio = (hm) => page.evaluate((hm) => { const [h, m] = hm.split(':').map(Number), d = new Date(); d.setHours(h, m, 5, 0); JB_PONTO.relogio.dif = d.getTime() - Date.now(); }, hm);
  const conf = [], troca = []; let tFim = 0, erradas = 0, naoGravou = 0;
  for (const hm of ['07:00', '11:00', '12:00', '17:00']) {
    await relogio(hm);
    for (let r = 0; r < 3; r++) {
      await rosto(r);
      const fid = await page.waitForFunction(() => { const e = JB_PONTO.estado(); return e.pronto && !e.ocupado ? e.pronto.fid : null; }, null, { timeout: 90000 }).then((h) => h.jsonValue(), () => null);
      if (!fid) { naoGravou++; continue; }
      if (fid !== FUNCS[r].id) erradas++;
      if (tFim) troca.push(Date.now() - tFim);
      const t0 = Date.now(); await page.evaluate(() => document.getElementById('pzConf').click());
      const okp = await page.waitForFunction(() => { const p = document.getElementById('pzRes'); return !p.hidden && p.className === 'pz-res'; }, null, { timeout: 25000 }).then(() => true, () => false);
      if (!okp) { naoGravou++; continue; }
      conf.push(Date.now() - t0); tFim = Date.now();
    }
  }
  const ms = await page.evaluate(() => Array.from(window.__srv.estado.docs.values()).filter((d) => d.colecao === 'pontoMarcacoes').flatMap((d) => Object.values(d.dados.items || {})));
  R.marcacoes = { pedidas: 12, gravadas: ms.length, repetidas: ms.length - new Set(ms.map((m) => m.funcionarioId + '|' + m.data + '|' + m.k)).size, pessoaErrada: erradas, naoGravou,
    confirmacaoMedia: media(conf), confirmacaoMax: conf.length ? Math.max(...conf) : null, trocaDePessoaMedia: media(troca), trocaDePessoaMax: troca.length ? Math.max(...troca) : null };

  /* ---------- D. sair ---------- */
  await page.waitForFunction(() => document.getElementById('pzRes').hidden, null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => { JB_PONTO.fechar(); location.hash = '#/pontoGestao'; }); await page.waitForTimeout(600);
  R.sair = { camerasLigadas: await page.evaluate(() => window.__cam.vivas.size) };
  R.memoriaFinalMB = await memoria();
  R.errosDePrograma = semErros(erros);
} finally { await browser.close(); http.close(); }
(await import('node:fs')).writeFileSync(join(TELAS, 'desempenho' + (process.env.JB_ROTULO ? '-' + process.env.JB_ROTULO : '') + '.json'), JSON.stringify(R, null, 1));
console.log(JSON.stringify(R, null, 1));
const ruim = R.ciclos.pessoaTrocada || R.marcacoes.pessoaErrada || R.marcacoes.repetidas || R.marcacoes.gravadas !== 12 || R.sair.camerasLigadas || R.errosDePrograma.length;
console.log(ruim ? '\nMedição do ponto facial: HÁ ITENS A CONFERIR (pessoa trocada, marcação repetida ou faltando, câmera ligada ao sair ou erro de programa).' : '\nMedição do ponto facial: sem pessoa trocada, sem marcação repetida ou perdida, câmera solta ao sair.');
process.exitCode = ruim ? 1 : 0;
`;
const tmp = join(AQUI, '.medir-ponto-facial.tmp.mjs');
writeFileSync(tmp, fonte.slice(0, corte) + corpo);
try { await import(pathToFileURL(tmp).href); } finally { try { unlinkSync(tmp); } catch (e) {} }
