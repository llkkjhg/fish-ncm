// 部署后自动打开 workers.dev 网址（一键部署默认是关的）。失败不影响部署。
import { readFileSync } from "node:fs";
const tok = process.env.CLOUDFLARE_API_TOKEN, acc = process.env.CLOUDFLARE_ACCOUNT_ID;
let name = "fish-ncm";
try { name = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "")).name || name; } catch (e) {}
if (!tok || !acc) { console.log("[on] 没有 CLOUDFLARE_API_TOKEN/ACCOUNT_ID，跳过；请在 Domains 里手动打开 workers.dev"); process.exit(0); }
try {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/workers/scripts/${name}/subdomain`, { method: "POST", headers: { authorization: "Bearer " + tok, "content-type": "application/json" }, body: JSON.stringify({ enabled: true, previews_enabled: false }) });
  const j = await r.json();
  console.log("[on] workers.dev", j.success ? "已打开" : "没打开：" + JSON.stringify(j.errors));
  const s = await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/workers/subdomain`, { headers: { authorization: "Bearer " + tok } })).json();
  s.success && s.result && console.log(`[on] 你的设置页：https://${name}.${s.result.subdomain}.workers.dev`);
} catch (e) { console.log("[on] 出错，跳过：", e.message); }
