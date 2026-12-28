export type Kind = 'all' | 'pptx' | 'html'
export type Order = 'latest' | 'oldest' | 'name'
export type Layout = 'list' | 'grid'

export interface Command {
  label: string
  disabled: boolean
  danger: boolean
  hint: string
  run(): void
}

export interface Project {
  id: string
  title: string
  rawName: string
  format: Exclude<Kind, 'all'>
  updated: number
  pages: number
  status: string
  warning: boolean
  cover?: string
  reel?: string
  play?: string
  commands: Command[]
}

const nameOrder = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const latest = (a: Project, b: Project) => b.updated - a.updated

export function collection(items: Project[], stars: ReadonlySet<string>, onlyStars: boolean, query: string, kind: Kind, order: Order) {
  const needle = query.trim().toLowerCase()
  const counts = { all: 0, pptx: 0, html: 0 }
  const visible: Project[] = []
  for (const item of items) {
    if (onlyStars && !stars.has(item.id)) continue
    if (needle && !(item.title + ' ' + item.rawName).toLowerCase().includes(needle)) continue
    counts.all++
    counts[item.format]++
    if (kind === 'all' || item.format === kind) visible.push(item)
  }
  const recent = needle ? [] : visible.filter(item => item.cover).sort(latest).slice(0, 5)
  visible.sort(order === 'name' ? (a, b) => nameOrder.compare(a.title, b.title)
    : order === 'oldest' ? (a, b) => -latest(a, b) : latest)
  return { counts, visible, recent }
}

export function dateLabel(seconds: number) {
  const d = new Date(seconds * 1000)
  if (!seconds || !Number.isFinite(+d)) return ''
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('.')
}

export function readStars(value: string | null): Set<string> {
  try {
    const parsed = JSON.parse(value || '[]')
    if (Array.isArray(parsed)) return new Set(parsed.filter(id => typeof id === 'string'))
  } catch { /* Browser settings can be cleared or damaged independently of the projects. */ }
  return new Set()
}
