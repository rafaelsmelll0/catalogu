import { describe, it, expect } from 'vitest'
import { freshDb, sampleMovie } from './_setup'
import type { TmdbDetails } from '../tmdb'
import { budgetTier, studioKind, formatUSD } from '../../src/lib/production'

const details = (over: Partial<TmdbDetails>): TmdbDetails => ({
  id: 1, title: 'X', overview: '', release_date: '2020-01-01', runtime: 100, genres: [],
  poster_path: null, backdrop_path: null, credits: { cast: [], crew: [] }, ...over,
})

describe('dados de produção', () => {
  it('extrai países, produtoras e orçamento (0 vira null)', async () => {
    await freshDb()
    const { extractMeta } = await import('../mediaMeta')
    const m = extractMeta(details({
      production_countries: [{ iso_3166_1: 'US', name: 'United States' }, { iso_3166_1: 'GB', name: 'UK' }],
      production_companies: [{ id: 1, name: 'A24' }, { id: 2, name: ' A24 ' }],
      budget: 0, revenue: 5_000_000, original_language: 'en',
    }), 'filme')
    expect(m).toEqual({ countries: ['US', 'GB'], companies: ['A24'], budget: null, revenue: 5_000_000, original_language: 'en' })
  })

  it('séries usam origin_country', async () => {
    await freshDb()
    const { extractMeta } = await import('../mediaMeta')
    expect(extractMeta(details({ origin_country: ['KR'] }), 'serie').countries).toEqual(['KR'])
  })

  it('grava, devolve arrays no getAllMedia e marca como consultado', async () => {
    const { queries } = await freshDb()
    const { saveMeta, countPendingMeta } = await import('../mediaMeta')
    const id = queries.addMedia(sampleMovie)
    expect(countPendingMeta()).toBe(1)
    saveMeta(id, { countries: ['BR'], companies: ['O2 Filmes'], budget: 3_000_000, revenue: null, original_language: 'pt' })
    expect(countPendingMeta()).toBe(0)
    const m = queries.getAllMedia()[0]
    expect(m.countries).toEqual(['BR'])
    expect(m.companies).toEqual(['O2 Filmes'])
    expect(m.budget).toBe(3_000_000)
  })

  it('trocar o tmdb_id faz buscar os dados de novo; editar outra coisa não', async () => {
    const { queries } = await freshDb()
    const { saveMeta, countPendingMeta } = await import('../mediaMeta')
    const id = queries.addMedia(sampleMovie)
    saveMeta(id, { countries: [], companies: [], budget: null, revenue: null, original_language: null })
    queries.updateMedia(id, { rating: 4, tmdb_id: sampleMovie.tmdb_id })
    expect(countPendingMeta()).toBe(0)
    queries.updateMedia(id, { tmdb_id: 999 })
    expect(countPendingMeta()).toBe(1)
  })
})

describe('faixas de produção', () => {
  it('orçamento', () => {
    expect(budgetTier(null)).toBeNull()
    expect(budgetTier(2_000_000)).toBe('baixo')
    expect(budgetTier(30_000_000)).toBe('medio')
    expect(budgetTier(80_000_000)).toBe('alto')
    expect(budgetTier(200_000_000)).toBe('blockbuster')
    // corrigido pela inflação: Tubarão (US$ 9 mi em 1975) não é baixo orçamento
    expect(budgetTier(9_000_000, '1975')).toBe('alto')
    expect(budgetTier(9_000_000, '2024')).toBe('baixo')
    expect(formatUSD(1_200_000_000)).toBe('US$ 1,2 bi')
    expect(formatUSD(15_000_000)).toBe('US$ 15 mi')
  })

  it('grande estúdio x independente', () => {
    expect(studioKind([])).toBeNull()
    expect(studioKind(['A24', 'Plan B Entertainment'])).toBe('independente')
    expect(studioKind(['Warner Bros. Pictures', 'Legendary Pictures'])).toBe('grande')
  })
})
