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
// pessoa para o roteiro do cadastro: de frente, virando para a esquerda DELA e para a direita DELA, em vários graus.
// A escolha é por medida (a mesma do programa), não por ângulo: a foto de exemplo nem sempre está bem de frente.
// Devolve { frente, esq, esqPouco, dir, dirPouco, demais, foto: [...], giros: {...} } com cada quadro em JPEG (data URL),
// ou null se a foto não serve (rosto que o detector não acompanha de um lado ao outro).
export async function quadrosDaPessoa(base, fns) {
  const girar = (0, eval)('(' + fns.girarRosto + ')'), foto = (0, eval)('(' + fns.girarFoto + ')'), cabeca = (0, eval)('(' + fns.soCabeca + ')'), medir = (0, eval)('(' + fns.medirGiro + ')');
  const fa = window.faceapi, op = (n) => new fa.TinyFaceDetectorOptions({ inputSize: n, scoreThreshold: 0.5 });
  const olhar = async (c, n) => { const r = (await fa.detectAllFaces(c, op(n)).withFaceLandmarks()).sort((p, q) => q.detection.box.area - p.detection.box.area)[0]; return r ? { nota: r.detection.score, giro: medir(r.landmarks.positions.map((p) => [p.x, p.y])) } : null; };
  const d0 = (await fa.detectAllFaces(base, op(416)).withFaceLandmarks()).sort((p, q) => q.detection.box.area - p.detection.box.area)[0];
  if (!d0) return null;
  const pts = d0.landmarks.positions.map((p) => [p.x, p.y]), limpo = cabeca(base, pts), tab = [];
  for (let g = -55; g <= 55; g += 5) { const c = girar(limpo, pts, g), a = await olhar(c, 224), b = await olhar(c, 320); tab.push({ g, c, a, b, ok: !!(a && b && a.nota >= 0.62 && b.nota >= 0.7 && Math.abs(a.giro - b.giro) <= 0.05) }); }
  const bons = tab.filter((t) => t.ok); if (bons.length < 6) return null;
  const fr = bons.slice().sort((p, q) => Math.abs(p.a.giro) - Math.abs(q.a.giro))[0]; if (Math.abs(fr.a.giro) > 0.04) return null;
  // o lado certo, dentro da faixa (nas duas olhadas do programa: a leve, de 224, e a da captura, de 320), o mais perto do alvo
  const perto = (alvo, de, ate) => { const s = Math.sign(alvo), l = bons.filter((t) => { const x = (t.a.giro - fr.a.giro) * s, y = (t.b.giro - fr.a.giro) * s; return x >= de && x <= ate && y >= de - 0.02 && y <= ate + 0.02; })
    .sort((p, q) => Math.abs((p.a.giro - fr.a.giro) - alvo) - Math.abs((q.a.giro - fr.a.giro) - alvo)); return l[0] || null; };
  const esq = perto(0.2, 0.14, 0.28), dir = perto(-0.2, 0.14, 0.28), esqPouco = perto(0.06, 0.03, 0.085), dirPouco = perto(-0.06, 0.03, 0.085);
  if (!esq || !dir || !esqPouco || !dirPouco) return null;
  const demais = tab.filter((t) => t.a && t.a.giro - fr.a.giro > 0.42).sort((p, q) => p.a.giro - q.a.giro)[0] || null;
  const url = (c) => c.toDataURL('image/jpeg', 0.92), fotos = [];
  for (const g of [-45, -30, -15, 15, 30, 45]) { const c = foto(fr.c, g), a = await olhar(c, 224); fotos.push({ g, url: url(c), giro: a ? a.giro - fr.a.giro : null }); }
  const G = (t) => (t ? +(t.a.giro - fr.a.giro).toFixed(3) : null);
  return { frente: url(fr.c), esq: url(esq.c), esqPouco: url(esqPouco.c), dir: url(dir.c), dirPouco: url(dirPouco.c), demais: demais ? url(demais.c) : null, foto: fotos,
    giros: { frente: +fr.a.giro.toFixed(3), esq: G(esq), esqPouco: G(esqPouco), dir: G(dir), dirPouco: G(dirPouco), demais: G(demais), graus: { frente: fr.g, esq: esq.g, dir: dir.g } } };
}
