import { defaultPieces } from 'react-chessboard'
import type { MaterialSide } from '../chess/material'
import type { Color } from '../types'

/**
 * The little row of captured pieces next to a player's name, with "+N" when they're ahead.
 * Pieces of the same type overlap slightly, the way chess.com groups them.
 */
export function CapturedPieces({ side, capturedColor }: { side: MaterialSide; capturedColor: Color }) {
  if (side.captured.length === 0 && side.advantage === 0) return null
  const prefix = capturedColor === 'white' ? 'w' : 'b'
  // Black pieces vanish on the dark theme, so give them a thin light halo.
  const style = capturedColor === 'black' ? { filter: 'drop-shadow(0 0 0.6px #d4d4d8) drop-shadow(0 0 0.6px #d4d4d8)' } : undefined

  return (
    <span className="flex min-w-0 items-center" aria-label={`Captured: ${side.captured.join(' ') || 'none'}`}>
      {side.captured.map((p, i) => {
        const Piece = defaultPieces[prefix + p.toUpperCase()]
        // Same piece type as the previous one: tuck it in; new type: leave a small gap.
        const sameAsPrev = i > 0 && side.captured[i - 1] === p
        return (
          <span key={i} style={style} className={`size-[18px] shrink-0 ${i === 0 ? '' : sameAsPrev ? '-ml-2' : 'ml-0.5'}`}>
            <Piece svgStyle={{ width: '100%', height: '100%' }} />
          </span>
        )
      })}
      {side.advantage > 0 && <span className="ml-1 text-xs font-medium text-zinc-400">+{side.advantage}</span>}
    </span>
  )
}
