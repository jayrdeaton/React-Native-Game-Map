#!/usr/bin/env node
// Writes src/data/open-sea.json, the open sea drawn under the style's own water (src/openSea.ts): every half-degree cell
// with no land in it or within a quarter of a degree of it, run together into boxes that meet and never overlap (a map
// cuts out what two shapes in one feature share). Each box is [west, south, east, north] in half degrees.
//
//   node scripts/build-open-sea.mjs [countries.json]
//
// The land is How Big?'s src/data/countries-10m.json (Natural Earth's 10m countries with Antarctica, public domain), read
// in place. Run it again only if that land changes.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const LAND = process.argv[2] ?? path.join(os.homedir(), 'Developer/HowBig/src/data/countries-10m.json')
const OUT = new URL('../src/data/open-sea.json', import.meta.url)
const CELL = 0.5
const MARGIN = 0.25
// From just past the top of the map's tiles (85.05), so a globe fills its pole from them, to the Antarctic ice.
const TOP = 85.5
const BOTTOM = -78.5
const COLS = 360 / CELL
const ROWS = (TOP - BOTTOM) / CELL
// How closely an outline's long edges are walked, and the least the margin's width shrinks to toward the poles.
const STEP = 0.1
const NARROWEST = 0.08

const land = new Uint8Array(COLS * ROWS)
const colOf = (lon) => Math.floor(((((lon + 180) % 360) + 360) % 360) / CELL) % COLS
const rowOf = (lat) => Math.floor((TOP - lat) / CELL)
// Closes the cells from one longitude to another in a row.
const close = (row, from, to) => {
  for (let lon = from; ; lon = Math.min(lon + CELL, to)) {
    land[row * COLS + colOf(lon)] = 1
    if (lon >= to) return
  }
}
const closeRound = (lon, lat) => {
  const wide = MARGIN / Math.max(NARROWEST, Math.cos((lat * Math.PI) / 180))
  for (let row = Math.max(0, rowOf(lat + MARGIN)); row <= Math.min(ROWS - 1, rowOf(lat - MARGIN)); row++) close(row, lon - wide, lon + wide)
}

for (const { geometry } of JSON.parse(fs.readFileSync(LAND, 'utf8')).features) {
  for (const rings of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
    const edges = rings.flatMap((ring) => ring.slice(1).map((to, i) => [ring[i], to]))
    // Its coasts, with the margin round them.
    for (const [[ax, ay], [bx, by]] of edges) {
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / STEP))
      for (let i = 0; i <= steps; i++) closeRound(ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps)
    }
    // Its inside, a line through the middle of each row.
    for (let row = 0; row < ROWS; row++) {
      const lat = TOP - (row + 0.5) * CELL
      const cuts = edges.flatMap(([[ax, ay], [bx, by]]) => (ay > lat !== by > lat ? [ax + ((lat - ay) / (by - ay)) * (bx - ax)] : [])).sort((a, b) => a - b)
      for (let i = 0; i + 1 < cuts.length; i += 2) close(row, cuts[i], cuts[i + 1])
    }
  }
}

// Each row's runs of open cells, one that's the same as the row over it carrying that box on down.
const boxes = []
let open = new Map()
for (let row = 0; row <= ROWS; row++) {
  const now = new Map()
  for (let col = 0; row < ROWS && col < COLS; col++) {
    if (land[row * COLS + col]) continue
    const from = col
    while (col < COLS && !land[row * COLS + col]) col++
    now.set(`${from}:${col}`, open.get(`${from}:${col}`) ?? row)
  }
  for (const [run, top] of open) {
    if (now.get(run) === top) continue
    const [from, to] = run.split(':').map(Number)
    boxes.push([from - 180 / CELL, TOP / CELL - row, to - 180 / CELL, TOP / CELL - top])
  }
  open = now
}
fs.writeFileSync(OUT, `${JSON.stringify(boxes)}\n`)
console.log(`${boxes.length} boxes, ${fs.statSync(OUT).size} bytes`)
