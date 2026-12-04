/**
 * The preview side of a film texture's optics: an SVG filter doing softness,
 * halation and highlight roll-off from the same numbers as the export
 * (shared/film-texture.ts). Vignette and grain sit on top of the picture and are
 * drawn by FilmTextureOverlay.
 */

import {
  HALATION, TEXTURE_REFERENCE_LINES, resolveFilmTexture, rolloffCurve, type ClipFilmTexture,
} from '../../shared/film-texture'

/** Stable DOM id for a texture's settings, so the style and the def agree. */
export function filmTextureFilterId(texture: ClipFilmTexture | undefined | null): string | null {
  if (!texture || !resolveFilmTexture(texture)) return null
  const n = (v: number | undefined) => Math.round(v ?? 100)
  return `film-texture-${texture.presetId}-${n(texture.intensity)}-${n(texture.softness)}-${n(texture.halation)}`
}

export function FilmTextureDefs({ textures, frameWidth, frameHeight }: {
  textures: readonly ClipFilmTexture[]
  /** On-screen size of the picture, which the blurs are scaled to. */
  frameWidth: number
  frameHeight: number
}) {
  const defs = new Map<string, ClipFilmTexture>()
  for (const texture of textures) {
    const id = filmTextureFilterId(texture)
    if (id) defs.set(id, texture)
  }
  if (defs.size === 0 || frameWidth <= 0 || frameHeight <= 0) return null
  const scale = Math.min(frameWidth, frameHeight) / TEXTURE_REFERENCE_LINES
  const glowSigma = HALATION.sigma * frameWidth / HALATION.workWidth
  const [tr, tg, tb] = HALATION.tint

  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute pointer-events-none" style={{ position: 'absolute' }}>
      <defs>
        {[...defs].map(([id, texture]) => {
          const v = resolveFilmTexture(texture)!
          const table = rolloffCurve(v).map((y) => y.toFixed(5)).join(' ')
          // Luma, gained above the highlight threshold, tinted and set to the glow's strength.
          const k = HALATION.gain * v.halation
          const offset = -(HALATION.threshold / 255) * k
          const row = (tint: number) => [0.2126, 0.7152, 0.0722].map((w) => (w * k * tint).toFixed(5)).join(' ')
            + ` 0 ${(offset * tint).toFixed(5)}`
          return (
            <filter key={id} id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
              <feGaussianBlur in="SourceGraphic" stdDeviation={(v.softness * scale).toFixed(3)} result="soft" />
              {v.halation > 0.001 && (
                <>
                  <feColorMatrix in="soft" type="matrix" values={`${row(tr)} ${row(tg)} ${row(tb)} 0 0 0 1 0`} result="hi" />
                  <feGaussianBlur in="hi" stdDeviation={glowSigma.toFixed(3)} result="glow" />
                  <feBlend in="soft" in2="glow" mode="screen" />
                </>
              )}
              <feComponentTransfer>
                <feFuncR type="table" tableValues={table} />
                <feFuncG type="table" tableValues={table} />
                <feFuncB type="table" tableValues={table} />
              </feComponentTransfer>
            </filter>
          )
        })}
      </defs>
    </svg>
  )
}
