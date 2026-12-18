import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchRecentGames, formatTimeControl, parseOpening, PlayerNotFoundError, RateLimitError } from './chesscom'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })

const rawGame = (overrides: Record<string, unknown> = {}) => ({
  url: `https://www.chess.com/game/live/${Math.random()}`,
  pgn: '[Event "Live Chess"]\n\n1. e4 e5 *',
  time_control: '180+2',
  time_class: 'blitz',
  end_time: 1_700_000_000,
  rated: true,
  rules: 'chess',
  white: { username: 'Me_User', rating: 800, result: 'win' },
  black: { username: 'Them', rating: 750, result: 'resigned' },
  ...overrides,
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('fetchRecentGames', () => {
  it('retries 429s with backoff, then succeeds', async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json({ archives: ['https://api.chess.com/a/2026/11'] }))
      .mockResolvedValueOnce(json({ games: [rawGame()] }))
    vi.stubGlobal('fetch', fetchMock)

    const promise = fetchRecentGames('me_user')
    await vi.runAllTimersAsync() // skip the 1s + 2s backoff waits
    const { games } = await promise

    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(games).toHaveLength(1)
    expect(games[0].userColor).toBe('white')
    expect(games[0].userOutcome).toBe('win')
  })

  it('gives up with a RateLimitError after repeated 429s', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => json({}, 429)))
    const promise = fetchRecentGames('me_user')
    const assertion = expect(promise).rejects.toBeInstanceOf(RateLimitError)
    await vi.runAllTimersAsync()
    await assertion
  })

  it('turns a 404 into PlayerNotFoundError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'not found' }, 404)))
    await expect(fetchRecentGames('nobody_here')).rejects.toBeInstanceOf(PlayerNotFoundError)
  })

  it('lowercases the username and skips variants', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ archives: ['https://api.chess.com/a/2026/11'] }))
      .mockResolvedValueOnce(
        json({ games: [rawGame(), rawGame({ rules: 'chess960' }), rawGame({ rules: 'oddschess' })] }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const { games, skippedVariants } = await fetchRecentGames('MixedCase')
    expect(fetchMock.mock.calls[0][0]).toContain('/player/mixedcase/')
    expect(games).toHaveLength(1)
    expect(skippedVariants).toBe(2)
  })
})

describe('fetchRecentGames archive errors', () => {
  it('skips a listed month that 404s instead of failing the search', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({ archives: ['https://api.chess.com/a/2026/11', 'https://api.chess.com/a/2026/12'] }),
      )
      .mockResolvedValueOnce(json({ message: 'not found' }, 404)) // 2026/12
      .mockResolvedValueOnce(json({ games: [rawGame(), rawGame()] })) // 2026/11
    vi.stubGlobal('fetch', fetchMock)
    const { games } = await fetchRecentGames('me_user')
    expect(games).toHaveLength(2)
  })
})

describe('formatting helpers', () => {
  it('formats time controls', () => {
    expect(formatTimeControl('180+2')).toBe('3|2')
    expect(formatTimeControl('600')).toBe('10 min')
    expect(formatTimeControl('30')).toBe('30 sec')
    expect(formatTimeControl('1/259200')).toBe('3 days')
  })

  it('strips move sequences from opening names', () => {
    const pgn = '[ECOUrl "https://www.chess.com/openings/Kings-Pawn-Opening-Kings-Knight-Variation-2...Nc6-3.d3"]'
    expect(parseOpening(pgn)).toBe('Kings Pawn Opening Kings Knight Variation')
  })
})
