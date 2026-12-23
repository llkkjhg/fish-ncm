# fish-ncm · 让 TA 陪你听网易云

给你的 AI 角色一个网易云小号：你在「一起听」里说话 TA 会自己回，私信 TA 也会回；小手机接上 MCP 后，还能让 TA 切歌、点喜欢、评论、发动态。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/ikey-in/fish-ncm)

图文教程：https://fishiiiiiiii.fishphone.dpdns.org/

## 准备
- 一个网易云**小号**（给 TA 用，别用大号）
- Cloudflare 账号、GitHub 账号（都免费）
- 你小手机里用的 AI 接口（地址、密钥、模型）和 TA 的人设

## 步骤
1. 点上面的 **Deploy to Cloudflare**，登录 Cloudflare、连接 GitHub，一路默认点 Deploy。
2. 部署成功后点上方标签 **Domains**，打开 Production 那一行的网址 `https://fish-ncm.<你的子域>.workers.dev`（部署时已自动开启；万一显示 nothing here yet，把那行最右边的开关打开），先设一个管理密码。
3. 用小号的网易云 App 扫页面上的二维码登录。
4. 填 AI 地址 / 密钥 / 模型和人设，打开「自动回复」，保存。
5. 复制页面给的 MCP 链接，填进小手机的「远程 MCP」。
6. 在网易云里邀请小号一起听。

## 说明
- 所有数据（小号登录、AI 密钥、人设）只存在你自己的 Cloudflare KV 里。
- 每分钟由 Cron 唤醒一次，回复通常十几秒到一分钟。
- 非官方接口，自动操作可能被网易云限制，请用小号。
- 国内网络打不开 `workers.dev` 的话，可以在 Cloudflare 给这个 Worker 绑自己的域名。

## 开发
源码在 `src/`，`dist/worker.js` 是打包好的文件（`esbuild src/index.js --bundle --format=esm --platform=neutral --loader:.html=text --outfile=dist/worker.js`）。

## 致谢与出处

这个项目站在下面几个开源项目的肩膀上，感谢作者们：

- [wuxiandudang-hash/ncm-listen-together](https://github.com/wuxiandudang-hash/ncm-listen-together)（MIT）：「让 AI 小号进网易云一起听房间」的整体思路和流程（找邀请 → 接受进房 → 心跳 → 读歌），本项目参考它的做法重新实现。
- [BB0813/netease-listen-together-mcp](https://github.com/BB0813/netease-listen-together-mcp)（MIT）：一起听房间里发聊天气泡（`/api/middle/im/chatroom/send`）和取云信令牌（`/api/middle/im/token/get`）这两个接口来自它；把一起听做成 MCP 工具的想法也受它启发。
- [NeteaseCloudMusicApi](https://www.npmjs.com/package/NeteaseCloudMusicApi)（4.32.0，MIT，原作者 Binaryify）：`src/client.ts` 里的接口地址和 weapi / eapi 加密方式按它移植。
- [NeteaseCloudMusicApiEnhanced/api-enhanced](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced)（MIT）：扫码登录时调用的是它的一个公开部署实例。
- 网易云信 Web SDK（`src/NIM_Web_SDK.js`，@yxim/nim-web-sdk）：用来连接一起听房间的聊天室。

本项目只是个人兴趣作品，与网易云音乐官方无关。请只用自己的账号，注意平台规则和风控。
