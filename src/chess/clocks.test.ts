import { describe, expect, it } from 'vitest'
import { formatSpent, moveTimes } from './clocks'

describe('moveTimes', () => {
  it('computes time spent per move with increment', () => {
    const pgn = '[TimeControl "180+2"]\n\n1. e4 {[%clk 0:02:59]} 1... e5 {[%clk 0:03:01.5]} 2. Nf3 {[%clk 0:02:50]} *'
    expect(moveTimes(pgn, 3)).toEqual([3, 0.5, 11])
  })
  it('returns null without clocks or on a count mismatch', () => {
    expect(moveTimes('[TimeControl "600"]\n\n1. e4 e5 *', 2)).toBeNull()
    expect(moveTimes('[TimeControl "600"]\n\n1. e4 {[%clk 0:09:59]} *', 2)).toBeNull()
  })
  it('formats', () => {
    expect(formatSpent(0.4)).toBe('0.4s')
    expect(formatSpent(12.2)).toBe('12s')
    expect(formatSpent(65)).toBe('1:05')
  })
})
