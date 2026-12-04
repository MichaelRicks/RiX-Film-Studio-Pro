/**
 * The film texture controls of the FILTERS panel: a preset, then how much of it.
 * The presets and their math live in shared/film-texture.ts.
 */

import { RotateCcw, Sparkles } from 'lucide-react'
import { FILM_TEXTURES, type ClipFilmTexture } from '../../../shared/film-texture'
import { Tooltip } from '../../components/ui/tooltip'

const SLIDERS = [
  { key: 'intensity', label: 'Strength', max: 100 },
  { key: 'softness', label: 'Softness', max: 200 },
  { key: 'grain', label: 'Grain', max: 200 },
  { key: 'halation', label: 'Halation', max: 200 },
] as const

export function FilmTexturePicker({ value, onChange, onApplyToAll }: {
  value: ClipFilmTexture | undefined
  onChange: (next: ClipFilmTexture | undefined) => void
  onApplyToAll: () => void
}) {
  const chip = (selected: boolean) => `w-full rounded border py-1.5 text-[11px] transition-colors ${
    selected ? 'border-blue-500 text-white bg-blue-500/10' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500'
  }`

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        <button onClick={() => onChange(undefined)} title="No film texture" className={chip(!value)}>
          None
        </button>
        {FILM_TEXTURES.map((texture) => (
          <Tooltip key={texture.id} content={texture.blurb} side="right">
            <button
              onClick={() => onChange({ ...(value ?? { intensity: 100 }), presetId: texture.id })}
              className={chip(value?.presetId === texture.id)}
            >
              {texture.name}
            </button>
          </Tooltip>
        ))}
      </div>

      {value && (
        <>
          {SLIDERS.map(({ key, label, max }) => (
            <div key={key}>
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-[11px] text-zinc-400">{label}</span>
                <span className="text-[10px] text-zinc-500 tabular-nums">{value[key] ?? 100}</span>
              </div>
              <input
                type="range"
                min={0}
                max={max}
                step={1}
                value={value[key] ?? 100}
                onChange={(e) => onChange({ ...value, [key]: parseInt(e.target.value, 10) })}
                onDoubleClick={() => onChange({ ...value, [key]: 100 })}
                className="w-full h-1.5 accent-blue-500"
              />
            </div>
          ))}

          <div className="flex items-center gap-3">
            <button
              className="flex items-center gap-1.5 text-[10px] text-zinc-500 hover:text-blue-400 transition-colors"
              onClick={onApplyToAll}
            >
              <Sparkles className="h-3 w-3" />
              Apply to all clips
            </button>
            <button
              className="flex items-center gap-1.5 text-[10px] text-zinc-500 hover:text-blue-400 transition-colors"
              onClick={() => onChange({ presetId: value.presetId, intensity: 100 })}
            >
              <RotateCcw className="h-3 w-3" />
              Reset sliders
            </button>
          </div>
        </>
      )}
    </div>
  )
}
