/**
 * Grain and vignette over the program monitor, for the clip under the playhead.
 *
 * One oversized plate of noise is made per setting, and each film frame (24 per
 * second) shows it at a different offset: moving grain for the cost of one
 * drawImage. Paused, it holds still, like a frame of film.
 */

import { useEffect, useMemo, useRef } from 'react'
import {
  TEXTURE_REFERENCE_LINES, resolveFilmTexture, vignetteFalloff, type ClipFilmTexture,
} from '../../shared/film-texture'

const GRAIN_FPS = 24
const MARGIN = 128
// The overlay blend fades grain out of dark and bright areas faster than the export
// does; this is a middle ground between midtone and shadow-heavy footage.
const OVERLAY_COMPENSATION = 1.8

function makePlate(width: number, height: number, std: number): HTMLCanvasElement {
  const plate = document.createElement('canvas')
  plate.width = width
  plate.height = height
  const ctx = plate.getContext('2d')!
  const image = ctx.createImageData(width, height)
  for (let i = 0; i < image.data.length; i += 4) {
    const gauss = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())
    image.data[i] = image.data[i + 1] = image.data[i + 2] = 128 + gauss * std
    image.data[i + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return plate
}

/** A repeatable pseudo-random 0..1 per film frame, so a paused frame redraws the same. */
const jitter = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453
  return s - Math.floor(s)
}

export function FilmTextureOverlay({ texture, frameWidth, frameHeight, isPlaying, currentTime, playbackTimeRef }: {
  texture: ClipFilmTexture
  frameWidth: number
  frameHeight: number
  isPlaying: boolean
  currentTime: number
  playbackTimeRef: { readonly current: number }
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const values = resolveFilmTexture(texture)
  const scale = Math.min(frameWidth, frameHeight) / TEXTURE_REFERENCE_LINES
  // Screen pixels per grain; below 1 the grain is finer than the display can show.
  const cell = values ? Math.max(1, values.grainSize * scale) : 1
  const width = Math.max(1, Math.round(frameWidth / cell))
  const height = Math.max(1, Math.round(frameHeight / cell))
  // The export's levels are video range (219 steps); the screen's are full (255).
  // Grain finer than a screen pixel averages out, so it is shown proportionally weaker.
  const std = values ? values.grain * (255 / 219) * OVERLAY_COMPENSATION * Math.min(1, (values.grainSize * scale) / cell) : 0

  const plate = useMemo(
    () => (std > 0.01 ? makePlate(width + MARGIN, height + MARGIN, std) : null),
    [width, height, std],
  )

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx || !plate) return
    let shown = -1
    const draw = (time: number) => {
      const frame = Math.floor(time * GRAIN_FPS)
      if (frame === shown) return
      shown = frame
      ctx.drawImage(plate, -Math.floor(jitter(frame + 1) * MARGIN), -Math.floor(jitter(frame + 7919) * MARGIN))
    }
    if (!isPlaying) {
      draw(currentTime)
      return
    }
    let handle = 0
    const tick = () => {
      draw(playbackTimeRef.current)
      handle = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(handle)
  }, [plate, width, height, isPlaying, currentTime, playbackTimeRef])

  if (!values) return null
  const stops = [0, 0.25, 0.5, 0.65, 0.8, 0.9, 1]
    .map((r) => `rgba(0,0,0,${(1 - vignetteFalloff(values.vignette, r)).toFixed(4)}) ${r * 100}%`)
    .join(', ')

  return (
    <>
      {values.vignette > 0.005 && (
        <div
          className="absolute inset-0 z-[5] pointer-events-none"
          style={{ background: `radial-gradient(circle farthest-corner at center, ${stops})` }}
        />
      )}
      {plate && (
        <canvas
          ref={canvasRef}
          width={width}
          height={height}
          className="absolute inset-0 w-full h-full z-[5] pointer-events-none"
          style={{ mixBlendMode: 'overlay' }}
        />
      )}
    </>
  )
}
