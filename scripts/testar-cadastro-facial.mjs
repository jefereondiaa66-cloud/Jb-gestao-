#!/usr/bin/env node
// Teste de ponta a ponta do CADASTRO FACIAL GUIADO (V299), no programa REAL (saida/claude.html) num Chromium com banco
// central simulado. A câmera é simulada e mostra rostos das fotos de exemplo da biblioteca face-api, com a cabeça virando
// (scripts/lib/rosto-virado.mjs). O reconhecimento roda de verdade; a voz do aparelho é trocada por uma que anota o que
// foi dito. Nada sai para a internet. Confere a lista de testes pedida pelo dono:
//    1. cadastro de um novo funcionário                     7. cancelamento e reinício (dados preservados)
//    2. funcionários diferentes em sequência                8. falha de iluminação
//    3. cabeça para os dois lados (em qualquer ordem)       9. perda temporária da detecção facial
//    4. reconhecimento da posição central                  10. celular, tablet e computador (em pé e deitado)
//    5. orientações por voz (liga, desliga, sem repetir)   11. identificação do funcionário depois do cadastro
//    6. voz sincronizada com a etapa da tela
// e ainda: foto parada e foto girada não cadastram, toda etapa tem prazo (a tela nunca fica presa), a falha fica
// registrada, cadastro incompleto não é gravado, rosto parecido com outro cadastro, câmera sem permissão e a captura
// opcional com boné ou óculos.
// Uso: npm install --no-save playwright @vladmandic/face-api@1.7.15 && node scripts/construir.mjs && node scripts/testar-cadastro-facial.mjs
//      (FOTOS=<pasta> guarda capturas das telas)
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { RAIZ } from './construir.mjs';
import { girarRosto, girarFoto, soCabeca, medirGiro, quadrosDaPessoa } from './lib/rosto-virado.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const servidorFalso = readFileSync(join(RAIZ, 'scripts/lib/servidor-falso.mjs'), 'utf8').replace(/^export /m, '');
const FA = [process.env.JB_FACEAPI, join(RAIZ, 'node_modules/@vladmandic/face-api'), '/tmp/fa/node_modules/@vladmandic/face-api'].find((p) => p && existsSync(join(p, 'dist/face-api.js')));
if (!FA) { console.log('Cadastro facial: biblioteca face-api não instalada (npm install --no-save @vladmandic/face-api@1.7.15). Teste não executado.'); process.exit(1); }
const FOTOS = process.env.FOTOS || ''; if (FOTOS) mkdirSync(FOTOS, { recursive: true });
const GL = ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const http = createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = u.startsWith('/_fa/') ? join(FA, u.slice(5)) : join(RAIZ, u === '/' ? 'saida/claude.html' : u);
  if (!(p.startsWith(RAIZ) || p.startsWith(FA)) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : p.endsWith('.json') ? 'application/json' : p.endsWith('.jpg') ? 'image/jpeg' : 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${http.address().port}`;
const CDN = /^https:\/\/cdn\.jsdelivr\.net\/npm\/@vladmandic\/face-api@1\.7\.15\/(.+)$/;
const rotas = async (ctx) => {
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => {
    const m = CDN.exec(r.request().url().split('?')[0]);
    const p = m && join(FA, m[1]);
    if (p && existsSync(p)) return r.fulfill({ status: 200, contentType: p.endsWith('.js') ? 'text/javascript' : p.endsWith('.json') ? 'application/json' : 'application/octet-stream', body: readFileSync(p) });
    return r.abort();
  });
};

let falhas = 0;
const ok = (c, m, det) => { console.log(`  ${c ? '✔' : '✘'} ${m}`); if (!c) { falhas++; if (det !== undefined) console.log('      o que veio: ' + JSON.stringify(det).slice(0, 700)); } };
const acaoDaLinha = async (page, linha, alvo) => {
  const sel = `${linha} ${alvo}`;
  await page.waitForSelector(sel, { state: 'attached', timeout: 8000 });
  await page.waitForFunction((l) => { const tr = document.querySelector(l); return !!tr && tr.dataset.jbm === '1'; }, linha, { timeout: 4000 }).catch(() => {});
  if (await page.isVisible(sel)) { await page.click(sel); return; }
  const rot = await page.$eval(sel, (e) => (e.dataset.tip || e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' '));
  await page.click(`${linha} .jbl-m`);
  await page.click(`.dc-pop button:has-text("${rot}")`);
};
const semErros = (erros) => erros.filter((m) => !/Chart|XLSX|jspdf|jsPDF|Failed to fetch|NetworkError|net::/.test(m));

/* ---------- 0. os quadros da câmera: duas pessoas, cada uma de frente, virando para os dois lados e em fotografia ---------- */
let Q, GIROS;
{
  const b0 = await chromium.launch({ args: GL });
  const p0 = await b0.newPage();
  await p0.goto(base + '/_fa/demo/sample6.jpg');
  await p0.addScriptTag({ url: base + '/_fa/dist/face-api.js' });
  const r0 = await p0.evaluate(async ({ base, fns, qp }) => {
    const m = base + '/_fa/model/';
    await faceapi.tf.ready();
    await Promise.all([faceapi.nets.ssdMobilenetv1.loadFromUri(m), faceapi.nets.tinyFaceDetector.loadFromUri(m), faceapi.nets.faceLandmark68Net.loadFromUri(m)]);
    const pessoa = (0, eval)('(' + qp + ')'), Q = {}, G = {}, nomes = ['A', 'B'], motivos = [];
    for (const arq of ['sample6.jpg', 'sample5.jpg']) {   // as duas pessoas são os dois primeiros rostos que o simulador consegue virar para os dois lados
      if (!nomes.length) break;
      const im = new Image(); im.src = base + '/_fa/demo/' + arq; await im.decode();
      const ds = (await faceapi.detectAllFaces(im, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6 }))).sort((a, b) => a.box.x - b.box.x);
      for (let i = 0; i < ds.length; i++) {
        if (!nomes.length) break;
        const b = ds[i].box, lado = Math.max(b.width, b.height), H = lado / 0.5, W = H * 640 / 480;   // rosto com metade da altura do quadro
        const c = document.createElement('canvas'); c.width = 640; c.height = 480;
        const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 640, 480);
        x.drawImage(im, b.x + b.width / 2 - W / 2, b.y + b.height / 2 - H / 2, W, H, 0, 0, 640, 480);
        const r = await pessoa(c, fns); if (!r || r.erro) { motivos.push(arq + ', rosto ' + (i + 1) + ': ' + (r ? r.erro : 'sem resposta')); continue; }
        const n = nomes.shift(); G[n] = { ...r.giros, foto: r.foto.map((f) => [f.g, f.giro == null ? null : +f.giro.toFixed(3)]) };
        for (const k of ['frente', 'esq', 'esqPouco', 'dir', 'dirPouco', 'demais']) if (r[k]) Q[n + '.' + k] = r[k];
        for (const f of r.foto) Q[n + '.foto' + (f.g > 0 ? '+' : '') + f.g] = f.url;
      }
    }
    return nomes.length ? { erro: motivos } : { Q, G };
  }, { base, fns: { girarRosto: girarRosto.toString(), girarFoto: girarFoto.toString(), soCabeca: soCabeca.toString(), medirGiro: medirGiro.toString() }, qp: quadrosDaPessoa.toString() });
  await b0.close();
  if (!r0 || r0.erro) { console.log('não consegui montar os quadros de duas pessoas com a cabeça virando a partir das fotos de exemplo'); for (const m of (r0 && r0.erro) || []) console.log('   ' + String(m).slice(0, 900)); process.exit(1); }
  Q = r0.Q; GIROS = r0.G;
  console.log(`    (cabeça simulada · giro medido: A esquerda ${GIROS.A.esq}, direita ${GIROS.A.dir}; B esquerda ${GIROS.B.esq}, direita ${GIROS.B.dir}; fotografia de A girada de 45° a 45°: ${GIROS.A.foto.map((f) => f[1]).join(', ')})`);
}

const FUNCS = [
  { id: 'f1', nome: 'Ana Teste Souza', matricula: '101', situacao: 'Ativo', tipoContratacao: 'CLT', setor: 'Produção', cargo: 'Forneira' },
  { id: 'f2', nome: 'Bruna Teste Lima', matricula: '102', situacao: 'Ativo', tipoContratacao: 'CLT', setor: 'Produção' },
  { id: 'f3', nome: 'Carla Teste Dias', matricula: '103', situacao: 'Ativo', tipoContratacao: 'CLT', setor: 'Forno' },
  { id: 'f4', nome: 'Diego Prestador', matricula: '104', situacao: 'Ativo', tipoContratacao: 'Prestador de serviços autônomo (pessoa física)', setor: 'Manutenção' },
  { id: 'f5', nome: 'Elton Desligado', matricula: '105', situacao: 'Desligado', tipoContratacao: 'CLT', setor: 'Produção' },
];
/* o banco simulado, a câmera simulada (mostra o quadro que o teste escolher pelo nome) e a voz que anota o que foi dito */
const iniciar = ({ codigo, funcs, quadros }) => {
  const criar = (0, eval)('(' + codigo.replace(/^function criarServidorFalso/m, 'function') + ')');
  const srv = criar({ admins: ['u_DONO'] });
  srv.estado.gravarDireto('acesso', 'u_DONO', { id: 'u_DONO', nome: 'Dono', papel: 'admin', ativo: true }); funcs.forEach((f) => srv.estado.gravarDireto('funcionarios', f.id, f));
  srv.estado.gravarDireto('config', 'empresa', {});
  window.__srv = srv;
  const vazio = { doc: () => ({ get: async () => ({ exists: false, data: () => undefined }), onSnapshot: () => () => {} }), collection: () => { const q = { where: () => q, get: async () => ({ docs: [] }), onSnapshot: () => () => {} }; return q; } };
  const user = { me: async () => ({ id: 'u_DONO', name: 'Dono', avatarUrl: '', isOwner: true, canEdit: true }), id: async () => 'u_DONO', isOwner: () => true, canEdit: () => true, profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: i === 'u_DONO' ? 'Dono' : '' }])) };
  window.__arquivos = [];
  const assets = { upload: async (f) => { window.__arquivos.push(f.name); return { id: 'x' + window.__arquivos.length, url: '/_blob/x', sizeBytes: f.size, contentType: f.type }; } };
  window.claude = { use: async (n) => (n === 'db' ? vazio : n === 'user' ? user : n === 'mcp' ? srv.mcp : n === 'assets' ? assets : null) };

  const CAM = window.__cam = { quadro: 'vazio', pedidos: [], vivas: new Set(), negar: false, imgs: {} };
  const prontas = Promise.all(Object.entries(quadros).map(([k, u]) => { const im = new Image(); im.src = u; CAM.imgs[k] = im; return im.decode(); }));
  const nova = (lado) => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); let n = 0;
    const pintar = () => { const r = CAM.quadro;
      if (r === 'escuro') { x.fillStyle = '#060606'; x.fillRect(0, 0, 640, 480); } else if (r === 'vazio' || !CAM.imgs[r]) { x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 640, 480); } else x.drawImage(CAM.imgs[r], 0, 0, 640, 480);
      x.fillStyle = 'rgb(' + (n++ % 200) + ',90,90)'; x.fillRect(0, 0, 3, 3); };
    pintar(); const tm = setInterval(pintar, 80);
    const st = c.captureStream(12), t = st.getVideoTracks()[0], gs = t.getSettings.bind(t), parar = t.stop.bind(t);
    t.getSettings = () => ({ ...gs(), facingMode: lado, deviceId: lado === 'environment' ? 'cam-tras' : 'cam-frente' });
    t.stop = () => { clearInterval(tm); CAM.vivas.delete(t); parar(); };
    CAM.vivas.add(t); return st;
  };
  navigator.mediaDevices.getUserMedia = async (c) => {
    await prontas; const v = (c && c.video) || {}; let lado = 'user';
    if (v.deviceId && v.deviceId.exact) lado = v.deviceId.exact === 'cam-frente' ? 'user' : 'environment';
    else if (v.facingMode) lado = v.facingMode.exact || v.facingMode.ideal || v.facingMode;
    CAM.pedidos.push(lado);
    if (CAM.negar) throw new DOMException('negado', 'NotAllowedError');
    return nova(lado);
  };
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'cam-tras', label: 'camera 0, facing back' }, { kind: 'videoinput', deviceId: 'cam-frente', label: 'camera 1, facing front' }];

  /* a voz: anota cada fala (texto, idioma, voz, o que estava escrito na tela na hora) e demora como uma fala de verdade */
  const V = window.__voz = { falas: [], cancelamentos: 0, sobrepostas: 0, atual: null };
  class Fala { constructor(t) { this.text = t; this.lang = ''; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; this.onend = null; this.onerror = null; } }
  const synth = { speaking: false, pending: false, paused: false,
    getVoices: () => [{ name: 'Microsoft Maria - Portuguese (Brazil)', lang: 'pt-BR', localService: true }, { name: 'Google português do Brasil', lang: 'pt-BR', localService: false }, { name: 'Google US English', lang: 'en-US', localService: false }],
    speak(u) {
      const mudo = !(u.volume > 0) || !String(u.text).trim();
      if (synth.speaking && !mudo) V.sobrepostas++;   // falou por cima de outra fala sem interromper antes
      const q = (s) => { const e = document.querySelector('.pz-cad ' + s); return e ? e.textContent.trim() : ''; };
      const reg = { t: u.text, lang: u.lang, voz: u.voice && u.voice.name, rate: u.rate, vol: u.volume, em: Date.now(), tela: q('#pzInstr'), falha: q('.pzc-ft b'), sucesso: q('.pz-ok'), etapa: (window.JB_PONTO && JB_PONTO.cadastro() || {}).etapa || '', fim: 0, cortada: false };
      if (!mudo) V.falas.push(reg);
      synth.speaking = true;
      V.atual = { u, reg, tm: setTimeout(() => { synth.speaking = false; reg.fim = Date.now(); V.atual = null; if (u.onend) u.onend({}); }, mudo ? 20 : Math.min(4200, 350 + u.text.length * 55)) };
    },
    cancel() { V.cancelamentos++; if (V.atual) { clearTimeout(V.atual.tm); V.atual.reg.cortada = true; V.atual.reg.fim = Date.now(); const u = V.atual.u; V.atual = null; synth.speaking = false; setTimeout(() => { if (u.onerror) u.onerror({ error: 'interrupted' }); }, 0); } },
    resume() {}, pause() {}, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = Fala;
};

const TELA_DA_FALA = {
  'Posicione seu rosto em frente à câmera.': 'Posicione o rosto dentro da área indicada', 'Olhe diretamente para a câmera.': 'Olhe diretamente para a câmera', 'Mantenha o rosto parado.': 'Mantenha a cabeça centralizada',
  'Movimente lentamente a cabeça para a esquerda.': 'Movimente a cabeça para a esquerda', 'Movimente lentamente a cabeça para a direita.': 'Movimente a cabeça para a direita',
  'Agora, movimente a cabeça para a esquerda.': 'Movimente a cabeça para a esquerda', 'Agora, movimente a cabeça para a direita.': 'Movimente a cabeça para a direita', 'Retorne à posição central.': 'Retorne à posição central',
};
const INSTRUCOES = Object.keys(TELA_DA_FALA);

const browser = await chromium.launch({ args: GL });
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  await rotas(ctx);
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e && e.message)));
  await page.addInitScript(iniciar, { codigo: servidorFalso, funcs: FUNCS, quadros: Q });
  await page.goto(base + '/saida/claude.html');
  await page.waitForFunction(() => typeof APP !== 'undefined' && APP.pronto === true && APP.carregado && DATA.funcionarios.length >= 5, null, { timeout: 30000 });
  await page.evaluate(() => { location.hash = '#/pontoGestao/funcionarios'; });
  await page.waitForSelector('#pgTabRostos [data-rosto="f1"]', { timeout: 15000 });

  const cad = () => page.evaluate(() => JB_PONTO.cadastro());
  const quadro = (q) => page.evaluate((q) => { window.__cam.quadro = q; }, q);
  const ate = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms });
  const etapa = (k, ms = 90000) => ate((k) => { const c = JB_PONTO.cadastro(); return !!c && c.etapa === k && !c.parado && c.pronto; }, k, ms);
  const feita = (k, ms = 90000) => ate((k) => { const c = JB_PONTO.cadastro(); return !!c && c.feitas.includes(k); }, k, ms);
  const parou = (ms = 40000) => ate(() => { const c = JB_PONTO.cadastro(); return !!c && c.parado && !!document.querySelector('.pz-cad .pzc-falha'); }, null, ms);
  const sucesso = (ms = 120000) => ate(() => /Cadastro facial realizado com sucesso/.test((document.querySelector('.pz-cad') || {}).textContent || ''), null, ms);
  const txt = (sel) => page.evaluate((s) => { const e = document.querySelector('.pz-cad ' + s); return e ? e.textContent.trim() : ''; }, sel);
  const ajudaCom = (re, ms = 15000) => ate((fonte) => new RegExp(fonte).test((document.querySelector('.pz-cad #pzAjuda') || {}).textContent || ''), re.source, ms).then(() => true, () => false);
  const falas = () => page.evaluate(() => window.__voz.falas.map((f) => ({ ...f })));
  const eventos = (tipo) => page.evaluate((tipo) => Array.from(window.__srv.estado.docs.values()).filter((d) => d.colecao === 'pontoEventos').flatMap((d) => Object.values(d.dados.items || {})).filter((e) => !tipo || e.tipo === tipo), tipo);
  /* o registro da falha é gravado sem segurar a tela: espera chegar ao banco antes de conferir */
  const falhasCad = async (n) => { await ate((n) => Array.from(window.__srv.estado.docs.values()).filter((d) => d.colecao === 'pontoEventos').flatMap((d) => Object.values(d.dados.items || {})).filter((e) => e.tipo === 'falha' && e.motivo === 'cadastro').length >= n, n, 12000).catch(() => {});
    return (await eventos('falha')).filter((e) => e.motivo === 'cadastro').sort((a, b) => String(a.ts).localeCompare(String(b.ts))); };
  const rosto = (fid) => page.evaluate((fid) => { const d = window.__srv.estado.docs.get('rostos/' + fid); return d ? d.dados : null; }, fid);
  const prazo = (k, ms) => page.evaluate(([k, ms]) => { JB_PONTO._prazosCadastro[k] = ms; }, [k, ms]);
  const foto = async (nome) => { if (FOTOS) { await page.waitForTimeout(500); await page.screenshot({ path: join(FOTOS, nome + '.png') }); } };
  const abrirCad = async (fid, { termo = true, esperar = true } = {}) => {
    await acaoDaLinha(page, `[data-rosto="${fid}"]`, '[data-a="cadastrar"]');
    if (termo) { await page.waitForSelector('#pzTermoOk', { timeout: 5000 }); await page.check('#pzTermoOk'); await page.waitForTimeout(800); await page.click('.modal [data-r="1"]'); }
    await page.waitForSelector('.pz-cad video', { timeout: 8000 });
    if (esperar) await ate(() => JB_PONTO.pronta() && JB_PONTO.camera().ligada, null, 180000);
  };
  const medidas = () => page.evaluate(() => { const v = document.querySelector('.pz-cad'), g = v.querySelector('.pz-guia'), gr = g.getBoundingClientRect(), p = v.querySelector('.pz-cadp').getBoundingClientRect();
    const bts = Array.from(v.querySelectorAll('.pz-cadb button')).filter((b) => !b.hidden).map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), dentro: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5, cortado: b.scrollWidth > b.clientWidth + 1, alt: r.height }; });
    const i = v.querySelector('#pzInstr').getBoundingClientRect(), visivel = getComputedStyle(g).opacity !== '0';
    return { cobre: visivel && !(gr.right <= p.left || gr.left >= p.right || gr.bottom <= p.top || gr.top >= p.bottom), bts, instr: i.width > 0 && i.top >= 0 && i.bottom <= innerHeight, largura: document.documentElement.scrollWidth <= innerWidth + 1 }; });

  /* ---------- 1. abre o cadastro: tela, etapas e voz ---------- */
  console.log('\n1 · Cadastro de um novo funcionário: de frente, e a foto parada que não passa');
  await quadro('A.frente');
  await abrirCad('f1');
  const r1 = await page.evaluate(() => { const v = document.querySelector('.pz-cad'), b = v.querySelector('#pzcBarra'), z = v.querySelector('#pzVoz');
    return { etapas: Array.from(v.querySelectorAll('#pzPontos li')).map((l) => l.textContent.trim()), barra: [b.getAttribute('role'), b.getAttribute('aria-valuenow'), b.getAttribute('aria-label')], voz: [z.getAttribute('aria-pressed'), z.getAttribute('aria-label')], bts: Array.from(v.querySelectorAll('.pz-cadb button')).map((x) => x.textContent.trim()), vivo: v.querySelector('#pzInstr').getAttribute('aria-live'), dlg: [v.getAttribute('role'), v.getAttribute('aria-label')] }; });
  ok(r1.etapas.join('|') === '1Posição|2Frente|3Centro|4Esquerda|5Direita|6Retorno|7Concluir' && r1.barra[0] === 'progressbar' && /Andamento/.test(r1.barra[2]), `a tela mostra as 7 etapas e a barra de andamento (${r1.etapas.map((e) => e.replace(/^\d/, '')).join(', ')})`);
  ok(r1.bts.join('|') === 'Capturar agora|Reiniciar|Cancelar' && r1.voz[0] === 'true' && /voz ligada/.test(r1.voz[1]) && r1.vivo === 'polite' && r1.dlg[0] === 'dialog' && /Ana Teste Souza/.test(r1.dlg[1]), 'botões Capturar agora, Reiniciar e Cancelar; botão da voz ligado; instrução anunciada a leitor de tela');
  const t1 = Date.now();
  await etapa('esq');
  let c = await cad();
  const r1b = await page.evaluate(() => { const v = document.querySelector('.pz-cad'); return { n: v.querySelector('#pkCadN').textContent, barra: v.querySelector('#pzcBarra').getAttribute('aria-valuenow'), feitas: Array.from(v.querySelectorAll('#pzPontos li.pz-feito')).map((l) => l.dataset.k).join(), atual: (v.querySelector('#pzPontos li.pzc-atual') || { dataset: {} }).dataset.k, instr: v.querySelector('#pzInstr').textContent, seta: v.dataset.seta, espelho: v.classList.contains('pz-frente') }; });
  ok(c.capturas === 2 && r1b.feitas === 'pos,olhar,centro' && r1b.atual === 'esq' && r1b.n === 'Etapa 4 de 7' && r1b.barra === '43', `de frente: posição, olhar e centro concluídos com 2 capturas; barra em 43% e "Etapa 4 de 7" (${Math.round((Date.now() - t1) / 1000)} s)`);
  ok(r1b.instr === 'Movimente a cabeça para a esquerda' && r1b.seta === (r1b.espelho ? 'e' : 'd'), `a tela pede "Movimente a cabeça para a esquerda" e a seta aponta o lado da tela para onde o rosto vai (câmera ${r1b.espelho ? 'da frente, espelhada: esquerda' : 'traseira, sem espelho: direita'})`);
  await foto('cadastro-1-virar-celular');

  /* ---------- 10. celular, tablet e computador: nada coberto, cortado ou fora da tela ---------- */
  console.log('\n10 · Celular, tablet e computador');
  for (const [w, h, nome] of [[360, 640, 'celular pequeno'], [412, 860, 'celular'], [740, 360, 'celular deitado'], [768, 1024, 'tablet em pé'], [1366, 768, 'computador'], [1920, 1080, 'monitor grande']]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
    const m = await medidas();
    ok(!m.cobre && m.instr && m.largura && m.bts.length === 3 && m.bts.every((b) => b.dentro && !b.cortado && b.alt >= 40), `${nome} (${w} × ${h}): a marca do rosto e o quadro não se cobrem, a instrução aparece e os 3 botões cabem inteiros`);
    if (w === 1366) await foto('cadastro-2-virar-computador');
    if (w === 740) await foto('cadastro-3-virar-celular-deitado');
  }
  await page.setViewportSize({ width: 412, height: 860 }); await page.waitForTimeout(300);

  /* ---------- 3a. sem o movimento não avança: foto parada, botão, foto girada; e o prazo ---------- */
  console.log('\n3 · Sem virar a cabeça não avança (foto parada e foto girada); a etapa tem prazo');
  await prazo('esq', 16000);
  await page.click('#pzTirar');
  ok(await ajudaCom(/Para capturar, a cabeça precisa estar virada para a esquerda/, 8000) && (await cad()).capturas === 2, 'rosto parado + "Capturar agora": a tela responde "Para capturar, a cabeça precisa estar virada para a esquerda" e não captura');
  const giroFoto = [];
  for (const q of ['A.foto+45', 'A.foto-45', 'A.foto+30']) { await quadro(q); await page.waitForTimeout(2600); const x = await cad(); if (x && !x.parado && x.giro != null && x.r0 != null) giroFoto.push(+(x.giro - x.r0).toFixed(3)); }
  c = await cad();
  ok(c.capturas === 2 && !c.feitas.includes('esq') && !c.feitas.includes('dir'), `fotografia girada diante da câmera (45° para cada lado) não vale como movimento da cabeça: nenhuma captura (giro lido: ${giroFoto.join(', ') || 'sem leitura'}; o limite é ${(await page.evaluate(() => JB_PONTO.limitesCadastro().GIRO_MIN))})`);
  await quadro('A.frente');
  const t3 = Date.now();
  await parou(30000);
  const r3 = await page.evaluate(() => { const v = document.querySelector('.pz-cad'), f = v.querySelector('.pzc-falha'); return { t: f.querySelector('.pzc-ft b').textContent, txt: f.textContent, papel: f.getAttribute('role'), bts: Array.from(f.querySelectorAll('button')).map((b) => b.textContent.trim()).join('|'), fase: v.dataset.fase, cam: JB_PONTO.camera().ligada }; });
  ok(r3.t === 'Não identifiquei o movimento para a esquerda' && r3.papel === 'alert' && r3.bts === 'Tentar de novo|Reiniciar|Cancelar' && /Nada foi gravado/.test(r3.txt) && r3.fase === 'erro', `o prazo da etapa acaba e a tela NÃO fica presa: "${r3.t}", com o que fazer e os botões Tentar de novo, Reiniciar e Cancelar`);
  const ev3 = await falhasCad(1);
  ok(ev3.length === 1 && ev3[0].etapa === 'esq' && ev3[0].causa === 'tempo' && ev3[0].funcionarioId === 'f1' && ev3[0].modo === 'cadastro' && ev3[0].capturas === 2 && ev3[0].diag && ev3[0].diag.r0 != null && typeof ev3[0].diag.nav === 'string' && !JSON.stringify(ev3[0]).includes('data:image'), 'a falha fica registrada para diagnóstico (etapa, causa, funcionário, medidas e aparelho), sem imagem', ev3);
  ok(!(await rosto('f1')) && r3.cam, 'nada foi gravado no banco e a câmera continua pronta para a nova tentativa');
  let fs = await falas();
  ok(fs[fs.length - 1].t === 'Não foi possível concluir o cadastro. Tente novamente.' && fs[fs.length - 1].falha === r3.t, 'a voz avisa: "Não foi possível concluir o cadastro. Tente novamente."');
  await foto('cadastro-4-falha-celular');

  /* ---------- 3b. tentar de novo: as capturas continuam; virar pouco não basta; virar demais não serve ---------- */
  await prazo('esq', 22000);
  await page.click('#pzcDeNovo');
  await etapa('esq', 20000);
  ok((await cad()).capturas === 2 && (await cad()).feitas.join() === 'pos,olhar,centro', '"Tentar de novo" volta para a mesma etapa, sem perder as capturas já feitas');
  await quadro('A.esqPouco');
  ok(await ajudaCom(/Vire mais um pouco/, 12000) && (await cad()).capturas === 2 && +(await page.evaluate(() => document.querySelector('.pz-cad').dataset.nivel)) >= 1, `virar só um pouco (giro ${GIROS.A.esqPouco}) não basta: "Vire mais um pouco." e a seta acende em parte`);
  await quadro('A.demais'); ok(await ajudaCom(/Virou demais|Não estou vendo o rosto/, 12000) && (await cad()).capturas === 2, `virar demais (giro ${GIROS.A.demais == null ? 'além do que o detector acompanha' : GIROS.A.demais}) também não captura: a tela pede para voltar um pouco`);
  await quadro('A.esq');
  await feita('esq');
  ok((await cad()).capturas === 3, `cabeça para a esquerda (giro ${GIROS.A.esq}): etapa concluída, 3ª captura`);

  /* ---------- 8. falha de iluminação ---------- */
  console.log('\n8 · Falha de iluminação');
  await etapa('dir', 20000);
  await prazo('semRosto', 7000);
  await quadro('escuro');
  ok(await ajudaCom(/Iluminação insuficiente/, 12000), 'imagem escura: "Iluminação insuficiente. Vá para um lugar mais claro."');
  await parou(30000);
  const ev8 = await falhasCad(2);
  fs = await falas();
  ok((await txt('.pzc-ft b')) === 'Iluminação insuficiente' && ev8.length === 2 && ev8[1].causa === 'escuro' && ev8[1].etapa === 'dir' && ev8[1].escuro === true, 'continua escuro: a tela para, explica ("Iluminação insuficiente") e registra a falha com a causa', { titulo: await txt('.pzc-ft b'), ev: ev8.map((e) => ({ etapa: e.etapa, causa: e.causa, escuro: e.escuro, cont: e.diag && e.diag.cont })) });
  ok(fs.filter((f) => f.t === 'Melhore a iluminação.').length === 1, 'a voz orientou uma vez só: "Melhore a iluminação."');
  await quadro('A.frente'); await prazo('semRosto', 8000);
  await page.click('#pzcDeNovo');
  await etapa('dir', 20000);
  ok((await cad()).capturas === 3, 'com a luz de volta, "Tentar de novo" continua do mesmo ponto (3 capturas)');

  /* ---------- 9. perda temporária da detecção ---------- */
  console.log('\n9 · Perda temporária da detecção facial');
  await page.waitForTimeout(1500);
  await quadro('vazio');
  ok(await ajudaCom(/Não estou vendo o rosto/, 10000), 'o rosto some por um instante: "Não estou vendo o rosto. Volte para a frente da câmera."');
  await page.waitForTimeout(1500); await quadro('A.frente'); await page.waitForTimeout(2500);
  c = await cad();
  ok(c && !c.parado && c.etapa === 'dir' && c.capturas === 3, 'o rosto volta e o cadastro segue da mesma etapa, sem falha e sem perder capturas');

  /* ---------- 3c e 4. o outro lado e a volta ao centro ---------- */
  console.log('\n3 e 4 · O outro lado e a posição central');
  await quadro('A.esq');
  ok(await ajudaCom(/Esse lado já foi/, 12000) && (await cad()).capturas === 3, 'virar de novo para o lado já capturado não conta: "Esse lado já foi. Agora vire para a direita."');
  await quadro('A.dir');
  await feita('dir');
  ok((await cad()).capturas === 4, `cabeça para a direita (giro ${GIROS.A.dir}): etapa concluída, 4ª captura`);
  await etapa('volta', 20000);
  ok(await ajudaCom(/Volte a olhar diretamente para a câmera/, 12000) && (await cad()).capturas === 4, 'ainda de lado na etapa "Retorne à posição central": não captura e orienta a voltar');
  await page.click('#pzTirar');
  ok(await ajudaCom(/Para capturar, olhe de frente/, 8000) && (await cad()).capturas === 4, '"Capturar agora" também não dispensa a posição central');
  await quadro('A.frente');
  await sucesso();
  const d1 = await rosto('f1');
  ok(!!(d1 && d1.cods && d1.cods.length === 5 && d1.cods.every((x) => typeof x === 'string' && x.length === 344) && d1.fotos === 5 && d1.ativo === true && d1.termo && d1.termo.em && d1.roteiro === 'guiado' && /face-api/.test(d1.modelo)), 'de volta ao centro: 5ª captura e o cadastro é gravado com 5 códigos, termo de ciência e a marca do roteiro guiado');
  ok(!JSON.stringify(d1).includes('data:image') && (await page.evaluate(() => window.__arquivos.length)) === 0, 'nenhuma foto é guardada: só os códigos numéricos');
  const r4 = await page.evaluate(() => { const v = document.querySelector('.pz-cad'); return { n: v.querySelector('#pkCadN').textContent, barra: v.querySelector('#pzcBarra').getAttribute('aria-valuenow'), feitas: v.querySelectorAll('#pzPontos li.pz-feito').length, txt: v.querySelector('.pz-cadp').textContent }; });
  ok(r4.barra === '100' && r4.feitas === 7 && r4.n === 'Concluído' && /5 capturas\. Ana já pode ser identificado/.test(r4.txt), 'tela de conclusão: barra em 100%, as 7 etapas marcadas e "Cadastro facial realizado com sucesso"');
  await ate(() => Array.from(window.__srv.estado.docs.values()).some((d) => d.colecao === 'pontoEventos' && Object.values(d.dados.items || {}).some((e) => e.tipo === 'admin')), null, 8000).catch(() => {});
  ok((await eventos('admin')).some((e) => e.acao === 'biometria_cadastrada' && e.funcionarioId === 'f1'), 'o cadastro entra no histórico de alterações do ponto', (await eventos()).map((e) => [e.tipo, e.acao || e.motivo]));
  await foto('cadastro-5-sucesso-celular');

  /* ---------- captura opcional com boné ou óculos ---------- */
  await page.click('#pzcExtra');
  await ate(() => { const c = JB_PONTO.cadastro(); return !!c && c.modo === 'extra' && c.pronto; }, null, 20000);
  ok(/boné, o capacete ou os óculos/.test(await txt('#pzInstr')) && (await txt('#pkCadN')) === 'Captura a mais', 'depois de salvo, a captura opcional com boné, capacete ou óculos continua disponível');
  await ate(() => /realizado com sucesso/.test((document.querySelector('.pz-cad') || {}).textContent || '') && !document.querySelector('.pz-cad #pzcExtra'), null, 60000);
  const d1x = await rosto('f1');
  ok(d1x.cods.length === 6 && d1x.cadastradoEm === d1.cadastradoEm && d1x.cods.slice(0, 5).join() === d1.cods.join(), 'a captura a mais entra como 6º código, sem mexer nos 5 do roteiro');
  await page.click('#pzFim');
  await ate(() => !document.querySelector('.pz-cad') && /Cadastrado/.test(document.querySelector('[data-rosto="f1"]').textContent), null, 8000);
  ok(await page.evaluate(() => !JB_PONTO.camera().ligada && window.__cam.vivas.size === 0), 'fechou o cadastro: a câmera é desligada');

  /* ---------- 5 e 6. a voz: idioma, ordem, sem repetir, sem falar por cima, junto com a tela ---------- */
  console.log('\n5 e 6 · Orientação por voz');
  fs = await falas();
  const inst = fs.filter((f) => INSTRUCOES.includes(f.t));
  const esperada = ['Posicione seu rosto em frente à câmera.', 'Olhe diretamente para a câmera.', 'Mantenha o rosto parado.', 'Movimente lentamente a cabeça para a esquerda.', 'Movimente lentamente a cabeça para a esquerda.', 'Agora, movimente a cabeça para a direita.', 'Agora, movimente a cabeça para a direita.', 'Retorne à posição central.'];
  ok(inst.map((f) => f.t).join('|') === esperada.join('|'), 'a voz deu a instrução de cada etapa na ordem certa, uma vez por entrada na etapa (de novo só depois de "Tentar de novo")');
  ok(fs.every((f) => f.lang === 'pt-BR' && /Brasil|Brazil/.test(f.voz || '') && f.rate >= 0.9 && f.rate <= 1.05 && f.vol === 1), `voz em português do Brasil (${fs[0].voz}), em velocidade confortável (${fs[0].rate}) e volume cheio`);
  ok(inst.every((f) => f.tela === TELA_DA_FALA[f.t]), 'voz e imagem juntas: em cada instrução falada, a tela mostrava a mesma etapa');
  ok(fs.some((f) => f.t === 'Cadastro facial realizado com sucesso.' && /realizado com sucesso/.test(f.sucesso)), 'ao concluir: "Cadastro facial realizado com sucesso."');
  const v5 = await page.evaluate(() => ({ sobre: window.__voz.sobrepostas, canc: window.__voz.cancelamentos }));
  ok(v5.sobre === 0, 'nenhuma fala começou por cima de outra');
  const repet = fs.filter((f, i) => i > 0 && f.t === fs[i - 1].t && f.em - fs[i - 1].em < 8000);
  const dicas = fs.filter((f) => !INSTRUCOES.includes(f.t) && !/sucesso|Não foi possível|guardada/.test(f.t));
  ok(repet.length === 0 && dicas.length <= 8, `nenhuma frase repetida em seguida; orientações curtas ditas: ${dicas.length} (${[...new Set(dicas.map((f) => f.t))].join(' / ')})`);

  /* ---------- 2. outra pessoa em seguida, com a voz desligada e os lados na ordem trocada ---------- */
  console.log('\n2 · Funcionários diferentes em sequência (voz desligada, lados em qualquer ordem)');
  await quadro('B.frente');
  await abrirCad('f2', { esperar: false });
  await page.click('#pzVoz');
  const nAntes = (await falas()).length;
  ok((await page.getAttribute('#pzVoz', 'aria-pressed')) === 'false' && (await page.evaluate(() => localStorage.getItem('jb-cad-voz'))) === '0' && /voz desligada/.test(await page.getAttribute('#pzVoz', 'aria-label')), 'o botão desliga a orientação por voz e a escolha fica guardada no aparelho');
  await page.evaluate(() => { window.__vistas = new Set(); window.__tmV = setInterval(() => { const e = document.querySelector('.pz-cad #pzInstr'); if (e && e.textContent) window.__vistas.add(e.textContent); }, 80); });
  await ate(() => JB_PONTO.pronta() && JB_PONTO.camera().ligada, null, 180000);
  await etapa('esq');
  c = await cad();
  ok(c.capturas === 2 && c.feitas.join() === 'pos,olhar,centro', 'a segunda pessoa começa do zero (nada da primeira fica na tela)');
  await quadro('B.dir');   // pediu a esquerda; a pessoa virou para a direita
  await feita('dir');
  c = await cad();
  ok(c.capturas === 3 && !c.feitas.includes('esq'), 'pediu a esquerda e a pessoa virou para a direita: vale como o lado direito (ninguém fica preso por confundir os lados)');
  await ate(() => (document.querySelector('.pz-cad #pzInstr') || {}).textContent === 'Movimente a cabeça para a esquerda', null, 20000).catch(() => {});
  ok((await txt('#pzInstr')) === 'Movimente a cabeça para a esquerda' && (await cad()).etapa === 'esq', 'e a tela pede o lado que falta: "Movimente a cabeça para a esquerda"', await txt('#pzInstr'));
  await quadro('B.esq'); await feita('esq');
  await etapa('volta', 20000);
  await quadro('B.frente'); await sucesso();
  const vistas = await page.evaluate(() => { clearInterval(window.__tmV); return Array.from(window.__vistas); });
  const pedidas = ['Posicione o rosto dentro da área indicada', 'Olhe diretamente para a câmera', 'Mantenha a cabeça centralizada', 'Movimente a cabeça para a esquerda', 'Retorne à posição central'];
  const d2 = await rosto('f2');
  ok(!!(d2 && d2.cods.length === 5 && d2.roteiro === 'guiado') && (await rosto('f1')).cods.length === 6, 'o cadastro da segunda pessoa é gravado (5 códigos) e o da primeira continua como estava');
  ok((await falas()).length === nAntes && pedidas.every((p) => vistas.includes(p)), `com a voz desligada nada foi falado e as instruções escritas apareceram em todas as etapas (${pedidas.filter((p) => vistas.includes(p)).length} de ${pedidas.length}): o cadastro não depende da voz`, vistas);
  await page.click('#pzVoz');
  ok((await page.getAttribute('#pzVoz', 'aria-pressed')) === 'true' && (await page.evaluate(() => localStorage.getItem('jb-cad-voz'))) === '1', 'o mesmo botão liga a voz de novo');
  await page.click('#pzFim');
  await ate(() => !document.querySelector('.pz-cad'), null, 8000);

  /* ---------- 11. identificação depois do cadastro ---------- */
  console.log('\n11 · Identificação do funcionário depois do cadastro');
  const r11 = await page.evaluate(async (qs) => { const P = JB_PONTO, img = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; };
    const a = await P.ver(await img(qs[0])), b = await P.ver(await img(qs[1])); return { a: P.comparar(a.desc), b: P.comparar(b.desc), ab: P.dist(a.desc, b.desc), lim: P.limites().LIMITE }; }, [Q['A.frente'], Q['B.frente']]);
  ok(r11.a.fid === 'f1' && r11.a.d < 0.3 && r11.b.fid === 'f2' && r11.b.d < 0.3 && r11.ab > 0.55, `cada rosto cadastrado é reconhecido como a própria pessoa (Ana a ${r11.a.d.toFixed(2)}, Bruna a ${r11.b.d.toFixed(2)}; uma da outra a ${r11.ab.toFixed(2)}; limite ${r11.lim})`);
  await quadro('vazio');
  await page.evaluate(() => { location.hash = '#/pontoFacial'; });
  await page.waitForSelector('#pzReabrir', { timeout: 10000 }); await page.click('#pzReabrir');
  await page.waitForSelector('.pz video', { timeout: 8000 });
  const cartao = (nome) => ate((nome) => { const x = document.getElementById('pzCard'); return !!x && !x.hidden && x.textContent.includes(nome); }, nome, 120000).then(() => true, () => false);
  await quadro('A.frente');
  const okA = await cartao('Ana Teste Souza');
  await quadro('vazio'); await ate(() => document.getElementById('pzCard').hidden, null, 30000).catch(() => {});
  await quadro('B.frente');
  const okB = await cartao('Bruna Teste Lima');
  ok(okA && okB, 'na tela do ponto, a câmera identifica sozinha a Ana e depois a Bruna pelo nome');
  await quadro('vazio');
  await page.evaluate(() => { JB_PONTO.fechar(); location.hash = '#/pontoGestao/funcionarios'; });
  await page.waitForSelector('#pgTabRostos [data-rosto="f1"]', { timeout: 15000 });
  ok(await page.evaluate(() => !JB_PONTO.camera().ligada), 'saiu do ponto: a câmera é desligada');

  /* ---------- 7. reiniciar, cancelar e os dados que já existiam ---------- */
  console.log('\n7 · Cancelamento, reinício e preservação do cadastro que já existe');
  const antes = JSON.stringify(await rosto('f1')), nAdm = (await eventos('admin')).length;
  await quadro('A.frente');
  await abrirCad('f1', { termo: false });   // já tem o termo registrado: não pede de novo
  await etapa('esq');
  const nF = (await falas()).length;
  await page.click('#pzReiniciar');
  await ate(() => { const c = JB_PONTO.cadastro(); return !!c && c.capturas === 0 && c.feitas.length === 0; }, null, 8000);
  await feita('olhar');
  fs = await falas();
  const cortada = fs[nF - 1];
  ok(fs.slice(nF).some((f) => f.t === 'Posicione seu rosto em frente à câmera.') && (await page.evaluate(() => window.__voz.sobrepostas)) === 0, '"Reiniciar" volta para a primeira etapa, zera as capturas desta tentativa e a voz recomeça');
  ok(!!cortada && (cortada.cortada || (cortada.fim && cortada.fim <= fs[nF].em)), 'na mudança de etapa, a fala anterior é interrompida antes da nova (nunca as duas juntas)');
  await page.click('#pzCancelar');
  await ate(() => !document.querySelector('.pz-cad'), null, 8000);
  ok(JSON.stringify(await rosto('f1')) === antes && (await eventos('admin')).length === nAdm && (await page.evaluate(() => !JB_PONTO.camera().ligada && window.__cam.vivas.size === 0)), '"Cancelar" fecha, desliga a câmera e não grava nada: o cadastro que já existia continua igual, byte a byte');
  await abrirCad('f1', { termo: false });
  await page.keyboard.press('Escape');
  await ate(() => !document.querySelector('.pz-cad'), null, 8000);
  ok(JSON.stringify(await rosto('f1')) === antes, 'a tecla Esc também cancela sem alterar nada');

  /* ---------- câmera sem permissão ---------- */
  console.log('\nFalhas técnicas: câmera sem permissão');
  await page.evaluate(() => { window.__cam.negar = true; });
  await abrirCad('f3', { esperar: false });
  await parou(20000);
  const evC = (await falhasCad(3)).filter((e) => e.causa === 'camera');
  ok((await txt('.pzc-ft b')) === 'A câmera não abriu' && /permissão da câmera/.test(await txt('.pzc-falha')) && evC.length === 1 && evC[0].diag.erro === 'NotAllowedError', 'câmera sem permissão: a tela explica na hora, com o que fazer, e registra a falha (não fica tentando para sempre)', { titulo: await txt('.pzc-ft b'), txt: (await txt('.pzc-falha')).slice(0, 200), ev: evC.map((e) => e.diag) });
  await page.evaluate(() => { window.__cam.negar = false; });
  await page.click('#pzcDeNovo');
  await etapa('olhar', 60000);
  ok(true, 'liberada a câmera, "Tentar de novo" começa o cadastro normalmente');
  await page.click('#pzCancelar'); await ate(() => !document.querySelector('.pz-cad'), null, 8000);

  /* ---------- no computador, do começo ao fim; rosto parecido com outro cadastro ---------- */
  console.log('\n10 · No computador, do começo ao fim (e o aviso de rosto parecido com outro cadastro)');
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(300);
  await quadro('A.frente');   // a Carla (f3) com o rosto da Ana: o sistema precisa avisar
  await abrirCad('f3');
  await etapa('esq'); await quadro('A.esq'); await feita('esq'); await foto('cadastro-6-esquerda-computador');
  await quadro('A.dir'); await feita('dir'); await etapa('volta', 20000); await quadro('A.frente');
  await page.waitForSelector('.pz-dlg', { timeout: 90000 });
  const dlg = await page.textContent('.pz-dlg');
  ok(/Rosto parecido com outro cadastro/.test(dlg) && /Ana Teste Souza/.test(dlg) && !(await rosto('f3')), 'no computador o roteiro vai até o fim; rosto igual ao de outra pessoa cadastrada: o aviso de antes continua e nada é gravado sem resposta');
  const mD = await medidas();
  ok(!mD.cobre && mD.largura, 'no computador a marca do rosto fica à esquerda e o quadro à direita, sem se cobrirem');
  await page.click('.pz-dlg [data-r="0"]');
  await ate(() => !document.querySelector('.pz-cad'), null, 8000);
  ok(!(await rosto('f3')), 'cancelado o aviso, o cadastro da Carla não é gravado');

  ok(semErros(erros).length === 0, 'nenhum erro de programa durante o teste' + (semErros(erros).length ? ': ' + semErros(erros).slice(0, 3).join(' | ') : ''));
} finally {
  await browser.close(); http.close();
}
console.log(falhas ? `\nCadastro facial: ${falhas} conferência(s) falharam.` : '\nCadastro facial: todas as conferências passaram.');
process.exit(falhas ? 1 : 0);
