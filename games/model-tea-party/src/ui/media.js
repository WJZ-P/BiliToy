// Resolves registry ids to DOM nodes: the real image when the file exists under
// public/ (per the build-time manifest), otherwise a tidy placeholder.

import manifest from 'virtual:asset-manifest'
import { h } from './dom.js'
import { BACKGROUNDS, CGS, CHARACTERS, STICKERS, bgPath, cgPath, spritePath, stickerPath } from '../assets.js'

const files = new Set(manifest)
export const hasFile = (path) => !!path && files.has(path)

const PALETTES = [
  ['#fde4ec', '#f6d6f0'],
  ['#e3f1ee', '#cfe6f2'],
  ['#fff1e4', '#fbdcc8'],
  ['#e4ebfd', '#d9d3f6'],
  ['#f3efe6', '#e9e0f2'],
  ['#e9f5df', '#d3ebdc'],
  ['#fcebf3', '#e4dcf8'],
  ['#fdf4d6', '#f8dfcd']
]

function hash(s) {
  let x = 2166136261
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619)
  return x >>> 0
}

export function paletteFor(id) {
  return PALETTES[hash(id) % PALETTES.length]
}

function image(path, alt, fallback) {
  const img = h('img', { src: path, alt, draggable: 'false', decoding: 'async' })
  img.addEventListener('error', () => img.replaceWith(fallback()), { once: true })
  return img
}

function placeholderScene(kind, id, name) {
  const [a, b] = paletteFor(kind + id)
  return h(
    'div',
    { class: `ph ph-scene ph-${kind.toLowerCase()}`, style: { '--a': a, '--b': b } },
    h('div', { class: 'ph-card' }, h('span', { class: 'ph-kind', text: kind }), h('span', { class: 'ph-id', text: id }), name && h('span', { class: 'ph-name', text: name }))
  )
}

export function bgNode(id) {
  const def = BACKGROUNDS[id] ?? {}
  if (def.color) return h('div', { class: 'fill', style: { background: def.color } })
  if (def.draw === 'error') return h('div', { class: 'fill error-page' }, h('p', { text: def.text ?? '' }))
  const path = bgPath(id)
  const fallback = () => placeholderScene('BACKGROUND', id, def.name)
  return hasFile(path) ? image(path, def.name ?? id, fallback) : fallback()
}

export function cgNode(id) {
  const def = CGS[id] ?? {}
  const path = cgPath(id)
  const fallback = () => placeholderScene('CG', id, def.name)
  return hasFile(path) ? image(path, def.name ?? id, fallback) : fallback()
}

export function displayName(who, player) {
  if (!who) return ''
  if (who === 'me') return player || '我'
  return CHARACTERS[who]?.name ?? who
}

function placeholderSprite(who, expr) {
  const c = CHARACTERS[who] ?? {}
  return h(
    'div',
    { class: 'ph-sprite', style: { '--accent': c.accent ?? '#e6dce8', '--color': c.color ?? '#7d6b80' } },
    h('div', { class: 'ph-head' }),
    h('div', { class: 'ph-body' }),
    h('div', { class: 'ph-label' }, h('b', { text: who === 'me' ? '主角' : c.name ?? who }), h('span', { text: expr }))
  )
}

export function spriteNode(who, expr) {
  const path = spritePath(who, expr)
  const fallback = () => placeholderSprite(who, expr)
  return hasFile(path) ? image(path, `${who} ${expr}`, fallback) : fallback()
}

const preloaded = new Set()
export function preloadCharacter(who) {
  if (preloaded.has(who)) return
  preloaded.add(who)
  for (const e of CHARACTERS[who]?.expressions ?? []) {
    const p = spritePath(who, e)
    if (hasFile(p)) new Image().src = p
  }
}

export function stickerInfo(who, expr) {
  return STICKERS[who]?.[expr] ?? { name: expr, face: '(・ω・)' }
}

export function stickerNode(who, expr) {
  const info = stickerInfo(who, expr)
  const c = CHARACTERS[who] ?? {}
  const fallback = () =>
    h('div', { class: 'ph-sticker', style: { '--accent': c.accent, '--color': c.color } }, h('span', { class: 'ph-face', text: info.face }), h('span', { class: 'ph-sname', text: info.name }))
  const own = stickerPath(who, expr)
  if (hasFile(own)) return image(own, info.name, fallback)
  const sprite = spritePath(who, expr)
  if (hasFile(sprite)) return h('div', { class: 'sticker-sprite' }, image(sprite, info.name, fallback))
  return fallback()
}

export const imagePath = { bg: bgPath, cg: cgPath }
