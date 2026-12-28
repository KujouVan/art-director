import { useSyncExternalStore } from 'react'
import type { Project, Kind, Layout } from './model'

interface Snapshot {
  items: Project[]
  format: Kind
  layout: Layout
  revision: number
  studioReady: boolean
  pptReady: boolean
  studioError?: string
  pptError?: string
  host?: string
  detail?: string
  connected?: boolean
}

declare global {
  interface Window {
    portfolio: {
      read(): Snapshot
      subscribe(listener: () => void): () => void
      changeLayout(value: Layout): void
      bindReel(node: HTMLElement, url: string): () => void
      open(id: string): void
      close(restore?: boolean): void
      stop(): void
    }
    studio: { setFilter(kind: Kind): void }
    showPage(name: string): void
    toast(message: string): void
  }
}

export const shelf = window.portfolio
export const filter = (kind: Kind) => window.studio.setFilter(kind)
export const invoke = (id: string) => document.getElementById(id)?.click()
export const classic = location.pathname + '?classic=1#projects'

export function readSetting(key: string) {
  try { return localStorage.getItem('art-director.' + key) } catch { return null }
}
export function writeSetting(key: string, value: string) {
  try { localStorage.setItem('art-director.' + key, value) } catch { /* Session-only mode. */ }
}

// Detail pages, project creation and the two galleries still belong to the existing workbench.
export type Section = 'project' | 'library' | 'atlas' | 'font' | 'design'
const sections: Section[] = ['project','library','atlas','font','design']
const panel = (name: Section) => document.getElementById(name + '-panel')!
const current = () => sections.find(name => !panel(name).hidden) ?? 'project'
const project = panel('project')
const active = () => !project.hidden && !project.classList.contains('inspecting')
function watch(listener: () => void) {
  const observer = new MutationObserver(listener)
  for (const id of sections) observer.observe(panel(id), {attributeFilter: ['hidden', 'class']})
  return () => observer.disconnect()
}
export function useSection() {
  return useSyncExternalStore(watch, current)
}
export function useActive() {
  return useSyncExternalStore(watch, active)
}
