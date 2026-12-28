/**
 * My Looks: the user's own saved combinations of film look, film texture and color
 * sliders, kept on this computer and offered in every project.
 */

import { useSyncExternalStore } from 'react'
import { z } from 'zod'

const gradeSchema = z.object({
  filmLook: z.object({ presetId: z.string(), intensity: z.number() }).optional(),
  filmTexture: z.object({
    presetId: z.string(), intensity: z.number(),
    softness: z.number().optional(), grain: z.number().optional(), halation: z.number().optional(),
  }).optional(),
  colorCorrection: z.object({
    brightness: z.number(), contrast: z.number(), saturation: z.number(), temperature: z.number(),
    tint: z.number(), exposure: z.number(), highlights: z.number(), shadows: z.number(),
  }),
})
const myLookSchema = z.object({ id: z.string(), name: z.string(), grade: gradeSchema })

export type Grade = z.infer<typeof gradeSchema>
export type MyLook = z.infer<typeof myLookSchema>

const NEUTRAL: Grade['colorCorrection'] = {
  brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, exposure: 0, highlights: 0, shadows: 0,
}

/** A clip's look, texture and sliders on their own, in one fixed shape. */
export function gradeOf(clip: { filmLook?: Grade['filmLook']; filmTexture?: Grade['filmTexture']; colorCorrection?: Grade['colorCorrection'] }): Grade {
  return gradeSchema.parse({
    filmLook: clip.filmLook,
    filmTexture: clip.filmTexture,
    colorCorrection: { ...NEUTRAL, ...clip.colorCorrection },
  })
}

export function isNeutral(grade: Grade): boolean {
  return !grade.filmLook && !grade.filmTexture && Object.values(grade.colorCorrection).every(v => v === 0)
}

/** gradeSchema puts keys in one order, so equal grades have equal text. */
export const sameGrade = (a: Grade, b: Grade): boolean =>
  JSON.stringify(gradeSchema.parse(a)) === JSON.stringify(gradeSchema.parse(b))

/** Saved looks from storage text. An entry that can't be read is skipped, not the whole list. */
export function parseMyLooks(raw: string | null): MyLook[] {
  if (!raw) return []
  try {
    const list: unknown = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list.flatMap((entry) => {
      const parsed = myLookSchema.safeParse(entry)
      return parsed.success ? [parsed.data] : []
    })
  } catch {
    return []
  }
}

/** The name as typed, or the first free "My look N". */
export function lookName(typed: string, looks: readonly MyLook[]): string {
  const name = typed.trim()
  if (name) return name
  const taken = new Set(looks.map(l => l.name))
  let n = 1
  while (taken.has(`My look ${n}`)) n++
  return `My look ${n}`
}

const KEY = 'rix.editor.myLooks'
let looks: readonly MyLook[] | null = null
const listeners = new Set<() => void>()

const getLooks = (): readonly MyLook[] => {
  if (!looks) {
    try { looks = parseMyLooks(localStorage.getItem(KEY)) } catch { looks = [] }
  }
  return looks
}

/** False when the list could not be stored; it is then left as it was. */
function commit(next: readonly MyLook[]): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { return false }
  looks = next
  listeners.forEach(l => l())
  return true
}

export const saveLook = (name: string, grade: Grade): boolean =>
  commit([...getLooks(), { id: crypto.randomUUID(), name: lookName(name, getLooks()), grade }])

export const updateLook = (id: string, change: Partial<Pick<MyLook, 'name' | 'grade'>>): boolean =>
  commit(getLooks().map(l => (l.id === id ? { ...l, ...change } : l)))

export const deleteLook = (id: string): boolean => commit(getLooks().filter(l => l.id !== id))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useMyLooks = (): readonly MyLook[] => useSyncExternalStore(subscribe, getLooks)
