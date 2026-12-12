# 菲比：不要应答 · 开场、街区与声音

## 光从窗里出来

两张图片均在 2026-12-12 使用 OpenAI 内置图像生成工具为本项目创作，未指定或核实具体模型版本。未取用其他游戏的立绘、场景截图或图标。原始 PNG 不随游戏发布。

| 文件 | 内容与处理 | 运行时体积 |
| --- | --- | ---: |
| `public/art/cover.webp` | 站在洗衣店窗边的菲比、收音机和黑雨。保留左侧暗部给真实文字；原图 1672 × 941，ImageMagick 7 / libwebp 质量 90 转码，未裁切。 | 266,310 B |
| `public/art/streets.png` | 街景四件套，原图 1448 × 1086 RGBA。提取四件独立图形，等比缩小、清理透明边界并排入 640 × 480 索引色透明图集。 | 112,839 B |

**街景精灵矩形。** 以图集左上角为原点，单位为像素。每格 320 × 240；下列矩形已经排除完全透明的边缘。不要用整格底部定位车轮。

| 精灵 | x | y | 宽 | 高 |
|---|---:|---:|---:|---:|
| 便利店卷闸 | 27 | 10 | 266 | 220 |
| 自助洗衣店 | 347 | 10 | 266 | 220 |
| 旧巴士 | 9 | 284 | 302 | 152 |
| 旧轿车 | 329 | 300 | 302 | 120 |

## 不回答的声音

`src/audio.js` 是本作专门编写的 Web Audio 乐谱和合成器。没有使用游戏原声、第三方音色库、现成录音、在线播放器或 MIDI 文件。进入游戏前不创建声音设备。无声音设备时，可继续游玩。

- **洗衣店《湿袜子》**：八组慢和弦。低音和高音分别缓慢偏移几音分，让声音略像一盘受潮的磁带。隔一个乐句，远处的两个短音才出现。
- **街道《末班》**：间隔不等的低频脉冲和雨声。并没有一直开着的鼓点。中继台广播时撤掉和声，只留一层很轻的雨。
- **敲击**：同一只手敲得前两下近、最后一下稍晚。只有显式触发时才响，不随关卡切换自动重播。门、收音机和其他动作由短暂的振荡器与滤波噪声构成。
- **资源与可访问性**：一个音频上下文、一个长度 3.17 秒的共享噪声缓冲；配乐按乐句在音频时钟排程，不依赖游戏帧率，不发音频网络请求。默认总音量 45%。静音、音量归零、暂停、窗口失焦或页面隐藏都会淡出并请求挂起上下文。音量、静音和文字线索由游戏界面管理。

## 校验

| 资源 | SHA-256 |
| --- | --- |
| 封面原图 | `1427f577f76bb83315c5540a8c18910afad5aa70d2b8ec1f4076e0d31b0942d2` |
| 封面 WebP | `311a0a10b871c6bcc21883d34d67996332b0d624cbac5465944809879521f552` |
| 街景原图 | `8a9108c9cfc205249b343dfe8bb996eddd8a7f7bc116730908fbbf8ab9d976aa` |
| 街景 PNG | `7253a01deb2fa5b8ae768652936367d2c172e541ce563faec3de9886f91b944d` |

<details>
<summary>开场插画生成提示词</summary>

Create a single spectacular widescreen 16:9 landscape full-bleed opening illustration for an original narrative pixel-art game about a mysterious rainstorm and a radio that calls people by name. NO title, NO writing, NO letters, NO numbers, NO pseudo-logos, no watermark, no UI, no captions, no graphic frame. Deliberate game-menu composition: the LEFT 44% is nearly black indigo NEGATIVE SPACE for the actual UI added later, organically formed by the dark interior wall, quiet unlit window and receding street in shadow; no object of attention, minimal contrast or clutter in that left area. Don't make it a separate flat rectangle; maintain a unified sense of place. Main focus on the RIGHT. A single solitary adult woman, an original courier in her twenties, stands inside the dim, cozy neighborhood laundromat late at night by the rain-drenched glass entrance, head turned three quarters toward the left to listen, her expression determined but uneasy. The eye is drawn to her face around x=72%, y=36%. Shoulder to hip close medium shot, standing. Warm tangerine-yellow hooded raincoat WITH HOOD UP, wet ink-slick folds, short warm chestnut brown bob peeking out around her face, violet eyes, dark navy shirt, charcoal messenger-bag strap diagonally across her coat, small dark crossbody satchel. A compact brushed-silver flashlight held low in one hand, weak light pointing down toward the wet floor. A squat old cassette radio with an antenna and tiny glowing red tuning lamp sits on the windowsill by her elbow; understated unsettling detail, no writing on it. To the far right behind her, a row of round front-loading laundry machines glowing soft apricot under a warm amber tube lamp, a plastic laundry basket, a dusty pink neon line. On the other side of the window a deluge of oily jet-black rain runs down glass and darkens an empty East Asian urban lane; a few thin teal rim lights edge the falling black ink and wet strands, faint reflected cyan and magenta on puddles. No other people, absolutely no companion, no cat, no silhouettes of people, no creature or enemy, no extra faces in reflection. Mood: a little pocket of warmth resisting a cold unnaturally black storm; quiet, wistful, a touch of eerie vaporwave noir.
ART DIRECTION: genuine extremely beautiful hand-clustered low-resolution PIXEL ART like a high-end indie 16-bit game key visual, widescreen 480x270 pixel canvas enlarged with hard nearest-neighbor pixels. Clear visible square pixel blocks, chunky stepped contours, selective 1-pixel edge highlights, artful pixel clusters, restrained color ramps in deep blue-black, petroleum teal, muted plum, burnt coral and honey-tangerine. Graphic anime-influenced pixel face with strong readable eyes. Rich specific environmental pixel detail, cinematic depth, selective light, subtle patterned dithering in shadows, confident silhouette, no blur or anti-aliasing, no smooth digital painting or vector illustration, no photorealism, no 3D. The pixel grid should feel unified at all scales. Preserve real darkness on the left half of the image.

</details>

<details>
<summary>街景图集生成提示词</summary>

Production sprite sheet of EXACTLY FOUR isolated objects on genuine fully transparent alpha. A 4:3 landscape image with a perfect 2×2 invisible, evenly divided grid, four identical grid cells, no borders or grid lines visible. Each complete object must fit INSIDE its own cell, centered in that quarter, clear transparent padding all around, absolutely no overlap, and a wide transparent cross-shaped gap separating them. The centers are (25%,25%), (75%,25%), (25%,75%), (75%,75%) of the canvas. No single shared scene. Orthographic straight-on 3/4 elevated view in a meticulously hand-pixeled Japanese night-city RPG. Strictly horizontal roofs, straight horizontal storefronts, vertical wall edges. Camera looks slightly down: show the roof and the front, but NO right or left side of buildings. NOT angled, NOT isometric, NOT perspective. All vehicles face directly to the left showing their FULL broad side and the top of the roof, nose left and tail right, wheels on the same straight horizontal line. Substantial chunky visible square pixels, very crisp edges, hard pixel-art clusters, handcrafted detailed vintage 16-bit sprite shading and limited colors. No vector shapes, no smooth gradients, no painted realism. Black-rain post-storm urban noir palette, dark petrol blue and muted turquoise shadows, deep indigo outlines, a few small honey-amber sodium lamps and sparse faded rose-magenta neon. Nighttime, damp rust glints on metal. No lit auras extending beyond silhouettes.
TOP LEFT: one closed-up small urban 24-hour corner convenience store facade, flat corrugated dark rooftop with tiny rooftop AC compressor, its entire metal roll-down shutter CLOSED, tiny dark cyan and faded coral striped canopy with dim orange bulb, no legible signs or lettering. TOP RIGHT: one cozy, luminous little late-night laundromat storefront of the same height and width with a flat metal roof, magenta trim, front glass door and large warm glowing windows revealing a clear row of round washing-machine doors, no legible signs or lettering. BOTTOM LEFT: one compact rusty abandoned old single-deck city bus, a weathered turquoise and rust-red commuter bus with a long row of broken dark windows, both wheels visible in a perfect broadSIDE view, facing left. BOTTOM RIGHT: one abandoned battered dark blue vintage sedan with faded magenta reflections and two wheels visible, again full side profile, facing left. All four objects are self-contained free-standing sprites. NO pavement, no ground plane, no roads, no shadows outside the objects, no streetlights, no poles, no cables straying beyond silhouettes, no loose objects between sprites, no background color, no text or numbers, no labels, no signs with characters, no watermark, no people. True transparent background.

</details>
