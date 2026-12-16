import { useEffect, useMemo, useState } from 'react'
import { theme } from '../styles/theme.ts'
import { useMediaStore, applyFilters, countAdvancedFilters, type Filters, type SortBy } from '../store/mediaStore.ts'
import { Input, Select, Button, GenreMultiSelect, type SelectOption } from './ui/index.ts'
import { ipc } from '../lib/ipc.ts'
import { BUDGET_TIERS, MONTHS_SHORT, countryName } from '../lib/production.ts'

interface Props {
  showTipoFilter?: boolean
  lockedFilters?:  Partial<Filters>
}

const STATUS_OPTIONS: SelectOption<Filters['status']>[] = [
  { value: 'todos',         label: 'Todos os status' },
  { value: 'assistido',     label: 'Assistido',     color: '#46D369' },
  { value: 'assistindo',    label: 'Assistindo',    color: '#8055d0' },
  { value: 'nao_assistido', label: 'Não assistido', color: '#808080' },
  { value: 'nao_lembro',    label: 'Não lembro',    color: '#F5A623' },
]

const TIPO_OPTIONS: SelectOption<Filters['tipo']>[] = [
  { value: 'todos', label: 'Todos os tipos' },
  { value: 'filme', label: 'Filmes', color: '#8055d0' },
  { value: 'serie', label: 'Séries', color: '#54B9C5' },
]

const RATING_OPTIONS: SelectOption<number>[] = [
  { value: 0, label: 'Qualquer nota' },
  { value: 5, label: '★ 5+' },
  { value: 6, label: '★ 6+' },
  { value: 7, label: '★ 7+' },
  { value: 8, label: '★ 8+' },
  { value: 9, label: '★ 9+' },
]

const SORT_OPTIONS: SelectOption<SortBy>[] = [
  { value: 'created_desc', label: 'Últimos adicionados' },
  { value: 'watched_desc', label: 'Assistidos por último' },
  { value: 'watched_asc',  label: 'Assistidos primeiro' },
  { value: 'title_asc',    label: 'Título (A → Z)' },
  { value: 'title_desc',   label: 'Título (Z → A)' },
  { value: 'rating_desc',  label: 'Maior nota' },
  { value: 'rating_asc',   label: 'Menor nota' },
  { value: 'year_desc',    label: 'Mais novos' },
  { value: 'year_asc',     label: 'Mais antigos' },
]

const STUDIO_OPTIONS: SelectOption<Filters['studio']>[] = [
  { value: 'todos',        label: 'Qualquer estúdio' },
  { value: 'grande',       label: 'Grandes estúdios' },
  { value: 'independente', label: 'Independentes / pequenas' },
]

const BUDGET_OPTIONS: SelectOption<Filters['budget']>[] = [
  { value: 'todos', label: 'Qualquer orçamento' },
  ...BUDGET_TIERS.map(t => ({ value: t.value, label: `${t.label} (${t.hint})` })),
  { value: 'sem_dado', label: 'Sem informação' },
]

const TOP_OPTIONS: SelectOption<number>[] = [
  { value: 0,  label: 'Todos' },
  { value: 5,  label: 'Top 5 por nota' },
  { value: 10, label: 'Top 10 por nota' },
  { value: 20, label: 'Top 20 por nota' },
  { value: 50, label: 'Top 50 por nota' },
]

/** Conta quantos títulos têm cada valor, do mais comum para o menos comum. */
function countValues(lists: (string[] | undefined)[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const l of lists) for (const v of l ?? []) map.set(v, (map.get(v) ?? 0) + 1)
  return new Map([...map].sort((a, b) => b[1] - a[1]))
}

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h > 0 ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m}min`
}

/** "Jan, Fev de 2026", "2026", "Dez (qualquer ano)". */
function periodLabel(year: string, months: number[]): string {
  const ms = [...months].sort((a, b) => a - b).map(m => MONTHS_SHORT[m - 1]).join(', ')
  if (year !== 'todos' && ms) return `${ms} de ${year}`
  if (year !== 'todos') return year
  if (ms) return `${ms} (qualquer ano)`
  return ''
}

export function FilterBar({ showTipoFilter = false, lockedFilters }: Props) {
  const { filters, setFilters, resetFilters, getFiltered, items, getAllGenres, fetchAll } = useMediaStore()
  const filtered  = getFiltered()
  const allGenres = getAllGenres()
  const advancedCount = countAdvancedFilters(filters)
  const [showMore, setShowMore] = useState(advancedCount > 0)
  const [metaPending, setMetaPending] = useState(0)

  // Dados de produção chegam em segundo plano: mostra o andamento e recarrega no fim.
  useEffect(() => {
    ipc<number>('meta:pending').then(setMetaPending).catch(() => {})
    const offProgress = window.electronAPI.on('meta:progress', (p) => {
      const { current, total } = p as { current: number; total: number }
      setMetaPending(Math.max(0, total - current))
    })
    const offDone = window.electronAPI.on('media:metaUpdated', () => {
      setMetaPending(0)
      fetchAll()
    })
    return () => { offProgress(); offDone() }
  }, [fetchAll])

  // Opções dos filtros a partir do que existe no catálogo (do tipo da página).
  const tipo = lockedFilters?.tipo ?? filters.tipo
  const base = useMemo(
    () => tipo === 'todos' ? items : items.filter(m => m.tipo === tipo),
    [items, tipo],
  )
  const yearOptions = useMemo<SelectOption<string>[]>(() => {
    const counts = countValues(base.map(m => m.watched_date ? [m.watched_date.slice(0, 4)] : []))
    const years = [...counts.keys()].sort((a, b) => b.localeCompare(a))
    return [
      { value: 'todos', label: 'Qualquer ano' },
      ...years.map(y => ({ value: y, label: `${y} (${counts.get(y)})` })),
    ]
  }, [base])
  const countryCounts = useMemo(() => countValues(base.map(m => m.countries)), [base])
  const companyCounts = useMemo(() => countValues(base.map(m => m.companies)), [base])
  const countryKeys = useMemo(() => [...countryCounts.keys()], [countryCounts])
  const companyKeys = useMemo(() => [...companyCounts.keys()], [companyCounts])

  // Números do recorte (sem o corte do Top N).
  const summary = useMemo(() => {
    if (advancedCount === 0) return null
    const all = applyFilters(items, filters, true)
    const rated = all.filter(m => m.rating != null && m.rating > 0)
    const minutes = all.filter(m => m.tipo === 'filme').reduce((s, m) => s + (m.duration ?? 0), 0)
    return {
      count:   all.length,
      minutes,
      avg:     rated.length ? rated.reduce((s, m) => s + (m.rating ?? 0), 0) / rated.length : null,
      period:  periodLabel(filters.year, filters.months),
    }
  }, [items, filters, advancedCount])

  const hasActiveFilters =
    !!filters.search ||
    filters.status !== 'todos' ||
    filters.genres.length > 0 ||
    filters.minRating > 0 ||
    filters.sortBy !== 'created_desc' ||
    advancedCount > 0 ||
    (showTipoFilter && filters.tipo !== 'todos')

  function toggleMonth(m: number) {
    setFilters({ months: filters.months.includes(m) ? filters.months.filter(x => x !== m) : [...filters.months, m] })
  }

  const [one, many] = tipo === 'serie' ? ['série', 'séries'] : tipo === 'filme' ? ['filme', 'filmes'] : ['título', 'títulos']

  return (
    <div style={{ marginBottom: theme.spacing.md }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: theme.spacing.sm,
        flexWrap: 'wrap',
        padding: `${theme.spacing.sm} ${theme.layout.pagePadding}`,
      }}>
        <Input
          icon="⌕"
          placeholder="Buscar..."
          value={filters.search}
          onChange={e => setFilters({ search: e.target.value })}
          style={{ width: '220px' }}
        />

        {showTipoFilter && (
          <div style={{ minWidth: '150px' }}>
            <Select options={TIPO_OPTIONS} value={filters.tipo}
              onChange={v => setFilters({ tipo: v })} fullWidth />
          </div>
        )}

        <div style={{ minWidth: '170px' }}>
          <Select options={STATUS_OPTIONS} value={filters.status}
            onChange={v => setFilters({ status: v })} fullWidth />
        </div>

        <div style={{ minWidth: '130px' }}>
          <Select options={RATING_OPTIONS} value={filters.minRating}
            onChange={v => setFilters({ minRating: v })} fullWidth />
        </div>

        {/* Gêneros — multi-select */}
        <div style={{ minWidth: '200px' }}>
          <GenreMultiSelect
            allGenres={allGenres}
            selected={filters.genres}
            onChange={genres => setFilters({ genres })}
            fullWidth
          />
        </div>

        <div style={{ minWidth: '190px', opacity: filters.topN > 0 ? 0.5 : 1 }}
          title={filters.topN > 0 ? 'Com o Top ativo, a ordem é pela nota' : undefined}>
          <Select options={SORT_OPTIONS} value={filters.sortBy}
            onChange={v => setFilters({ sortBy: v })} fullWidth />
        </div>

        <button
          type="button"
          onClick={() => setShowMore(o => !o)}
          className="focus-ring"
          style={{
            height: '52px', padding: `0 ${theme.spacing.md}`,
            display: 'flex', alignItems: 'center', gap: theme.spacing.sm,
            background: showMore || advancedCount > 0 ? theme.colors.primaryGlow : theme.colors.surface,
            border: `1px solid ${showMore || advancedCount > 0 ? theme.colors.primary : theme.colors.surfaceElevated}`,
            borderRadius: theme.radius.md,
            color: theme.colors.textPrimary, cursor: 'pointer',
            fontSize: theme.fontSizes.body, fontWeight: theme.fontWeights.medium, fontFamily: theme.fonts.sans,
          }}
        >
          Mais filtros
          {advancedCount > 0 && (
            <span style={{
              background: theme.colors.primary, color: '#fff', borderRadius: theme.radius.full,
              fontSize: '10px', fontWeight: theme.fontWeights.bold,
              minWidth: '20px', height: '20px', padding: '0 6px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>{advancedCount}</span>
          )}
          <span style={{
            color: theme.colors.textMuted, fontSize: '10px',
            transform: showMore ? 'rotate(180deg)' : 'none', transition: `transform ${theme.transitions.fast}`,
          }}>▼</span>
        </button>

        <span style={{
          fontSize: theme.fontSizes.small,
          color: theme.colors.textMuted,
          marginLeft: 'auto',
          fontWeight: theme.fontWeights.medium,
          whiteSpace: 'nowrap',
        }}>
          {filtered.length} de {items.length}
        </span>

        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={() => {
            resetFilters()
            if (lockedFilters) setFilters(lockedFilters)
          }}>× Limpar</Button>
        )}
      </div>

      {showMore && (
        <div style={{
          margin: `${theme.spacing.xs} ${theme.layout.pagePadding} 0`,
          padding: theme.spacing.md,
          background: theme.colors.surface,
          border: `1px solid ${theme.colors.surfaceElevated}`,
          borderRadius: theme.radius.lg,
          display: 'flex', flexDirection: 'column', gap: theme.spacing.md,
          animation: 'dropdownIn 0.15s ease-out',
        }}>
          {/* Período em que assistiu */}
          <div style={{ display: 'flex', gap: theme.spacing.md, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ minWidth: '170px' }}>
              <Select label="Ano em que assistiu" options={yearOptions} value={filters.year}
                onChange={v => setFilters({ year: v })} fullWidth />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={labelStyle}>Meses</span>
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', minHeight: '52px', alignItems: 'center' }}>
                {MONTHS_SHORT.map((name, i) => {
                  const on = filters.months.includes(i + 1)
                  return (
                    <button key={name} type="button" onClick={() => toggleMonth(i + 1)} className="focus-ring"
                      style={{
                        height: '40px', minWidth: '46px', padding: '0 8px',
                        borderRadius: theme.radius.md, cursor: 'pointer',
                        background: on ? theme.colors.primary : theme.colors.surfaceElevated,
                        border: `1px solid ${on ? theme.colors.primary : theme.colors.surfaceHover}`,
                        color: on ? '#fff' : theme.colors.textSecondary,
                        fontSize: theme.fontSizes.ui, fontWeight: on ? theme.fontWeights.bold : theme.fontWeights.medium,
                        fontFamily: theme.fonts.sans,
                        transition: `background ${theme.transitions.fast}`,
                      }}>
                      {name}
                    </button>
                  )
                })}
                {filters.months.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setFilters({ months: [] })}>Todos</Button>
                )}
              </div>
            </div>
            <div style={{ minWidth: '190px' }}>
              <Select label="Mostrar" options={TOP_OPTIONS} value={filters.topN}
                onChange={v => setFilters({ topN: v })} fullWidth />
            </div>
          </div>

          {/* Produção */}
          <div style={{ display: 'flex', gap: theme.spacing.md, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ minWidth: '220px' }}>
              <GenreMultiSelect
                label="País de produção"
                allGenres={countryKeys}
                selected={filters.countries}
                onChange={countries => setFilters({ countries })}
                placeholder="Qualquer país" pluralNoun="países"
                searchPlaceholder="Buscar país..." emptyText="Nenhum país encontrado"
                getLabel={countryName}
                getHint={c => String(countryCounts.get(c) ?? '')}
                fullWidth
              />
            </div>
            <div style={{ minWidth: '240px' }}>
              <GenreMultiSelect
                label="Produtora"
                allGenres={companyKeys}
                selected={filters.companies}
                onChange={companies => setFilters({ companies })}
                placeholder="Qualquer produtora" pluralNoun="produtoras"
                searchPlaceholder="Buscar produtora (A24, Blumhouse...)" emptyText="Nenhuma produtora encontrada"
                getHint={c => String(companyCounts.get(c) ?? '')}
                fullWidth
              />
            </div>
            <div style={{ minWidth: '220px' }}>
              <Select label="Estúdio" options={STUDIO_OPTIONS} value={filters.studio}
                onChange={v => setFilters({ studio: v })} fullWidth />
            </div>
            {tipo !== 'serie' && (
              <div style={{ minWidth: '260px' }} title="Em valores de hoje: orçamentos de filmes antigos são corrigidos pela inflação">
                <Select label="Orçamento" options={BUDGET_OPTIONS} value={filters.budget}
                  onChange={v => setFilters({ budget: v })} fullWidth />
              </div>
            )}
          </div>

          {metaPending > 0 && (
            <div style={{ fontSize: theme.fontSizes.small, color: theme.colors.textMuted }}>
              Buscando país, produtora e orçamento de {metaPending} {metaPending === 1 ? 'título' : 'títulos'} no TMDB… os filtros de produção ficam completos em instantes.
            </div>
          )}
        </div>
      )}

      {summary && (
        <div style={{
          margin: `${theme.spacing.sm} ${theme.layout.pagePadding} 0`,
          display: 'flex', gap: theme.spacing.md, flexWrap: 'wrap', alignItems: 'baseline',
          fontSize: theme.fontSizes.ui, color: theme.colors.textSecondary,
        }}>
          {summary.period && (
            <span style={{ color: theme.colors.textPrimary, fontWeight: theme.fontWeights.bold }}>
              {summary.period}
            </span>
          )}
          <span>{summary.count} {summary.count === 1 ? one : many}</span>
          {summary.minutes > 0 && <span>· {formatMinutes(summary.minutes)} de filmes</span>}
          {summary.avg != null && <span>· nota média {summary.avg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</span>}
          {filters.topN > 0 && (
            <span style={{ color: theme.colors.primaryMuted }}>· mostrando os {Math.min(filters.topN, filtered.length)} de maior nota</span>
          )}
        </div>
      )}
    </div>
  )
}

const labelStyle: React.CSSProperties = {
  fontSize: '10px',
  color: theme.colors.textMuted,
  fontWeight: theme.fontWeights.bold,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  paddingLeft: '2px',
}
