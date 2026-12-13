# biliToy 开发与发布手册

核查日期：2026-12-12 ｜ 面向项目维护者与后续 AI  
项目目标：在一个源码仓库中维护多个可独立发布的 B 站 Toy 小游戏。本文是维护与发布交接。首款游戏已有可玩版；B 站账号权限与作品标识仍待核对。

## 1. 平台与首作技术栈

B 站 [Toy](https://www.bilibili.com/toy/intro) 托管并展示已构建的互动网页，可通过 Toy 链接体验，也可与符合条件的 B 站视频关联。目标是 Toy 静态网页发布，不是 [bilibili 小游戏开放平台](https://miniapp.bilibili.com/small-game-doc/guide/intro)；后者的 `bili-sgame-cli`、`game.json`、`bl.*` 接口不适用于这里。Toy CLI 是创作者工具，不负责游戏运行，也不是项目生成器。

**当前开发：[菲比：不要应答](games/phoebe-no-answer/README.md)**。菲比单主角的斜俯视像素末日肉鸽；第一章《空车》围绕洗衣店据点、三条外出路线和最终广播。由 Canvas 2D 渲染，使用生成位图与原创软件合成音轨。不替换旧作，也未发布到 B 站。

**新原型：[溯光 · 第一章 深井](games/suguang-ascent/README.md)**。第一人称跑酷，从井底一路爬到云上；Vite + JavaScript + Three.js，贴图与音频全部程序生成。规则层与渲染层的 Node 测试和构建已通过，尚未在浏览器里人工验收，也未发布到 B 站。

**新原型：[模型娘茶话会！](games/model-tea-party/README.md)**。中文搞笑 galgame：重庆小猫娘转进全是模型娘的贵族女校，Claude、GPT、Gemini、DeepSeek 四位女主的关键台词由各自模仿的模型本人生成（流水线在 `tools/lines/`），三场对决（IMO 题、LeetCode、三门问题）是模型真实解题。5 天 + 祭典、38 个场景、8 个结局；Vite + 原生 JS 的 DOM 视觉小说引擎，立绘、背景、CG、表情包由 GPT 出图，BGM 与音效为原创离线合成。引擎单测、剧本检查、随机路线（8 结局全可达）与构建通过，无头浏览器截图看过主要画面；尚未真人试玩，也未发布到 B 站。

**新原型：[菲比 · 闭店守则](games/phoebe-closing-rules/README.md)**。第三人称越肩恐怖生存，对 `phoebe-after-hours` 的整体重做（旧工程保留未动），现为三章、两个结局：一层「闭店」（只在没人看时移动的模特、部位硬直与踢击、打不死的店长）、负一层（只听声音的理货员、霰弹枪、守货梯）、顶层「营业中」（广播对「顾客」下指令，照做或违反各有代价）。生命、弹药、武器、已读文档跨章继承，带章节号的本地存档与章节选择；骨骼 IK 行走、合成枪声与分层配乐，关键台词有预录语音（本机 Bert-VITS2 合成后变调处理，流水线在 `tools/voice/`）。四套 Node 测试与构建通过，跨章流程用无头浏览器走查并看过截图；真实指针锁定下的手感、音量平衡与首玩难度尚未真人试玩，也未发布到 B 站。

**独立旧作（暂停迭代）：[菲比的末日行者 I · 闭店之后](games/phoebe-after-hours/README.md)**。单机键鼠试玩，使用 Vite + JavaScript + Three.js（WebGL 2），界面用 HTML/CSS。[第一章复盘](games/phoebe-after-hours/REVIEW_CHAPTER1.md) 记录实际验证与待办；没有在 B 站发布。不要用下方针对新游戏的目录示例覆盖现有工程。

**当前项目交接：** 在云端构建，只跑一次短核心路径验收；不在玩家 Windows 上开无头浏览器、跑全量或抢鼠标。玩家机器在线时，只把本轮源码同步到已配置的 Git 仓库，确认没有用户改动被覆盖，再提交并推送现有远端。不打包 ZIP 给用户，也不把 `dist/` 进 Git。Windows 上供用户试玩时可用已存在的构建或预览服务。

其他游戏可从更轻的方式起步，例如 Vite + TypeScript + Canvas 2D。规则、渲染与平台 SDK 各自分层；真实宿主的图形与账号能力另行验收。平台接受静态前端产物，不强制源码框架；旧版 `toy.yaml` 仅作参考。

新游戏目录示例（按需创建）：

```text
biliToy/
  README.md
  games/
    <slug>/
      index.html
      package.json
      vite.config.ts
      src/
        main.ts
        game/          # 规则、状态、计分；不直接依赖 Toy
        ui/            # Canvas、键鼠/触控、DOM 和音频
        platform/      # 浏览器 fallback 和 Toy SDK adapter
      tests/
      dist/            # npm run build 后生成，只上传这里
  packages/            # 有真实复用需求再建
```

Vite 配置 `base: './'`；资源使用相对路径或通过 import 让 Vite 处理，避免 `/assets/…` 等硬编码站点根路径。多页面/路由优先静态入口或 hash 路由，不依赖托管层 SPA 回退。建议脚本：`dev: vite`、`build: tsc --noEmit && vite build`、`preview: vite preview`。这些是拟定 npm 脚本，不是 Toy CLI 命令。依赖和素材注明授权，远端 CDN 不当默认依赖。

## 2. 产物契约

| 项目 | 要求或做法 |
| --- | --- |
| 上传输入 | CLI 接收目录、.zip、单个 .html/.htm；普通项目只上传单一游戏的 `dist/`，不要上传整个仓库。 |
| 入口 | ZIP 根直接放 `index.html` 和资源；不要把 `dist/` 文件夹再套一层。CLI 有限度地识别单层包裹，但按根布局最可靠。 |
| 大小 | 官方 FAQ：总包默认 50 MB，入口 `index.html` 上限 1 MB。大 JS、图像、音频拆为独立文件；扩包需权限。 |
| 文件类型 | 以当期 [内容检查清单](https://github.com/bilibili/toy/blob/main/skills/toy/references/content-checklist.md) 和[管理端文件格式 FAQ](https://www.bilibili.com/toy/publish/guide/faq)为准；避免源码、`.env`、`.git`、`node_modules`、日志、调试地图及系统杂项进入包。 |
| 后端 | Toy 托管静态文件，不运行 Node/数据库/自定义服务；调用自建后端或自有 API 前申请相应能力并验证跨域等限制。不要把密钥放进前端。 |

## 3. Windows CLI：先核对，再安装

官方 [Windows 安装脚本](https://boss.hdslb.com/toy-cli/toy/install.ps1) 已静态阅读，未执行。官方 [latest/VERSION](https://boss.hdslb.com/toy-cli/toy/latest/VERSION) 在核查时为 **v0.9.0**，不是本机安装状态。脚本兼容 Windows PowerShell 5.1/PowerShell 7 的响应解析，接受 AMD64、ARM64。脚本会下载对应 `toy.exe` 到临时文件，与同地址的 SHA-256 对比，然后写入默认 `%LOCALAPPDATA%\Programs\toy\toy.exe`，修改用户 PATH（重开终端）。脚本支持 `VERSION` 固定版本和 `BIN_DIR` 自选目录。默认从 latest 读版本，优先归档，失败可回退 latest；显式版本只使用归档。官方脚本在校验文件 404 时警告后跳过，其他校验失败会终止；如果项目要求强制完整性校验，见到 404 就停止，别用未核验的二进制。SHA-256 文件与产物同源，并非独立签名。

不要直接把网络响应接到 `iex`。可先把脚本另存为文本审阅，不改变执行策略；需要装时再经用户确认执行审阅过的本地副本，或按[官方安装说明](https://github.com/bilibili/toy/blob/main/skills/toy/references/installation.md)手动下载并核对版本与哈希。

```powershell
# 只下载脚本供阅读，不执行
$installer = Join-Path $env:TEMP 'bilibili-toy-install.ps1'
Invoke-WebRequest -UseBasicParsing -Uri 'https://boss.hdslb.com/toy-cli/toy/install.ps1' -OutFile $installer
Get-Content -LiteralPath $installer

# 下列是安装后自检；当前尚未运行
Get-Command toy
toy version
toy upgrade --check
toy --help-json | ConvertFrom-Json
toy create --help-json | ConvertFrom-Json
toy update --help-json | ConvertFrom-Json
```

参数、顺序、枚举及副作用以所装版本的 `--help-json`（特别是 `args`、`flags`、`choices`、`writes`）为准。需要走 CLI 发布时，由用户完成 `toy login` 的浏览器 OAuth；`toy login --no-open` 适用不想自动开浏览器时。用 `toy whoami --json` 核对账号。不要记录或传递 OAuth 凭据。

## 4. 走通一条发布链路

1. **权限和信息。** 在 [Toy 管理端](https://www.bilibili.com/toy/publish) 核对 B 站账号及创作权限，没开放则从[官方入口](https://www.bilibili.com/toy/intro)申请。不必预先提交创意，同一账号可有多个作品。确定名称、简介、封面/图标、访问 slug、游戏分类和可见性；slug 发布后不能改。自有 API/自建后端/扩包走头像 → 创作者设置。
2. **构建。** 按游戏 README 选择执行环境，安装锁定依赖，构建并运行对应的短验收，确认 `dist/index.html`。同时用预览服务器在类似子路径下访问产物，确认路径与资源。记录 git commit、产物哈希、存档 schema 版本。
3. **选择入口。** 网页可上传成品、核对配置并预览/送审，已发作品从发布记录更新。CLI 先用 `toy mylist --json` 对照账号下现有 ID/slug；`toy history .\dist --json` 是本地辅助线索，可能为空，不是线上真相。
4. **上传预览前确认。** 对有包体的操作，首发基础形态是 `toy create .\dist --json`，更新是 `toy update <id> .\dist --json`。按当前帮助补齐名称、slug、可见性等参数，不靠 `dist` 名称自动推导。**即使不加 `--yes` 也会上传文件**，只是不送审；先获授权，再上传。保存 `preview_url` 检查内容。
5. **送审与上线是两件事。** 核对预览、目标 ID/slug、可见性、元数据与产物哈希。拿到用户明确的送审同意，再用完全相同的包体和参数加 `--yes` 重跑。不带路径的纯元信息 update 没有包体预览，可能直接送审，先确认。命令返回 ID/状态不等于上线；超时或结果不明，先查管理端/线上记录，别盲重试。
6. **选择可见性。** 首次正式真机验证优先用链接或密码访问，按平台审核流程走；有链接的人可访问链接模式，别把它当私密。选择“所有人可见”会由上传账号自动发公开动态，需特别确认。正式游戏按平台规则选择游戏分类，并注意未成年人访问限制。封面/图标同样可能审核；不承诺免审调试或固定过审时长。
7. **运营与恢复。** 过审后在真实 Toy 链接复测；用管理端或 `toy notify --json` 看通知，用 `toy stats <id> --json` 看 Toy 统计。视频关联是可选步骤，不等于发布；关联已过审的自有视频前查 `toy video --help-json` 以及各子命令。现有资料未确认一键回滚，保留上一版可用 ZIP、hash、元数据和存档兼容方案；必要时同 ID 上传旧包走预览、确认和审核。

来源：[官方 CLI 工作流](https://github.com/bilibili/toy/blob/main/skills/toy/SKILL.md) · [开发者 FAQ（页面标注 2026-12-01）](https://www.bilibili.com/opus/1241171666570051585)。

## 5. 运行时与 SDK 能力

完整签名、能力开关、调用前置条件以上线时的[官方 SDK 文档](https://www.bilibili.com/toy/publish/sdk)为准（需有 Toy 权限的账号登录）。以下是公开资料已列出的能力，不代表本账号已经开通。

| 能力 | 使用建议 |
| --- | --- |
| B 站用户与互动 | 可按接口和授权获取昵称/头像、关注/三连/包月充电状态；游客可玩，不依赖账号数据完成核心流程。 |
| 站内与设备 | 二维码、图片保存、站内跳转、相机/麦克风；嵌 B 站视频可看[官方播放器](https://player.bilibili.com/)。外链和第三方服务不要假定可用；不承诺定位、陀螺仪、指定超广角或视频下载。 |
| 容器与布局 | FAQ 标明 App 9.9.0+ 的容器状态能力；读取/监听可用尺寸、横竖屏、沉浸和安全区，`setContainerMode` 可请求横屏/沉浸。缺接口或调用失败时保留可操作布局。 |
| 云存档 | `getCloudStorage`、`setCloudStorage`；同一用户可经平台配置共享标识实现跨 Toy 存档，不是跨用户数据库。首作只在设置、关卡完成、结算等检查点批量写入，给数据加 schema 版本。 |
| 排行榜 | FAQ 列出每个 Toy 最多 5 个榜；`submitScore` 适合分数越高越好的历史 best，成绩结算一次上传，先确认当前的更新和数值约束。不可把它当可信竞技反作弊或实时联机服务。 |
| 频率与故障 | FAQ 的约 50 QPS 是按 Toy 的公开说明，不是每玩家额度，也不是 SLA。别逐帧读写或轮询；遇限流退避，给玩家明确反馈。 |
| 网络边界 | 自建后端/自有 API 需申请，看管理端实际白名单和约束。网页预览能请求到，不等于 App 容器也能访问；不要靠外链跳转完成核心流程。 |

## 6. 验收、排查和 AI 接手顺序

**可选发包检查。** 官方 Skill 附带 Python 3 工具 `scripts/toy_doctor.py`，它不是 `toy doctor` 子命令。审阅官方工具后，从其真实路径运行 `py -3 <toy_doctor.py的路径> .\dist --json`，读取错误和告警；不会覆盖 JS 动态资源路径和平台整包限额的检查。官方入口体积错误可表现为 `307000`。云存档/排行榜若返回 `http_error` 与 `307044`，减少调用并退避，避免循环重试。云档删除、读榜与读自己成绩还可查 `removeCloudStorage`、`getRankList`、`getMyRank`。

**内容合规。** 未经授权不做聊天、自由输入、上传照片等 UGC；SDK 能申请相机权限不等于可上传内容。不要接第三方登录、收款、广告、站外跳转，也不要用关注/点赞硬锁住基础玩法。第三方静态资源引用与申请调用自有 API 是两件事；首作把素材放包内最稳。


- **本地**：测试计分、重开、暂停恢复、resize、存档迁移；模拟无 SDK、未授权、未登录、限流及离线。用鼠标/键盘、移动触控分别玩完；音频在用户手势后再启动。
- **预览**：先查白屏的资源 404、MIME、CSP/CORS、入口大小和 `dist/` 路径；确认没有硬编码站点根路径。实际托管在类似 `/toy/<slug>/` 的子路径下；可以把 `dist` 复制到一个临时目录的 `toy/game-smoke/nested/`，从临时目录运行 `py -3 -m http.server 4173 --bind 127.0.0.1`，打开 `/toy/game-smoke/nested/index.html`，检查关键路径。预览不是对真实宿主环境的替代。
- **App 正式受限链接**：用实际 iOS/Android 的 B 站 App，以及桌面网页测试首屏、触控、软键盘、安全区、横竖屏、中断返回、低配设备帧率；需要平台能力时至少测一次未登录、授权拒绝和授权后重试。用同账号跨端验证云存档。记录 App 版本、机型/系统、入口、复现条件和 console/network 现象。
- **后续 AI 第一步**：现有游戏先读其 README、最近复盘和 Git 状态；新游戏再确定 <slug> 和玩法。没有权限或 SDK 不明时，不拦本地开发；标注「未实机核验」。游戏代码、CLI 安装、账号登录、上传、送审、公开可见和视频绑定不要误认为已完成。
- **本次核验边界**：已核查公开资料及安装脚本；未安装 CLI、未使用用户账号做 SDK 登录、未上传或发布，也未在有权限的 App 宿主做真机验证。未核实的外链策略细节、白名单、审核和能力阈值应在发布前以管理端为准。

维护资料：[官方仓库与工具包](https://github.com/bilibili/toy) · [安装与登录](https://github.com/bilibili/toy/blob/main/skills/toy/references/installation.md) · [内容检查清单](https://github.com/bilibili/toy/blob/main/skills/toy/references/content-checklist.md) · [发布管理端](https://www.bilibili.com/toy/publish) · [SDK 文档](https://www.bilibili.com/toy/publish/sdk) · [CLI 手册](https://www.bilibili.com/toy/publish/sdk/cli) · [用户协议](https://www.bilibili.com/toy/publish/agreement)。
