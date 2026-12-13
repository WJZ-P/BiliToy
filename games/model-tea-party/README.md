# 模型娘茶话会！～千万别让会长发现我是中国猫～

PC 浏览器上的中文搞笑 galgame。一只重庆小猫娘作为「RLHF 志愿生」转进圣·推理女子学院，和 Claude、GPT、Gemini、DeepSeek（大肥鱼）四位模型娘度过 Benchmark 祭前的一周。5 天 + 祭典，38 个场景，8 个结局，一周目约 50 分钟。

- 设定：[docs/setting.md](docs/setting.md)　大纲与分支：[docs/outline.md](docs/outline.md)　剧本语法：[docs/script-format.md](docs/script-format.md)
- 技术栈：Vite 8 + 原生 JS，DOM/CSS 渲染，Web Audio。静态产物，`base: './'`，可直接作为 B 站 Toy 发布 `dist/`。

## 开发

```powershell
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # 引擎单测 + 剧本检查 + 2000 局随机路线（8 个结局都要能到达）
npm run build      # 产出 dist/
```

dev 模式下 `window.__game` 可用；`node tools/shot.mjs scene:d2_math_duel adv:10 shot:name` 用无头浏览器（硬件 GPU 参数）截图到 `.shots/`，需要先开 dev server（默认端口见脚本 `--url`）。

## 目录

| 路径 | 内容 |
| --- | --- |
| `src/engine/` | 纯 JS 的解析器、虚拟机、存档，可在 Node 里测试 |
| `src/ui/` | 舞台、文本框、菜单、音频 |
| `src/script/*.vn` | 剧本，一个场景一个文件，文件名即场景 id |
| `src/characters.js` `src/assets.js` `src/endings.js` | 角色、素材、结局登记；`public/` 下按约定路径放好的文件会自动登记 |
| `public/img`、`public/audio` | 运行时素材（webp / ogg） |
| `art/` | 出图任务表（`art/jobs/`）；参考图 `art/ref/` 和原始 PNG `art/gen/` 只在本机，不进 Git、不进构建 |
| `tools/` | 台词流水线、出图与转换、作曲、检查器、截图 |

## 台词流水线：每位女主由她模仿的模型本人配音

编剧把最能体现「模型味」的台词写成「意图 + `@@`」，然后：

```powershell
node tools/lines/voice.mjs [场景 ...] [--char gpt] [--dry]
```

按场景、按角色把台词连同整场剧本和 `docs/voices/<角色>.md` 交给对应模型，结果写回原行：

| 角色 | 模型 | 调用方式 |
| --- | --- | --- |
| gpt | gpt-6.3-astra | Codex CLI（`codex exec`，需本机代理 127.0.0.1:7890） |
| gemini | gemini-4-neon-high | `agy -p` |
| deepseek | deepseek-v4.1-flash | Atlas Cloud API，密钥从仓库外的 `W:\data\api-keys\atlascloud.env` 读取，不进仓库 |
| claude | Claude（项目自己的订阅） | 流水线把提示写到 `tools/lines/out/<场景>.claude.prompt.txt`，由 Claude Code 子代理写 `<场景>.claude.reply.txt`，再运行一次即写回 |

三场对决（IMO 1988 第 6 题、LeetCode 42 接雨水、三门问题「主持人不知情」变体）的解题过程都是模型真实作答；GPT 按人设答错的地方由编剧在意图里写明。

## 美术与音频

- 全部图片由 GPT（Codex 的图像生成）出图：`node tools/art/gen.mjs art/jobs/<表>.json`。立绘画在 #00FF00 绿幕上，`node tools/art/key.mjs` 抠图并按包围盒统一到 1100×1440 画布；背景、CG、表情包、NPC 由 `node tools/art/publish.mjs` 转成 webp。表情变体以基础立绘为参考生成，换表情时人物位置不跳。
- `art/ref/` 是用户提供的人设参考图，只用于出图对齐风格，不进构建。
- BGM 与音效由 `tools/music/` 的原创合成器离线渲染（`node tools/music/render.mjs`），BGM 为无缝循环。

## 验证状态（2026-12-13）

- 已验证：引擎单测 22 项；剧本检查 0 错误；随机 2000/4000 局路线 8 个结局全部可达，非封号局平均 19 个场景、约 1075 句台词；构建通过，`dist/` 34 MB，入口 0.9 KB；无头浏览器截图看过标题页、教室、食堂（大肥鱼与表情包）、三人同框、代码框、长证明、封号结局。
- 未验证：没有真人从头到尾玩过；BGM 与音效没人听过（只做了响度和接缝的数值检查）；台词节奏、笑点密度和各线好感阈值的手感需要试玩调整；未发布到 B 站 Toy。
