// 公共 MCP 入口：/mcp 只有登录工具；扫码后得到 /mcp/u/<加密令牌>，令牌里是对方自己的 cookie，服务器不存任何东西
const API = "https://api-enhanced-orcin-eta.vercel.app";
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
async function key(env) { const h = await crypto.subtle.digest("SHA-256", enc.encode("fish-mcp|" + env.MCP_SEC)); return crypto.subtle.importKey("raw", h, "AES-GCM", false, ["encrypt", "decrypt"]); }
export async function seal(env, o) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), enc.encode(JSON.stringify(o))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64u(out);
}
export async function open(env, t) {
  try { const b = unb64u(t); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, await key(env), b.slice(12)))); } catch (e) { return null; }
}
const get = async (p) => (await fetch(API + p + (p.includes("?") ? "&" : "?") + "timestamp=" + Date.now())).json();
const LOGIN_TOOLS = [
  { name: "netease_login_start", description: "第一步：生成网易云扫码登录二维码。用户用自己的网易云 App 扫码（可以截图后在网易云 App 的扫一扫里从相册选）并确认登录，然后调用 netease_login_check", inputSchema: { type: "object", properties: {} } },
  { name: "netease_login_check", description: "第二步：检查扫码结果。成功后返回用户专属的 MCP 地址，用户要把 MCP 地址换成它，之后所有网易云操作都用他自己的账号", inputSchema: { type: "object", properties: { key: { type: "string", description: "第一步返回的 key" } }, required: ["key"] } },
];
const NOTE = "这是公共入口，只能登录。登录后会得到你自己的专属地址，把 MCP 地址换成它就能用全部功能（看在放什么、搜歌切歌、读/发一起听房间聊天、私信、喜欢、评论、分享、改昵称签名）。";

export async function pub(r, env, mk) {
  if (r.method === "GET") return new Response("method not allowed", { status: 405 });
  let m; try { m = await r.json(); } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }); }
  const one = async (m) => {
    const id = m.id; if (id === undefined || id === null) return null;
    const ok = (result) => ({ jsonrpc: "2.0", id, result });
    if (m.method === "initialize") return ok({ protocolVersion: (m.params && m.params.protocolVersion) || "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "fish-ncm-login", version: "1.0.0" }, instructions: NOTE });
    if (m.method === "ping") return ok({});
    if (m.method === "tools/list") return ok({ tools: LOGIN_TOOLS });
    if (m.method !== "tools/call") return { jsonrpc: "2.0", id, error: { code: -32601, message: "method not found" } };
    const p = m.params || {}, a = p.arguments || {}, T = (t, err) => ok({ content: [{ type: "text", text: t }], ...(err ? { isError: true } : {}) });
    try {
      if (p.name === "netease_login_start") {
        const k = (await get("/login/qr/key")).data.unikey;
        const c = (await get("/login/qr/create?key=" + k + "&qrimg=true")).data;
        const img = String(c.qrimg || "").split(",")[1] || "";
        const pic = new URL(r.url).origin + "/qr/" + encodeURIComponent(k);
        return ok({ content: [{ type: "text", text: "请把下面的「二维码图片」链接原样发给用户：用户点开就是二维码，截图后在网易云 App 扫一扫里从相册选，确认登录。二维码约 2 分钟有效。\n二维码图片：" + pic + "\nkey：" + k + "\n用户说扫好了之后调用 netease_login_check。" }, ...(img ? [{ type: "image", data: img, mimeType: "image/png" }] : [])] });
      }
      if (p.name === "netease_login_check") {
        const k = String(a.key || ""); if (!k) return T("缺 key", 1);
        const x = await get("/login/qr/check?key=" + encodeURIComponent(k) + "&noCookie=true");
        if (x.code === 801) return T("还没扫码。扫完并在手机上确认后再查一次。");
        if (x.code === 802) return T("已扫码" + (x.nickname ? "（" + x.nickname + "）" : "") + "，请在网易云 App 里点确认登录，然后再查一次。");
        if (x.code === 800) return T("二维码过期了，请重新调用 netease_login_start。", 1);
        if (x.code !== 803) return T("状态 " + x.code + "：" + (x.message || ""), 1);
        const ck = String(x.cookie || "").split(";").map((s) => s.trim()).filter((s) => /^(MUSIC_U|__csrf)=/.test(s)).filter((s, i, arr) => arr.findIndex((y) => y.split("=")[0] === s.split("=")[0]) === i).join("; ");
        const da = crypto.getRandomValues(new Uint8Array(26)), did = [...da].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
        let pf = {}; try { pf = (await mk({ cookie: ck, did }).request("login")).profile || {}; } catch (e) {}
        if (!pf.userId) return T("登录好像没成功，请重新扫码。", 1);
        const tok = await seal(env, { k: ck, d: did, u: String(pf.userId) });
        let url = new URL(r.url).origin + "/mcp/u/" + tok;
        if (env.save) try { const ab = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789", rb = crypto.getRandomValues(new Uint8Array(12)), sid = [...rb].map((v) => ab[v % ab.length]).join(""); await env.save(sid, tok); url = new URL(r.url).origin + "/m/" + sid; } catch (e) {}
        return T("登录成功：" + (pf.nickname || pf.userId) + "\n\n把 MCP 地址换成下面这个（这是你自己的专属地址，等于你账号的钥匙，不要发给别人）：\n" + url + "\n\n换好后就能用全部功能。账号退出登录或改密码后这个地址会失效，重新扫一次即可。");
      }
      return T("没有这个工具", 1);
    } catch (e) { return T("出错：" + String((e && e.message) || e), 1); }
  };
  if (Array.isArray(m)) return Response.json((await Promise.all(m.map(one))).filter(Boolean));
  const out = await one(m);
  return out ? Response.json(out) : new Response(null, { status: 202 });
}

export async function qrPage(k) {
  const c = (await get("/login/qr/create?key=" + encodeURIComponent(k) + "&qrimg=true")).data || {};
  const img = String(c.qrimg || "");
  return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>网易云扫码登录</title><body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#fff;color:#555;font:14px/1.7 -apple-system,sans-serif;text-align:center"><img src="' + img + '" style="width:240px;height:240px;image-rendering:pixelated"><p style="margin:18px 24px 0">截图这一页，打开网易云 App → 扫一扫 → 相册选这张图 → 确认登录<br>约 2 分钟内有效，然后回去说「扫好了」</p></body>', { headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-store" } });
}
