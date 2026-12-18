import type { CSSProperties, ReactElement } from 'react'
import { createElement } from 'react'

/** Colors (and optionally pieces) for the review board. */
export interface BoardTheme {
  lightSquare: string
  darkSquare: string
  lastMove: string
  /** Custom piece images, or undefined for react-chessboard's built-in set. */
  pieces?: Record<string, (props?: { svgStyle?: CSSProperties }) => ReactElement>
}

/** The original green board. */
export const DEFAULT_THEME: BoardTheme = {
  lightSquare: '#ebecd0',
  darkSquare: '#739552',
  lastMove: 'rgba(255, 214, 79, 0.45)',
}

const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']

/** Image-based pieces from /public/piece/<set>/<code>.svg. */
function svgPieces(set: string): NonNullable<BoardTheme['pieces']> {
  return Object.fromEntries(
    PIECE_CODES.map((code) => [
      code,
      (props?: { svgStyle?: CSSProperties }) =>
        createElement('img', {
          src: `/piece/${set}/${code}.svg`,
          alt: '',
          draggable: false,
          style: { width: '100%', height: '100%', display: 'block', ...props?.svgStyle },
        }),
    ]),
  )
}

/**
 * Brown wooden board with a bright yellow last-move highlight and gray/white
 * pieces (cburnett, recolored with near-black black pieces; GPLv2+, see public/piece/cburnett-gray/CREDITS.md).
 */
export const BROWN_THEME: BoardTheme = {
  lightSquare: '#e9d7b4',
  darkSquare: '#b18967',
  lastMove: 'rgba(255, 255, 98, 0.5)',
  pieces: svgPieces('cburnett-gray'),
}

/** Accounts that get the brown board when their games are reviewed. */
const BROWN_THEME_USERS = new Set(['jimmy-426'])

/**
 * Pick the board theme: the Settings choice, or for "auto" the brown board
 * for the accounts listed above and the green one for everyone else.
 */
export function themeForUser(username: string, choice: 'auto' | 'green' | 'brown' = 'auto'): BoardTheme {
  if (choice === 'green') return DEFAULT_THEME
  if (choice === 'brown') return BROWN_THEME
  return BROWN_THEME_USERS.has(username.toLowerCase()) ? BROWN_THEME : DEFAULT_THEME
}
