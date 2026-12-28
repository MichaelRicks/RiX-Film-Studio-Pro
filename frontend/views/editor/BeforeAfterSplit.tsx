/**
 * Before/after in the program monitor, for a paused frame: the picture without its look,
 * texture and color sliders is drawn over the graded one and cut off at a divider.
 *
 * Videos are copied from the elements the monitor already has on this frame, so nothing
 * is loaded or seeked twice and the two sides can't be on different frames.
 */

import React from 'react'

export type UngradedPicture = { key: string; style: React.CSSProperties } & (
  | { kind: 'image'; url: string }
  | { kind: 'video'; getVideo: () => HTMLVideoElement | null }
)

const FILL = 'absolute inset-0 w-full h-full object-contain'

function VideoFrameCopy({ getVideo, style }: { getVideo: () => HTMLVideoElement | null; style: React.CSSProperties }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const [video, setVideo] = React.useState<HTMLVideoElement | null>(null)

  // The monitor creates and swaps its video elements outside React, so look again on each render.
  React.useEffect(() => { setVideo(getVideo()) })

  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !video) return
    const draw = () => {
      if (video.readyState < 2 || video.seeking || !video.videoWidth) return
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight
      canvas.getContext('2d')?.drawImage(video, 0, 0)
    }
    draw()
    const events = ['seeked', 'loadeddata', 'canplay', 'pause'] as const
    for (const name of events) video.addEventListener(name, draw)
    return () => { for (const name of events) video.removeEventListener(name, draw) }
  }, [video])

  return <canvas ref={canvasRef} className={FILL} style={style} />
}

const Tag = ({ side, children }: { side: 'left' | 'right'; children: string }) => (
  <span
    className="absolute top-2 z-[26] px-1.5 py-0.5 rounded bg-black/65 text-[10px] text-white pointer-events-none select-none"
    style={{ [side]: 8 }}
  >
    {children}
  </span>
)

export function BeforeAfterSplit({ pictures, at, whole, graded, onMove, onDragActiveChange }: {
  /** Everything on this frame, bottom to top. */
  pictures: readonly UngradedPicture[]
  /** Divider position, percent from the left. */
  at: number
  /** Show the original over the whole frame, with no divider. */
  whole: boolean
  /** False when no clip on this frame has anything to compare. */
  graded: boolean
  onMove: (at: number) => void
  /** True while the divider is dragged, so the monitor ignores the click that ends it. */
  onDragActiveChange: (active: boolean) => void
}) {
  const rootRef = React.useRef<HTMLDivElement>(null)
  const dragging = React.useRef(false)
  const endDrag = () => {
    if (!dragging.current) return
    dragging.current = false
    // The click is delivered after pointerup.
    requestAnimationFrame(() => onDragActiveChange(false))
  }

  return (
    <>
      <div
        ref={rootRef}
        className="absolute inset-0 z-[6] bg-black overflow-hidden pointer-events-none"
        style={{ clipPath: whole ? undefined : `inset(0 ${100 - at}% 0 0)` }}
      >
        {pictures.map(p => (p.kind === 'image'
          ? <img key={p.key} src={p.url} alt="" className={FILL} style={p.style} />
          : <VideoFrameCopy key={p.key} getVideo={p.getVideo} style={p.style} />))}
      </div>

      {whole ? <Tag side="left">Original</Tag> : (
        <>
          {at > 12 && <Tag side="left">Before</Tag>}
          {at < 88 && <Tag side="right">After</Tag>}
          <div
            className="absolute inset-y-0 z-[26] w-5 -translate-x-1/2 cursor-ew-resize touch-none"
            style={{ left: `${at}%` }}
            title="Drag to compare; double-click to centre"
            // Without preventDefault a drag selects the page's text, and the next press on that
            // selection starts a browser drag-and-drop, which cancels ours and freezes the line.
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }}
            onDragStart={(e) => e.preventDefault()}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => { e.stopPropagation(); onMove(50) }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              dragging.current = true
              onDragActiveChange(true)
            }}
            onPointerMove={(e) => {
              const box = rootRef.current?.getBoundingClientRect()
              if (!dragging.current || !box?.width) return
              onMove(Math.max(0, Math.min(100, ((e.clientX - box.left) / box.width) * 100)))
            }}
            onPointerUp={endDrag}
            onLostPointerCapture={endDrag}
          >
            <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_3px_rgba(0,0,0,0.8)]" />
            <div className="absolute top-1/2 left-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.8)]" />
          </div>
        </>
      )}
      {!graded && (
        <span className="absolute bottom-3 left-1/2 z-[26] -translate-x-1/2 whitespace-nowrap rounded bg-black/70 px-2 py-1 text-[10px] text-zinc-200 pointer-events-none">
          Nothing to compare yet: no look, texture or color change here
        </span>
      )}
    </>
  )
}
