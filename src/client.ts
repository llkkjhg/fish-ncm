import { eapiEncrypt, weapiEncrypt } from "./crypto.ts";
export interface Env {
  NCM_COOKIE: string;
  NCM_DEVICE_ID: string;
  MCP_PATH_TOKEN: string;
  USER_UID: string;
  NCM_STATE: KVNamespace;
  /** Optional: Alibaba Bailian key, only used by get_listening_card. */
  DASHSCOPE_API_KEY?: string;
}
// Only these fixed operations can select a URL. Never accept a path or host from MCP input.
export const ENDPOINTS = {
  // module default crypto is eapi (util/option.js + request.js + config.json, encrypt=true).
  search: ["eapi", "/api/search/get"],
  detail: ["weapi", "/api/v3/song/detail"],
  lyric: ["eapi", "/api/song/lyric"],
  // scrobble.js：听歌记录（听歌排行）
  weblog: ["weapi", "/api/feedback/weblog"],
  recommend: ["weapi", "/api/v3/discovery/recommend/songs"],
  inbox: ["weapi", "/api/msg/private/users"],
  history: ["weapi", "/api/msg/private/history"],
  playlists: ["weapi", "/api/user/playlist"],
  playlist: ["eapi", "/api/v6/playlist/detail"],
  login: ["weapi", "/api/w/nuser/account/get"],
  send: ["weapi", "/api/msg/private/send"],
  accept: ["eapi", "/api/listen/together/play/invitation/accept"],
  end: ["eapi", "/api/listen/together/end/v2"],
  status: ["eapi", "/api/listen/together/status/get"],
  room: ["eapi", "/api/listen/together/sync/playlist/get"],
  add: ["eapi", "/api/listen/together/sync/list/command/report"],
  play: ["eapi", "/api/listen/together/play/command/report"],
  heartbeat: ["eapi", "/api/listen/together/heartbeat"],
  // like.js / playlist_create.js force weapi; the other playlist modules use the eapi default.
  like: ["weapi", "/api/radio/like"],
  playlistCreate: ["weapi", "/api/playlist/create"],
  playlistDel: ["weapi", "/api/playlist/remove"],
  playlistTracks: ["eapi", "/api/playlist/manipulate/tracks"],
  playlistName: ["eapi", "/api/playlist/update/name"],
  playlistDesc: ["eapi", "/api/playlist/desc/update"],
  share: ["eapi", "/api/share/friends/resource"],
  // song_url_v1.js (eapi default); only used as the listening-card fallback.
  songUrl: ["eapi", "/api/song/enhance/player/url/v1"],
  // song_chorus.js (eapi default): chorus start/end so the card hears the hook.
  chorus: ["eapi", "/api/song/chorus"],
  // Not in npm 4.32.0; taken from BB0813/netease-listen-together-mcp server.py.
  roomChat: ["weapi", "/api/middle/im/chatroom/send"],
  imToken: ["weapi", "/api/middle/im/token/get"],
  comment: ["weapi", "/api/resource/comments/add"],
  profile: ["weapi", "/api/user/profile/update"],
  reply: ["weapi", "/api/resource/comments/reply"],
  cmts: ["weapi", "/api/v1/user/comments/"],
  evDel: ["weapi", "/api/event/delete"],
  evList: ["weapi", "/api/event/get/"],
} as const;
export class NcmError extends Error {
  constructor(
    public code: number | undefined,
    message = "网易云请求失败，请检查登录状态或稍后重试",
    public source: "business" | "http" | "local" = "local",
  ) {
    super(message);
  }
}
function redactor(env: Env): (text: string) => string {
  // Preference/version/tracking cookie values (true, 1.0.0, etc.) are not
  // credentials. Redacting every cookie value can corrupt JSON and song names.
  const credentialNames = new Set([
    "music_u",
    "music_a",
    "__csrf",
    "ntes_sess",
    "nmtid",
  ]);
  const secrets = [
    env.NCM_COOKIE,
    env.MCP_PATH_TOKEN,
    env.NCM_DEVICE_ID,
    env.DASHSCOPE_API_KEY,
    ...(env.NCM_COOKIE || "")
      .split(";")
      .filter((s) =>
        credentialNames.has(s.slice(0, s.indexOf("=")).trim().toLowerCase()),
      )
      .map((s) => s.slice(s.indexOf("=") + 1).trim()),
  ];
  const values = [
    ...new Set(
      secrets
        .filter((s): s is string => !!s)
        .flatMap((s) => [s, encodeURIComponent(s)]),
    ),
  ].sort((a, b) => b.length - a.length);
  return (text) => {
    for (const value of values) text = text.split(value).join("[REDACTED]");
    return text;
  };
}
/** Plain text only. Use serializeResult for structured tool output. */
export function redact(text: string, env: Env): string {
  return redactor(env)(text);
}
export function serializeResult(value: unknown, env: Env): string {
  const clean = redactor(env);
  // Redact string values BEFORE serialization: never replace JSON booleans,
  // numbers, delimiters or escaped credential text in the serialized document.
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === "string" ? clean(v) : v,
  );
}
function cookie(env: Env, mode: string): string {
  const pairs = new Map(
    (env.NCM_COOKIE || "").split(";").map((s) => {
      const p = s.indexOf("=");
      return [s.slice(0, p).trim(), s.slice(p + 1).trim()];
    }),
  );
  // Each mode sends one self-consistent profile taken from npm 4.32.0
  // util/request.js osMap (weapi -> pc, eapi -> iphone). Never mix os=pc with
  // iPhone appver/osver/channel.
  const profile =
    mode === "weapi"
      ? {
          os: "pc",
          osver: "Microsoft-Windows-10-Professional-build-19045-64bit",
          appver: "3.1.17.204416",
          channel: "netease",
        }
      : {
          os: "iPhone%20OS",
          osver: "16.2",
          appver: "9.0.90",
          channel: "distribution",
        };
  pairs.set("os", profile.os);
  pairs.set("deviceId", env.NCM_DEVICE_ID);
  pairs.set("osver", profile.osver);
  pairs.set("appver", profile.appver);
  pairs.set("versioncode", "140");
  pairs.set("resolution", "1920x1080");
  pairs.set("channel", profile.channel);
  // Matches npm util/request.js's default rather than a shared/stale build timestamp.
  pairs.set("buildver", String(Math.floor(Date.now() / 1000)));
  return [...pairs]
    .filter(([k]) => k)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}
export class Client {
  constructor(
    public env: Env,
    // Workers fetch requires its global receiver; this.fetcher(...) binds Client otherwise.
    private fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {}
  async request(
    op: keyof typeof ENDPOINTS,
    payload: Record<string, unknown> = {},
    suffix = "",
  ): Promise<any> {
    if (!Object.hasOwn(ENDPOINTS, op))
      throw new NcmError(undefined, "接口不在白名单");
    if (
      !this.env.NCM_COOKIE ||
      !/^[A-F0-9]{52}$/.test(this.env.NCM_DEVICE_ID || "") ||
      !/^\d+$/.test(this.env.USER_UID)
    )
      throw new NcmError(
        undefined,
        "服务配置不完整，请检查 secrets 和 USER_UID",
      );
    const [mode, base] = ENDPOINTS[op];
    const path = base + (/^\d+$/.test(suffix) ? suffix : "");
    const url = new URL(
      `https://${mode === "eapi" ? "interface.music.163.com" : "music.163.com"}${path.replace("/api/", `/${mode}/`)}`,
    );
    if (!["music.163.com", "interface.music.163.com"].includes(url.hostname))
      throw new NcmError(undefined);
    const csrf =
      this.env.NCM_COOKIE.match(/(?:^|;\s*)__csrf=([^;]*)/)?.[1] || "";
    const data =
      mode === "eapi"
        ? { params: eapiEncrypt(path, payload) }
        : weapiEncrypt({ ...payload, csrf_token: csrf });
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: "POST",
        // Workers does not implement redirect="error". Manual + !ok below
        // rejects every 3xx without forwarding the credential-bearing request.
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
        headers: {
          Cookie: cookie(this.env, mode),
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://music.163.com",
          ...((this.env as any).REAL_IP ? { "X-Real-IP": (this.env as any).REAL_IP, "X-Forwarded-For": (this.env as any).REAL_IP } : {}),
          "User-Agent":
            mode === "eapi"
              ? "NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)"
              : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        body: new URLSearchParams(data),
      });
    } catch {
      throw new NcmError(undefined, "网易云网络请求失败或超时");
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new NcmError(response.status, undefined, "http");
    }
    // Bound memory use; never surface upstream body, headers, URLs or exception text.
    let text = "",
      size = 0;
    const reader = response.body?.getReader(),
      decoder = new TextDecoder();
    if (!reader) throw new NcmError(undefined, "网易云返回空响应");
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8_000_000) {
          await reader.cancel();
          throw new Error();
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      const result = JSON.parse(text);
      if (result?.code !== 200)
        throw new NcmError(
          typeof result?.code === "number" ? result.code : undefined,
          undefined,
          "business",
        );
      return result;
    } catch (e) {
      if (e instanceof NcmError) throw e;
      throw new NcmError(undefined, "网易云响应格式异常或过大");
    }
  }
}
