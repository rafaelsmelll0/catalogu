/** Helpers dos dados de produção (país, produtora, orçamento) usados nos filtros. */

const regionNames = (() => {
  try { return new Intl.DisplayNames(['pt-BR'], { type: 'region' }) } catch { return null }
})()

/** "US" → "Estados Unidos". Códigos desconhecidos voltam como vieram. */
export function countryName(code: string): string {
  try { return regionNames?.of(code) ?? code } catch { return code }
}

/**
 * Grandes estúdios (as majors de Hollywood, seus selos principais e as
 * "mini-majors"/streamings com orçamento de estúdio). Quem não tem nenhuma
 * dessas entre as produtoras conta como independente / pequena produtora.
 */
const MAJOR_PATTERNS = [
  'warner bros', 'new line cinema', 'dc films', 'dc studios', 'dc entertainment', 'hbo films',
  'universal pictures', 'illumination', 'dreamworks',
  'paramount', 'nickelodeon movies', 'skydance',
  'columbia pictures', 'sony pictures', 'tristar', 'screen gems',
  'walt disney', 'disney', 'pixar', 'marvel studios', 'marvel entertainment', 'lucasfilm',
  '20th century', 'twentieth century',
  'metro-goldwyn-mayer', 'mgm', 'amazon mgm', 'legendary pictures', 'legendary entertainment',
  'lionsgate', 'lions gate', 'netflix', 'apple studios', 'amblin entertainment',
]

export function isMajorCompany(name: string): boolean {
  const n = name.toLowerCase()
  return MAJOR_PATTERNS.some(p => n.includes(p))
}

export type StudioKind = 'grande' | 'independente'

/** null = sem produtoras cadastradas no TMDB (não entra em nenhum dos dois filtros). */
export function studioKind(companies: string[] | undefined): StudioKind | null {
  if (!companies || companies.length === 0) return null
  return companies.some(isMajorCompany) ? 'grande' : 'independente'
}

export type BudgetTier = 'baixo' | 'medio' | 'alto' | 'blockbuster'

export const BUDGET_TIERS: { value: BudgetTier; label: string; hint: string }[] = [
  // Valores de hoje: orçamentos antigos são corrigidos pela inflação.
  { value: 'baixo',       label: 'Baixo orçamento', hint: 'até US$ 10 mi' },
  { value: 'medio',       label: 'Médio orçamento', hint: 'US$ 10–50 mi' },
  { value: 'alto',        label: 'Alto orçamento',  hint: 'US$ 50–100 mi' },
  { value: 'blockbuster', label: 'Blockbuster',     hint: 'US$ 100 mi ou mais' },
]

/** CPI-U médio anual dos EUA (pontos de referência; entre eles, interpola). */
const CPI: [number, number][] = [
  [1920, 20.0], [1930, 16.7], [1940, 14.0], [1950, 24.1], [1960, 29.6], [1970, 38.8],
  [1975, 53.8], [1980, 82.4], [1985, 107.6], [1990, 130.7], [1995, 152.4], [2000, 172.2],
  [2005, 195.3], [2010, 218.1], [2015, 237.0], [2020, 258.8], [2022, 292.7], [2024, 313.7],
]

function cpiAt(year: number): number {
  if (year <= CPI[0][0]) return CPI[0][1]
  const last = CPI[CPI.length - 1]
  if (year >= last[0]) return last[1]
  for (let i = 1; i < CPI.length; i++) {
    const [y1, v1] = CPI[i]
    if (year <= y1) {
      const [y0, v0] = CPI[i - 1]
      return v0 + (v1 - v0) * (year - y0) / (y1 - y0)
    }
  }
  return last[1]
}

/** Valor em dólares de hoje (aprox.), para comparar orçamentos de épocas diferentes. */
export function adjustForInflation(value: number, year?: string | number | null): number {
  const y = Number(year)
  if (!y || !Number.isFinite(y)) return value
  return value * cpiAt(CPI[CPI.length - 1][0]) / cpiAt(y)
}

/** Faixa do orçamento corrigido pela inflação (Tubarão, US$ 9 mi em 1975, não é "baixo"). */
export function budgetTier(budget: number | null | undefined, releaseYear?: string | number | null): BudgetTier | null {
  if (!budget || budget <= 0) return null
  const v = adjustForInflation(budget, releaseYear)
  if (v < 10_000_000)  return 'baixo'
  if (v < 50_000_000)  return 'medio'
  if (v < 100_000_000) return 'alto'
  return 'blockbuster'
}

/** 15000000 → "US$ 15 mi"; 1200000000 → "US$ 1,2 bi". */
export function formatUSD(v: number | null | undefined): string {
  if (!v || v <= 0) return ''
  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 })
  if (v >= 1e9) return `US$ ${fmt(v / 1e9)} bi`
  if (v >= 1e6) return `US$ ${fmt(v / 1e6)} mi`
  return `US$ ${fmt(v / 1e3)} mil`
}

export const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
