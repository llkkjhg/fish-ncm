// MCP（Streamable HTTP，无状态 JSON-RPC）：用小号操作网易云
import { myLists, findList, songsOf, addTo, delFrom } from "./pl.js";
import SDK from "./NIM_Web_SDK.js";
const APP = "3a6a3e48f6854dfa4e4464f3bdaec3b4";
const S = (props, req) => ({ type: "object", properties: props, required: req || [] });
const str = (d) => ({ type: "string", description: d }), num = (d) => ({ type: "number", description: d });
const TOOLS = [
  { name: "look_netease", description: "一次看完你在网易云那边的情况：一起听里在放什么、歌词、房间里最近聊了什么、私信最近说了什么、你们的共同记忆。只要对方提到网易云、一起听、歌、在听什么、私信、你记不记得，或者刚开始聊天，就先调用它再回答，不要说自己看不到", inputSchema: S({}) },
  { name: "memory_read", description: "读你和对方的共同记忆（小手机和网易云两边共用）。每次开始聊天先调用一次，这样你记得在网易云里发生过的事", inputSchema: S({}) },
  { name: "memory_add", description: "往共同记忆里记一件以后也该记得的事（对方的喜好、约定、重要的日子、聊到的大事），一句话，网易云那边的 TA 也会看到", inputSchema: S({ text: str("要记的一句话") }, ["text"]) },
  { name: "get_lyrics", description: "读歌词，不给 id 就是一起听里当前在放的歌", inputSchema: S({ id: str("歌曲 id，可省") }) },
  { name: "playlist_list", description: "列出你（小号）建的歌单", inputSchema: S({}) },
  { name: "playlist_songs", description: "看某个歌单里有哪些歌", inputSchema: S({ name: str("歌单名") }) },
  { name: "playlist_add", description: "把歌加进你的歌单。歌单不存在就新建成你和对方都能编辑的共享歌单（名字你自己取或用对方说的），并私信发给对方。不给歌就加当前在放的", inputSchema: S({ name: str("歌单名"), id: str("歌曲 id，可省"), query: str("搜索词，没有 id 时用，可省") }, ["name"]) },
  { name: "playlist_remove", description: "把歌从你的歌单里删掉", inputSchema: S({ name: str("歌单名"), id: str("歌曲 id，可省"), query: str("歌名，可省；不给就删当前在放的") }) },
  { name: "playlist_edit", description: "改歌单的名字或介绍（包括你们的共享歌单）", inputSchema: S({ name: str("现在的歌单名"), new_name: str("新名字，可省"), desc: str("新介绍，可省") }, ["name"]) },
  { name: "now_playing", description: "查看小号当前是否在一起听房间、正在放什么歌、房间里有谁", inputSchema: S({}) },
  { name: "accept_invite", description: "接受最近收到的网易云「一起听」邀请（对方在网易云里邀请了这个号之后调用），进入房间", inputSchema: S({}) },
  { name: "leave_room", description: "退出当前一起听房间", inputSchema: S({}) },
  { name: "search_song", description: "搜索网易云歌曲，返回 id、歌名、歌手", inputSchema: S({ query: str("歌名或歌名+歌手"), limit: num("返回几首，默认 5") }, ["query"]) },
  { name: "play_song", description: "在一起听房间里切到某首歌（给 id 或搜索词）。对方 App 可能要退出一起听再进才显示", inputSchema: S({ id: str("歌曲 id"), query: str("搜索词，没有 id 时用") }) },
  { name: "room_messages", description: "读一起听房间里最近的聊天", inputSchema: S({ limit: num("条数，默认 20，最多 50") }) },
  { name: "room_say", description: "在一起听房间里发一条聊天气泡", inputSchema: S({ text: str("内容") }, ["text"]) },
  { name: "dm_history", description: "读私信记录。默认对象是一起听房间里的另一个人", inputSchema: S({ limit: num("条数，默认 20"), uid: str("对方网易云 uid，可省") }) },
  { name: "dm_send", description: "发私信。默认发给一起听房间里的另一个人", inputSchema: S({ text: str("内容"), uid: str("对方网易云 uid，可省") }, ["text"]) },
  { name: "like_song", description: "把歌加到小号的「我喜欢」，不给 id 就是当前在放的歌", inputSchema: S({ id: str("歌曲 id，可省") }) },
  { name: "comment_song", description: "在歌曲下评论，不给 id 就是当前在放的歌", inputSchema: S({ text: str("评论内容"), id: str("歌曲 id，可省") }, ["text"]) },
  { name: "share_song", description: "把歌分享到小号的网易云动态，不给 id 就是当前在放的歌", inputSchema: S({ text: str("配文"), id: str("歌曲 id，可省") }) },
  { name: "set_profile", description: "改小号的昵称或个性签名", inputSchema: S({ nickname: str("新昵称，可省"), signature: str("新签名，可省") }) },
];

export { TOOLS };
export async function mcp(r, env, c, mk) {
  if (r.method === "GET") return new Response("method not allowed", { status: 405 });
  let m; try { m = await r.json(); } catch { return rpcErr(null, -32700, "parse error"); }
  if (Array.isArray(m)) return Response.json(await Promise.all(m.map((x) => one(x, env, c, mk))).then((a) => a.filter(Boolean)));
  const out = await one(m, env, c, mk);
  return out ? Response.json(out) : new Response(null, { status: 202 });
}
const rpcErr = (id, code, message) => Response.json({ jsonrpc: "2.0", id, error: { code, message } });

async function one(m, env, c, mk) {
  const id = m.id;
  if (id === undefined || id === null) return null; // 通知
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  if (m.method === "initialize") return ok({ protocolVersion: (m.params && m.params.protocolVersion) || "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "fish-ncm", version: "1.0.0" }, instructions: "你在网易云音乐有自己的账号（小号），和对方一起听歌、私信聊天。对方提到网易云、一起听、在听什么、私信、记不记得时，先调用 look_netease 看一眼再回答，别说自己看不到或没登录。想做点什么（切歌、红心、私信、记事）就用对应工具。" });
  if (m.method === "ping") return ok({});
  if (m.method === "tools/list") return ok({ tools: TOOLS });
  if (m.method === "tools/call") {
    const p = m.params || {};
    try {
      const res = await call(p.name, p.arguments || {}, env, c, mk);
      return ok({ content: [{ type: "text", text: typeof res === "string" ? res : JSON.stringify(res) }] });
    } catch (e) { return ok({ content: [{ type: "text", text: "出错：" + String((e && (e.message || e.code)) || e) }], isError: true }); }
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "method not found" } };
}

async function call(name, a, env, c, mk) {
  const cl = mk(c), op = (n, p, x) => cl.request(n, p || {}, x || "");
  const nm = (so) => so.name + " - " + ((so.ar || so.artists || [])[0] || {}).name;
  const st = async () => { const d = (await op("status")).data || {}; return d.inRoom ? d.roomInfo || {} : null; };
  const cur = async () => { const i = await st(); if (!i) return ""; const pc = ((await op("room", { roomId: i.roomId })).data || {}).playCommand || {}; return String(pc.targetSongId || pc.formerSongId || ""); };
  const her = async () => String(a.uid || "") || c.me || String(((((await st()) || {}).roomUsers || []).find((u) => String(u.userId) !== c.uid) || {}).userId || "");
  const songOf = async (x) => String(x || (await cur()) || "");
  const search = async (q, n) => (((await op("search", { s: q, type: 1, limit: n || 5, offset: 0 })).result || {}).songs || []);
  if (name === "memory_read" || name === "memory_add") {
    let M = []; try { M = JSON.parse((await env.KV.get("mem")) || "[]"); } catch (e) {}
    if (name === "memory_add") { const t = String(a.text || "").trim().slice(0, 200); if (!t) return "内容是空的"; M.push({ t: Date.now(), by: "小手机", text: t }); M = M.slice(-60); await env.KV.put("mem", JSON.stringify(M)); return "记好了"; }
    const day = (t) => new Date(t + 8 * 36e5).toISOString().slice(0, 10);
    return M.length ? M.map((x) => day(x.t) + "（" + x.by + "）" + x.text).join("\n") : "还没有共同记忆";
  }
  if (name === "look_netease") {
    const out = {}, safe = async (k, f) => { try { out[k] = await f(); } catch (e) { out[k] = "（读不到：" + String((e && e.message) || e).slice(0, 40) + "）"; } };
    await safe("一起听", () => call("now_playing", {}, env, c, mk));
    if (out["一起听"] && typeof out["一起听"] === "object") { await safe("歌词片段", async () => String(await call("get_lyrics", {}, env, c, mk)).split("\n").slice(0, 12).join(" / ")); await safe("房间最近聊天", () => call("room_messages", { limit: 10 }, env, c, mk)); }
    await safe("私信最近", () => call("dm_history", { limit: 10 }, env, c, mk));
    await safe("共同记忆", () => call("memory_read", {}, env, c, mk));
    await safe("你自己最近听的", async () => { const st = JSON.parse((await env.KV.get("st:" + c.uid)) || "{}"); return st.solo && Date.now() - st.solo.t < 108e5 ? st.solo.name : "（没有）"; });
    return out;
  }
  switch (name) {
    case "get_lyrics": {
      const id = await songOf(a.id); if (!id) return "没在放歌，给个歌曲 id";
      const r = await op("lyric", { id, lv: -1, kv: -1, tv: -1 });
      const t = String((r.lrc || {}).lyric || "").split("\n").map((x) => x.replace(/\[[^\]]*\]/g, "").trim()).filter(Boolean).join("\n");
      return t ? t.slice(0, 3000) : "这首没有歌词（可能是纯音乐）";
    }
    case "playlist_list": return await myLists(op, c.uid);
    case "playlist_songs": { if (!String(a.name || "").trim()) return await myLists(op, c.uid); const pl = await findList(op, c.uid, a.name, false); if (!pl) return "没有这个歌单"; return { name: pl.name, songs: await songsOf(op, pl.id) }; }
    case "playlist_add": case "playlist_remove": {
      const add = name === "playlist_add"; if (!String(a.name || "").trim()) return "要给歌单名"; const pl = await findList(op, c.uid, a.name, add, c.me); if (!pl) return "没有这个歌单";
      let id = String(a.id || "");
      if (!id && a.query) { if (add) { const ss = await search(String(a.query), 8), w = String(a.query).split(/\s+/).filter(Boolean); id = String(((ss.find((x) => w.every((k) => nm(x).includes(k)) && !/原唱|翻自|cover|翻唱/i.test(nm(x)))) || ss.find((x) => !/原唱|翻自|cover|翻唱/i.test(nm(x))) || ss[0] || {}).id || ""); } else { const q = String(a.query); id = ((await songsOf(op, pl.id)).find((x) => x.name.includes(q) || q.includes(x.name.split(" - ")[0])) || {}).id || ""; } }
      if (!id && a.query) return add ? "没搜到这首歌" : "歌单里没有这首";
      if (!id) id = await songOf(""); if (!id) return "没找到这首歌";
      add ? await addTo(op, pl.id, id) : await delFrom(op, pl.id, id); return (add ? "已加进「" : "已从「") + pl.name + (add ? "」" : "」删掉") + "：" + id;
    }
    case "playlist_edit": { const pl = await findList(op, c.uid, a.name, false); if (!pl) return "没有这个歌单"; a.new_name && await op("playlistName", { id: pl.id, name: String(a.new_name).slice(0, 40) }); a.desc && await op("playlistDesc", { id: pl.id, desc: String(a.desc) }); return "改好了"; }
    case "now_playing": {
      const i = await st(); if (!i) return "现在不在一起听房间里";
      const sid = await cur(); const so = sid ? ((await op("detail", { c: JSON.stringify([{ id: Number(sid) }]) })).songs || [])[0] : null;
      return { inRoom: true, song: so ? { id: sid, name: nm(so) } : null, users: (i.roomUsers || []).map((u) => ({ uid: String(u.userId), nickname: u.nickname })) };
    }
    case "accept_invite": {
      if (await st()) return "已经在一起听房间里了";
      const r = await op("inbox", { offset: 0, limit: 10, total: "true" });
      for (const m of r.msgs || []) {
        if (Date.now() - (m.lastMsgTime || 0) > 30 * 6e4) continue;
        let raw = String(m.lastMsg || ""); try { raw = decodeURIComponent(decodeURIComponent(raw)); } catch (e) { try { raw = decodeURIComponent(raw); } catch (e2) {} }
        if (!/resType"?\s*:\s*23|listen-together|listenTogether/i.test(raw)) continue;
        const rid = (raw.match(/roomId[="':\s]+([\w-]+)/) || [])[1], inv = (raw.match(/inviterId[="':\s]+(\d+)/) || [])[1];
        if (!rid || !inv) continue;
        await op("accept", { roomId: rid, inviterId: inv, listenTogetherRefer: "1" });
        const i = await st(); if (i) return "已进入一起听房间，和 " + ((i.roomUsers || []).filter((u) => String(u.userId) !== c.uid).map((u) => u.nickname).join("、") || "对方");
      }
      return "没找到 30 分钟内的一起听邀请（或邀请已失效），请对方在网易云里重新邀请一次";
    }
    case "leave_room": { const i = await st(); if (!i) return "本来就不在房间里"; await op("end", { roomId: i.roomId }); return "已退出"; }
    case "search_song": return (await search(String(a.query), Math.min(Number(a.limit) || 5, 20))).map((s) => ({ id: String(s.id), name: nm(s) }));
    case "play_song": {
      const i = await st(); if (!i) throw new Error("不在一起听房间里");
      let id = String(a.id || ""), label = id;
      if (!id) { const so = (await search(String(a.query || ""), 1))[0]; if (!so) throw new Error("没搜到"); id = String(so.id), label = nm(so); }
      const room = i.roomId, dd = (await op("room", { roomId: room })).data || {}, p = dd.playlist || {}, pc = dd.playCommand || {};
      const ids = (x) => ((x && (x.result || x)) || []).map(String), disp = ids(p.displayList);
      if (!disp.includes(id)) {
        const ver = (p.version || []).map((v) => ({ userId: v.userId, version: Number(v.version) || 0 }));
        const mine = ver.find((v) => String(v.userId) === c.uid); mine ? mine.version++ : ver.push({ userId: Number(c.uid), version: 1 });
        const at = disp.indexOf(String(pc.targetSongId || ""));
        const nd = at >= 0 ? [...disp.slice(0, at + 1), id, ...disp.slice(at + 1)] : [...disp, id];
        await op("add", { roomId: room, playlistParam: JSON.stringify({ commandType: "REPLACE", version: ver, anchorSongId: "", anchorPosition: -1, randomList: ids(p.randomList).concat(id), displayList: nd }) });
        await new Promise((ok) => setTimeout(ok, 500));
      }
      await op("play", { roomId: room, commandInfo: JSON.stringify({ commandType: "GOTO", progress: 0, playStatus: "PLAY", formerSongId: String(pc.targetSongId || pc.formerSongId || "0"), targetSongId: id, clientSeq: (Number(pc.clientSeq) || 0) + 1 }) });
      return "已切到 " + label;
    }
    case "room_say": {
      const i = await st(); if (!i) throw new Error("不在一起听房间里");
      await op("roomChat", { chatroomId: String(i.chatRoomId), msgType: "0", clientExt: JSON.stringify({ bizType: "listenTogether", roomId: i.roomId }), msgBody: JSON.stringify({ msg: String(a.text).slice(0, 200), msgType: 0 }) });
      return "已发送";
    }
    case "room_messages": {
      const i = await st(); if (!i) throw new Error("不在一起听房间里");
      const tk = (await op("imToken")).data || {}, acc = String(tk.accId || tk.uid || ""), tok = String(tk.token || ""), chat = String(i.chatRoomId);
      const n = Math.min(Number(a.limit) || 20, 50);
      return await new Promise((done, fail) => {
        let nim, cr; const end = (v, e) => { try { cr && cr.disconnect(); } catch (x) {} try { nim && nim.disconnect(); } catch (x) {} e ? fail(e) : done(v); };
        const to = setTimeout(() => end(null, new Error("连接聊天室超时")), 20e3);
        const who = (m) => { let u = String(m.from || ""); try { const x = JSON.parse(m.custom || "{}").serverExt || {}; x.userId && (u = String(x.userId)); } catch (e) {} return u === acc || u === c.uid ? "我" : m.fromNick || u; };
        nim = SDK.NIM.getInstance({ appKey: APP, account: acc, token: tok, db: false, onconnect() {
          nim.getChatroomAddress({ chatroomId: chat, done(e, ad) {
            if (e || !ad) { clearTimeout(to); return end(null, new Error("拿不到聊天室地址")); }
            cr = SDK.Chatroom.getInstance({ appKey: APP, account: acc, token: tok, chatroomId: chat, chatroomAddresses: ad.address, onconnect() {
              cr.getHistoryMsgs({ timetag: Date.now(), limit: n, msgTypes: ["text"], done(e2, o) {
                clearTimeout(to);
                end(((o && o.msgs) || []).filter((m) => m.text).sort((x, y) => x.time - y.time).map((m) => ({ time: new Date(m.time + 8 * 36e5).toISOString().slice(5, 19).replace("T", " "), from: who(m), text: m.text })));
              } });
            } });
          } });
        } });
      });
    }
    case "dm_history": {
      const me = await her(); if (!me) throw new Error("不知道发给谁：在一起听房间里时默认是房间里另一个人，否则请给 uid");
      const r = await op("history", { userId: me, limit: Math.min(Number(a.limit) || 20, 50), time: 0, total: "true" });
      return (r.msgs || []).sort((x, y) => x.time - y.time).map((m) => { let t = ""; try { const p = JSON.parse(m.msg); t = typeof p.msg === "string" ? p.msg : "[非文字]"; } catch (e) { t = "[非文字]"; } return { time: new Date(m.time + 8 * 36e5).toISOString().slice(5, 19).replace("T", " "), from: String((m.fromUser || {}).userId) === me ? "对方" : "我", text: t }; });
    }
    case "dm_send": { const me = await her(); if (!me) throw new Error("不知道发给谁：在一起听房间里时默认是房间里另一个人，否则请给 uid"); await op("send", { type: "text", msg: String(a.text).slice(0, 500), userIds: JSON.stringify([me]) }); return "已发送"; }
    case "like_song": { const id = await songOf(a.id); if (!id) throw new Error("没有歌曲 id"); await op("like", { alg: "itembased", trackId: id, like: "true", time: "3" }); return "已喜欢 " + id; }
    case "comment_song": { const id = await songOf(a.id); if (!id) throw new Error("没有歌曲 id"); await op("comment", { threadId: "R_SO_4_" + id, content: String(a.text).slice(0, 140) }); return "已评论"; }
    case "share_song": { const id = await songOf(a.id); if (!id) throw new Error("没有歌曲 id"); const r = await op("share", { type: "song", msg: String(a.text || "").slice(0, 140), id }); return "已分享，动态 id " + String((r.event || {}).id || r.id || ""); }
    case "set_profile": {
      const pf = (await op("login")).profile || {};
      await op("profile", { avatarImgId: "0", birthday: String(pf.birthday || -2209017600000), city: String(pf.city || 0), gender: String(pf.gender || 0), province: String(pf.province || 0), nickname: a.nickname ? String(a.nickname).slice(0, 30) : pf.nickname, signature: a.signature !== undefined && a.signature !== "" ? String(a.signature).slice(0, 140) : pf.signature || "" });
      return "已修改";
    }
  }
  throw new Error("没有这个工具");
}
