// fish-ncm：部署到你自己的 Cloudflare。首页是设置页；/mcp/<密钥> 是 MCP；每分钟 cron 自动陪聊
import { session, mk, J, CORS } from "./core.js";
import { mcp } from "./mcp.js";
import PAGE from "./page.html";

const QR = "https://api-enhanced-orcin-eta.vercel.app";
const qget = async (p) => (await fetch(QR + p + (p.includes("?") ? "&" : "?") + "timestamp=" + Date.now())).json();
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("fish-ncm|" + s)))].map((v) => v.toString(16).padStart(2, "0")).join("");
const rid = (n) => { const ab = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map((v) => ab[v % ab.length]).join(""); };
const getCfg = async (env) => JSON.parse((await env.KV.get("cfg")) || "{}");
const putCfg = (env, c) => env.KV.put("cfg", JSON.stringify(c));

async function api(r, env, p) {
  const b = await r.json().catch(() => ({}));
  const pwH = await env.KV.get("pw");
  if (p === "/api/info") return J({ hasPw: !!pwH });
  if (p === "/api/pw") {
    if (pwH) return J({ ok: false, msg: "已经设置过密码了" }, 403);
    if (String(b.pw || "").length < 4) return J({ ok: false, msg: "密码至少 4 位" }, 400);
    try { await env.KV.put("pw", await hash(b.pw)); } catch (e) { return J({ ok: false, msg: "Cloudflare KV 写不进去（多半是今天免费写入额度用完了，北京时间早上 8 点重置）：" + String(e && e.message || e).slice(0, 80) }, 500); } return J({ ok: true });
  }
  if (!pwH || (await hash(r.headers.get("x-pw") || "")) !== pwH) return J({ ok: false, msg: "密码不对" }, 401);
  const c = await getCfg(env), origin = new URL(r.url).origin;
  const view = () => ({ ok: true, nick: c.nick || "", uid: c.uid || "", login: !!c.cookie, ai: { base: (c.ai || {}).base || "", model: (c.ai || {}).model || "", hasKey: !!(c.ai || {}).key }, persona: c.persona || "", me: c.me || "", on: !!c.on, mcp: c.mk && c.cookie ? origin + "/mcp/" + c.mk : "" });
  if (p === "/api/state") return J(view());
  if (p === "/api/qr") {
    const k = (await qget("/login/qr/key")).data.unikey, q = (await qget("/login/qr/create?key=" + k + "&qrimg=true")).data;
    return J({ ok: true, key: k, img: q.qrimg });
  }
  if (p === "/api/qrcheck") {
    const x = await qget("/login/qr/check?key=" + encodeURIComponent(String(b.key || "")) + "&noCookie=true");
    if (x.code !== 803) return J({ ok: true, code: x.code, nick: x.nickname || "" });
    const ck = String(x.cookie || "").split(";").map((s) => s.trim()).filter((s) => /^(MUSIC_U|__csrf)=/.test(s)).filter((s, i, a) => a.findIndex((y) => y.split("=")[0] === s.split("=")[0]) === i).join("; ");
    const did = [...crypto.getRandomValues(new Uint8Array(26))].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    let pf = {}; try { pf = (await mk({ cookie: ck, did }).request("login")).profile || {}; } catch (e) {}
    if (!pf.userId) return J({ ok: false, msg: "登录没成功，再扫一次" });
    Object.assign(c, { cookie: ck, did, uid: String(pf.userId), nick: pf.nickname || "" }); c.mk || (c.mk = rid(24));
    await putCfg(env, c); return J({ ...view(), code: 803 });
  }
  if (p === "/api/save") {
    const ai = c.ai || {};
    c.ai = { base: String(b.base || "").trim() || ai.base || "", model: String(b.model || "").trim() || ai.model || "", key: String(b.key || "").trim() || ai.key || "" };
    c.persona = String(b.persona || "").slice(0, 8000); c.me = /^\d+$/.test(String(b.me || "")) ? String(b.me) : ""; c.on = !!b.on; c.mk || (c.mk = rid(24));
    await putCfg(env, c); return J(view());
  }
  if (p === "/api/models") {
    const ai = c.ai || {}, base = (String(b.base || "").trim() || ai.base || "").replace(/\/+$/, ""), key = String(b.key || "").trim() || ai.key || "";
    if (!/^https?:\/\//.test(base)) return J({ ok: false, msg: "先填 API 地址" });
    try {
      const x = await fetch(base + "/models", { headers: key ? { Authorization: "Bearer " + key } : {} });
      const t = await x.text(); let d = null; try { d = JSON.parse(t); } catch (e) {}
      if (!x.ok) return J({ ok: false, msg: "拉取失败（" + x.status + "）" + ((d && d.error && (d.error.message || d.error)) || "").toString().slice(0, 80) });
      const arr = Array.isArray(d) ? d : (d && (d.data || d.models)) || [];
      const ids = [...new Set(arr.map((m) => typeof m === "string" ? m : m && (m.id || m.name)).filter(Boolean).map(String))].sort();
      return ids.length ? J({ ok: true, models: ids }) : J({ ok: false, msg: "没拉到模型，检查地址是不是到 /v1" });
    } catch (e) { return J({ ok: false, msg: "连不上这个地址" }); }
  }
  if (p === "/api/mem" || p === "/api/memadd" || p === "/api/memdel") {
    let M = []; try { M = JSON.parse((await env.KV.get("mem")) || "[]"); } catch (e) {}
    if (p === "/api/memadd") { const t = String(b.text || "").trim().slice(0, 200); t && M.push({ t: Date.now(), by: "你", text: t }); }
    if (p === "/api/memdel") M = M.filter((x) => x.t !== Number(b.t));
    M = M.slice(-60); p !== "/api/mem" && await env.KV.put("mem", JSON.stringify(M)); return J({ ok: true, mem: M });
  }
  if (p === "/api/newlink") { c.mk = rid(24); await putCfg(env, c); return J(view()); }
  if (p === "/api/logout") { delete c.cookie; delete c.did; c.on = false; await putCfg(env, c); return J(view()); }
  return J({ ok: false }, 404);
}

export default {
  async fetch(r, env) {
    const p = new URL(r.url).pathname;
    if (r.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (p.startsWith("/api/") && r.method === "POST") return api(r, env, p);
    if (p.startsWith("/mcp/")) {
      const c = await getCfg(env);
      if (!c.mk || p.slice(5).replace(/\/$/, "") !== c.mk || !c.cookie) return J({ error: "MCP 链接不对，或者小号还没登录" }, 401);
      const res = await mcp(r, env, c, mk), h = new Headers(res.headers);
      Object.entries(CORS).forEach(([k, v]) => h.set(k, v));
      return new Response(res.body, { status: res.status, headers: h });
    }
    return new Response(PAGE, { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-cache" } });
  },
  async scheduled(ev, env, ctx) {
    ctx.waitUntil((async () => {
      const c = await getCfg(env);
      if (!c.on || !c.cookie || !(c.ai || {}).key) return;
      const me0 = c.me;
      try { await session(c, env, Date.now() + 52e3); } catch (e) { const m = String((e && (e.stack || e.message)) || e).slice(0, 800); if ((await env.KV.get("lastErr")) !== m) await env.KV.put("lastErr", m); }
      if (c.me && c.me !== me0) { const c2 = await getCfg(env); c2.me = c.me; await putCfg(env, c2); }
    })());
  },
};
