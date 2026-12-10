import { useState } from 'react'

export function usePatternProgress(storageKey: string) {
  const [checked, setChecked] = useState<Set<string>>(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]')
      return new Set(Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : [])
    } catch {
      return new Set()
    }
  })

  function save(next: Set<string>) {
    setChecked(next)
    try {
      if (next.size) window.localStorage.setItem(storageKey, JSON.stringify([...next]))
      else window.localStorage.removeItem(storageKey)
    } catch {
      // Progress remains usable in memory when the browser blocks storage.
    }
  }

  function toggle(ids: string[], done: boolean) {
    const next = new Set(checked)
    for (const id of ids) {
      if (done) next.add(id)
      else next.delete(id)
    }
    save(next)
  }

  return { checked, toggle, reset: () => save(new Set()) }
}
