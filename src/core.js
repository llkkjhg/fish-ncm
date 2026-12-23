// fish-ncm：TA 用网易云小号陪你一起听（Cron 每分钟一次）
import "./shim.js";
import SDK from "./NIM_Web_SDK.js";
import { Client } from "./client.ts";
import { findList, addTo, delFrom, songsOf, myLists } from "./pl.js";
const APP = "3a6a3e48f6854dfa4e4464f3bdaec3b4";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST,GET,OPTIONS", "access-control-allow-headers": "content-type,authorization,mcp-protocol-version,mcp-session-id,accept" };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...CORS } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const mk = (c) => new Client({ NCM_COOKIE: c.cookie, NCM_DEVICE_ID: c.did, MCP_PATH_TOKEN: "x", USER_UID: "0", REAL_IP: c.ip || "" });

function parse(t) { const m = String(t || "").replace(/```json|```/g, "").match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch (e) { return null; } }
const cut = (t) => { const out = []; String(t).split(/\n+/).forEach((ln) => (ln.match(/[^。！？!?~～…]+[。！？!?~～…]*/g) || [ln]).forEach((x) => { x = x.replace(/[。]+$/, "").trim(); x && (out.length && out[out.length - 1].length + x.length <= 8 ? out[out.length - 1] += "，" + x : out.push(x)); })); return out; };

let CUR = null;
export async function session(c, env, deadline) {
  CUR = null;
  try { return await session0(c, env, deadline); }
  catch (e) { if (CUR && JSON.stringify(CUR.st) !== CUR.st0) await CUR.env.KV.put(CUR.sk, JSON.stringify(CUR.st)).catch(() => {}); throw e; }
}
async function session0(c, env, deadline) {
  const cl = mk(c), op = (n, p, x) => cl.request(n, p || {}, x || "");
  const sk = "st:" + c.uid, st0 = (await env.KV.get(sk)) || "{}", st = JSON.parse(st0);
  CUR = { st, st0, sk, env };
  const log = [];
  let MEM = []; try { MEM = JSON.parse((await env.KV.get("mem")) || "[]"); } catch (e) {}
  const memTxt = () => MEM.length ? "\n你们之间记得的事（小手机和网易云共用，按时间）：\n" + MEM.slice(-30).map((x) => "- " + x.text).join("\n") : "";
  let room = "", chat = "", hist = [], busy = Promise.resolve(), songQ = 0, dmHist = [];
  const save = async () => {}; // 省 KV 写入：状态只在本轮结束时写一次（免费每天 1000 次）
  let d = (await op("status")).data || {}, info = d.roomInfo || {};
  async function tryAccept() {
    const r = await op("inbox", { offset: 0, limit: 10, total: "true" });
    const cand = (r.msgs || []).map((m) => ({ t: m.lastMsgTime || 0, raw: m.lastMsg }));
    // 邀请之后又聊了几句的话，会话最新一条就不是邀请了：再翻一下和 u 的私信记录
    if (c.me) { const h = await op("history", { userId: c.me, limit: 20, time: 0, total: "true" }).catch(() => ({})); (h.msgs || []).forEach((m) => String((m.fromUser || {}).userId) === c.me && cand.push({ t: m.time || 0, raw: m.msg })); }
    cand.sort((a, b) => b.t - a.t);
    for (const m of cand) {
      if (Date.now() - (m.t || 0) > 5 * 6e4) continue;
      let raw = String(m.raw || ""); try { raw = decodeURIComponent(decodeURIComponent(raw)); } catch (e) { try { raw = decodeURIComponent(raw); } catch (e2) {} }
      if (!/resType"?\s*:\s*23|listen-together|listenTogether/i.test(raw)) continue;
      const rid = (raw.match(/roomId[="':\s]+([\w-]+)/) || [])[1], inv = (raw.match(/inviterId[="':\s]+(\d+)/) || [])[1];
      if (!rid || !inv || rid === st.lastAcc) continue;
      await op("accept", { roomId: rid, inviterId: inv, listenTogetherRefer: "1" });
      st.lastAcc = rid; log.push("accept");
      d = (await op("status")).data || {}, info = d.roomInfo || {};
      return true;
    }
    return false;
  }
  if (!d.inRoom) await tryAccept();
  if (!d.inRoom) {
    if (st.room) st.room = "";
    await dm(); await cmts(); await herEv().catch(() => {});
    // 不在一起听时，偶尔自己想做点什么（白天，至少隔 2 小时，平均约 2 小时一次）
    const hr = (new Date().getUTCHours() + 8) % 24;
    if (c.ai && c.ai.key && hr >= 9 && hr <= 23 && Date.now() - (st.idleT || 0) > 54e5 && Math.random() < 1 / 60) { st.idleT = Date.now(); await save(); await say("idle", ""); }
    // 她不在时 TA 自己听歌：白天，至少隔 45 分钟，平均约一小时一首，从喜欢的歌和每日推荐里挑，上报进听歌排行
    if (hr >= 9 && hr <= 23 && Date.now() - ((st.solo || {}).t || 0) > 27e5 && Math.random() < 1 / 30) await solo().catch(() => {});
    // 这一分钟里每 8 秒再看一次私信和邀请，回得快一点
    while (Date.now() < deadline - 14e3) { await sleep(8e3); if (await tryAccept().catch(() => false)) break; await dm().catch(() => {}); }
    return fin();
  }
  room = info.roomId, chat = String(info.chatRoomId || "");
  const her = (info.roomUsers || []).find((x) => String(x.userId) !== c.uid);
  her && !c.me && (c.me = String(her.userId));
  her && her.nickname && st.herNick !== her.nickname && (st.herNick = her.nickname);
  await op("heartbeat", { roomId: room, songId: "0", playStatus: "playing", progress: "30000" }).catch(() => {});
  await dm(); await cmts(); await herEv().catch(() => {});
  async function solo() {
    let pool = ((await op("recommend", {})).data || {}).dailySongs || [];
    if (Math.random() < 0.5 || !pool.length) { const lk = ((await op("playlists", { uid: c.uid, limit: 5, offset: 0, includeVideo: true })).playlist || []).find((p) => p.specialType === 5); if (lk) pool = ((await op("playlist", { id: String(lk.id), n: 200, s: 0 })).playlist || {}).tracks || pool; }
    const so = pool[Math.floor(Math.random() * pool.length)]; if (!so) return;
    st.solo = { t: Date.now(), name: so.name + " - " + ((so.ar || so.artists || [])[0] || {}).name }; await save();
    await songName(so.id); // songName 里会上报听歌
  }
  async function songName(id) { const so = ((await op("detail", { c: JSON.stringify([{ id: Number(id) }]) })).songs || [])[0]; so && op("weblog", { logs: JSON.stringify([{ action: "play", json: { download: 0, end: "playend", id: Number(id), sourceId: "", time: Math.max(60, Math.round((so.dt || 24e4) / 1e3)), type: "song", wifi: 0, source: "list", mainsite: 1, content: "" } }]) }).catch(() => {}); /* 记进 TA 的听歌排行 */ return so ? so.name + " - " + ((so.ar || so.artists || [])[0] || {}).name : ""; }
  async function dm() {
    if (!c.me || !c.ai || !c.ai.key) return;
    const txtOf = (m) => { try { const p = JSON.parse(m.msg); return typeof p.msg === "string" && !/resType/.test(m.msg) ? p.msg : ""; } catch (e) { return ""; } };
    let r = await op("history", { userId: c.me, limit: 20, time: 0, total: "true" }).catch(() => ({}));
    let L = (r.msgs || []).filter((m) => String((m.fromUser || {}).userId) === c.me).sort((a, b) => a.time - b.time);
    // 她可能还在连发：最新一条不到 25 秒就先不回（下一轮再看），最早那条超过 45 秒就不等了
    const busy = () => { const q = st.dmT ? L.filter((m) => m.time > st.dmT) : []; return q.length && Date.now() - q[q.length - 1].time < 25e3 && Date.now() - q[0].time < 45e3; };
    while (busy() && Date.now() < deadline - 2e4) {
      await sleep(6e3);
      r = await op("history", { userId: c.me, limit: 20, time: 0, total: "true" }).catch(() => r);
      L = (r.msgs || []).filter((m) => String((m.fromUser || {}).userId) === c.me).sort((a, b) => a.time - b.time);
    }
    if (busy()) return;
    dmHist = (r.msgs || []).slice().sort((a, b) => a.time - b.time).map((m) => ({ who: String((m.fromUser || {}).userId) === c.me ? "u" : "ta", text: txtOf(m) })).filter((x) => x.text).slice(-14);
    L.length && L[0].fromUser.nickname && (st.herNick = L[0].fromUser.nickname);
    if (!st.dmT) { st.dmT = L.length ? L[L.length - 1].time : Date.now(); return; }
    const nw = L.filter((m) => m.time > st.dmT && Date.now() - m.time < 30 * 6e4);
    if (!L.length) return;
    const dmT0 = st.dmT; st.dmT = Math.max(st.dmT, L[L.length - 1].time); st.dmT !== dmT0 && await save();
    const txt = nw.map(txtOf).filter(Boolean);
    if (txt.length) { const ok = await say("dm", txt.join("\n")); if (!ok && !st.dmRetry) { st.dmT = dmT0; st.dmRetry = 1; await save(); } else if (st.dmRetry) { st.dmRetry = 0; await save(); } } // 没回出去就退回，下一次再试一次
  }
  // 评论通知：每 2 分钟看一次，有人（包括 u）评论/回复 TA 就回一条
  // u 发了新动态：TA 去评论一句（每 3 分钟看一次）
  async function herEv() {
    if (!c.me || !c.ai || !c.ai.key || new Date().getMinutes() % 3) return;
    const r = await op("evList", { getcounts: "true", time: "-1", limit: "5", total: "false" }, c.me);
    const L = (r.events || []).filter((e) => e.eventTime).sort((a, b) => a.eventTime - b.eventTime);
    if (!st.evT) st.evT = Date.now() - 36e5;
    const nw = L.filter((e) => e.eventTime > st.evT && Date.now() - e.eventTime < 864e5).slice(-2);
    if (L.length && L[L.length - 1].eventTime > st.evT) st.evT = L[L.length - 1].eventTime, await save();
    for (const e of nw) {
      let j = {}; try { j = JSON.parse(e.json || "{}"); } catch (x) {}
      const song = j.song ? "（附歌《" + j.song.name + "》" + ((j.song.artists || [])[0] ? " - " + j.song.artists[0].name : "") + "）" : "";
      const th = (e.info || {}).threadId || "A_EV_2_" + e.id + "_" + c.me;
      const sys = (c.persona || "") + memTxt() + "\n你在用自己的网易云音乐账号。像真实的人那样说话，克制自然，不要旁白和引号。只输出 JSON：{\"say\":[\"内容\"]}";
      let t = "";
      try {
        const res = await fetch(c.ai.base.replace(/\/$/, "") + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + c.ai.key }, body: JSON.stringify({ model: c.ai.model, messages: [{ role: "system", content: sys }, { role: "user", content: "u（你最在意的人）刚在网易云发了一条动态：" + (j.msg || "（没写字）") + song + "\n在下面评论一句，30 字以内。" }], temperature: 0.9 }), signal: AbortSignal.timeout(Math.max(2e3, deadline + 3e3 - Date.now())) });
        const o = await res.json(), m = ((((o.choices || [])[0] || {}).message || {}).content || "").replace(/```json|```/g, "");
        const p2 = JSON.parse(m.slice(m.indexOf("{"), m.lastIndexOf("}") + 1));
        t = [].concat(p2.say || []).join("，").trim();
      } catch (x) {}
      t && await op("comment", { threadId: th, content: t.slice(0, 140) }).then(() => log.push("evc")).catch(() => {});
    }
  }
  async function cmts() {
    if (!c.ai || !c.ai.key || new Date().getMinutes() % 2) return;
    const r = await op("cmts", { uid: c.uid, limit: 10, total: "true", beforeTime: String(Date.now()) }, c.uid).catch(() => ({}));
    const L = (r.comments || []).filter((x) => String((x.user || {}).userId) !== c.uid).sort((a, b) => a.time - b.time);
    if (!st.cmT) st.cmT = Date.now() - 36e5;
    const nw = L.filter((x) => x.time > st.cmT && Date.now() - x.time < 864e5).slice(-3);
    if (!L.length) return;
    st.cmT = Math.max(st.cmT, L[L.length - 1].time); await save();
    for (const x of nw) {
      let res = ""; try { res = JSON.parse(x.resourceJson || "{}").name || ""; } catch (e) {}
      const who = String(x.user.userId) === c.me ? "u（你最在意的人）" : "网友「" + (x.user.nickname || "") + "」";
      const ask = who + " 在网易云" + (res ? "「" + res + "」" : "") + "下评论了你：" + x.content + (x.beRepliedContent ? "\n（它回复的是：" + x.beRepliedContent + "）" : "") + "\n用一条评论回复，一句话，30 字以内。";
      const txt = await askAI(ask, true);
      txt && await op("reply", { threadId: x.threadId, commentId: String(x.commentId), content: txt.slice(0, 140) }).then(() => log.push("reply cmt")).catch(() => log.push("reply err"));
    }
  }
  async function askAI(ask, one) {
    const sys = c.persona + memTxt() + (!st.room && st.solo && Date.now() - st.solo.t < 108e5 ? "\n你刚才自己在网易云听了《" + st.solo.name + "》，可以自然提起，别硬聊。" : "") + "\n你在用自己的网易云音乐账号。像真实的人那样说话，克制自然，不要旁白和引号。只输出 JSON：{\"say\":[\"内容\"]}";
    try {
      const res = await fetch(c.ai.base.replace(/\/$/, "") + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + c.ai.key }, body: JSON.stringify({ model: c.ai.model, messages: [{ role: "system", content: sys }, { role: "user", content: ask }], temperature: 0.9 }), signal: AbortSignal.timeout(Math.max(2e3, deadline + 3e3 - Date.now())) });
      const j = await res.json(), r = parse(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
      return r && r.say ? [].concat(r.say).join(one ? "，" : "\n").trim() : "";
    } catch (e) { return ""; }
  }
  async function act(list, sid, asked) {
    const id = sid || st.song, now = Date.now(), lim = st.lim || (st.lim = {});
    const recent = (k, ms, n) => (lim[k] = (lim[k] || []).filter((t) => now - t < ms)).length < n || !!asked; // u 叫的不受限
    for (const a0 of [].concat(list || []).slice(0, 3)) {
      const a = String(a0), k = a.split(/[:：]/)[0].trim();
      let v = a.slice(a.search(/[:：]/) + 1).trim().slice(0, 140);
      const nick = st.herNick || c.herNick;
      nick && (v = v.replace(/@\s*(u|你|宝宝|小狗)(?![A-Za-z0-9])/g, "@" + nick + " "));
      try {
        if (k === "like" && id && (asked ? recent("like", 36e5, 20) : recent("like", 36e5, 3) && Date.now() - ((lim.like || []).slice(-1)[0] || 0) > 9e5)) await op("like", { alg: "itembased", trackId: id, like: "true", time: "3" }), lim.like.push(now), log.push("like");
        else if (k === "comment" && id && v && recent("comment", 36e5, 3)) await op("comment", { threadId: "R_SO_4_" + id, content: v }), lim.comment.push(now), log.push("comment");
        else if (k === "share" && id && recent("share", 864e5, 5)) { const sr = await op("share", { type: "song", msg: v, id }); st.lastEv = String((sr.event || {}).id || sr.id || ""); lim.share.push(now), log.push("share"); }
        else if (k === "del" && recent("del", 864e5, 5) && !(list.some((x) => /^share/.test(String(x))) && !recent("share", 864e5, 5)) && (asked || !(lim.del.length && now - lim.del[lim.del.length - 1] < 6e5))) {
          let ev = st.lastEv;
          if (!ev) { const er = await op("evList", { getcounts: "true", time: "-1", limit: "3", total: "false" }, c.uid); ev = ((er.events || [])[0] || {}).id; }
          if (ev) await op("evDel", { id: String(ev) }), st.lastEv = "", lim.del.push(now), log.push("del");
        }
        else if ((k === "add" || k === "rm") && id && recent("pl", 36e5, 6)) {
          const pl = await findList(op, c.uid, (/[:：]/.test(a) ? v : "") || st.plLast || "", k === "add", c.me); pl && (st.plLast = pl.name);
          if (pl) { k === "add" ? await addTo(op, pl.id, id) : await delFrom(op, pl.id, id); lim.pl.push(now); log.push(k + " " + pl.name); }
        }
        else if ((k === "plname" || k === "pldesc") && v && recent("pl", 36e5, 6)) {
          const L = await myLists(op, c.uid), pl = L.find((x) => x.name === st.plLast) || L.find((x) => x.shared) || null;
          if (pl) { k === "plname" ? (await op("playlistName", { id: pl.id, name: v.slice(0, 40) }), st.plLast = v.slice(0, 40)) : await op("playlistDesc", { id: pl.id, desc: v }); lim.pl.push(now); log.push(k); }
        }
        else if (k === "mem" && v && recent("mem", 864e5, 8)) { MEM.push({ t: now, by: "网易云", text: v }); MEM = MEM.slice(-60); await env.KV.put("mem", JSON.stringify(MEM)); lim.mem = lim.mem || []; lim.mem.push(now); log.push("mem"); }
        else if ((k === "name" || k === "sign") && v && recent("prof", 864e5, 2)) {
          const pf = (await op("login")).profile || {};
          await op("profile", { avatarImgId: "0", birthday: String(pf.birthday || -2209017600000), city: String(pf.city || 0), gender: String(pf.gender || 0), province: String(pf.province || 0), nickname: k === "name" ? v.slice(0, 30) : pf.nickname, signature: k === "sign" ? v : pf.signature || "" });
          lim.prof.push(now), log.push(k);
        }
      } catch (e) { log.push("act err " + k); }
    }
  }
  async function lyr(id) {
    if (lyr.c && lyr.c[0] === id) return lyr.c[1];
    const r = await op("lyric", { id: String(id), lv: -1, kv: -1, tv: -1 });
    const t = String((r.lrc || {}).lyric || "").split("\n").map((x) => x.replace(/\[[^\]]*\]/g, "").trim()).filter((x) => x && !/^(作词|作曲|编曲|制作|混音|录音|和声|吉他|贝斯|鼓|母带|监制|出品|OP|SP)\s*[:：]/.test(x));
    const out = t.length ? t.join(" / ").slice(0, 240) : "";
    lyr.c = [id, out]; return out;
  }
  async function bubble(text) {
    await op("roomChat", { chatroomId: chat, msgType: "0", clientExt: JSON.stringify({ bizType: "listenTogether", roomId: room }), msgBody: JSON.stringify({ msg: text, msgType: 0 }) });
    hist.push({ who: "ta", text });
  }
  async function pickSong(q) {
    const ss = (((await op("search", { s: q, type: 1, limit: 5, offset: 0 })).result || {}).songs || []), pk = st.picks || [];
    const so = ss.find((x) => !pk.some((y) => y.id === String(x.id))) || null;
    if (so) st.picks = pk.concat({ id: String(so.id), n: so.name + " - " + ((so.ar || so.artists || [])[0] || {}).name }).slice(-20);
    return so;
  }
  async function playSong(q) {
    const so = await pickSong(q);
    if (!so) return;
    const id = String(so.id), dd = (await op("room", { roomId: room })).data || {}, p = dd.playlist || {}, pc = dd.playCommand || {};
    const ids = (x) => ((x && (x.result || x)) || []).map(String), disp = ids(p.displayList);
    if (!disp.includes(id)) {
      const ver = (p.version || []).map((v) => ({ userId: v.userId, version: Number(v.version) || 0 }));
      const mine = ver.find((v) => String(v.userId) === c.uid); mine ? mine.version++ : ver.push({ userId: Number(c.uid), version: 1 });
      const at = disp.indexOf(String(pc.targetSongId || ""));
      const nd = at >= 0 ? [...disp.slice(0, at + 1), id, ...disp.slice(at + 1)] : [...disp, id];
      await op("add", { roomId: room, playlistParam: JSON.stringify({ commandType: "REPLACE", version: ver, anchorSongId: "", anchorPosition: -1, randomList: ids(p.randomList).concat(id), displayList: nd }) });
      await sleep(500);
    }
    await op("play", { roomId: room, commandInfo: JSON.stringify({ commandType: "GOTO", progress: 0, playStatus: "PLAY", formerSongId: String(pc.targetSongId || pc.formerSongId || "0"), targetSongId: id, clientSeq: (Number(pc.clientSeq) || 0) + 1 }) });
    st.song = id, st.songName = so.name + " - " + ((so.ar || so.artists || [])[0] || {}).name;
  }
  async function say(kind, data) {
    if (!c.ai || !c.ai.base || !c.ai.key) return;
    const NN = (() => { const x = Math.random(); return x < 0.3 ? 1 : x < 0.7 ? 2 : 3; })();
    const h = (kind === "dm" || kind === "idle" ? dmHist.slice(0, kind === "dm" ? -1 : undefined) : hist.slice(-14)).map((x) => (x.who === "ta" ? "你" : "u") + "：" + x.text).join("\n");
    const ask = kind === "dm" ? "u 在网易云私信你：" + data + "\n回 u。" : kind === "room" ? "u 刚在一起听房间里对你说：" + data + "\n回 u。" : kind === "join" ? "你刚被 u 拉进网易云的一起听房间，正在放《" + data + "》。打个招呼。" : kind === "idle" ? "你和 u 现在没在一起听歌。按你自己的性格和心情，想不想主动做点什么：私信 u（写在 say 里）、在 song 写一首你想分享的歌并在 act 里用 share 分享到动态、或者改个签名。大多数时候什么都不做，全部留空就行。" : "一起听里换成了《" + data + "》。你有自己挑剔的品味：只有特别喜欢的歌才 like（大概十首里一两首），偶尔有感触才 comment 或 share，大多数歌什么都不做，act 留空。大多数歌不用说话，只有真有感触才在 say 里说一两句，否则 say 留空数组。";
    const lyTxt = room && st.song && (kind === "song" || kind === "join" || kind === "room") ? await lyr(st.song).catch(() => "") : "";
    const sys = c.persona + memTxt() + (!st.room && st.solo && Date.now() - st.solo.t < 108e5 ? "\n你刚才自己在网易云听了《" + st.solo.name + "》，可以自然提起，别硬聊。" : "") + "\n你和 u（你最在意的人）各自拿着手机，在网易云音乐里远程一起听歌（不在同一个地方，碰不到对方，别说「过来抱抱」「摸摸头」这类当面的动作；多聊歌、歌词、各自在干嘛、心情）" + (st.songName ? "，当前在放《" + st.songName + "》" : "") + (lyTxt ? "，歌词片段：" + lyTxt : "") + "。最近的话：\n" + (h || "（暂无）") + "\n像真实的人用手机聊天那样，把话拆成短消息连着发：这次发 " + NN + " 条，每条一句、不超过 20 字，不要一大段，不要旁白和引号，不要重复你之前说过的话或意思。如果 u 让你换歌、切歌、点歌，或者你特别想放一首给 u，就在 song 里写「歌名 歌手」，否则留空。" + ((st.picks || []).length ? "你最近点过：" + st.picks.slice(-12).map((x) => "《" + x.n + "》").join("") + "，别再点这些，也别总点同一个歌手或同一种风格，换换口味、多试不同年代和语种的歌。" : "") + "你用的是自己的网易云账号，可以在 act 里做这些事（只在你真想做或 u 让你做时用，平时留空数组）：\"like\" 把当前歌加到你的我喜欢、\"comment:评论内容\" 在当前歌下面评论、\"share:配的话\" 把当前歌分享到你的网易云动态（想 @ u 就写 @u）、\"del\" 删掉你最新的一条动态（要重发就先 del 再 share；配文要写成动态本身的内容，别写“重新发一遍”这种话）、\"name:新名字\" 改你的网易云昵称、\"sign:新签名\" 改你的个性签名、\"add:歌单名\" 把当前这首（或你在 song 里点的那首）加进你的歌单（没有就新建成你和 u 都能编辑的共享歌单，名字你自己取或用 u 说的）、\"rm:歌单名\" 把当前这首从歌单删掉、\"plname:新名字\" 给你们的共享歌单改名（名字你自己想）、\"pldesc:介绍\" 改共享歌单的介绍、\"mem:一句话\" 记下一件以后也该记得的事（u 的喜好、约定、重要的日子，平时不用）。只输出 JSON：{\"say\":[\"第一条\",\"第二条\"],\"song\":\"\",\"act\":[]}";
    let r = null;
    try {
      const res = await fetch(c.ai.base.replace(/\/$/, "") + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + c.ai.key }, body: JSON.stringify({ model: c.ai.model, messages: [{ role: "system", content: sys }, { role: "user", content: ask }], temperature: 0.9 }), signal: AbortSignal.timeout(Math.max(2e3, deadline + 3e3 - Date.now())) });
      const j = await res.json(); r = parse(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
    } catch (e) { log.push("ai err"); }
    if (!r) return;
    r.say = r.say || [];
    const sw = r.song && room ? playSong(String(r.song)).catch(() => {}) : null;
    let sid2 = "";
    if (r.song && !room) try { sid2 = String(((await pickSong(String(r.song))) || {}).id || ""); } catch (e) {}
    r.act && r.act.length && await act(r.act, sid2, (kind === "room" || kind === "dm") && /喜欢|收藏|红心|分享|动态|发|删|评论|名字|昵称|签名|改|歌单|加/.test(String(data)));
    if (kind === "song" && Date.now() - (st.lastSay || 0) < 6e5) r.say = [];
    if (kind === "idle" && !c.me) r.say = [];
    let parts = [].concat(...(Array.isArray(r.say) ? r.say : [r.say]).map(cut)).filter(Boolean);
    while (parts.length > NN) { const k = parts.length - 2; parts.splice(k, 2, parts[k] + "，" + parts[k + 1]); }
    // 说过的话不再说：和最近 30 条里任何一句太像就跳过
    const big = (t) => { const x = String(t).replace(/[\s，。！？!?~～…、,.]/g, ""), o = new Set(); for (let i = 0; i < x.length - 1; i++) o.add(x.slice(i, i + 2)); return o; };
    const like2 = (a, b) => { const A = big(a), B = big(b); if (Math.min(A.size, B.size) < 4) return String(a).replace(/[\s，。！？!?~～…、,.]/g, "") === String(b).replace(/[\s，。！？!?~～…、,.]/g, ""); let n = 0; A.forEach((x) => B.has(x) && n++); return n / Math.min(A.size, B.size) > 0.75; };
    const said = (st.sent || []).concat(hist.filter((x) => x.who === "ta").map((x) => x.text));
    const all0 = parts.slice();
    parts = parts.filter((t) => !said.some((o) => like2(t, o)));
    !parts.length && all0.length && (kind === "dm" || kind === "room") && (parts = [all0[all0.length - 1]]); // 她说话了就一定回一句
    parts = parts.filter((t, i) => !parts.slice(0, i).some((o) => like2(t, o))); // 同一批里两句太像也只留一句
    if (!parts.length) { sw && await sw; return !((kind === "dm" || kind === "room") && !all0.length); } // 她说话了却一句没回，算失败，下一班再试
    (kind === "song" || kind === "idle") && (st.lastSay = Date.now());
    st.sent = (st.sent || []).concat(parts).slice(-30);
    parts = parts.filter((t, i) => parts.indexOf(t) === i);
    let sent = 0;
    for (let k = 0; k < parts.length; k++) { if (Date.now() > deadline + 4e3) break; k && await sleep(900 + Math.min(parts[k].length, 20) * 90); sent++; await (kind === "dm" || !room ? op("send", { type: "text", msg: parts[k].slice(0, 80), userIds: JSON.stringify([c.me]) }) : bubble(parts[k].slice(0, 80))).catch(() => {}); }
    sw && await sw; log.push("say " + kind);
    return sent > 0;
  }
  const queue = (fn) => (busy = busy.then(fn).catch(() => {}));
  // 换歌
  const pc = ((await op("room", { roomId: room })).data || {}).playCommand || {};
  const sid = String(pc.targetSongId || pc.formerSongId || "");
  if (room !== st.room) { st.room = room, st.song = sid, st.songName = sid ? await songName(sid) : ""; st.greet = 1; }
  else if (sid && sid !== "0" && sid !== st.song) { st.song = sid, st.songName = await songName(sid); if (String(pc.userId) !== c.uid) songQ = 1; await save(); }
  // 房间聊天
  const tk = (await op("imToken")).data || {}, acc = String(tk.accId || tk.uid || ""), tok = String(tk.token || "");
  await new Promise((done) => {
    let nim, cr, q = [], qT = 0, qBack = 0, fin2 = false;
    const end = () => { if (fin2) return; fin2 = true; clearTimeout(qT); busy.then(() => { try { cr && cr.disconnect(); } catch (e) {} try { nim && nim.disconnect(); } catch (e) {} done(); }); };
    setTimeout(end, Math.max(5e3, deadline - Date.now()));
    const uidOf = (m) => { let u = String(m.from || ""); try { const x = JSON.parse(m.custom || "{}").serverExt || {}; x.userId && (u = String(x.userId)); } catch (e) {} return u; };
    const isMe = (m) => { const u = uidOf(m); return u === acc || u === c.uid; };
    nim = SDK.NIM.getInstance({ appKey: APP, account: acc, token: tok, db: false, onconnect() {
      nim.getChatroomAddress({ chatroomId: chat, done(e, a) {
        if (e || !a) return end();
        cr = SDK.Chatroom.getInstance({ appKey: APP, account: acc, token: tok, chatroomId: chat, chatroomAddresses: a.address,
          onconnect() {
            // 等 15 秒再看：上一分钟的班可能还在回，避免两个班回同一句
            const look = () => cr.getHistoryMsgs({ timetag: Date.now(), limit: 30, done(e2, o) {
              const L = ((o && o.msgs) || []).filter((m) => m.type === "text" && m.text).sort((x, y) => x.time - y.time);
              const live = hist.filter((x) => x.live);
              hist = L.map((m) => ({ who: isMe(m) ? "ta" : "u", text: m.text, t: m.time }));
              if (hist.some((x) => x.who === "ta")) st.greet = 0;
              if (live.length) return;
              const un = hist.filter((x) => x.who === "u" && Date.now() - x.t < 15 * 6e4 && x.t > (st.ansT || 0));
              if (un.length && c.ai && c.ai.key) { const back = st.ansT || 0; st.ansT = un[un.length - 1].t; songQ = 0; save(); queue(async () => { if (!(await say("room", un.map((x) => x.text).join("\n")))) st.ansT = back, save(); }); }
              else if (songQ) { songQ = 0; Date.now() - (st.lastSay || 0) > 12e5 && Math.random() < 0.25 && queue(() => say("song", st.songName)); } // 换歌不必每首都说，至少隔 20 分钟、四分之一的概率
              else if (st.greet) { st.greet = 0; st.lastSay = Date.now(); queue(() => say("join", st.songName)); }
            } });
            // 先把聊天记录拿来当上下文
            cr.getHistoryMsgs({ timetag: Date.now(), limit: 30, done(e2, o) {
              const L = ((o && o.msgs) || []).filter((m) => m.type === "text" && m.text).sort((x, y) => x.time - y.time);
              const old = L.map((m) => ({ who: isMe(m) ? "ta" : "u", text: m.text, t: m.time }));
              hist = old.concat(hist.filter((x) => !old.some((y) => y.t === x.t && y.text === x.text)));
            } });
            setTimeout(look, 3e3);
          },
          onmsgs(L) {
            (L || []).forEach((m) => {
              if (m.type !== "text" || !m.text || isMe(m) || (m.time || 0) <= (st.ansT || 0)) return;
              if (!c.ai || !c.ai.key) return;
              if (Date.now() > deadline - 18e3) return; // 太晚了留给下一班，免得回到一半被截断
              q.length || (qBack = st.ansT || 0);
              st.ansT = m.time; songQ = 0; save(); hist.push({ who: "u", text: m.text, t: m.time, live: 1 }); q.push(m.text);
              clearTimeout(qT); qT = setTimeout(() => { const t = q.splice(0).join("\n"), back = qBack; t && queue(async () => { if (!(await say("room", t))) st.ansT = Math.min(st.ansT, back), save(); }); }, 1200);
            });
          },
          onerror() { end(); }, ondisconnect() { end(); } });
      } });
    }, onerror() { end(); }, ondisconnect() { end(); } });
  });
  return fin();
  async function fin() {
    st.run = Date.now();
    const keep = { ...st }; delete keep.run;
    const before = JSON.parse(st0); delete before.run;
    if (JSON.stringify(keep) !== JSON.stringify(before)) await env.KV.put(sk, JSON.stringify(st));
    return log;
  }
}


export { mk, J, CORS, sleep };
