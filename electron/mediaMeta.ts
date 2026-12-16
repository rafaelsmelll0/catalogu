import { getDatabase } from './database.js'
import { getMovieDetails, getTvDetails, type TmdbDetails } from './tmdb.js'

/**
 * Dados de produção do TMDB (países, produtoras, orçamento, bilheteria) para os
 * filtros de Filmes/Séries. Os títulos antigos não tinham isso: a varredura roda
 * em segundo plano ao abrir o app e depois só para os títulos novos.
 */

export interface MediaMeta {
  countries:         string[]
  companies:         string[]
  budget:            number | null
  revenue:           number | null
  original_language: string | null
}

export function extractMeta(d: TmdbDetails, tipo: 'filme' | 'serie'): MediaMeta {
  const countries = (d.production_countries ?? []).map(c => c.iso_3166_1).filter(Boolean)
  // Séries às vezes vêm sem production_countries; origin_country cobre esses casos.
  if (tipo === 'serie' || countries.length === 0) {
    for (const c of d.origin_country ?? []) if (!countries.includes(c)) countries.push(c)
  }
  return {
    countries,
    companies:         [...new Set((d.production_companies ?? []).map(c => c.name.trim()).filter(Boolean))],
    budget:            d.budget && d.budget > 0 ? d.budget : null,
    revenue:           d.revenue && d.revenue > 0 ? d.revenue : null,
    original_language: d.original_language || null,
  }
}

export function saveMeta(mediaId: number, m: MediaMeta) {
  getDatabase().prepare(`
    UPDATE media SET countries = ?, companies = ?, budget = ?, revenue = ?,
      original_language = ?, meta_checked = 1
    WHERE id = ?
  `).run(JSON.stringify(m.countries), JSON.stringify(m.companies), m.budget, m.revenue, m.original_language, mediaId)
}

export function countPendingMeta(): number {
  return (getDatabase().prepare(
    'SELECT COUNT(*) AS n FROM media WHERE tmdb_id IS NOT NULL AND meta_checked = 0',
  ).get() as { n: number }).n
}

export interface MetaScanProgress { current: number; total: number }

export async function scanMediaMeta(onProgress?: (p: MetaScanProgress) => void): Promise<{ scanned: number; updated: number }> {
  const db = getDatabase()
  const pending = db.prepare(`
    SELECT id, tmdb_id, tipo FROM media WHERE tmdb_id IS NOT NULL AND meta_checked = 0
  `).all() as { id: number; tmdb_id: number; tipo: 'filme' | 'serie' }[]

  const total = pending.length
  let done = 0
  let updated = 0
  const worker = async () => {
    while (pending.length) {
      const item = pending.shift()!
      try {
        const d = item.tipo === 'filme' ? await getMovieDetails(item.tmdb_id) : await getTvDetails(item.tmdb_id)
        saveMeta(item.id, extractMeta(d, item.tipo))
        updated++
      } catch (err) {
        // 404: o id não existe mais no TMDB — marca como consultado para não insistir.
        // Falha de rede fica pendente para a próxima rodada.
        if (String(err).includes('404')) {
          db.prepare('UPDATE media SET meta_checked = 1 WHERE id = ?').run(item.id)
        }
      }
      done++
      onProgress?.({ current: done, total })
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, total) }, worker))
  return { scanned: total, updated }
}
