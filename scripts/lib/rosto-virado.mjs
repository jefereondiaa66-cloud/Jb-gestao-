// Cabeça virando para os testes do cadastro facial guiado (V299).
// As fotos de exemplo da biblioteca face-api são paradas. Para testar o cadastro que acompanha o movimento da cabeça,
// estas funções fabricam, a partir de UM quadro com o rosto de frente e dos 68 pontos desse rosto:
//   girarRosto   a cabeça girada para um lado (modelo simples: a cabeça é um elipsoide com um ressalto no nariz; cada
//                ponto gira em torno do eixo do pescoço e o que fica na frente cobre o que fica atrás)
//   girarFoto    uma FOTOGRAFIA plana girada diante da câmera (todos os pontos no mesmo plano, com perspectiva):
//                é o que o cadastro precisa recusar
//   soCabeca     o mesmo quadro só com a cabeça (tira as outras pessoas da foto de exemplo)
//   medirGiro    a mesma medida que o programa usa (desvio do nariz ÷ distância entre os olhos)
// É uma aproximação para exercitar o programa de verdade (detecção, pontos do rosto, etapas, prazos e voz). Não é uma
// pessoa virando o rosto: o comportamento com gente de verdade só se confirma no aparelho.
// As funções rodam DENTRO da página (são enviadas como texto), por isso cada uma se basta, sem depender das outras.

export function girarRosto(img, pts, graus) {
  const w = img.width, h = img.height, S = 2;
  const c0 = document.createElement('canvas'); c0.width = w; c0.height = h;
  const x0 = c0.getContext('2d', { willReadFrequently: true }); x0.drawImage(img, 0, 0, w, h);
  const src = x0.getImageData(0, 0, w, h).data;
  let ex = 0, ey = 0; for (let i = 36; i < 48; i++) { ex += pts[i][0]; ey += pts[i][1]; } ex /= 12; ey /= 12;
  const cx = (pts[0][0] + pts[16][0]) / 2, a = (pts[16][0] - pts[0][0]) / 2, cy = ey + 0.25 * (pts[8][1] - ey), b = pts[8][1] - cy;
  const A = a * 1.28, B = b * 1.75, C = a * 1.25, nx = pts[30][0], ny = pts[30][1];
  const th = graus * Math.PI / 180, sn = Math.sin(th), cs = Math.cos(th);
  const n = w * h, mx = new Float32Array(n).fill(-1), my = new Float32Array(n), zb = new Float32Array(n).fill(-1e9);
  const s2x = 2 * (0.20 * a) ** 2, s2y = 2 * (0.38 * b) ** 2, yn = ny - 0.15 * b, yc = cy - 0.18 * b;
  for (let sy = 0; sy < h * S; sy++) {
    const y = (sy + 0.5) / S - 0.5, Yi = Math.round(y); if (Yi < 0 || Yi >= h) continue;
    const qy = ((y - yc) / B) ** 2, gy = ((y - yn) ** 2) / s2y;
    for (let sx = 0; sx < w * S; sx++) {
      const x = (sx + 0.5) / S - 0.5, dx = x - cx, q = 1 - (dx / A) ** 2 - qy;
      let X = x, Z = 0;
      if (q > 0) {   // dentro da cabeça: gira; fora, o fundo fica parado
        const z = C * Math.sqrt(q) + 0.30 * a * Math.exp(-(((x - nx) ** 2) / s2x + gy)), wg = q >= 0.22 ? 1 : q / 0.22;
        X = x + wg * (dx * cs + z * sn - dx); Z = wg * (-dx * sn + z * cs);
      }
      const Xi = Math.round(X); if (Xi < 0 || Xi >= w) continue;
      const k = Yi * w + Xi; if (Z >= zb[k]) { zb[k] = Z; mx[k] = x; my[k] = y; }
    }
  }
  // o que estava escondido e apareceu: usa o vizinho mais perto na mesma linha
  for (let y = 0; y < h; y++) {
    const o = y * w; let ult = -1;
    for (let x = 0; x < w; x++) { if (mx[o + x] >= 0) { if (ult >= 0 && x - ult > 1) for (let i = ult + 1; i < x; i++) { const k = i - ult <= x - i ? ult : x; mx[o + i] = mx[o + k]; my[o + i] = my[o + k]; } ult = x; } }
    if (ult < 0) for (let x = 0; x < w; x++) { mx[o + x] = x; my[o + x] = y; }
    else { let p = 0; while (mx[o + p] < 0) p++; for (let x = 0; x < p; x++) { mx[o + x] = mx[o + p]; my[o + x] = my[o + p]; } for (let x = ult + 1; x < w; x++) { mx[o + x] = mx[o + ult]; my[o + x] = my[o + ult]; } }
  }
  const sai = document.createElement('canvas'); sai.width = w; sai.height = h;
  const xs = sai.getContext('2d'), dst = xs.createImageData(w, h), d = dst.data;
  for (let k = 0; k < n; k++) {
    let fx = mx[k], fy = my[k]; fx = fx < 0 ? 0 : fx > w - 1.001 ? w - 1.001 : fx; fy = fy < 0 ? 0 : fy > h - 1.001 ? h - 1.001 : fy;
    const x1 = fx | 0, y1 = fy | 0, tx = fx - x1, ty = fy - y1, i = (y1 * w + x1) * 4, j = i + w * 4, p = k * 4;
    for (let c = 0; c < 3; c++) d[p + c] = (src[i + c] * (1 - tx) + src[i + 4 + c] * tx) * (1 - ty) + (src[j + c] * (1 - tx) + src[j + 4 + c] * tx) * ty;
    d[p + 3] = 255;
  }
  xs.putImageData(dst, 0, 0);
  return sai;
}

// Fotografia plana (papel ou tela) girada "graus" em torno do eixo vertical, vista de perto (com perspectiva).
export function girarFoto(img, graus, distancia) {
  const w = img.width, h = img.height, D = distancia || w * 1.2, th = graus * Math.PI / 180, sn = Math.sin(th), cs = Math.cos(th);
  const c0 = document.createElement('canvas'); c0.width = w; c0.height = h;
  const x0 = c0.getContext('2d', { willReadFrequently: true }); x0.drawImage(img, 0, 0, w, h);
  const src = x0.getImageData(0, 0, w, h).data;
  const sai = document.createElement('canvas'); sai.width = w; sai.height = h;
  const xs = sai.getContext('2d'), dst = xs.createImageData(w, h), d = dst.data;
  for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
    const u = X - w / 2, v = Y - h / 2, den = D * cs - u * sn, p = (Y * w + X) * 4;
    const s = den > 1 ? u * D / den : 1e9, t = v * (D + s * sn) / D, fx = w / 2 + s, fy = h / 2 + t;
    if (!(fx >= 0 && fx < w - 1 && fy >= 0 && fy < h - 1)) { d[p] = d[p + 1] = d[p + 2] = 118; d[p + 3] = 255; continue; }
    const x1 = fx | 0, y1 = fy | 0, tx = fx - x1, ty = fy - y1, i = (y1 * w + x1) * 4, j = i + w * 4;
    for (let c = 0; c < 3; c++) d[p + c] = (src[i + c] * (1 - tx) + src[i + 4 + c] * tx) * (1 - ty) + (src[j + c] * (1 - tx) + src[j + 4 + c] * tx) * ty;
    d[p + 3] = 255;
  }
  xs.putImageData(dst, 0, 0);
  return sai;
}

// Só a cabeça e o pescoço; o resto vira um fundo liso (as fotos de exemplo têm outras pessoas ao lado).
export function soCabeca(img, pts) {
  const w = img.width, h = img.height;
  const sai = document.createElement('canvas'); sai.width = w; sai.height = h;
  const xs = sai.getContext('2d', { willReadFrequently: true }); xs.drawImage(img, 0, 0, w, h);
  const im = xs.getImageData(0, 0, w, h), d = im.data;
  let ey = 0; for (let i = 36; i < 48; i++) ey += pts[i][1]; ey /= 12;
  const cx = (pts[0][0] + pts[16][0]) / 2, a = (pts[16][0] - pts[0][0]) / 2, cy = ey + 0.25 * (pts[8][1] - ey), b = pts[8][1] - cy;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = 1 - ((x - cx) / (a * 1.75)) ** 2 - ((y - (cy - 0.15 * b)) / (b * 2.3)) ** 2, m = q <= 0 ? 0 : q >= 0.18 ? 1 : q / 0.18, p = (y * w + x) * 4;
    d[p] = d[p] * m + 120 * (1 - m); d[p + 1] = d[p + 1] * m + 120 * (1 - m); d[p + 2] = d[p + 2] * m + 120 * (1 - m);
  }
  xs.putImageData(im, 0, 0);
  return sai;
}

// A medida do programa (função giro do ponto facial): desvio da ponta do nariz em relação ao meio dos olhos, dividido
// pela distância entre os olhos. pts: 68 pares [x, y].
export function medirGiro(pts) {
  const md = (a, b) => { let x = 0, y = 0; for (let i = a; i <= b; i++) { x += pts[i][0]; y += pts[i][1]; } const n = b - a + 1; return [x / n, y / n]; };
  const E = md(36, 41), D = md(42, 47), dx = D[0] - E[0], dy = D[1] - E[1], d = Math.hypot(dx, dy);
  return ((pts[30][0] - (E[0] + D[0]) / 2) * dx / d + (pts[30][1] - (E[1] + D[1]) / 2) * dy / d) / d;
}

// Monta, dentro de uma página que já tem a face-api carregada (detector pequeno e pontos do rosto), os quadros de uma
// pessoa para o roteiro do cadastro: de frente, virando para a esquerda DELA e para a direita DELA.
// A escolha é por medida (a mesma do programa), não por ângulo: a foto de exemplo nem sempre está bem de frente, e a
// medida muda um pouco de um computador para outro. Por isso cada quadro é PROCURADO: o simulador gira a cabeça até a
// medida chegar no alvo, com folga dos dois lados dos limites do programa (V300; antes a escolha era numa grade de 5 em
// 5 graus, com faixas justas, e na verificação automática do GitHub nenhuma foto servia).
// Alvos (giro medido a partir da posição de frente): virar = 0,20 (o programa aceita de 0,11 a 0,34); virar pouco = 0,078
// (o programa pede mais entre 0,045 e 0,11); virar demais = 0,46 (o programa pede menos acima de 0,34).
// Devolve { frente, esq, esqPouco, dir, dirPouco, demais, foto: [...], giros: {...} } com cada quadro em JPEG (data URL),
// ou { erro: 'motivo' } se a foto não serve (rosto que o detector não acompanha de um lado ao outro).
export async function quadrosDaPessoa(base, fns) {
  const girar = (0, eval)('(' + fns.girarRosto + ')'), foto = (0, eval)('(' + fns.girarFoto + ')'), cabeca = (0, eval)('(' + fns.soCabeca + ')'), medir = (0, eval)('(' + fns.medirGiro + ')');
  const fa = window.faceapi, op = (n) => new fa.TinyFaceDetectorOptions({ inputSize: n, scoreThreshold: 0.5 });
  const olhar = async (c, n) => { const r = (await fa.detectAllFaces(c, op(n)).withFaceLandmarks()).sort((p, q) => q.detection.box.area - p.detection.box.area)[0]; return r ? { nota: r.detection.score, giro: medir(r.landmarks.positions.map((p) => [p.x, p.y])) } : null; };
  const d0 = (await fa.detectAllFaces(base, op(416)).withFaceLandmarks()).sort((p, q) => q.detection.box.area - p.detection.box.area)[0];
  if (!d0) return { erro: 'o detector não achou o rosto na foto' };
  const pts = d0.landmarks.positions.map((p) => [p.x, p.y]), limpo = cabeca(base, pts), memo = new Map();
  /* um ângulo do simulador: o quadro e as duas olhadas do programa (a leve, de 224, e a da captura, de 320) */
  const em = async (g) => { g = Math.max(-62, Math.min(62, Math.round(g * 2) / 2)); if (!memo.has(g)) { const c = girar(limpo, pts, g); memo.set(g, { g, c, a: await olhar(c, 224), b: await olhar(c, 320) }); } return memo.get(g); };
  const vistos = () => [...memo.values()].filter((t) => t.a).sort((p, q) => p.g - q.g);
  const resumo = () => [...memo.values()].sort((p, q) => p.g - q.g).map((t) => t.g + '°:' + (t.a ? t.a.giro.toFixed(2) + '/' + t.a.nota.toFixed(2) : '—') + ' ' + (t.b ? t.b.giro.toFixed(2) + '/' + t.b.nota.toFixed(2) : '—')).join(' | ');
  for (const g of [-40, -30, -20, -10, 0, 10, 20, 30, 40]) await em(g);
  if (vistos().length < 5) return { erro: 'o detector perde o rosto quando a cabeça vira (viu em ' + vistos().length + ' de 9 ângulos): ' + resumo() };
  /* gira até a medida da olhada leve chegar em "alvo" (a medida cresce com o ângulo); serve() diz se o quadro presta */
  const buscar = async (alvo, serve) => {
    for (let i = 0; i < 7; i++) {
      const v = vistos(), prontos = v.filter(serve).sort((p, q) => Math.abs(p.a.giro - alvo) - Math.abs(q.a.giro - alvo));
      if (prontos.length && (i >= 5 || Math.abs(prontos[0].a.giro - alvo) <= 0.015)) return prontos[0];
      let lo = null, hi = null; for (const t of v) { if (t.a.giro <= alvo && (!lo || t.a.giro > lo.a.giro)) lo = t; if (t.a.giro >= alvo && (!hi || t.a.giro < hi.a.giro)) hi = t; }
      let g = lo && hi && lo !== hi ? lo.g + (hi.g - lo.g) * (alvo - lo.a.giro) / ((hi.a.giro - lo.a.giro) || 1e-6) : lo ? lo.g + 6 : hi ? hi.g - 6 : 0;
      g = Math.max(-62, Math.min(62, Math.round(g * 2) / 2));
      if (memo.has(g)) { const viz = [g + 0.5, g - 0.5, g + 1, g - 1, g + 2, g - 2].find((x) => Math.abs(x) <= 62 && !memo.has(x)); if (viz == null) break; g = viz; }
      await em(g);
    }
    return vistos().filter(serve).sort((p, q) => Math.abs(p.a.giro - alvo) - Math.abs(q.a.giro - alvo))[0] || null;
  };
  const boa = (t) => !!t.b && t.a.nota >= 0.55 && t.b.nota >= 0.66;   // quadro que o programa consegue capturar (a captura pede nota 0,6)
  const fr = await buscar(0, (t) => boa(t) && Math.abs(t.a.giro) <= 0.04 && Math.abs(t.b.giro) <= 0.06);
  if (!fr) return { erro: 'não achei a posição de frente: ' + resumo() };
  const r0 = fr.b.giro;   // o programa mede o giro a partir da captura de frente (a olhada de 320)
  const lado = (s, alvo, de, ate, captura) => buscar(r0 + s * alvo, (t) => { const x = (t.a.giro - r0) * s; if (!(x >= de && x <= ate)) return false; if (!captura) return true; const y = (t.b ? t.b.giro - r0 : NaN) * s; return boa(t) && y >= de - 0.02 && y <= ate + 0.02; });
  const esq = await lado(1, 0.2, 0.15, 0.26, true), dir = await lado(-1, 0.2, 0.15, 0.26, true);
  const esqPouco = await lado(1, 0.078, 0.058, 0.098, false), dirPouco = await lado(-1, 0.078, 0.058, 0.098, false);
  const falta = [!esq && 'virada para a esquerda', !dir && 'virada para a direita', !esqPouco && 'pouco virada para a esquerda', !dirPouco && 'pouco virada para a direita'].filter(Boolean);
  if (falta.length) return { erro: 'não consegui a cabeça ' + falta.join(', ') + ': ' + resumo() };
  /* virada demais: além do que o programa aceita (0,34). Se o detector já não acompanha tão longe, vale o quadro mais
     virado que o simulador faz: o programa perde o rosto e também pede para voltar */
  const demais = (await lado(1, 0.46, 0.37, 0.62, false)) || (await em(esq.g + 30));
  const url = (c) => c.toDataURL('image/jpeg', 0.92), fotos = [];
  for (const g of [-45, -30, -15, 15, 30, 45]) { const c = foto(fr.c, g), a = await olhar(c, 224); fotos.push({ g, url: url(c), giro: a ? a.giro - r0 : null }); }
  const G = (t) => (t && t.a ? +(t.a.giro - r0).toFixed(3) : null);
  return { frente: url(fr.c), esq: url(esq.c), esqPouco: url(esqPouco.c), dir: url(dir.c), dirPouco: url(dirPouco.c), demais: demais ? url(demais.c) : null, foto: fotos,
    giros: { frente: +fr.a.giro.toFixed(3), esq: G(esq), esqPouco: G(esqPouco), dir: G(dir), dirPouco: G(dirPouco), demais: G(demais), graus: { frente: fr.g, esq: esq.g, dir: dir.g }, olhadas: memo.size } };
}
