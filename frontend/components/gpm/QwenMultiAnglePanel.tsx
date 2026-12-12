import { useEffect, useRef, useState } from 'react'
import { Orbit, Upload, X, ChevronLeft, ChevronRight, Send, Save, Shuffle, Clock } from 'lucide-react'
import type { GpmImage } from './gpm-storage'
import { gpmId } from './gpm-storage'
import { GPM_IMAGE_DND_TYPE, type GpmDndImage, saveDataUrlToTempFile } from './gpm-image-file'
import { FILE_DND, type LibFile } from './DownloadsBrowser'
import { ApiClient } from '@/lib/api-client'
import { saveToStudioAssets } from '@/lib/video-save-actions'
import {
  AZIMUTH_BUCKETS, ELEVATION_BUCKETS, DISTANCE_BUCKETS,
  snapAzimuth, snapElevation, snapPose, composePrompt,
} from './qwen-angle-mapping'
import { useGpmColors } from './gpm-theme'

// Matches the standalone app's own detent labels — easier to scan than raw
// degrees, and these are the LoRA's real vocabulary words anyway.
const ELEVATION_SHORT_LABELS = ['Low', 'Eye', 'Elevated', 'High']

// Qwen-Image-Edit-2511 accepts ~3 input images total; the subject is one, and
// the two role slots (Location + Prop) fill the remaining two.

// Camera-dot / sight-line accent. Deliberately a fixed hue (not the palette
// accent) so the marker stays distinct from C.blue, which now follows the theme.
const ACCENT2 = '#ff5c93'

// Render-time chip formatter — mirrors the Create canvas ("M:SS").
function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** Where Prompt Manager "Inject" buttons route their text. */
export type InjectTarget = 'main' | 'qwen'

export interface ResultEntry {
  id: string
  dataUrl: string
  prompt: string
  seed: number
  isMock: boolean
  /** Wall-clock generation time in ms, shown as a chip on the result (older
   *  saved entries predate this field, so it is optional). */
  renderMs?: number
}

/* State that must survive the panel unmounting/remounting when the dock
   toggles between docked and enlarged workspace (PromptManagerPro renders
   two separate instances via `renderPanel`, mirroring ShotPanel's
   `srcImage`/`setSrcImage` lift for the same reason). Transient UI flags
   (busy, save status) stay local — resetting those on remount is fine. */
export interface QwenAngleState {
  source: { name: string; dataUrl: string } | null
  extraRefs: { name: string; dataUrl: string; role: 'location' | 'prop' }[]
  view: 'dial' | '3d'
  azDeg: number
  elDeg: number
  znIdx: number
  extraPrompt: string
  seed: number
  randomizeSeed: boolean
  qualityMode: 'fast' | 'balanced' | 'quality'
  useSkin: boolean
  skinWeight: number
  history: ResultEntry[]
  histIdx: number
}

export const DEFAULT_QWEN_ANGLE_STATE: QwenAngleState = {
  source: null,
  extraRefs: [],
  view: 'dial',
  azDeg: 0,
  elDeg: 0,
  znIdx: 2,
  extraPrompt: '',
  seed: 42,
  randomizeSeed: false,
  qualityMode: 'fast',
  useSkin: false,
  skinWeight: 1.0,
  history: [],
  histIdx: -1,
}

function makeFieldSetter<K extends keyof QwenAngleState>(
  setState: React.Dispatch<React.SetStateAction<QwenAngleState>>,
  key: K,
): React.Dispatch<React.SetStateAction<QwenAngleState[K]>> {
  return (updater) => setState((s) => ({
    ...s,
    [key]: typeof updater === 'function' ? (updater as (prev: QwenAngleState[K]) => QwenAngleState[K])(s[key]) : updater,
  }))
}

/* ---- 3D orbit gizmo math (ported verbatim from the standalone app) -------
   Fixed viewpoint: the VIEW never moves, only the camera dot orbits. One
   constant projection, no scene graph. See reference/README.md in the
   standalone repo for why this beats an orbiting-camera implementation. */
const G3D = {
  pitch: (28 * Math.PI) / 180,
  D: 3.2,
  f: 220,
  cx: 110, cy: 95,
  radii: [0.8, 1.0, 1.25],
}
function g3dProject(x: number, y: number, z: number) {
  const c = Math.cos(G3D.pitch), s = Math.sin(G3D.pitch)
  const y2 = y * c - z * s
  const z2 = y * s + z * c
  const k = G3D.f / (G3D.D - z2)
  return { sx: G3D.cx + x * k, sy: G3D.cy - y2 * k, depth: z2 }
}
function g3dDotWorld(azDeg: number, elDeg: number, znIdx: number) {
  const az = (azDeg * Math.PI) / 180
  const el = (elDeg * Math.PI) / 180
  const r = G3D.radii[znIdx]
  return { x: r * Math.cos(el) * Math.sin(az), y: r * Math.sin(el), z: r * Math.cos(el) * Math.cos(az) }
}
function ringPoints(azFrom: number, azTo: number, r: number, steps: number) {
  const pts: { x: number; y: number; z: number }[] = []
  for (let i = 0; i <= steps; i++) {
    const a = ((azFrom + (azTo - azFrom) * (i / steps)) * Math.PI) / 180
    pts.push({ x: r * Math.sin(a), y: 0, z: r * Math.cos(a) })
  }
  return pts
}
function drawPolyline(
  ctxBack: CanvasRenderingContext2D, ctxFront: CanvasRenderingContext2D,
  pts: { x: number; y: number; z: number }[],
  style: Partial<CanvasRenderingContext2D>,
) {
  for (const ctx of [ctxBack, ctxFront]) {
    ctx.save()
    Object.assign(ctx, style)
    ctx.beginPath()
    let started = false
    for (const p of pts) {
      const front = p.z >= 0
      if ((ctx === ctxFront) !== front) { started = false; continue }
      const q = g3dProject(p.x, p.y, p.z)
      if (started) ctx.lineTo(q.sx, q.sy); else { ctx.moveTo(q.sx, q.sy); started = true }
    }
    ctx.stroke()
    ctx.restore()
  }
}

export function QwenMultiAnglePanel({ state, setState, onUse, flash, injectTarget, setInjectTarget }: {
  state: QwenAngleState
  setState: React.Dispatch<React.SetStateAction<QwenAngleState>>
  onUse: (img: GpmImage) => void
  flash: (m: string) => void
  injectTarget: InjectTarget
  setInjectTarget: (t: InjectTarget) => void
}) {
  const C = useGpmColors() // palette-aware; also redraws the canvas below on theme change
  const { source, extraRefs, view, azDeg, elDeg, znIdx, extraPrompt, seed, randomizeSeed, qualityMode, useSkin, skinWeight, history, histIdx } = state
  const setSource = makeFieldSetter(setState, 'source')
  const setExtraRefs = makeFieldSetter(setState, 'extraRefs')
  const setView = makeFieldSetter(setState, 'view')
  const setAzDeg = makeFieldSetter(setState, 'azDeg')
  const setElDeg = makeFieldSetter(setState, 'elDeg')
  const setZnIdx = makeFieldSetter(setState, 'znIdx')
  const setExtraPrompt = makeFieldSetter(setState, 'extraPrompt')
  const setSeed = makeFieldSetter(setState, 'seed')
  const setRandomizeSeed = makeFieldSetter(setState, 'randomizeSeed')
  const setQualityMode = makeFieldSetter(setState, 'qualityMode')
  const setUseSkin = makeFieldSetter(setState, 'useSkin')
  const setSkinWeight = makeFieldSetter(setState, 'skinWeight')
  const setHistory = makeFieldSetter(setState, 'history')
  const setHistIdx = makeFieldSetter(setState, 'histIdx')
  const [busy, setBusy] = useState(false)
  const [genProgress, setGenProgress] = useState<{ currentStep: number; totalSteps: number } | null>(null)
  const [saveStatus, setSaveStatus] = useState<string | null>(null)

  const fileRef = useRef<HTMLInputElement | null>(null)
  const extraFileRef = useRef<HTMLInputElement | null>(null)
  const backCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const frontCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const dragState = useRef<{ lastX: number; lastY: number } | null>(null)

  const azIdx = snapAzimuth(azDeg)
  const elIdx = snapElevation(elDeg)
  const pose = snapPose(azDeg, elDeg, DISTANCE_BUCKETS[znIdx].zoom)
  const isEcu = znIdx === 0 && /extreme close-up/i.test(extraPrompt)
  // Preview mirrors the backend's composed prompt (incl. the compositing clause
  // from any Location/Prop refs) so what the user reads matches what's sent.
  const prompt = composePrompt(pose, extraPrompt, extraRefs.map((r) => r.role))

  /* ---- source image: file picker + drag-drop (from disk or another GPM panel) ---- */
  const readDataUrl = (file: File) => new Promise<string>((res, rej) => {
    const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file)
  })
  // An image dragged from the Create gallery carries an 'asset' payload with its
  // on-disk path. Read the bytes the same way as a Studio Assets file.
  const imageFromGalleryAsset = async (e: React.DragEvent): Promise<{ name: string; dataUrl: string } | null> => {
    const raw = e.dataTransfer.getData('asset')
    if (!raw) return null
    try {
      const a = JSON.parse(raw) as { path?: string; type?: string }
      if (!a.path || (a.type && a.type !== 'image')) return null
      // Same reader Prompt Manager uses for gallery drops (works on any project folder path).
      const r = await window.electronAPI?.gpmLibReadAsDataUrl?.({ path: a.path })
      if (!r?.success) return null
      return { name: a.path.split(/[\\/]/).pop() || 'image', dataUrl: r.dataUrl }
    } catch {
      return null
    }
  }
  const onSourceDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    const gpm = e.dataTransfer.getData(GPM_IMAGE_DND_TYPE)
    if (gpm) { const d = JSON.parse(gpm) as GpmDndImage; setSource({ name: d.name, dataUrl: d.dataUrl }); return }
    // Studio Assets (Downloads Browser) drags on-disk files by path, not a
    // dataUrl. Read the bytes and build a real data URL — the backend
    // generate call needs actual image data, not a file:// reference.
    const lib = e.dataTransfer.getData(FILE_DND)
    if (lib) {
      const d = JSON.parse(lib) as LibFile
      if (!d.isVideo && !d.isAudio) {
        const file = await window.electronAPI?.readLocalFile?.({ filePath: d.path })
        if (file) setSource({ name: d.name, dataUrl: `data:${file.mimeType};base64,${file.data}` })
      }
      return
    }
    if (e.dataTransfer.types.includes('asset')) {
      const img = await imageFromGalleryAsset(e)
      if (img) setSource(img)
      return
    }
    const file = e.dataTransfer.files?.[0]
    if (file?.type.startsWith('image/')) setSource({ name: file.name, dataUrl: await readDataUrl(file) })
  }
  const onSourcePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (file) setSource({ name: file.name, dataUrl: await readDataUrl(file) })
  }

  /* ---- extra reference images (prop, location, wardrobe) ----
     Mirrors onSourceDrop's extraction but appends to the extraRefs list
     instead of replacing the single subject. Kept as a separate extractor so
     the working single-source path is untouched. */
  const extractRefFromDrag = async (e: React.DragEvent): Promise<{ name: string; dataUrl: string } | null> => {
    const gpm = e.dataTransfer.getData(GPM_IMAGE_DND_TYPE)
    if (gpm) { const d = JSON.parse(gpm) as GpmDndImage; return { name: d.name, dataUrl: d.dataUrl } }
    const lib = e.dataTransfer.getData(FILE_DND)
    if (lib) {
      const d = JSON.parse(lib) as LibFile
      if (!d.isVideo && !d.isAudio) {
        const file = await window.electronAPI?.readLocalFile?.({ filePath: d.path })
        if (file) return { name: d.name, dataUrl: `data:${file.mimeType};base64,${file.data}` }
      }
      return null
    }
    if (e.dataTransfer.types.includes('asset')) return imageFromGalleryAsset(e)
    const file = e.dataTransfer.files?.[0]
    if (file?.type.startsWith('image/')) return { name: file.name, dataUrl: await readDataUrl(file) }
    return null
  }
  // Refs are role-keyed (one Location + one Prop slot); setting a role replaces
  // any existing ref of that role. Order is irrelevant — the backend reads each
  // ref's role, not its position (see compose_prompt).
  const refFor = (role: 'location' | 'prop') => extraRefs.find((r) => r.role === role) ?? null
  const setRef = (role: 'location' | 'prop', ref: { name: string; dataUrl: string } | null) =>
    setExtraRefs((rs) => [...rs.filter((r) => r.role !== role), ...(ref ? [{ ...ref, role }] : [])])
  const pickRoleRef = useRef<'location' | 'prop'>('location')
  const onSlotDrop = (role: 'location' | 'prop') => async (e: React.DragEvent) => {
    e.preventDefault()
    const ref = await extractRefFromDrag(e)
    if (ref) setRef(role, ref)
  }
  const onExtraPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) setRef(pickRoleRef.current, { name: file.name, dataUrl: await readDataUrl(file) })
  }
  const openSlotPicker = (role: 'location' | 'prop') => {
    pickRoleRef.current = role
    extraFileRef.current?.click()
  }

  /* ---- 3D canvas draw ---- */
  useEffect(() => {
    if (view !== '3d') return
    const back = backCanvasRef.current?.getContext('2d')
    const front = frontCanvasRef.current?.getContext('2d')
    if (!back || !front) return
    back.clearRect(0, 0, 220, 190)
    front.clearRect(0, 0, 220, 190)

    const rOrbit = G3D.radii[znIdx]
    drawPolyline(back, front, ringPoints(0, 360, rOrbit, 96), { strokeStyle: C.borderLt, lineWidth: 1.5 })
    AZIMUTH_BUCKETS.forEach((b, i) => {
      drawPolyline(back, front,
        [0.93, 1.07].map((rr) => {
          const a = (b.deg * Math.PI) / 180
          return { x: rr * rOrbit * Math.sin(a), y: 0, z: rr * rOrbit * Math.cos(a) }
        }),
        { strokeStyle: i === azIdx ? C.blue : C.borderLt, lineWidth: i === azIdx ? 2.5 : 1.5 })
    })
    const azC = AZIMUTH_BUCKETS[azIdx].deg
    drawPolyline(back, front, ringPoints(azC - 22.5, azC + 22.5, rOrbit, 24), { strokeStyle: C.blue, lineWidth: 4, lineCap: 'round' })

    const d = g3dDotWorld(azDeg, elDeg, znIdx)
    const behind = d.z < 0
    const ctx = behind ? back : front
    const dp = g3dProject(d.x, d.y, d.z)
    const fp = g3dProject(d.x, 0, d.z)
    const op = g3dProject(0, 0, 0)

    ctx.save()
    ctx.globalAlpha = behind ? 0.45 : 1
    ctx.setLineDash([4, 4]); ctx.strokeStyle = ACCENT2; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(dp.sx, dp.sy); ctx.lineTo(op.sx, op.sy); ctx.stroke()
    ctx.setLineDash(behind ? [3, 3] : [])
    ctx.strokeStyle = ACCENT2; ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.moveTo(fp.sx, fp.sy); ctx.lineTo(dp.sx, dp.sy); ctx.stroke()
    ctx.beginPath(); ctx.arc(dp.sx, dp.sy, 6, 0, Math.PI * 2)
    ctx.fillStyle = ACCENT2; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke()
    ctx.restore()

    front.save()
    front.beginPath(); front.arc(op.sx, op.sy, 3, 0, Math.PI * 2)
    front.fillStyle = C.borderLt; front.fill()
    front.restore()

    const fpnt = g3dProject(0, 0, rOrbit * 1.24)
    front.save()
    front.font = '600 9px sans-serif'; front.textAlign = 'center'; front.fillStyle = C.muted
    front.fillText('FRONT', fpnt.sx, fpnt.sy + 3)
    front.restore()
  }, [view, azDeg, elDeg, znIdx, azIdx, C])

  const onGizmoPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragState.current = { lastX: e.clientX, lastY: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onGizmoPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current) return
    const dx = e.clientX - dragState.current.lastX
    const dy = e.clientY - dragState.current.lastY
    dragState.current = { lastX: e.clientX, lastY: e.clientY }
    setAzDeg((a) => a + dx * 0.5)
    setElDeg((el) => Math.max(-30, Math.min(60, el - dy * 0.35)))
  }
  const onGizmoPointerUp = () => { dragState.current = null }
  const onGizmoWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    setZnIdx((z) => Math.max(0, Math.min(2, z + (e.deltaY > 0 ? 1 : -1))))
  }

  /* ---- dial (2D) geometry ---- */
  const R = 78
  const azToXY = (deg: number, r = R) => {
    const rad = (deg * Math.PI) / 180
    return [r * Math.sin(rad), r * Math.cos(rad)]
  }

  const generate = async () => {
    if (!source || busy) return
    setBusy(true)
    setGenProgress(null)
    const startedAt = performance.now()
    // Poll the app's existing generic generation-progress endpoint (used by
    // video/image gen too) for live step counts while the request is
    // in-flight — the backend's on_step callback updates the same
    // GenerationRunning.progress the pipeline generate() call populates.
    const pollId = window.setInterval(() => {
      void ApiClient.getGenerationProgress().then((p) => {
        if (p.ok && p.data.status === 'running' && p.data.currentStep != null && p.data.totalSteps) {
          setGenProgress({ currentStep: p.data.currentStep, totalSteps: p.data.totalSteps })
        }
      })
    }, 400)
    try {
      const result = await ApiClient.qwenMultiAngleGenerate({
        image_data_url: source.dataUrl,
        extra_image_data_urls: extraRefs.map((r) => r.dataUrl),
        extra_image_roles: extraRefs.map((r) => r.role),
        azimuth_deg: azDeg,
        elevation_deg: elDeg,
        zoom: DISTANCE_BUCKETS[znIdx].zoom,
        seed,
        randomize_seed: randomizeSeed,
        quality_mode: qualityMode,
        use_skin: useSkin,
        skin_weight: skinWeight,
        extra_prompt: extraPrompt,
      })
      if (!result.ok) {
        flash(`Generate failed: ${result.error.message}`)
        return
      }
      const entry: ResultEntry = {
        id: gpmId(),
        dataUrl: result.data.image_data_url,
        prompt: result.data.prompt,
        seed: result.data.seed,
        isMock: false,
        renderMs: Math.round(performance.now() - startedAt),
      }
      // One atomic update, not setHistory(...) nesting a setHistIdx(...) call
      // inside its updater — both fields live on the same lifted `state` now
      // (see QwenAngleState), and nesting a second setState call inside the
      // first's updater re-enters React's update queue for the same atom,
      // which silently dropped/misordered the index (new image generated but
      // the carousel advanced past it, showing a blank frame until Back).
      setState((s) => {
        const next = [...s.history, entry]
        return { ...s, history: next, histIdx: next.length - 1 }
      })
    } finally {
      window.clearInterval(pollId)
      setGenProgress(null)
      setBusy(false)
    }
  }

  const current = histIdx >= 0 ? history[histIdx] : null

  const inject = () => {
    if (!current) return
    onUse({ id: current.id, name: `qwen-angle-${current.seed}`, folderId: null, dataUrl: current.dataUrl, addedAt: Date.now(), isVideo: false })
    flash('Sent to Create')
  }

  const saveResult = async () => {
    if (!current) return
    // Content-aware auto-naming, same path as the Create gallery's Download button: the file
    // lands as <subject>-NN.png (sequenced) in the last-used Studio Assets folder. Subject =
    // the extra prompt, else the source image's name (minus ext + any -NN), else a generic.
    const sourceBase = source?.name ? source.name.replace(/\.[^.]+$/, '').replace(/-\d+$/, '') : ''
    const subjectText = extraPrompt.trim() || sourceBase || 'angle'
    try {
      const tempPath = await saveDataUrlToTempFile(current.dataUrl, 'angle.png')
      await saveToStudioAssets(tempPath, subjectText)
      setSaveStatus('Saved to Studio Assets')
    } catch {
      setSaveStatus('Save failed')
      flash('Save failed')
    }
  }
  const onResultDragStart = (e: React.DragEvent) => {
    if (!current) return
    e.dataTransfer.setData(GPM_IMAGE_DND_TYPE, JSON.stringify({ name: `qwen-angle-${current.seed}`, dataUrl: current.dataUrl }))
    e.dataTransfer.effectAllowed = 'copy'
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Orbit size={16} style={{ color: C.blue }} />
        <span className="text-sm font-semibold" style={{ color: C.text }}>Photo Edit + Multi-Angle</span>
      </div>
      <p className="text-[11px] mb-3" style={{ color: C.muted }}>
        Camera-angle editing via Qwen-Image-Edit. The first generation each session loads the model
        and takes longer (up to a few minutes); later generations are much faster.
      </p>

      <div className="flex flex-wrap gap-3 mb-2">
        {/* source image — 16:9, generously sized */}
        <div style={{ flex: '1 1 220px', minWidth: 200 }}>
          <div
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => void onSourceDrop(e)}
            onClick={() => fileRef.current?.click()}
            className="rounded-md cursor-pointer overflow-hidden relative w-full"
            style={{ border: source ? `1px solid ${C.border}` : `1px dashed ${C.borderLt}`, aspectRatio: '16/9', background: C.card }}
            title="Click or drop an image"
          >
            {source
              ? <img src={source.dataUrl} alt={source.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              : <div className="w-full h-full flex flex-col items-center justify-center gap-1" style={{ color: C.faint }}>
                  <Upload size={18} /><span className="text-[10px]">Click or drop an image</span>
                </div>}
            {source && (
              <button
                onClick={(e) => { e.stopPropagation(); setSource(null); setHistory([]); setHistIdx(-1) }}
                className="absolute top-1 right-1 h-5 w-5 flex items-center justify-center rounded"
                style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }} title="Clear"
              ><X size={12} /></button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onSourcePick(e)} />

          {/* Labeled reference slots. Fed to Qwen alongside the subject: the
             Location plate is the scene the subject is composited INTO, the Prop
             is an object the subject holds/uses. Roles drive compose_prompt on
             the backend so the model is told to composite, not left to guess. */}
          <div className="mt-2">
            <div className="text-[10px] mb-1" style={{ color: C.muted }}>References — composited into the shot</div>
            <div className="flex flex-wrap gap-2">
              {([
                { role: 'location', label: 'Location', hint: 'subject placed into this scene' },
                { role: 'prop', label: 'Prop', hint: 'held / used by the subject' },
              ] as const).map(({ role, label, hint }) => {
                const r = refFor(role)
                return (
                  <div key={role} className="flex flex-col gap-0.5">
                    <div className="text-[9px] font-medium" style={{ color: C.faint }}>{label}</div>
                    {r ? (
                      <div className="relative rounded overflow-hidden" style={{ width: 160, height: 90, border: `1px solid ${C.border}` }} title={`${label}: ${r.name}`}>
                        <img src={r.dataUrl} alt={r.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        <button
                          onClick={() => setRef(role, null)}
                          className="absolute top-0 right-0 h-5 w-5 flex items-center justify-center"
                          style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }} title="Remove"
                        ><X size={12} /></button>
                      </div>
                    ) : (
                      <div
                        onDragOver={(e) => e.preventDefault()} onDrop={(e) => void onSlotDrop(role)(e)}
                        onClick={() => openSlotPicker(role)}
                        className="flex flex-col items-center justify-center rounded cursor-pointer gap-0.5"
                        style={{ width: 160, height: 90, border: `1px dashed ${C.borderLt}`, color: C.faint }}
                        title={`Add ${label} reference — ${hint}`}
                      >
                        <Upload size={20} />
                        <span className="text-[9px]">{hint}</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          <input ref={extraFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onExtraPick(e)} />

          {/* extra prompt — sits under the preview image to fill the space
             left over now that the image is a short 16:9 box. */}
          <div className="relative mt-2">
            <textarea
              value={extraPrompt} onChange={(e) => setExtraPrompt(e.target.value)} rows={4}
              placeholder="Extra prompt — lighting, mood, added elements"
              className="w-full text-[11px] rounded px-2 py-1.5 resize-none"
              style={{ background: C.card, color: C.text, border: `1px solid ${C.border}` }}
            />
            {extraPrompt && (
              <button onClick={() => setExtraPrompt('')} className="absolute top-1 right-1 h-4 w-4 flex items-center justify-center rounded-full" style={{ background: C.borderLt, color: C.text }}>
                <X size={10} />
              </button>
            )}
          </div>

          {/* Inject destination — parked next to the box it fills so it's easy
             to find. Governs where Prompt Manager "Inject" buttons send text:
             this extra-prompt box, or the main LTX Create prompt. Auto-flips to
             Multi-Angle when this panel is enlarged and back to LTX Prompt when
             it shrinks (see PromptManagerPro), so it rarely needs touching. */}
          <div className="flex items-center gap-2 mt-2">
            <span className="text-[10px] font-medium shrink-0" style={{ color: C.muted }}>Inject to</span>
            <div className="flex rounded-md overflow-hidden flex-1" style={{ border: `1px solid ${C.border}` }}>
              {([['main', 'LTX Prompt'], ['qwen', 'Multi-Angle']] as const).map(([key, lbl]) => {
                const active = injectTarget === key
                return (
                  <button
                    key={key} onClick={() => setInjectTarget(key)}
                    className="flex-1 text-[11px] py-1 font-medium transition-colors"
                    style={{ background: active ? C.blue : C.card, color: active ? '#fff' : C.muted }}
                  >{lbl}</button>
                )
              })}
            </div>
          </div>
        </div>

        {/* camera controls */}
        <div style={{ flex: '1 1 220px', minWidth: 200 }}>
          <div className="flex rounded-md overflow-hidden mb-2" style={{ border: `1px solid ${C.border}` }}>
            {(['3d', 'dial'] as const).map((v) => (
              <button
                key={v} onClick={() => setView(v)}
                className="flex-1 text-[11px] py-1.5 font-medium"
                style={{ background: view === v ? C.blue : C.card, color: view === v ? '#fff' : C.muted }}
              >{v === '3d' ? '3D Orbit' : 'Dial'}</button>
            ))}
          </div>

          {view === '3d' ? (
            <div
              onPointerDown={onGizmoPointerDown} onPointerMove={onGizmoPointerMove} onPointerUp={onGizmoPointerUp}
              onWheel={onGizmoWheel}
              className="relative mb-2 mx-auto" style={{ width: 220, height: 190, cursor: 'grab', touchAction: 'none' }}
            >
              <canvas ref={backCanvasRef} width={220} height={190} className="absolute inset-0 pointer-events-none" />
              <canvas ref={frontCanvasRef} width={220} height={190} className="absolute inset-0 pointer-events-none" />
            </div>
          ) : (
            <div className="flex justify-center mb-2">
              <svg width={180} height={180} viewBox="-90 -90 180 180">
                {AZIMUTH_BUCKETS.map((b, i) => {
                  const [x0, y0] = azToXY(b.deg - 22.5, 84), [x1, y1] = azToXY(b.deg + 22.5, 84)
                  const [xi0, yi0] = azToXY(b.deg - 22.5, 36), [xi1, yi1] = azToXY(b.deg + 22.5, 36)
                  return (
                    <path
                      key={b.deg}
                      d={`M ${xi0} ${yi0} L ${x0} ${y0} A 84 84 0 0 1 ${x1} ${y1} L ${xi1} ${yi1} A 36 36 0 0 0 ${xi0} ${yi0} Z`}
                      fill={i === azIdx ? C.blueSoft : C.card}
                      stroke={i === azIdx ? C.blue : C.border}
                      onClick={() => setAzDeg(b.deg)}
                      style={{ cursor: 'pointer' }}
                    />
                  )
                })}
                <circle r={11} fill={C.borderLt} />
                <polygon points="-6,9 6,9 0,20" fill={C.borderLt} />
                <circle cx={azToXY(azDeg, 60)[0]} cy={azToXY(azDeg, 60)[1]} r={8} fill={ACCENT2} stroke="#fff" strokeWidth={1.5} />
              </svg>
            </div>
          )}

          {/* elevation */}
          <div className="flex gap-1 mb-2">
            {ELEVATION_BUCKETS.map((b, i) => (
              <button
                key={b.deg} onClick={() => setElDeg(b.deg)}
                className="flex-1 text-[10px] py-1 rounded"
                style={{ background: i === elIdx ? C.blue : C.card, color: i === elIdx ? '#fff' : C.muted, border: `1px solid ${i === elIdx ? C.blue : C.border}` }}
              >{ELEVATION_SHORT_LABELS[i]}</button>
            ))}
          </div>

          {/* zoom + ECU */}
          <div className="flex gap-1 mb-2">
            {DISTANCE_BUCKETS.map((b, i) => (
              <button
                key={b.zoom} onClick={() => { setZnIdx(i); setExtraPrompt((p) => p.replace(/,?\s*extreme close-up/ig, '').trim()) }}
                className="flex-1 text-[10px] py-1.5 rounded"
                style={{ background: i === znIdx && !isEcu ? C.blue : C.card, color: i === znIdx && !isEcu ? '#fff' : C.muted, border: `1px solid ${i === znIdx && !isEcu ? C.blue : C.border}` }}
              >{b.phrase}</button>
            ))}
            <button
              onClick={() => { setZnIdx(0); if (!/extreme close-up/i.test(extraPrompt)) setExtraPrompt((p) => (p.trim() ? `${p.trim()}, extreme close-up` : 'extreme close-up')) }}
              className="flex-1 text-[10px] py-1.5 rounded font-semibold"
              style={{ background: isEcu ? C.amber : C.card, color: isEcu ? '#1a1206' : C.muted, border: `1px solid ${isEcu ? C.amber : C.border}` }}
            >ECU</button>
          </div>
        </div>
      </div>

      {/* live prompt preview */}
      <div className="rounded px-2 py-1.5 mb-2 text-[10px] font-mono truncate" style={{ background: C.elev, color: ACCENT2, border: `1px solid ${C.border}` }} title={prompt}>
        {prompt}
      </div>

      {/* seed */}
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[10px]" style={{ color: C.muted }}>Seed</span>
        <input
          type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)}
          className="flex-1 text-[11px] rounded px-2 py-1"
          style={{ background: C.card, color: C.text, border: `1px solid ${C.border}` }}
        />
        <button
          onClick={() => setRandomizeSeed((r) => !r)} title="Randomize seed each generation"
          className="h-6 w-6 flex items-center justify-center rounded"
          style={{ background: randomizeSeed ? C.blue : C.card, color: randomizeSeed ? '#fff' : C.muted, border: `1px solid ${randomizeSeed ? C.blue : C.border}` }}
        ><Shuffle size={12} /></button>
      </div>

      {/* quality mode: fast (4-step) / balanced (8-step) / quality (28-step base) */}
      <div className="mb-3">
        <div className="flex rounded-md overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
          {([
            { key: 'fast', label: 'Fast', hint: '~30s' },
            { key: 'balanced', label: 'Balanced', hint: '~60s' },
            { key: 'quality', label: 'Quality', hint: '~130s' },
          ] as const).map((opt, i) => {
            const active = qualityMode === opt.key
            return (
              <button
                key={opt.key}
                onClick={() => setQualityMode(opt.key)}
                className="flex-1 px-2 py-1.5 text-[11px] font-medium leading-tight"
                style={{
                  background: active ? C.blue : C.card,
                  color: active ? '#fff' : C.muted,
                  borderLeft: i === 0 ? 'none' : `1px solid ${C.border}`,
                }}
              >
                {opt.label}
                <span className="block text-[9px]" style={{ color: active ? 'rgba(255,255,255,0.8)' : C.faint }}>{opt.hint}</span>
              </button>
            )
          })}
        </div>
        <div className="text-[10px] mt-1" style={{ color: C.faint }}>
          {qualityMode === 'fast'
            ? '4-step Lightning — fastest, softest skin'
            : qualityMode === 'balanced'
              ? '8-step Lightning — keeps more skin texture'
              : '28-step base, no distillation — sharpest skin, slowest'}
        </div>
      </div>

      {/* skin-realism LoRA — stacks on any mode; weight scales its strength */}
      <div className="mb-3">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox" checked={useSkin} onChange={(e) => setUseSkin(e.target.checked)}
            className="h-3.5 w-3.5" style={{ accentColor: C.blue }}
          />
          <span className="text-[11px]" style={{ color: C.text }}>Skin realism</span>
          <span className="text-[10px]" style={{ color: C.faint }}>pore-level detail on faces/skin</span>
        </label>
        {useSkin && (
          <div className="flex items-center gap-2 mt-1.5 pl-5">
            <span className="text-[10px]" style={{ color: C.muted }}>Strength</span>
            <input
              type="range" min={0.2} max={1.5} step={0.05} value={skinWeight}
              onChange={(e) => setSkinWeight(parseFloat(e.target.value))}
              className="flex-1" style={{ accentColor: C.blue }}
            />
            <span className="text-[10px] font-mono w-8 text-right" style={{ color: C.text }}>{skinWeight.toFixed(2)}</span>
          </div>
        )}
      </div>

      <button
        onClick={() => void generate()} disabled={!source || busy}
        className="relative w-full overflow-hidden rounded-md px-3 py-2 text-xs font-semibold mb-3 disabled:opacity-40"
        style={{ background: C.blue, color: '#fff' }}
      >
        {busy && genProgress && (
          <div
            className="absolute inset-y-0 left-0"
            style={{ width: `${(genProgress.currentStep / genProgress.totalSteps) * 100}%`, background: 'rgba(255,255,255,0.25)', transition: 'width 0.2s ease' }}
          />
        )}
        <span className="relative">
          {busy
            ? genProgress ? `Generating… step ${genProgress.currentStep}/${genProgress.totalSteps}` : 'Generating…'
            : 'Generate'}
        </span>
      </button>

      {/* result + history — deliberately large, matching the standalone's
         prominent result window (min-height 420px, up to 74vh there). Always
         shown (not just once a result exists) so the user can see where the
         generated image will land, matching the standalone's result frame. */}
      <div className="pt-3" style={{ borderTop: `1px solid ${C.border}` }}>
        <div
          className="relative rounded-md overflow-hidden mb-2 flex items-center justify-center"
          style={{
            background: '#000', minHeight: 320, maxHeight: '60vh',
            border: history.length === 0 ? `1px dashed ${C.borderLt}` : undefined,
          }}
        >
          {current && (
            <img
              src={current.dataUrl} alt="" draggable onDragStart={onResultDragStart}
              style={{ maxWidth: '100%', maxHeight: '60vh', objectFit: 'contain', display: 'block' }}
            />
          )}
          {!current && (
            <span className="text-[11px]" style={{ color: C.faint }}>
              {busy ? 'Generating…' : 'Generated image will appear here'}
            </span>
          )}
          {current?.isMock && (
            <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px]" style={{ background: 'rgba(0,0,0,0.65)', color: C.amber }}>
              Preview &middot; backend not wired yet
            </div>
          )}
          {/* Render-time chip — parked bottom-left, matching the Create canvas. */}
          {current?.renderMs != null && (
            <div
              className="absolute bottom-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums pointer-events-none backdrop-blur-md"
              style={{ background: 'rgba(0,0,0,0.5)', color: 'rgba(255,255,255,0.9)' }}
              title="Render time"
            >
              <Clock size={10} />
              {formatClock(current.renderMs)}
            </div>
          )}
          {history.length > 1 && (
            <>
              <button
                onClick={() => setHistIdx((i) => Math.max(0, i - 1))} disabled={histIdx <= 0}
                className="absolute left-2 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded disabled:opacity-30"
                style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}
              ><ChevronLeft size={18} /></button>
              <button
                onClick={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))} disabled={histIdx >= history.length - 1}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded disabled:opacity-30"
                style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}
              ><ChevronRight size={18} /></button>
              <div className="absolute bottom-2 right-2 px-2 py-1 rounded text-[11px]" style={{ background: 'rgba(0,0,0,0.6)', color: C.text }}>
                {histIdx + 1} / {history.length}
              </div>
            </>
          )}
        </div>
        {history.length > 0 && (
          <>
            <div className="flex gap-1.5 mb-1.5">
              <button
                onClick={inject} disabled={!current}
                className="flex-1 flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[11px] font-semibold disabled:opacity-40"
                style={{ background: C.blue, color: '#fff' }}
              ><Send size={12} />Inject</button>
              <button
                onClick={() => void saveResult()} disabled={!current}
                className="flex-1 flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[11px] disabled:opacity-40"
                style={{ background: C.card, color: C.text, border: `1px solid ${C.border}` }}
                title="Save to Studio Assets (auto-named)"
              ><Save size={12} />Save</button>
            </div>
            {saveStatus && <p className="text-[10px] break-all" style={{ color: C.faint }}>{saveStatus}</p>}
          </>
        )}
      </div>
    </div>
  )
}
