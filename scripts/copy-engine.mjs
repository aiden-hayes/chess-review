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
for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  copyFileSync(join(src, file), join(dest, file))
}
console.log('Copied Stockfish engine to public/engine/')
