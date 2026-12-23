// 歌单：TA 用自己的小号建歌单、加歌、删歌（op 是 Client.request 的包装）
export async function myLists(op, uid) {
  const r = await op("playlists", { uid: String(uid), limit: 50, offset: 0, includeVideo: true });
  return (r.playlist || []).filter((p) => String((p.creator || {}).userId) === String(uid) || p.specialType === 300).map((p) => ({ id: String(p.id), name: p.name, n: p.trackCount, shared: p.specialType === 300 }));
}
export async function findList(op, uid, name, make, me) {
  name = String(name || "").trim().slice(0, 40);
  if (!name) return null; // 歌单名由 TA 自己取，不给默认名
  const L = await myLists(op, uid);
  let p = L.find((x) => x.name === name) || L.find((x) => x.name.includes(name) || name.includes(x.name));
  if (!p && make) {
    // 新建成共享歌单（协作者能一起加歌删歌），并私信发给 u，u 点开就能加入
    const r = await op("playlistCreate", { name, privacy: "0", type: "SHARED" }); p = { id: String(r.playlist.id), name, n: 0, fresh: 1 };
    me && await op("send", { type: "playlist", id: p.id, msg: "", userIds: JSON.stringify([String(me)]) }).catch(() => {});
  }
  return p || null;
}
export async function songsOf(op, pid) {
  const d = (await op("playlist", { id: String(pid), n: 1000, s: 0 })).playlist || {};
  return (d.tracks || []).map((t) => ({ id: String(t.id), name: t.name + " - " + ((t.ar || [])[0] || {}).name }));
}
export const addTo = (op, pid, id) => op("playlistTracks", { op: "add", pid: String(pid), trackIds: JSON.stringify([String(id)]), imme: "true" });
export const delFrom = (op, pid, id) => op("playlistTracks", { op: "del", pid: String(pid), trackIds: JSON.stringify([String(id)]), imme: "true" });
