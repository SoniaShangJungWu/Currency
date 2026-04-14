export function calculateMA(rates: number[], window: number): Array<number | null> {
  if (window <= 0) {
    throw new Error('window must be greater than 0')
  }

  return rates.map((_, index) => {
    if (index < window - 1) {
      return null
    }

    const slice = rates.slice(index - window + 1, index + 1)
    const average = slice.reduce((sum, value) => sum + value, 0) / window
    return Number(average.toFixed(6))
  })
}
