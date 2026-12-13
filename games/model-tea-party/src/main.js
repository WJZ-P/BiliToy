import './style.css'
import manifest from 'virtual:asset-manifest'
import { SOURCES } from './scripts.js'
import { REGISTRY, registerFiles } from './assets.js'
import { buildProject, reachableScenes } from './engine/project.js'
import { Game } from './ui/game.js'
import { h } from './ui/dom.js'
import { STAGE_WIDTH, STAGE_HEIGHT } from './config.js'

const stage = document.getElementById('stage')

// 16:9 design-resolution stage, letterboxed into the window.
function fit() {
  const s = Math.min(window.innerWidth / STAGE_WIDTH, window.innerHeight / STAGE_HEIGHT)
  stage.style.transform = `translate(-50%, -50%) scale(${s})`
}
window.addEventListener('resize', fit)
fit()

registerFiles(manifest)
const project = buildProject(SOURCES, REGISTRY)
for (const w of project.warnings) console.warn(w)

// Only errors in scenes the player can reach block the game; scene files still being
// written (not yet linked from START_SCENE) just log. npm run check reports everything.
const reachableFiles = new Set([...reachableScenes(project.scenes, REGISTRY.start)].map((id) => project.scenes[id]?.file))
const blocking = project.errors.filter((e) => reachableFiles.has(e.slice(0, e.indexOf(':'))) || !project.scenes[REGISTRY.start])
for (const e of project.errors) (blocking.includes(e) ? console.error : console.warn)(e)

if (blocking.length) {
  stage.append(
    h(
      'div',
      { class: 'fatal' },
      h('h2', { text: '剧本有错误，无法开始游戏' }),
      h('p', { text: '运行 npm run check 查看详情。' }),
      h(
        'ol',
        null,
        blocking.slice(0, 40).map((e) => h('li', { text: e }))
      )
    )
  )
} else {
  const game = new Game(stage, project)
  game.showTitle()
  if (import.meta.env.DEV) window.__game = game
}
