/**
 * My Looks in the FILTERS panel: save the selected clip's film look, texture and color
 * sliders under a name, and put them on other clips in any project.
 */

import { useState } from 'react'
import { Film, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { FILM_LOOKS_BY_ID } from '../../../shared/film-looks'
import { FILM_TEXTURES_BY_ID } from '../../../shared/film-texture'
import { FilmLookDefs, filmLookFilterId } from '../../components/FilmLookDefs'
import { Tooltip } from '../../components/ui/tooltip'
import {
  deleteLook, gradeOf, isNeutral, lookName, sameGrade, saveLook, updateLook, useMyLooks, type Grade,
} from '../../lib/my-looks'
import type { TimelineClip } from '../../types/project-model'
import { colorCorrectionFilters } from './video-editor-utils'

const LINK = 'flex items-center gap-1.5 text-[10px] text-zinc-500 hover:text-blue-400 transition-colors disabled:opacity-40 disabled:pointer-events-none'

function describeGrade(grade: Grade): string {
  const parts = [
    grade.filmLook && `${FILM_LOOKS_BY_ID.get(grade.filmLook.presetId)?.name ?? 'Film look'} ${grade.filmLook.intensity}%`,
    grade.filmTexture && `${FILM_TEXTURES_BY_ID.get(grade.filmTexture.presetId)?.name ?? 'Film'} texture`,
    Object.values(grade.colorCorrection).some(v => v !== 0) && 'color sliders',
  ]
  return parts.filter(Boolean).join(' + ')
}

export function MyLooksPicker({ clip, thumbnailUrl, onApply, onApplyToAll }: {
  /** The first selected picture clip; its settings are what gets saved. */
  clip: TimelineClip | undefined
  thumbnailUrl: string | null
  onApply: (grade: Grade) => void
  onApplyToAll: (grade: Grade) => void
}) {
  const looks = useMyLooks()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // The name box, for a new look or for renaming the selected one.
  const [naming, setNaming] = useState<{ mode: 'new' | 'rename'; text: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [failed, setFailed] = useState(false)

  const current = clip ? gradeOf(clip) : null
  const canSave = current !== null && !isNeutral(current)
  const selected = looks.find(l => l.id === selectedId)
  const matches = selected && current ? sameGrade(selected.grade, current) : false

  const submitName = () => {
    if (!naming) return
    const ok = naming.mode === 'new'
      ? !current || saveLook(naming.text, current)
      : !selected || updateLook(selected.id, { name: lookName(naming.text, looks) })
    setFailed(!ok)
    if (ok) setNaming(null)
  }

  return (
    <div className="space-y-2">
      <FilmLookDefs looks={looks.flatMap(l => (l.grade.filmLook ? [l.grade.filmLook] : []))} />

      {looks.length === 0 && !naming && (
        <p className="text-[10px] text-zinc-500">
          None yet. Set a look, texture or color sliders on a clip, then save them here to reuse in any project.
        </p>
      )}

      {looks.length > 0 && (
        <div className="grid grid-cols-3 gap-1.5">
          {looks.map((look) => {
            const lookId = filmLookFilterId(look.grade.filmLook)
            const filter = [...(lookId ? [`url(#${lookId})`] : []), ...colorCorrectionFilters(look.grade.colorCorrection)].join(' ')
            const style = filter ? { filter } : undefined
            const applied = current !== null && sameGrade(look.grade, current)
            return (
              <Tooltip key={look.id} content={`${look.name}: ${describeGrade(look.grade)}`} side="right">
                <button
                  onClick={() => {
                    setSelectedId(look.id)
                    setNaming(null)
                    setConfirmDelete(false)
                    if (clip) onApply(look.grade)
                  }}
                  className={`relative aspect-video w-full rounded overflow-hidden border transition-colors ${
                    applied ? 'border-blue-500' : look.id === selectedId ? 'border-zinc-400' : 'border-zinc-700 hover:border-zinc-500'
                  }`}
                >
                  {thumbnailUrl
                    ? <img src={thumbnailUrl} alt="" draggable={false} className="w-full h-full object-cover" style={style} />
                    : <div className="w-full h-full" style={{ background: 'linear-gradient(135deg, #e8e2d8 0%, #9a8f7d 45%, #2b2b33 100%)', ...style }} />}
                  <span className="absolute inset-x-0 bottom-0 bg-black/70 text-[9px] text-zinc-200 py-0.5 px-1 text-center truncate">
                    {look.name}
                  </span>
                </button>
              </Tooltip>
            )
          })}
        </div>
      )}

      {naming ? (
        <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); submitName() }}>
          <input
            autoFocus
            value={naming.text}
            maxLength={40}
            placeholder={lookName('', looks)}
            aria-label="Look name"
            onChange={(e) => setNaming({ ...naming, text: e.target.value })}
            // Typing a name must not trigger the editor's shortcuts.
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setNaming(null) }}
            className="flex-1 min-w-0 h-6 rounded border border-zinc-700 bg-zinc-900 px-2 text-[11px] text-white outline-none focus:border-blue-500"
          />
          <button type="submit" disabled={naming.mode === 'new' && !canSave} className="h-6 rounded bg-blue-600 px-2 text-[10px] text-white hover:bg-blue-500 disabled:opacity-40">Save</button>
          <button type="button" onClick={() => setNaming(null)} className="h-6 rounded px-1.5 text-[10px] text-zinc-400 hover:text-white">Cancel</button>
        </form>
      ) : (
        <button
          className="flex w-full items-center justify-center gap-1.5 rounded border border-blue-500/60 bg-blue-600/20 px-2 py-1.5 text-[11px] font-medium text-blue-200 transition-colors hover:bg-blue-600/40 disabled:border-zinc-700 disabled:bg-transparent disabled:text-zinc-500"
          disabled={!canSave}
          title={canSave ? undefined : 'Select a clip that has a look, texture or color change'}
          onClick={() => { setNaming({ mode: 'new', text: '' }); setConfirmDelete(false) }}
        >
          <Plus className="h-3 w-3" />
          Save this clip&apos;s look
        </button>
      )}

      {selected && !naming && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <button className={LINK} onClick={() => onApplyToAll(selected.grade)}>
            <Film className="h-3 w-3" />
            Apply to all clips
          </button>
          {canSave && !matches && (
            <button className={LINK} title={`Replace "${selected.name}" with this clip's settings`} onClick={() => setFailed(!updateLook(selected.id, { grade: current! }))}>
              <RefreshCw className="h-3 w-3" />
              Update
            </button>
          )}
          <button className={LINK} onClick={() => setNaming({ mode: 'rename', text: selected.name })}>
            <Pencil className="h-3 w-3" />
            Rename
          </button>
          <button
            className={`${LINK} ${confirmDelete ? 'text-red-400 hover:text-red-300' : ''}`}
            onBlur={() => setConfirmDelete(false)}
            onClick={() => {
              if (!confirmDelete) { setConfirmDelete(true); return }
              setFailed(!deleteLook(selected.id))
              setConfirmDelete(false)
            }}
          >
            <Trash2 className="h-3 w-3" />
            {confirmDelete ? 'Click again to delete' : 'Delete'}
          </button>
        </div>
      )}
      {failed && <p className="text-[10px] text-red-400">That could not be saved on this computer.</p>}
    </div>
  )
}
