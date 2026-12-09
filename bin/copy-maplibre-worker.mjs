#!/usr/bin/env node
// maplibre-gl draws the web map with help from a web worker, which it loads from a URL of its own
// (dist/maplibre-gl-worker.mjs). Metro doesn't bundle that file, so it's served from the app's public/ folder instead,
// and MapSurface's web map points maplibre-gl at it (setWorkerUrl). Run from the app's folder on every install (its
// postinstall script), so it always matches the installed maplibre-gl. public/maplibre-gl-worker.mjs belongs in the
// app's .gitignore.
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const root = process.cwd()
const require = createRequire(join(root, 'package.json'))
const source = join(dirname(require.resolve('maplibre-gl/package.json')), 'dist', 'maplibre-gl-worker.mjs')
mkdirSync(join(root, 'public'), { recursive: true })
copyFileSync(source, join(root, 'public', 'maplibre-gl-worker.mjs'))
