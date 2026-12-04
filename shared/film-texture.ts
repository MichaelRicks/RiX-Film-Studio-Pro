/**
 * Film texture: softness, halation, highlight roll-off, vignette and grain -- the
 * surface of film, which takes the crisp, glossy edge off generated video. It
 * stacks with a film look (shared/film-looks.ts), which is colour only.
 *
 * Two stages, because the order matters:
 *   optics  softness -> halation -> roll-off -> vignette, BEFORE the colour grade
 *   grain   AFTER the grade, so it stays crisp on top of the softened picture
 *
 * The preview (FilmTextureDefs / FilmTextureOverlay) and the export (the ffmpeg
 * fragments below) read the same numbers from here. Optics match closely; grain is
 * random in both, so it matches in strength and size rather than pixel for pixel.
 *
 * Sizes are authored against a picture 576 lines tall and scaled to the output, so
 * a preset looks the same at 576p, 1080p or in the small program monitor.
 *
 * Presets are stable once shipped: a clip stores only the preset id and its slider
 * positions, so retuning a published preset would restyle finished projects.
 */

export const TEXTURE_REFERENCE_LINES = 576

export interface TextureValues {
  /** Gaussian blur sigma, in reference pixels. */
  softness: number
  /** Screen opacity of the highlight glow, 0..1. */
  halation: number
  /** Grain standard deviation in the midtones, in 8-bit video levels. */
  grain: number
  /** Grain clump size, in reference pixels. */
  grainSize: number
  /** How far black is raised, 0..1. */
  blackLift: number
  /** How far white is pulled down, 0..1. */
  whiteDrop: number
  /** Lens angle of the vignette in radians; corners keep cos(angle)^4 of their light. */
  vignette: number
}

export interface FilmTexture {
  id: string
  name: string
  blurb: string
  values: TextureValues
}

export const FILM_TEXTURES: readonly FilmTexture[] = [
  {
    id: 'subtle',
    name: 'Subtle',
    blurb: 'Barely takes the edge off',
    values: { softness: 0.45, halation: 0.25, grain: 1.5, grainSize: 1.1, blackLift: 0.014, whiteDrop: 0.025, vignette: 0 },
  },
  {
    id: '35mm',
    name: '35mm',
    blurb: 'Feature-film grain and softness',
    values: { softness: 0.7, halation: 0.45, grain: 2.5, grainSize: 1.3, blackLift: 0.028, whiteDrop: 0.04, vignette: 0.22 },
  },
  {
    id: '16mm',
    name: '16mm',
    blurb: 'Coarser grain, softer detail',
    values: { softness: 0.95, halation: 0.6, grain: 4.0, grainSize: 1.65, blackLift: 0.042, whiteDrop: 0.055, vignette: 0.3 },
  },
  {
    id: 'super-8mm',
    name: 'Super 8mm',
    blurb: 'Big home-movie grain, dreamy and soft',
    values: { softness: 1.3, halation: 0.65, grain: 5.2, grainSize: 2.2, blackLift: 0.055, whiteDrop: 0.07, vignette: 0.38 },
  },
] as const

export const FILM_TEXTURES_BY_ID: ReadonlyMap<string, FilmTexture> = new Map(FILM_TEXTURES.map((t) => [t.id, t]))

/** What a clip stores. `intensity` is 0-100 over the whole effect; the other three
 *  trim one part of it, in percent of the preset (0-200, unset = 100). */
export interface ClipFilmTexture {
  presetId: string
  intensity: number
  softness?: number
  grain?: number
  halation?: number
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** The numbers both renderers execute, or null when there is nothing to apply. */
export function resolveFilmTexture(clip: ClipFilmTexture | undefined | null): TextureValues | null {
  if (!clip) return null
  const preset = FILM_TEXTURES_BY_ID.get(clip.presetId)
  if (!preset) return null
  const t = clamp(clip.intensity, 0, 100) / 100
  if (t <= 0) return null
  const trim = (percent: number | undefined) => clamp(percent ?? 100, 0, 200) / 100
  const v = preset.values
  return {
    softness: v.softness * t * trim(clip.softness),
    halation: clamp(v.halation * t * trim(clip.halation), 0, 1),
    grain: v.grain * t * trim(clip.grain),
    grainSize: v.grainSize,
    blackLift: v.blackLift * t,
    whiteDrop: v.whiteDrop * t,
    vignette: v.vignette * t,
  }
}

/** Highlight glow: what counts as a highlight, how it spreads and what colour it bleeds. */
export const HALATION = {
  /** 8-bit luma where the glow starts, and the gain applied above it. */
  threshold: 150,
  gain: 2.6,
  /** The glow is blurred on a copy this wide, with this sigma. */
  workWidth: 256,
  sigma: 3.2,
  tint: [1, 0.38, 0.14] as const,
}

export const ROLLOFF_STEPS = 33

/** Lifted toe and compressed shoulder, sampled into a table; the midtones stay put. */
export function rolloffCurve(values: TextureValues): number[] {
  return Array.from({ length: ROLLOFF_STEPS }, (_, i) => {
    const x = i / (ROLLOFF_STEPS - 1)
    const toe = Math.max(0, 1 - x / 0.35)
    const shoulder = Math.max(0, (x - 0.55) / 0.45)
    return clamp(x + values.blackLift * toe * toe - values.whiteDrop * shoulder * shoulder, 0, 1)
  })
}

/** Share of light left at `radius` (0 = centre, 1 = corner); ffmpeg's vignette law. */
export function vignetteFalloff(angle: number, radius: number): number {
  return Math.pow(Math.cos(angle * radius), 4)
}

/** How strongly grain shows at an 8-bit video luma: most in the midtones. */
const GRAIN_WEIGHT = '(0.35+0.65*(1-pow((x-110)/145\\,2)))'

// Measured on the plate built below with the bundled ffmpeg 7.1.
const PLATE_MEAN = 126.25
const PLATE_STD = 21.2

const referenceScale = (width: number, height: number) => Math.min(width, height) / TEXTURE_REFERENCE_LINES

export interface TextureGraphOptions {
  /** Unique within the filter graph; names the internal pads. */
  prefix: string
  /** Output size of the export, which sizes the blur and the grain. */
  width: number
  height: number
}

/**
 * The optics stage as an ffmpeg fragment to append to a chain (leading comma), or ''.
 * It leaves the chain open, in yuv420p. It contains `;` and named pads, so it only
 * works inside a filter_complex.
 */
export function ffmpegTextureOptics(clip: ClipFilmTexture | undefined | null, opts: TextureGraphOptions): string {
  const v = resolveFilmTexture(clip)
  if (!v) return ''
  const p = opts.prefix
  const sigma = v.softness * referenceScale(opts.width, opts.height)
  const parts: string[] = []
  // The glow and the curves work on RGB. One matrix both ways, so colour round-trips.
  parts.push('scale=in_color_matrix=bt709', 'format=gbrp')
  if (sigma > 0.05) parts.push(`gblur=sigma=${sigma.toFixed(3)}`)
  let chain = `,${parts.join(',')}`
  if (v.halation > 0.001) {
    const [r, g, b] = HALATION.tint
    chain += `,split=3[${p}base][${p}hi][${p}ref];`
      + `[${p}hi]format=gray,lutyuv=y='clip((val-${HALATION.threshold})*${HALATION.gain}\\,0\\,255)',`
      + `scale=${HALATION.workWidth}:-2,gblur=sigma=${HALATION.sigma}[${p}low];`
      + `[${p}low][${p}ref]scale=w=rw:h=rh:flags=bicubic,format=gbrp,`
      + `colorchannelmixer=rr=${r}:gg=${g}:bb=${b}[${p}glow];`
      + `[${p}base][${p}glow]blend=all_mode=screen:all_opacity=${v.halation.toFixed(4)}`
  }
  const tail: string[] = []
  if (v.blackLift > 0.0005 || v.whiteDrop > 0.0005) {
    const table = rolloffCurve(v)
    const points = table.map((y, i) => `${(i / (table.length - 1)).toFixed(4)}/${y.toFixed(4)}`).join(' ')
    tail.push(`curves=master='${points}'`)
  }
  if (v.vignette > 0.005) tail.push(`vignette=angle=${v.vignette.toFixed(4)}`)
  tail.push('scale=out_color_matrix=bt709:out_range=tv', 'format=yuv420p')
  return `${chain},${tail.join(',')}`
}

/**
 * The grain stage, as the same kind of fragment. The grain plate is made from a copy
 * of the picture (flattened to grey, then noised), so it has the picture's own size,
 * timing and length whatever the clip's speed or direction.
 */
export function ffmpegTextureGrain(
  clip: ClipFilmTexture | undefined | null,
  opts: TextureGraphOptions & { seed: number },
): string {
  const v = resolveFilmTexture(clip)
  if (!v || v.grain <= 0.01) return ''
  const p = opts.prefix
  const size = Math.max(1.1, v.grainSize * referenceScale(opts.width, opts.height))
  const k = v.grain / PLATE_STD
  return `,format=yuv420p,split=3[${p}pic][${p}src][${p}dim];`
    + `[${p}src]scale=w='trunc(iw/${size.toFixed(4)}/2)*2':h='trunc(ih/${size.toFixed(4)}/2)*2',`
    + `lutyuv=y=126:u=128:v=128,noise=c0s=60:c0f=t:all_seed=${opts.seed},gblur=sigma=0.45:planes=1[${p}small];`
    + `[${p}small][${p}dim]scale=w=rw:h=rh:flags=bicubic[${p}plate];`
    + `[${p}pic][${p}plate]lut2=c0='clip(x+(y-${PLATE_MEAN})*${k.toFixed(5)}*${GRAIN_WEIGHT}\\,0\\,255)':c1=x:c2=x`
}
