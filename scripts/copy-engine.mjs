// Copies the Stockfish "lite single-threaded" WASM build out of node_modules
// into public/engine/ so Vite serves it as a static file.
//
// Why not import it? The engine file is itself a complete Web Worker script
// that loads its .wasm sibling by relative URL. Serving both files untouched
// is the simplest setup that works, and the single-threaded build doesn't
// need the special cross-origin-isolation headers that threads require.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules/stockfish/bin')
const dest = join(root, 'public/engine')

mkdirSync(dest, { recursive: true })
// lite-single: default. lite: multi-threaded (used when the page is
// cross-origin isolated and Threads > 1). single: the full ~95 MB network,
// only downloaded if you pick it in Settings → Engine.
for (const file of [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
  'stockfish-19-lite.js',
  'stockfish-19-lite.wasm',
  'stockfish-19-single.js',
  'stockfish-19-single.wasm',
]) {
  copyFileSync(join(src, file), join(dest, file))
}
// Stockfish is GPL-3.0: when we serve the engine publicly we also serve its license.
copyFileSync(join(root, 'node_modules/stockfish/Copying.txt'), join(dest, 'COPYING.txt'))
console.log('Copied Stockfish engine to public/engine/')
