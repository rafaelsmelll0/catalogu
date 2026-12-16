import { create } from 'zustand'
import type { Media, MediaType, WatchedStatus } from '../types/index.ts'
import { showToast } from '../components/Toast.tsx'
import { normalize } from '../lib/normalize.ts'
import { budgetTier, studioKind, type BudgetTier, type StudioKind } from '../lib/production.ts'

export type SortBy =
  | 'title_asc'
  | 'title_desc'
  | 'rating_desc'
  | 'rating_asc'
  | 'year_desc'
  | 'year_asc'
  | 'created_desc'
  | 'watched_desc'
  | 'watched_asc'

export interface Filters {
  search:    string
  tipo:      MediaType | 'todos'
  status:    WatchedStatus | 'todos'
  genres:    string[]
  minRating: number
  sortBy:    SortBy
  /** Período em que assistiu (watched_date): ano ('todos' = qualquer) e meses 1–12. */
  year:      string
  months:    number[]
  /** Códigos ISO dos países de produção (basta um bater). */
  countries: string[]
  companies: string[]
  studio:    StudioKind | 'todos'
  budget:    BudgetTier | 'sem_dado' | 'todos'
  /** 0 = todos; N = só os N de maior nota (dentro dos outros filtros). */
  topN:      number
}

const DEFAULT_FILTERS: Filters = {
  search:    '',
  tipo:      'todos',
  status:    'todos',
  genres:    [],
  minRating: 0,
  sortBy:    'created_desc',
  year:      'todos',
  months:    [],
  countries: [],
  companies: [],
  studio:    'todos',
  budget:    'todos',
  topN:      0,
}

/** Quantos filtros do painel "Mais filtros" estão ativos. */
export function countAdvancedFilters(f: Filters): number {
  return (f.year !== 'todos' ? 1 : 0) + (f.months.length ? 1 : 0) + (f.countries.length ? 1 : 0)
    + (f.companies.length ? 1 : 0) + (f.studio !== 'todos' ? 1 : 0) + (f.budget !== 'todos' ? 1 : 0)
    + (f.topN > 0 ? 1 : 0)
}

/**
 * Aplica os filtros e a ordenação. Com topN, devolve os N de maior nota
 * (sem nota ficam de fora); `ignoreTop` devolve o recorte inteiro, para os
 * números do período.
 */
export function applyFilters(items: Media[], filters: Filters, ignoreTop = false): Media[] {
  const q = filters.search ? normalize(filters.search) : ''

  let result = items.filter(m => {
    if (filters.tipo   !== 'todos' && m.tipo           !== filters.tipo)   return false
    if (filters.status !== 'todos' && m.watched_status !== filters.status) return false

    if (filters.genres.length > 0) {
      const mediaGenres = (m.genres ?? []).map(g => g.toLowerCase())
      const allMatch = filters.genres.every(fg =>
        mediaGenres.some(mg => mg.includes(fg.toLowerCase()))
      )
      if (!allMatch) return false
    }

    if (filters.minRating > 0 && (m.rating ?? 0) < filters.minRating) return false
    if (q && !normalize(m.title).includes(q)) return false

    if (filters.year !== 'todos' || filters.months.length > 0) {
      const d = m.watched_date
      if (!d) return false
      if (filters.year !== 'todos' && d.slice(0, 4) !== filters.year) return false
      if (filters.months.length > 0 && !filters.months.includes(Number(d.slice(5, 7)))) return false
    }

    if (filters.countries.length > 0 && !(m.countries ?? []).some(c => filters.countries.includes(c))) return false
    if (filters.companies.length > 0 && !(m.companies ?? []).some(c => filters.companies.includes(c))) return false
    if (filters.studio !== 'todos' && studioKind(m.companies) !== filters.studio) return false
    if (filters.budget !== 'todos') {
      const tier = budgetTier(m.budget, m.release_year)
      if (filters.budget === 'sem_dado' ? tier !== null : tier !== filters.budget) return false
    }

    return true
  })

  if (filters.topN > 0 && !ignoreTop) {
    return result
      .filter(m => m.rating != null && m.rating > 0)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)
        || (b.watched_date ?? '').localeCompare(a.watched_date ?? '')
        || a.title.localeCompare(b.title, 'pt-BR'))
      .slice(0, filters.topN)
  }

  result = [...result].sort((a, b) => {
    switch (filters.sortBy) {
      case 'title_asc':    return a.title.localeCompare(b.title, 'pt-BR')
      case 'title_desc':   return b.title.localeCompare(a.title, 'pt-BR')
      case 'rating_desc':  return (b.rating ?? 0) - (a.rating ?? 0)
      case 'rating_asc':   return (a.rating ?? 0) - (b.rating ?? 0)
      case 'year_desc':    return (b.release_year ?? '').localeCompare(a.release_year ?? '')
      case 'year_asc':     return (a.release_year ?? '').localeCompare(b.release_year ?? '')
      case 'watched_desc': return (b.watched_date ?? '').localeCompare(a.watched_date ?? '')
      case 'watched_asc':  return (a.watched_date || '9999').localeCompare(b.watched_date || '9999')
      case 'created_desc':
      default:             return (b.created_at ?? '').localeCompare(a.created_at ?? '')
    }
  })

  return result
}

interface MediaStore {
  items:        Media[]
  loading:      boolean
  error:        string | null
  filters:      Filters
  fetchAll:     () => Promise<void>
  addMedia:     (input: Omit<Media, 'id' | 'created_at'>) => Promise<number>
  deleteMedia:  (id: number) => Promise<void>
  updateMedia:  (id: number, input: Partial<Media>) => Promise<void>
  setFilters:   (f: Partial<Filters>) => void
  resetFilters: () => void
  getFiltered:  () => Media[]
  getAllGenres:  () => string[]
}

export const useMediaStore = create<MediaStore>((set, get) => ({
  items: [], loading: false, error: null, filters: DEFAULT_FILTERS,

  fetchAll: async () => {
    set({ loading: true, error: null })
    try {
      const items = await window.electronAPI.invoke('media:getAll') as Media[]
      set({ items, loading: false })
    } catch (e) {
      set({ error: String(e), loading: false })
    }
  },

  addMedia: async (input) => {
    try {
      const id = await window.electronAPI.invoke('media:add', input) as number
      await get().fetchAll()
      showToast(`"${input.title}" adicionado com sucesso!`)
      return id
    } catch (err) {
      console.error('[mediaStore.addMedia]', err)
      showToast('Erro ao adicionar mídia.', 'error')
      throw new Error('Erro ao adicionar')
    }
  },

  deleteMedia: async (id) => {
    try {
      const item = get().items.find(m => m.id === id)
      await window.electronAPI.invoke('media:delete', id)
      await get().fetchAll()
      showToast(`"${item?.title ?? 'Item'}" removido.`, 'info')
    } catch (err) {
      console.error('[mediaStore.deleteMedia]', err)
      showToast('Erro ao remover.', 'error')
    }
  },

  updateMedia: async (id, input) => {
    try {
      await window.electronAPI.invoke('media:update', id, input)
      await get().fetchAll()
      showToast('Alterações salvas!')
    } catch (err) {
      console.error('[mediaStore.updateMedia]', err)
      showToast('Erro ao salvar alterações.', 'error')
      throw new Error('Erro ao atualizar')
    }
  },

  setFilters:   (f) => set(s => ({ filters: { ...s.filters, ...f } })),
  resetFilters: ()  => set({ filters: DEFAULT_FILTERS }),

  getAllGenres: () => {
    const { items } = get()
    const seen = new Set<string>()
    items.forEach(m => (m.genres ?? []).forEach(g => seen.add(g)))
    return Array.from(seen).sort()
  },

  getFiltered: () => {
    const { items, filters } = get()
    return applyFilters(items, filters)
  },
}))
