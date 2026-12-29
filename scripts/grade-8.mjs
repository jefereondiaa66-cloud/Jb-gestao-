#!/usr/bin/env node
// Grade de 8 pontos (V362): põe os espaços do programa na régua 8, 16, 24, 32... (4 só para detalhe miúdo).
//
//   node scripts/grade-8.mjs            mostra o que ainda está fora da grade
//   node scripts/grade-8.mjs --aplicar  põe na grade o que estiver fora (pode rodar quantas vezes quiser)
//
// Como funciona: cada espaço fora da grade vira uma peça com o valor antigo de reserva, por exemplo
//   padding:14px   →   padding:var(--jbg14,14px)
// O bloco <style id="jb-grade"> diz quanto vale cada peça na tela (--jbg14:16px). Onde a peça não existe (impressão,
// PDF, cupom, folha de documento, câmera do ponto ou com a chave do dono desligada) vale o número antigo, sem mudar nada.
// Família --jbg: espaços (padding, margin, gap). Família --jbl: altura e vão das linhas de lista e tabela. Família --jbc: os lados da célula de tabela (12 vira 8, para a tabela não passar da tela). Família --jbb: altura de botão e campo. Família --jbt: quadradinho de ícone.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RAIZ } from './construir.mjs';

export const ARQUIVOS = ['app/jb-gestao.html', 'nuvem/admin.html', 'nuvem/motorista.html', 'nuvem/funcionario.html', 'nuvem/ponto.html', 'nuvem/jb-nuvem.js'];

/* ---------- a régua ---------- */
export const espaco = (n) => (n < 2 ? n : n <= 5 ? 4 : n < 12 ? 8 : Math.floor((n + 4) / 8) * 8);
/* linha de lista e de tabela: a altura e o vão puxam para baixo, para a lista não ficar comprida */
export const linha = (n) => (n < 2 ? n : n < 7 ? 4 : n < 15 ? 8 : Math.floor((n + 1) / 8) * 8);
export const tamanho = (n) => Math.floor((n + 4) / 8) * 8;
export const coluna = (n) => (n > 11 && n < 13 ? 8 : espaco(n));
/* no celular, botão e campo que já eram grandes nunca encolhem: 42 vira 48, bom para o dedo */
export const dedo = (n) => (n > 40 && n <= 48 ? 48 : tamanho(n));
const nome = (f, n) => '--jb' + f + String(n).replace('.', '-');
const troca = (f, n) => { const a = Math.abs(n), v = `var(${nome(f, a)},${a}px)`; return n < 0 ? `calc(-1*${v})` : v; };
/* desfaz as peças: devolve o texto como era antes da grade (as conferências antigas leem o programa por aqui) */
export const semGrade = (t) => t.replace(/calc\(-1\*var\(--jb[gltbc][\d-]+,([\d.]+)px\)\)/g, '-$1px').replace(/var\(--jb[gltbc][\d-]+,([\d.]+)px\)/g, '$1px');

const LINHA = /(^|[\s>+~])(td|th|tr|li)([.:#[][^\s>+~]*)?$|\.[\w-]*-(it|item|li|lin|linha)([.:#[][^\s>+~]*)?$/i;
const ESPACO = /(?<![\w-])(?:padding|margin|gap|row-gap|column-gap|grid-gap)(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?\s*:\s*([^;{}]+)/g;
const PX = /(?<![\w.#-])(-?\d+(?:\.\d+)?|-?\.\d+)px\b/g;
/* já é peça? (o número de reserva dentro de var(--jbg..,Npx)) */
const jaE = (s, i) => /var\(--jb[gltbc][\d-]+,$/.test(s.slice(Math.max(0, i - 28), i));
/* numa linha de lista: vão e altura na família --jbl; dos lados, na família --jbc */
const poeLinha = (prop, valor) => {
  if (/gap/.test(prop) || /-(top|bottom)$|-block/.test(prop)) return poe(valor, 'l', linha);
  if (!/^(padding|margin)$/.test(prop)) return poe(valor, 'c', coluna);
  const v = valor.match(/(?:[^\s()]+|\((?:[^()]|\([^()]*\))*\))+|\s+/g) || [], n = v.filter((x) => x.trim() && !/^!/.test(x)).length; let k = 0;
  return v.map((x) => { if (!x.trim() || /^!/.test(x)) return x; const alto = n === 1 || k % 2 === 0; k++; return alto ? poe(x, 'l', linha) : poe(x, 'c', coluna); }).join('');
};
const poe = (valor, f, regra) => valor.replace(PX, (m, n, i) => { n = +n; const a = Math.abs(n); return jaE(valor, i) || regra(a) === a ? m : troca(f, n); });

/* ---------- tamanhos: só botão, campo e quadradinho de ícone ---------- */
const BOTAO = /(^|[\s>+~.#])(button|input|select|hv-p|[\w-]*btn[\w-]*|[\w-]*-bt|[\w-]*-b|[\w-]*chip[\w-]*|[\w-]*acao[\w-]*)([.:#[][^\s>+~]*)?$/i;
const FORA_TAM = /#top\b|\.top\b|#c2mob|#c2rail|c2-rail|#c3abas|abas|\.pf|#pf|ponto|cupom|\.tk\b|\.cp-|\.fvd|\.vdp-papel|svg|img|canvas|video|textarea|checkbox|radio|switch|\.ld-|:before|:after|\.barra|graf|bar\b/i;
const partes = (sel) => { const o = []; let n = 0, a = ''; for (const c of sel) { if (c === '(' || c === '[') n++; if (c === ')' || c === ']') n--; if (c === ',' && !n) { o.push(a.trim()); a = ''; } else a += c; } o.push(a.trim()); return o; };
const PXU = /^([\d.]+)px(\s*!important)?$/;
function tamanhos(sel, corpo) {
  if (FORA_TAM.test(sel)) return corpo;
  const ler = (p) => { const m = new RegExp('(?<![\\w-])' + p + '\\s*:\\s*([^;{}]+)').exec(corpo); const v = m && PXU.exec(m[1].trim()); return v ? +v[1] : 0; };
  const na = (n) => n >= 28 && n <= 76 && tamanho(n) !== n;
  const w = ler('width'), h = ler('height'), quadrado = w && w === h && na(w);
  const botao = partes(sel).every((s) => BOTAO.test(s.replace(/\([^()]*\)/g, '')));
  const muda = (props, n, f = 't') => { corpo = corpo.replace(new RegExp('(?<![\\w-])(' + props + ')(\\s*:\\s*)' + String(n).replace('.', '\\.') + 'px(?=\\s*(?:!important)?\\s*(?:;|$))', 'g'), (m, p, d) => p + d + troca(f, n)); };
  if (quadrado) muda('width|height|min-width|min-height|line-height', w);
  else if (botao) for (const p of ['height', 'min-height']) { const n = ler(p); if (na(n)) muda(p + '|line-height', n, 'b'); }
  /* a coluna onde o quadradinho mora anda junto com ele */
  return corpo.replace(/(?<![\w-])grid-template-columns\s*:\s*([^;{}]+)/g, (m, v) => (/repeat|auto-fi/.test(v) ? m : m.replace(v, v.replace(/(^|\s)(\d+)px(?=\s)/g, (x, e, n) => (na(+n) && +n <= 56 ? e + troca('t', +n) : x)))));
}

/* ---------- CSS ---------- */
const mascara = (css) => css.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|url\([^)]*\)/g, (m) => m.replace(/[^\n]/g, '\u0001'));
export function converterCss(css, { tam = true } = {}) {
  const m = mascara(css); let sai = '', ate = 0; const pilha = []; let ini = 0;
  for (let i = 0; i < m.length; i++) {
    const c = m[i];
    if (c === ';' && !pilha.some((x) => !x.at)) { ini = i + 1; continue; }
    if (c === '{') {
      const sel = m.slice(ini, i).replace(/\u0001/g, ' ').trim(), at = sel.startsWith('@') && !/^@(page|font-face|property)/.test(sel);
      pilha.push({ sel, at, i: i + 1 }); ini = i + 1; continue;
    }
    if (c === '}') {
      const b = pilha.pop(); ini = i + 1; if (!b || b.at || b.sel.startsWith('@')) continue;
      if (pilha.some((x) => /^@(keyframes|-webkit-keyframes)/.test(x.sel) || (/^@media/.test(x.sel) && /\bprint\b/.test(x.sel)))) continue;
      const corpo = css.slice(b.i, i), cm = m.slice(b.i, i); let novo = '', k = 0;
      const deLinha = partes(b.sel).every((x) => LINHA.test(x.replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '')));
      for (const d of cm.matchAll(ESPACO)) { const p = d.index + d[0].length - d[1].length, v = corpo.slice(p, p + d[1].length); novo += corpo.slice(k, p) + (deLinha ? poeLinha(d[0].split(':')[0].trim(), v) : poe(v, 'g', espaco)); k = p + d[1].length; }
      novo += corpo.slice(k); if (tam) novo = tamanhos(b.sel, novo);
      if (novo !== corpo) { sai += css.slice(ate, b.i) + novo; ate = i; }
    }
  }
  return sai + css.slice(ate);
}
/* espaço escrito no próprio elemento (style="...") dentro das telas */
const converterInline = (js) => js.replace(/style=(\\?")([^"]*)/g, (m, q, v) => (/(?:padding|margin|gap)/.test(v) ? `style=${q}` + v.replace(ESPACO, (d, val) => d.slice(0, d.length - val.length) + poe(val, 'g', espaco)) : m));
/* blocos de estilo criados por código na página: const st=...createElement('style')...textContent=`...` */
const converterCriados = (js) => js.replace(/(createElement\('style'\);[^`'\n]*?(?:st\.id='[^']*';)?st\.textContent=)(`[^`]*`|'[^']*')/g, (m, a, b) => (/\$\{|@page/.test(b) ? m : a + b[0] + converterCss(b.slice(1, -1)) + b[0]));

/* v362-grade-ajustes já nasce na régua (o 9 dele é 8 mais 1 da borda) */
const FORA_BLOCO = /id="(jb-tipografia|jb-grade|v362-grade-ajustes)"/;
/* Word: o arquivo é aberto fora do programa e não conhece as peças */
const FORA_FUNCAO = ['function wordDoc(D){'];
export function converter(arquivo, texto) {
  if (arquivo.endsWith('.js')) return converterLogin(texto);
  const guardados = []; const guarda = (t) => { guardados.push(t); return '\u0002' + (guardados.length - 1) + '\u0002'; };
  for (const f of FORA_FUNCAO) { const i = texto.indexOf(f); if (i < 0) continue; const j = texto.indexOf('\n}', i); texto = texto.slice(0, i) + guarda(texto.slice(i, j)) + texto.slice(j); }
  texto = texto.replace(/<style([^>]*)>([\s\S]*?)<\/style>|<script([^>]*)>([\s\S]*?)<\/script>/g, (tudo, ae, css, as, js) => {
    if (css !== undefined) return FORA_BLOCO.test(ae) ? tudo : `<style${ae}>${converterCss(css)}</style>`;
    return /\bsrc=|type=/.test(as) ? tudo : `<script${as}>${converterCriados(converterInline(js))}</script>`;
  });
  return texto.replace(/\u0002(\d+)\u0002/g, (m, n) => guardados[+n]);
}
/* tela de entrada da nuvem: o estilo são textos entre aspas, um por linha */
const converterLogin = (t) => t.split('\n').map((l) => (/^\s*'(#jb|@media)[^\n]*\{/.test(l) ? l.replace(/(\{)([^{}]*)(?=\})/g, (m, a, b) => a + b.replace(ESPACO, (d, val) => (/'/.test(val) ? d : d.slice(0, d.length - val.length) + poe(val, 'g', espaco)))) : l)).join('\n');

/* ---------- o bloco com o valor de cada peça ---------- */
/* folha de documento, planilha da produção (.v283-f), cupom e câmera do ponto guardam a medida de sempre (o que aparece é o que imprime) */
export const FORA_DA_GRADE = '#printDoc,.fvd,.cupom,.tk,.so-papel,.vdp-papel,.cpv-papel,.v283-f,.ponto-fixo';
export function pecas(textos) {
  const g = new Set(), l = new Set(), t = new Set(), b = new Set(), c = new Set();
  for (const x of textos) for (const m of x.matchAll(/var\(--jb([gltbc])([\d-]+),([\d.]+)px\)/g)) ({ g, l, t, b, c })[m[1]].add(+m[3]);
  const o = (x, y) => x - y;
  return { g: [...g].sort(o), l: [...l].sort(o), t: [...t].sort(o), b: [...b].sort(o), c: [...c].sort(o) };
}
export function blocoGrade(textos) {
  const { g, l, t, b, c } = pecas(textos), lista = (f, ns, r) => ns.map((n) => `${nome(f, n)}:${r(n)}px`).join(';');
  const nada = [...g.map((n) => nome('g', n)), ...l.map((n) => nome('l', n)), ...t.map((n) => nome('t', n)), ...b.map((n) => nome('b', n)), ...c.map((n) => nome('c', n))].map((n) => n + ':initial').join(';');
  return `<style id="jb-grade">
/* ===== V362 (29/12/2026, pedido do Jefferson) · grade de 8 pontos no programa inteiro =====
   Quanto vale, na tela, cada espaço que estava fora da régua. Gerado por scripts/grade-8.mjs: não editar à mão.
   Sem a peça (impressão, documento, cupom, câmera do ponto ou chave do dono desligada) vale a medida antiga. */
@media screen{html:not(.sem-grade){${lista('g', g, espaco)};${lista('l', l, linha)};${lista('t', t, tamanho)};${lista('b', b, tamanho)};${lista('c', c, coluna)}}
@media (max-width:700px){html:not(.sem-grade){${lista('b', b.filter((n) => dedo(n) !== tamanho(n)), dedo)}}}
:is(${FORA_DA_GRADE}){${nada}}}
</style>`;
}
export const RE_BLOCO = /<style id="jb-grade">[\s\S]*?<\/style>/;

export function rodar({ aplicar = false } = {}) {
  const antes = ARQUIVOS.map((f) => readFileSync(join(RAIZ, f), 'utf8')), depois = antes.map((t, i) => converter(ARQUIVOS[i], t));
  const bloco = blocoGrade(depois), app = depois[0];
  if (!RE_BLOCO.test(app)) throw new Error('app/jb-gestao.html: falta o bloco <style id="jb-grade"></style>');
  depois[0] = app.replace(RE_BLOCO, () => bloco);
  const fora = ARQUIVOS.map((f, i) => { const a = antes[i].split('\n'), b = depois[i].split('\n'); return a.length === b.length ? a.map((l, k) => (l === b[k] ? 0 : k + 1)).filter(Boolean).map((k) => f + ':' + k) : [f + ': bloco jb-grade desatualizado']; }).flat();
  if (aplicar) ARQUIVOS.forEach((f, i) => { if (antes[i] !== depois[i]) writeFileSync(join(RAIZ, f), depois[i]); });
  return { fora, bloco, depois };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const aplicar = process.argv.includes('--aplicar'), r = rodar({ aplicar });
  if (!r.fora.length) console.log('Tudo na grade de 8 pontos.');
  else console.log(`${r.fora.length} linhas ${aplicar ? 'postas na grade' : 'fora da grade (rode com --aplicar)'}: ${r.fora.slice(0, 12).join(' ')}${r.fora.length > 12 ? ' ...' : ''}`);
  if (r.fora.length && !aplicar) process.exitCode = 1;
}
