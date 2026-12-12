# 《菲比的末日行者：闭店之后》音乐署名

## 原创探索乐

**《暗流 / Undertow》** 由本项目以正弦振子、非整数倍泛音、缓慢失谐和分散的左右声道反射合成。低音起伏模拟展缸水压，间或听到金属余振，没有连续的节拍。未使用第三方录音、现有游戏原声、音色库或 MIDI。下列 CC BY 许可仅涉及两段署名音乐。

- 文件：`src/music-assets/undertow.ogg`。96 秒循环，32 kHz 立体声 Ogg Vorbis，197,166 B。编码后 −22.71 LUFS、峰值 −9.39 dBTP。按一秒划分，18 个片段的均方根低于 −70 dBFS。
- 如需重新合成，用装有 NumPy、FFmpeg 的 Python 环境运行 `python src/music-assets/undertow.py new-undertow.ogg`，试听后再替换文件。生成器不参与运行和打包。原声 PCM 使用固定随机种子，不同编码器版本生成的 Ogg 字节可能不同。
- 独立环境音来自 `src/audio.js`。低通风雨声和微弱的玻璃共鸣属于场景音效，音乐调为 0 后仍保留；需要完全静音请把主音量也设为 0。

## 署名音乐

以下作品来自 Kevin MacLeod（[incompetech.com](https://incompetech.com/music/royalty-free/)），采用 [Creative Commons Attribution 4.0 International / CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。游戏使用剪辑过的节选，非完整录音。

| 场景与资源 | 曲名、作者与来源 | 原录音 ISRC |
| --- | --- | --- |
| 安全场景与结局 / `haven.ogg` | [Comfortable Mystery](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100287) · Kevin MacLeod | USUAN1100287 |
| 遭遇 / `unease.ogg` | [Unease](https://www.incompetech.com/music/royalty-free/index.html?isrc=USUAN1100030) · Kevin MacLeod | USUAN1100030 |

2026-12-12 从上述作者页面的下载链接取得原始 MP3。保留立体声，使用 FFmpeg 重采样到 32 kHz，对循环首尾做等功率交叉淡化，调整响度并转为 Ogg Vorbis。运行时另有低通滤波与场景交叉淡化。原作者未为本游戏背书。

| 资源 | 原曲取样起点 | 首尾交叉淡化 | 片段循环长度 | 增益 | 编码后响度 | 体积 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| haven.ogg | 8 秒 | 1.846 秒 | 59.077 秒 | +13.15 dB | −20.98 LUFS | 593,064 B |
| unease.ogg | 16 秒 | 1.5 秒 | 37.000 秒 | −1.15 dB | −21.63 LUFS | 421,445 B |

## 混音与再发布

首次进入时仅预取三段压缩音频，按场景逐段解码，同一时间至多解码一段配乐。已解码的曲目在本次页面会话内复用。初次探索只需处理《暗流》，不必同时处理安全区与遭遇乐；切换面板或失焦时，迟到的解码结果不会让音乐自行响起。

主音量默认 65%，背景音乐默认 35%。两者相乘后，再按探索 0.24、安全场景 0.18、遭遇 0.15、结局 0.23 单独配平。音乐在 1.8 到 2.4 秒内交叉淡化；切到暂停面板、背包、地图、失焦或切后台时收声，恢复时延续播放位置。在商店或剧情结束时，探索音乐也会从之前的乐句接续。交互与敌人提示不经过音乐通道。

实测参考：在无界面 Edge 中，从第一次进入商场后约 1.3 秒开始，静止测量 11 秒。读取音乐最终增益节点和音效压缩器输出的 PCM，分别计算左右声道合并的均方根。默认设置下，探索音乐约 −50 dBFS，环境约 −56 dBFS。环境音使用随机噪声，不同运行时结果有小幅差异。这是数字输出幅度，不表示玩家设备的声压。

请保留暂停菜单中的「音乐署名」与曲目署名、来源和许可网址，若另作剪辑请说明变更。不要用外部在线播放器替代本地文件，不要在游戏中加入站外跳转。音乐许可不代表本游戏其余素材采用同一许可。音效见 [AUDIO_CREDITS.md](./AUDIO_CREDITS.md)。

两段署名 Ogg 文件内也写有曲名、作者、来源、许可和编辑说明。[作者许可说明](https://incompetech.com/music/royalty-free/faq.html) · [许可文本](https://creativecommons.org/licenses/by/4.0/legalcode.en)。
