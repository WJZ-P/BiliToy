// White Whale, chapter 1. Metres/second and seconds. Shared by the encounter
// director and actor rigs: keep type IDs stable for maps, saves and practice.
export const ZOMBIE_TYPES = Object.freeze([
  'lurcher', 'stalker', 'crawler', 'sprinter', 'heavy',
  'shell', 'twitcher', 'screamer', 'bellows', 'mimic'
]);

export const ENEMY_TYPES = Object.freeze({
  lurcher: { name:'值夜店员', hp:3, speed:1.05, reach:.95, damage:14, windup:.65, cooldown:1.6, reward:3 },
  stalker: { name:'转角客', hp:3, speed:1.55, reach:1.05, damage:15, windup:.67, cooldown:1.7, reward:4 },
  crawler: { name:'伏地客', hp:2, speed:1.22, reach:1.08, damage:10, windup:.55, cooldown:1.4, reward:3 },
  sprinter: { name:'赶车人', hp:2, speed:2.14, reach:1.04, damage:13, windup:.55, cooldown:1.8, reward:4 },
  heavy: { name:'搬运工', hp:7, speed:.79, reach:1.33, damage:23, windup:1.08, cooldown:2.1, reward:7 },
  shell: { name:'护面检修员', hp:4, speed:1.03, reach:1.03, damage:16, windup:.78, cooldown:1.7, reward:5 },
  twitcher: { name:'错拍人', hp:3, speed:1.46, reach:1.01, damage:13, windup:.61, cooldown:1.58, reward:4 },
  screamer: { name:'呼号员', hp:3, speed:.94, reach:1, damage:12, windup:.88, cooldown:2, reward:5 },
  bellows: { name:'雾囊客', hp:4, speed:.87, reach:1.13, damage:15, windup:.98, cooldown:2, reward:5 },
  mimic: { name:'假寐者', hp:3, speed:1.61, reach:1.02, damage:15, windup:.7, cooldown:1.75, reward:4 },
  boss: { name:'闭店播报员', hp:38, speed:1.32, reach:1.52, damage:24, windup:1.07, cooldown:2, reward:20 },
  parasite: { name:'回响幼体', hp:1, speed:2.25, reach:.91, damage:9, windup:.58, cooldown:1.7, reward:2 }
});
for (const type of Object.values(ENEMY_TYPES)) Object.freeze(type);
