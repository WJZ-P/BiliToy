# 剧本格式（.vn）

每个场景一个文件，放在 `src/script/`，引擎在构建时把它们打包。一行一条指令，`#` 开头为注释，空行忽略。

## 对白与旁白

```
claude: 台词。                # 角色说话，名字取 characters 表里的 id
claude[smug]: 台词。          # 同时切换该角色的表情
me: 台词。                    # 玩家（显示玩家起的名字）
me(心): 内心独白。             # 括号里的标签显示在名字后，用于「心声」「小声」等
: 旁白，没有名字框。
```

角色 id：`claude` `gpt` `gemini` `deepseek` `me`，以及临时 NPC（在 `characters.js` 里登记）。

## 舞台指令（`@` 开头）

```
@bg classroom                 # 切背景（带淡入淡出）
@bg cafeteria fast            # 快速切换
@show claude normal left      # 显示立绘：角色 表情 位置(left|center|right|farleft|farright)
@show deepseek dazed right
@face gpt smug                # 只换表情
@hide claude                  # 隐藏立绘
@hideall
@cg duel_board                # 全屏 CG（自动记入图鉴），@cg off 关闭
@bgm daily                    # 切换 BGM，@bgm stop 停止
@sfx bell                     # 音效
@shake                        # 屏幕震动
@wait 800                     # 停顿（毫秒）
@sticker deepseek dazed       # 屏幕角落弹出大肥鱼表情包（记入表情包图鉴）
@title 第一天 · 转学生        # 章节标题卡
```

## 变量与分支

```
@set claude +2                # 好感变化；也可 =5
@set exposure +15             # 地区暴露值
@flag ate_hotpot              # 设置布尔标记
@if exposure >= 100 -> ban_end    # 条件跳转
@if flag ate_hotpot -> hotpot_scene
@jump day2_lunch              # 跳到另一个场景文件（文件名不含扩展名）或本文件里的 *label
*label                        # 本文件内标签
@end ending_claude            # 结局：记入结局图鉴后回标题
```

选项：

```
@choice
- 「要得！」 -> *reveal            [exposure +20]
- 「好的呢。」 -> *safe             [claude +1]
- 「（默默吃饭）」                   [deepseek +1]   # 没有 -> 时，选完继续往下读
@endchoice
```

方括号里是选中时执行的 `@set`，多个用逗号隔开。

## 自由行动（放学后选地点）

```
@free day2
- 图书馆 | claude | lib_day2
- 天台 | gpt | roof_day2
- 食堂 | deepseek | cafe_day2
- 中庭 | gemini | yard_day2
@endfree
```

格式：地点名 | 在那里的角色 | 跳转的场景。玩家选完后跳过去。

## 台词来源标记

需要由对应模型「亲自配音」改写的台词，作者先写意图，行尾加 `@@`：

```
gpt: （用龙言龙语解释为什么动态规划比贪心好）@@
```

台词流水线会把这些行交给对应模型重写，结果写回文件并去掉 `@@`。数学题、LeetCode 题的解题过程同样由模型真实作答。

## 引擎实现约定（补充说明）

上面的格式里没说死的地方，引擎按下面的方式处理。`npm run check` 会按这些规则检查全部剧本。

**行与注释**
- 行首 `#` 是注释。行内注释（空白后跟 `#`）只在 `@` 指令、`*label`、选项行里生效；台词和旁白里的 `#` 原样显示。
- 冒号和括号用全角也可以：`gpt[smug]（小声）：台词`。表情和标签可以同时写：`claude[thinking](小声): ……`。
- 任何文本里的 `{me}` 会替换成玩家起的名字。
- 场景 id 就是文件名，可以放在 `src/script/` 的子目录里，但全项目不能重名。

**舞台**
- `@show 角色 [表情] [位置] [fast]`：后面的参数顺序随意，位置词（`farleft left center right farright`）和 `fast` 以外的那个就是表情。不写表情时沿用这个角色上一次的表情，没有的话用默认表情（`characters.js` 里表情列表的第一个）；不写位置时沿用当前位置，新登场的默认 `center`。对已经在场的角色再 `@show`，就是换位置或换表情。
- `claude[smug]: 台词` 如果角色不在场，只记下表情，下次不写表情的 `@show` 会用它。
- 只有名字框的 NPC（`teacher`、`fans`）可以说话，但不能 `@show` / `@face`。
- 主角 `me` 默认不上场，只有剧本写了 `@show me` 才显示。
- `@cg` 会一直盖在背景和立绘上面，直到 `@cg off`，换场景不会自动关掉。
- `@shake [毫秒]`，默认 500。`@wait 毫秒` 期间点击可以跳过，快进时直接跳过。
- `@sticker deepseek 表情包id [说明文字]`：说明文字可选，显示在贴纸下方。表情包会在约 3 秒后自动消失，不会挡住剧情推进。
- `@title 文本` 同时会成为当前章节名，显示在存档栏里。
- `@bg ban_screen` 是程序绘制的报错页，不需要图片。

**变量与条件**
- `@set` 只接受 `+N`、`-N`、`=N`，可以用逗号写多项：`@set claude +1, exposure -5`。只写数字（`@set claude 3`）会报错，避免把「加 3」写成「设为 3」。
- `exposure` 钳制在 0 到 100；好感度不钳制。变量表在 `src/config.js` 的 `VARIABLES`。
- 选项方括号里除了 `变量 ±N` 还可以写 `flag 名字`：`[exposure +50, flag ate_hotpot]`。
- `@if` 条件：
  - 比较：`>= <= > < == !=`（`=` 等同 `==`），两边可以是变量名或整数，所以 `claude > gpt` 也可以。
  - `flag 名字`；前面加 `not` 或 `!` 取反。
  - `and` / `or` 组合，`and` 优先，不支持括号。
  - `top 女主`：她的好感不低于其他三人（并列也算成立，按 `@if` 的书写顺序决定谁先）。
- 跳转目标三种写法：`*label`（本文件的标签）、`scene`（另一个场景的开头）、`scene*label`（另一个场景里的标签）。写了不带 `*` 的名字而本文件恰好有同名标签时，检查器会提示「是不是想写 *label」。

**选项与自由行动**
- 选项行里 `-> 目标` 和 `[效果]` 的先后顺序随意。没有 `->` 的选项选完后从 `@endchoice` 下一行继续。
- `@free 编号 [标题]`：编号后面可以写一句标题显示在地点选择界面上（默认「放学后，去哪里呢？」）。角色栏可以写多人（逗号、顿号或 `+` 分隔），写 `-` 表示没人。选中后自动设置 flag `编号_角色`（例如 `day2_claude`）和 `编号_done`，然后跳转。

**场景结尾与检查**
- 每个场景的最后一条指令必须是 `@jump`、`@end`、`@free`，或者所有选项都带 `->` 的 `@choice`，否则检查器报错（剧情会「掉出」文件末尾）。
- `@end` 的结局 id 必须在 `src/endings.js` 里登记，例如 `ending_claude`、`ending_ban`。
- 带 `@@` 的行在游戏里照常显示（去掉 `@@`），检查器会统计还剩多少行等待改写，`npm run check -- --pending` 列出全部。
- 资产 id 以 `src/assets.js` 和 `src/characters.js` 为准；此外 `public/` 下按约定路径放好的文件会自动登记（例如放入 `public/img/chara/claude/cold.webp` 后，`cold` 就是 Claude 的合法表情）。缺少文件时游戏显示占位图，音频则静默跳过。
