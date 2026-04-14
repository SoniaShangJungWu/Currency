import { describe, expect, it } from 'vitest'
import { calculateMA } from '../src/services/ma.js'

describe('calculateMA', () => {
  it('returns null prefix until enough records exist', () => {
    expect(calculateMA([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4])
  })

  it('supports larger windows', () => {
    const values = Array.from({ length: 20 }, (_, index) => index + 1)
    const result = calculateMA(values, 20)
    expect(result.slice(0, 19).every((value) => value === null)).toBe(true)
    expect(result[19]).toBe(10.5)
  })
})
