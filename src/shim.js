const g = globalThis;
g.window = g; g.self = g;
g.document = g.document || { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), addEventListener() {}, removeEventListener() {}, getElementsByTagName: () => [], body: { appendChild() {} }, head: { appendChild() {} }, cookie: "" };
try { g.navigator = g.navigator || { userAgent: "Mozilla/5.0 Chrome/120" }; } catch (e) {}
const mem = {}; g.localStorage = g.localStorage || { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; }, clear() {} };
g.sessionStorage = g.sessionStorage || g.localStorage;
g.location = g.location || { href: "https://fish.local/", protocol: "https:", host: "fish.local", hostname: "fish.local" };
class XHR {
  constructor() { this.readyState = 0; this.status = 0; this.responseText = ""; this.h = {}; this.timeout = 0; }
  open(m, u) { this.m = m; this.u = u; this.readyState = 1; }
  setRequestHeader(k, v) { this.h[k] = v; }
  getAllResponseHeaders() { return ""; } getResponseHeader() { return null; }
  addEventListener(t, f) { this["on" + t] = f; } removeEventListener() {}
  abort() { this.ab = 1; }
  send(b) {
    fetch(this.u, { method: this.m, headers: this.h, body: this.m === "GET" ? undefined : b }).then(async (r) => {
      if (this.ab) return; this.status = r.status; this.responseText = this.response = await r.text(); this.readyState = 4;
      this.onreadystatechange && this.onreadystatechange(); this.onload && this.onload();
    }).catch((e) => { this.readyState = 4; this.status = 0; this.onreadystatechange && this.onreadystatechange(); this.onerror && this.onerror(e); });
  }
}
g.XMLHttpRequest = XHR;
