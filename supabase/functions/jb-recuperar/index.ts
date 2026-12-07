// JB Gestão · recuperação de senha por e-mail (motoristas das Despesas de Entrega) — V190, 06/12/2026
// Função separada do jb-auth de propósito: se algo der errado aqui, o login de todo mundo continua igual.
// Publicar SEM conferência de token (verify_jwt = false): quem pede a recuperação ainda não tem sessão.
// As ações do escritório (e-mail do motorista) conferem a sessão de administrador pelo próprio banco.
//
// Ações (POST /functions/v1/jb-recuperar/<ação>):
//   pedir          {usuario}                      público: manda o link por e-mail. Responde SEMPRE igual (não revela quem existe)
//   redefinir      {codigo, senhaNova}            público: gasta o link e grava a senha nova
//   email-definir  {userId, email}                administrador: guarda o e-mail de recuperação do motorista
//   email-retirar  {userId}                       administrador
//   email-status   {userIds: [...]}               administrador: se o envio está ligado e a máscara do e-mail de cada um
//   ping                                          acorda a função
//
// Segredos do envio (Supabase › Edge Functions › Secrets) — nada disso vai para o repositório:
//   EMAIL_PROVEDOR      "brevo" (padrão) ou "resend"
//   EMAIL_API_KEY       chave da conta do provedor
//   EMAIL_REMETENTE     e-mail remetente já verificado no provedor
//   EMAIL_REMETENTE_NOME  nome que aparece (padrão "JB ERP")
//   JB_SITE_URL         endereço do site (padrão https://jb-gestao-ceramica.netlify.app)
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const CHAVE_SERVICO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CHAVE_PUBLICA = Deno.env.get("SUPABASE_ANON_KEY")!;
const ORIGENS = (Deno.env.get("JB_ORIGENS") || "*").split(",").map((s) => s.trim()).filter(Boolean);
const SITE = (Deno.env.get("JB_SITE_URL") || "https://jb-gestao-ceramica.netlify.app").replace(/\/+$/, "");
const VALIDADE_MIN = 60;

const admin = createClient(SB_URL, CHAVE_SERVICO, { auth: { persistSession: false, autoRefreshToken: false } });
const comoUsuario = (token: string) => createClient(SB_URL, CHAVE_PUBLICA, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { headers: { Authorization: `Bearer ${token}` } },
});
const tokenDe = (req: Request) => (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");

let segredoCache: Promise<string> | null = null;
function segredo(): Promise<string> {
  if (!segredoCache) {
    segredoCache = (async () => {
      const { data, error } = await admin.rpc("jb_srv_segredo");
      if (error || !data) throw new Error("segredo das senhas não configurado");
      return String(data);
    })();
    segredoCache.catch(() => { segredoCache = null; });
  }
  return segredoCache;
}
// igual ao jb-auth: a senha interna é HMAC(segredo, usuario:senha)
async function senhaInterna(usuario: string, senha: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(await segredo()),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${usuario}:${senha}`));
  return "H" + Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function cors(req: Request) {
  const origem = req.headers.get("origin") || "";
  const permitida = ORIGENS.includes("*") ? "*" : (ORIGENS.includes(origem) ? origem : ORIGENS[0] || "");
  return {
    "Access-Control-Allow-Origin": permitida,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "7200",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
}
const ip = (req: Request) => (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;
class Falha extends Error { constructor(public status: number, public codigo: string, msg: string) { super(msg); } }
const falha = (status: number, codigo: string, msg: string) => new Falha(status, codigo, msg);
const str = (v: unknown, max = 200) => (typeof v === "string" ? v : "").slice(0, max);
const EMAIL_RE = /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const USUARIO_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function politicaSenha(senha: string, usuario: string) {
  const { data } = await admin.rpc("jb_srv_senha_min");
  const min = Number(data ?? 8) || 8;
  if (senha.length < min) throw falha(400, "senha_curta", `A senha precisa ter pelo menos ${min} caracteres.`);
  if (senha.length > 128) throw falha(400, "senha_longa", "A senha pode ter no máximo 128 caracteres.");
  if (senha.toLowerCase().includes(usuario.toLowerCase())) throw falha(400, "senha_fraca", "A senha não pode conter o nome de usuário.");
  if (/^(.)\1+$/.test(senha) || /^(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|senha|password)/i.test(senha)) {
    throw falha(400, "senha_fraca", "Escolha uma senha menos óbvia.");
  }
}

async function exigirAdmin(req: Request) {
  const token = tokenDe(req);
  if (!token) throw falha(401, "sem_sessao", "Entre no sistema para continuar.");
  const { data: q, error } = await comoUsuario(token).rpc("jb_quem");
  if (error || !q?.uid) throw falha(401, "sem_sessao", "Sessão inválida. Entre de novo.");
  if (!q.valida) throw falha(401, "sessao_encerrada", "Sua sessão foi encerrada. Entre de novo.");
  if (!q.admin) throw falha(403, "somente_admin", "Somente administradores podem fazer isso.");
  return { userId: String(q.uid) };
}

const envioLigado = () => !!Deno.env.get("EMAIL_API_KEY") && !!Deno.env.get("EMAIL_REMETENTE");

async function sha256Hex(txt: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function codigoNovo(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function enviarEmail(para: string, nome: string, link: string) {
  const chave = Deno.env.get("EMAIL_API_KEY"), de = Deno.env.get("EMAIL_REMETENTE");
  if (!chave || !de) { console.warn("jb-recuperar: envio de e-mail não configurado"); return; }
  const deNome = Deno.env.get("EMAIL_REMETENTE_NOME") || "JB ERP";
  const assunto = "JB ERP: crie uma nova senha";
  const primeiro = (nome || "").split(" ")[0] || "motorista";
  const texto = `Olá, ${primeiro}.\n\nVocê pediu para criar uma nova senha no aplicativo do motorista (JB ERP).\n\nAbra este link e escolha a senha nova:\n${link}\n\nO link vale por ${VALIDADE_MIN} minutos e só pode ser usado uma vez.\nSe não foi você, pode ignorar este e-mail: nada muda e a sua senha continua a mesma.\n\nJB ERP · Cerâmica Concretiza`;
  const corpo = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#1F2328">
<h2 style="margin:0 0 12px">Crie uma nova senha</h2>
<p>Olá, ${html(primeiro)}.</p>
<p>Você pediu para criar uma nova senha no aplicativo do motorista (JB ERP).</p>
<p style="margin:22px 0"><a href="${html(link)}" style="background:#1F2A44;color:#fff;text-decoration:none;padding:13px 22px;border-radius:6px;font-weight:700;display:inline-block">Criar nova senha</a></p>
<p style="font-size:13px;color:#5F6B7A">O link vale por ${VALIDADE_MIN} minutos e só pode ser usado uma vez. Se o botão não abrir, copie e cole no navegador:<br><span style="word-break:break-all">${html(link)}</span></p>
<p style="font-size:13px;color:#5F6B7A">Se não foi você, ignore este e-mail: nada muda e a sua senha continua a mesma.</p>
<p style="font-size:12px;color:#8a93a0;margin-top:24px">JB ERP · Cerâmica Concretiza</p></div>`;
  const provedor = (Deno.env.get("EMAIL_PROVEDOR") || "brevo").toLowerCase();
  let r: Response;
  if (provedor === "resend") {
    r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { "Authorization": `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `${deNome} <${de}>`, to: [para], subject: assunto, html: corpo, text: texto }),
    });
  } else {
    r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", headers: { "api-key": chave, "Content-Type": "application/json", "accept": "application/json" },
      body: JSON.stringify({ sender: { name: deNome, email: de }, to: [{ email: para }], subject: assunto, htmlContent: corpo, textContent: texto }),
    });
  }
  if (!r.ok) console.error("jb-recuperar: o provedor recusou o envio", r.status, (await r.text()).slice(0, 300));
}

async function pedir(req: Request, b: Record<string, unknown>) {
  const usuario = str(b.usuario, 40).trim().toLowerCase();
  const resposta = { ok: true };   // sempre a mesma resposta: ninguém descobre quais usuários existem
  if (!USUARIO_RE.test(usuario)) return resposta;
  const codigo = codigoNovo();
  const { data, error } = await admin.rpc("jb_srv_rec_pedir", {
    p_usuario: usuario, p_ip: ip(req), p_hash: await sha256Hex(codigo), p_minutos: VALIDADE_MIN });
  if (error) { console.error("jb-recuperar: pedir", error.message); return resposta; }
  if (data?.ok && data.email) {
    const link = `${SITE}/motorista.html#nova-senha=${codigo}`;
    const envio = enviarEmail(String(data.email), String(data.nome || ""), link).catch((e) => console.error("jb-recuperar: envio", e));
    // @ts-ignore: EdgeRuntime existe no Supabase; o envio termina depois da resposta
    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime.waitUntil) EdgeRuntime.waitUntil(envio); else await envio;
  }
  return resposta;
}

const MOTIVO: Record<string, string> = {
  invalido: "Este link não é válido. Peça um novo em “Esqueci minha senha”.",
  usado: "Este link já foi usado ou foi trocado por um mais novo. Peça um novo em “Esqueci minha senha”.",
  expirado: "Este link venceu. Peça um novo em “Esqueci minha senha”.",
  inativo: "Esta conta não pode usar o link. Procure o escritório.",
};

async function redefinir(req: Request, b: Record<string, unknown>) {
  const codigo = str(b.codigo, 100).trim();
  const nova = str(b.senhaNova, 128);
  if (codigo.length < 20 || !nova) throw falha(400, "dados", "Informe a senha nova.");
  const { data: u, error } = await admin.rpc("jb_srv_rec_usar", { p_hash: await sha256Hex(codigo), p_ip: ip(req) });
  if (error) throw falha(500, "servidor", "Não foi possível trocar a senha agora.");
  if (!u?.ok) throw falha(400, "link_" + String(u?.motivo || "invalido"), MOTIVO[String(u?.motivo)] || MOTIVO.invalido);
  const usuario = String(u.usuario);
  try {
    await politicaSenha(nova, usuario);
    const { error: e3 } = await admin.auth.admin.updateUserById(String(u.user_id), { password: await senhaInterna(usuario, nova) });
    if (e3) throw falha(500, "servidor", "Não foi possível trocar a senha agora. Tente de novo.");
  } catch (e) {
    await admin.rpc("jb_srv_rec_devolver", { p_id: u.id });   // o link continua valendo para tentar de novo
    throw e;
  }
  await admin.rpc("jb_srv_rec_concluida", { p_user: String(u.user_id), p_ip: ip(req) });
  return { ok: true, usuario };
}

async function emailDefinir(req: Request, b: Record<string, unknown>) {
  const eu = await exigirAdmin(req);
  const userId = str(b.userId, 60), email = str(b.email, 160).trim().toLowerCase();
  if (!UUID_RE.test(userId)) throw falha(400, "dados", "Motorista sem login ligado.");
  if (!EMAIL_RE.test(email)) throw falha(400, "email", "Confira o e-mail: ele não parece correto.");
  const { error } = await admin.rpc("jb_srv_rec_email_definir", { p_user: userId, p_email: email, p_autor: eu.userId, p_ip: ip(req) });
  if (error) throw falha(400, "email", error.message.includes("não encontrado") ? "Usuário não encontrado." : "Não foi possível guardar o e-mail.");
  return { ok: true, configurado: envioLigado() };
}
async function emailRetirar(req: Request, b: Record<string, unknown>) {
  const eu = await exigirAdmin(req);
  const userId = str(b.userId, 60);
  if (!UUID_RE.test(userId)) throw falha(400, "dados", "Motorista sem login ligado.");
  await admin.rpc("jb_srv_rec_email_retirar", { p_user: userId, p_autor: eu.userId, p_ip: ip(req) });
  return { ok: true };
}
async function emailStatus(req: Request, b: Record<string, unknown>) {
  await exigirAdmin(req);
  const ids = (Array.isArray(b.userIds) ? b.userIds : []).map((x) => str(x, 60)).filter((x) => UUID_RE.test(x)).slice(0, 200);
  const mascaras: Record<string, string> = {};
  await Promise.all(ids.map(async (id) => {
    const { data } = await admin.rpc("jb_srv_rec_email_mascara", { p_user: id });
    if (data) mascaras[id] = String(data);
  }));
  return { ok: true, configurado: envioLigado(), mascaras };
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ erro: "metodo" }), { status: 405, headers: h });
  try {
    const acao = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "";
    let corpo: Record<string, unknown> = {};
    try { corpo = await req.json(); } catch { corpo = {}; }
    const r = acao === "pedir" ? await pedir(req, corpo)
      : acao === "redefinir" ? await redefinir(req, corpo)
      : acao === "email-definir" ? await emailDefinir(req, corpo)
      : acao === "email-retirar" ? await emailRetirar(req, corpo)
      : acao === "email-status" ? await emailStatus(req, corpo)
      : acao === "ping" ? (await segredo().catch(() => {}), { ok: true })
      : null;
    if (r === null) return new Response(JSON.stringify({ erro: "acao" }), { status: 404, headers: h });
    return new Response(JSON.stringify(r), { headers: h });
  } catch (e) {
    if (e instanceof Falha) return new Response(JSON.stringify({ erro: e.codigo, mensagem: e.message }), { status: e.status, headers: h });
    console.error("jb-recuperar", e);
    return new Response(JSON.stringify({ erro: "servidor", mensagem: "Falha inesperada no servidor." }), { status: 500, headers: h });
  }
});
