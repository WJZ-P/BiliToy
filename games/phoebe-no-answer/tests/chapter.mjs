import assert from 'node:assert/strict'
import { districts, hub, broadcast, endings } from '../src/chapter.js'

// Geometry only: no renderer, enemies, frame loop, or simulated playthrough.
// A swept box is exact on cardinal moves. For a short diagonal (spawn link
// or interaction sightline) this deliberately accepts only unobscured boxes.
const step = 20, radius = 9, reach = 43
const ids = new Set()
assert.equal(districts.length, 3)
assert.ok(endings.normal !== endings.full && Object.values(endings).every(s => s.includes(broadcast)))

for (const m of [...districts, hub]) {
  const [W,H] = m.size
  const inside = (x,y,r=0) => x>=r && x<=W-r && y>=r && y<=H-r
  assert.equal(m.walls.length, m.visuals.length, m.id)
  for (const [l,t,w,h] of m.walls)
    assert.ok(w>0 && h>0 && inside(l,t) && inside(l+w,t+h), m.id+' wall out of bounds')
  function clear(x,y,u,v,r) {
    const left=Math.min(x,u)-r, right=Math.max(x,u)+r
    const top=Math.min(y,v)-r, bottom=Math.max(y,v)+r
    return !m.walls.some(([l,t,w,h])=>left<=l+w && right>=l && top<=t+h && bottom>=t)
  }
  for (const [x,y] of [m.spawn,...m.enemies])
    assert.ok(inside(x,y,radius) && clear(x,y,x,y,radius), m.id+' bad spawn '+[x,y])

  const width = Math.ceil(W/step)
  const seen = new Uint8Array(width*Math.ceil(H/step))
  const points = []
  function visit(x,y,u,v) {
    if (!inside(u,v,radius)) return
    const k = u/step + width*(v/step)
    if (seen[k] || !clear(x,y,u,v,radius)) return
    seen[k]=1
    points.push([u,v])
  }
  const [sx,sy]=m.spawn
  visit(sx,sy,Math.round(sx/step)*step,Math.round(sy/step)*step)
  for(let i=0;i<points.length;i++){
    const [x,y]=points[i]
    visit(x,y,x-step,y); visit(x,y,x+step,y)
    visit(x,y,x,y-step); visit(x,y,x,y+step)
  }
  function reachable(x,y,limit) {
    return points.some(([u,v])=>
      (x-u)**2+(y-v)**2<limit**2 && clear(x,y,u,v,0))
  }
  const byKind = key=>m.objects.filter(o=>o.kind===key)
  if (m===hub) assert.equal(byKind('relay').length,1)
  else {
    assert.equal(byKind('exit').length,1)
    assert.equal(byKind('clue').length,4)
    assert.equal(byKind('objective').length,9)
    assert.ok(byKind('objective').filter(o=>o.choices).length>=3)
  }
  for (const o of m.objects) {
    const {id,x,y}=o
    assert.ok(id && !ids.has(id) && o.label && o.text, 'missing or duplicate '+id)
    ids.add(id)
    assert.ok(inside(x,y) && reachable(x,y,reach), id+' unavailable from spawn')
    if (o.kind==='objective') assert.ok(o.hint, id)
    if (!o.choices) continue
    assert.ok(Number.isInteger(o.answer) && o.choices[o.answer] && o.result && o.wrong, id)
    assert.ok(o.choices.length>=2 && o.choices.every(Boolean), id)
    assert.equal(new Set(o.choices).size,o.choices.length,id)
  }
  console.log(m.name+'：'+m.objects.length+' 个交互可达，'+m.enemies.length+' 个敌人出生点无碰撞。')
}
