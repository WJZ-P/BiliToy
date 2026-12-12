# Audio credits / 音效来源

The game uses eight small Ogg Vorbis samples from **Kenney (Kenney Vleugels)**, downloaded from the official pack pages on 2026-12-12. Each source archive’s License.txt confirms **[Creative Commons Zero (CC0 1.0)](https://creativecommons.org/publicdomain/zero/1.0/)**, including commercial use. Attribution is optional; thank you, Kenney!

| Project file (src/audio-assets/) | Source | Original filename under Audio/ |
| --- | --- | --- |
| step.ogg | [Impact Sounds 1.0](https://kenney.nl/assets/impact-sounds) | footstep_concrete_002.ogg |
| stepb.ogg | [Impact Sounds 1.0](https://kenney.nl/assets/impact-sounds) | footstep_concrete_004.ogg |
| shot.ogg | [Impact Sounds 1.0](https://kenney.nl/assets/impact-sounds) | impactPunch_heavy_003.ogg |
| knock.ogg | [Impact Sounds 1.0](https://kenney.nl/assets/impact-sounds) | impactGlass_medium_003.ogg |
| pickup.ogg | [Interface Sounds 1.0](https://kenney.nl/assets/interface-sounds) | glass_004.ogg |
| interact.ogg | [Interface Sounds 1.0](https://kenney.nl/assets/interface-sounds) | switch_003.ogg |
| reload.ogg | [RPG Audio](https://kenney.nl/assets/rpg-audio) | beltHandle1.ogg |
| unlock.ogg | [RPG Audio](https://kenney.nl/assets/rpg-audio) | metalLatch.ogg |

Samples are renamed but not re-encoded. Volume, playback rate and layers are mixed live. The ambient rain, resonant drone, short melodic cues, creature, pain and action layers are original Web Audio synthesis in src/audio.js. No remote audio calls, credentials, or third-party audio engine are required at runtime. Browser audio starts on a user gesture. Unsupported or failed sample decoding falls back to synthesis.
