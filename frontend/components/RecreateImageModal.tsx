import { useEffect, useState } from 'react'
import { pathToFileUrl } from '../lib/file-url'
import { useClaudeRun } from '../hooks/use-claude-run'
import { LibraryImagePicker } from './LibraryImagePicker'
import { FILE_DND, type LibFile } from './gpm/DownloadsBrowser'
import { GPM_IMAGE_DND_TYPE, saveDataUrlToTempFile, type GpmDndImage } from './gpm/gpm-image-file'
import { imagePathsFromDataTransfer } from '../lib/keyframe-drop'
import { ImageClaudeShell, type ImageClaudeTool } from './ImageClaudeShell'

/**
 * "Prompt with Claude" in Image mode, second tab: the user gives Claude one image they like and
 * Claude (rix-recreate-image skill) writes a text prompt for a NEW image with the same look (light,
 * colour grade, lens, texture, mood), not a copy. The image is never attached to the image model.
 */

export { ImageClaudeTabs, type ImageClaudeTool } from './ImageClaudeShell'

type Closeness = 'close' | 'look'
export type Aspect = '16:9' | '1:1' | '9:16' | '21:9'
export const ASPECTS: { id: Aspect; ratio: number }[] = [
  { id: '16:9', ratio: 16 / 9 }, { id: '1:1', ratio: 1 }, { id: '9:16', ratio: 9 / 16 }, { id: '21:9', ratio: 21 / 9 },
]
export const ASPECT_WORDS: Record<Aspect, string> = {
  '16:9': 'landscape 16:9', '1:1': 'square 1:1', '9:16': 'vertical 9:16', '21:9': 'ultrawide 21:9',
}
const nearestAspect = (r: number): Aspect =>
  ASPECTS.reduce((a, b) => (Math.abs(Math.log(b.ratio / r)) < Math.abs(Math.log(a.ratio / r)) ? b : a)).id

export interface RecreateBrief {
  image: string
  closeness: Closeness
  changes: string
  aspect: Aspect
}

export function buildRecreateBrief(b: RecreateBrief): string {
  return [
    'Write a still-image prompt for RiX\'s Image mode using the rix-recreate-image skill. My answers are below, so do not ask me anything. Put the finished prompt in RiX\'s prompt box with set_generation_prompt (the prompt text only: no image_path, folder "Recreated Looks"). Do not generate anything.',
    '',
    `The image: ${b.image}`,
    'Look at it with inspect_media (frames 1, width 1536). It is for you to study only: it will NOT be attached, the image model sees only your words.',
    b.closeness === 'close'
      ? 'How close: Close recreation. Keep the shot, composition, light, colour grade, lens and texture, and the same kind of subject and place, but make it a new, original picture (a different person of the same general type, fresh details), not a copy.'
      : 'How close: Same look, new scene. Keep only the look (light, colour grade, lens, texture, camera language, mood). The subject and setting are new.',
    `Changes: ${b.changes.trim() || (b.closeness === 'look' ? '(none given: invent a new subject and place that suit this look, and tell me what you chose)' : '(none)')}`,
    `Canvas: ${ASPECT_WORDS[b.aspect]}. Say it in the first sentence of the prompt. RiX's Image mode is already set to ${b.aspect}.`,
    '',
    'Reply in a few lines: what you kept, what you changed or invented, and the one-line Look recipe.',
  ].join('\n')
}

// Kept while the app runs, so switching tabs or closing the window doesn't lose the picture.
let remembered: Omit<RecreateBrief, 'image'> & { image: string | null } = { image: null, closeness: 'close', changes: '', aspect: '16:9' }

export function RecreateImageModal({ inputImage = null, onClearInput, onSetAspect, onSwitch, onClose }: {
  /** The Image-mode input image, if one is loaded: offered as the image to study. */
  inputImage?: string | null
  /** Clears RiX's Image input, so the result is a brand-new image, not an edit of the original. */
  onClearInput?: () => void
  /** Sets Image mode's ratio to the shape picked here. */
  onSetAspect?: (a: Aspect) => void
  onSwitch?: (t: ImageClaudeTool) => void
  onClose: () => void
}) {
  const c = useClaudeRun()
  const [dragOver, setDragOver] = useState(false)
  const [libOpen, setLibOpen] = useState(false)
  const [image, setImage] = useState<string | null>(remembered.image ?? inputImage)
  const [closeness, setCloseness] = useState<Closeness>(remembered.closeness)
  const [changes, setChanges] = useState(remembered.changes)
  const [aspect, setAspect] = useState<Aspect>(remembered.aspect)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  remembered = { image, closeness, changes, aspect }

  // Read the picture's size and pick the nearest Image-mode ratio for it.
  useEffect(() => {
    setSize(null)
    if (!image) return
    let live = true
    const im = new Image()
    im.onload = () => {
      if (!live) return
      setSize({ w: im.naturalWidth, h: im.naturalHeight })
      setAspect(nearestAspect(im.naturalWidth / im.naturalHeight))
    }
    im.src = pathToFileUrl(image)
    return () => { live = false }
  }, [image])

  const prompt = image ? buildRecreateBrief({ image, closeness, changes, aspect }) : ''
  const prepare = () => {
    // The original must not go in as an Image input: that would edit (copy) it.
    if (inputImage) onClearInput?.()
    onSetAspect?.(aspect)
  }
  const pick = async () => {
    const paths = await window.electronAPI.showOpenFileDialog({
      title: 'Select an image',
      filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    })
    if (paths?.[0]) setImage(paths[0])
  }
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const dt = e.dataTransfer
    const gpm = dt.getData(GPM_IMAGE_DND_TYPE)
    if (gpm) {
      try {
        const { name, dataUrl } = JSON.parse(gpm) as GpmDndImage
        void saveDataUrlToTempFile(dataUrl, name).then(setImage).catch(() => {})
      } catch { /* ignore a malformed drag */ }
      return
    }
    const lib = dt.getData(FILE_DND)
    if (lib) {
      try {
        const f = JSON.parse(lib) as LibFile
        if (!f.isVideo && !f.isAudio) setImage(f.path)
      } catch { /* ignore */ }
      return
    }
    const p = imagePathsFromDataTransfer(dt)[0]
    if (p) setImage(p)
  }

  const fieldCls = 'w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500'
  const labelCls = 'block text-xs font-medium text-zinc-400 mb-1.5'
  const pill = (on: boolean) => `px-3 py-1.5 rounded-lg text-xs border transition-colors ${
    on ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'}`

  return (
    <ImageClaudeShell c={c} title="Recreate an image's look" active="recreate" onSwitch={onSwitch}
      prompt={prompt} canStart={!!image} onPrepare={prepare} onClose={onClose}
      followUpPlaceholder="Ask for a change, e.g. warmer grade, make it night, less grain"
      doneHint="The prompt is in the prompt box. Generate 2-4 versions in Image mode.">
            <p className="text-xs text-zinc-400 leading-relaxed">
              Give Claude an image you love. It studies the shot, light, colour grade, lens and texture and writes a text prompt
              for a <span className="text-zinc-200">new</span> image with the same look: not a copy, and no artist, film or brand names.
              The image is never sent to the image model, so any Image input is cleared when you start.
            </p>

            <div className={`rounded-xl border px-3 py-3 space-y-2.5 transition-colors ${dragOver ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.08)]' : 'border-zinc-800 bg-zinc-950/50'}`}
              onDragOver={(e) => { e.preventDefault(); if (!dragOver) setDragOver(true) }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false) }}
              onDrop={onDrop}>
              <div className="text-xs font-medium text-zinc-300">The image</div>
              {image ? (
                <div className="space-y-2">
                  <img src={pathToFileUrl(image)} alt="" className="w-full max-h-64 object-contain rounded-lg border border-zinc-700 bg-black" />
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-500" title={image}>
                      {image.split(/[\\/]/).pop()}{size ? ` · ${size.w}×${size.h}` : ''}
                    </span>
                    <button type="button" onClick={() => setImage(null)} className="px-2 py-1 text-xs text-zinc-500 hover:text-white">Remove</button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500 leading-relaxed">Drop an image here, choose one, or pick it from your library.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void pick()}
                  className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-300 transition-colors">
                  {image ? 'Choose another' : 'Choose image'}
                </button>
                <button type="button" onClick={() => setLibOpen(o => !o)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-300 transition-colors">
                  From library
                </button>
                {inputImage && image !== inputImage && (
                  <button type="button" onClick={() => setImage(inputImage)}
                    className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-300 transition-colors">
                    Use the input image
                  </button>
                )}
              </div>
              {libOpen && (
                <LibraryImagePicker selected={image ? [image] : []}
                  onPick={(p) => { setImage(p); setLibOpen(false) }} onClose={() => setLibOpen(false)} />
              )}
            </div>

            <div>
              <label className={labelCls}>How close?</label>
              <div className="flex gap-2">
                {([['close', 'Close recreation'], ['look', 'Same look, new scene']] as [Closeness, string][]).map(([v, label]) => (
                  <button key={v} type="button" onClick={() => setCloseness(v)} className={`flex-1 ${pill(closeness === v)} py-2 text-sm`}>{label}</button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">
                {closeness === 'close'
                  ? 'Same kind of shot, subject and place, with the same light and grade, but a new person and fresh details.'
                  : 'Only the look carries over: light, colour grade, lens, texture and mood. Describe the new subject below, or let Claude invent one.'}
              </p>
            </div>

            <div>
              <label className={labelCls}>{closeness === 'look' ? 'What should the new image show?' : 'Anything to change? (optional)'}</label>
              <textarea value={changes} onChange={(e) => setChanges(e.target.value)} rows={3}
                placeholder={closeness === 'look'
                  ? 'e.g. an old fisherman mending nets on a pier at dusk. Leave empty and Claude picks something that suits the look.'
                  : 'e.g. make it a woman in her 60s, night instead of dusk, add rain'}
                className={`${fieldCls} resize-none`} />
            </div>

            <div>
              <label className={labelCls}>Shape of the new image</label>
              <div className="flex gap-2">
                {ASPECTS.map(a => (
                  <button key={a.id} type="button" onClick={() => setAspect(a.id)} className={`flex-1 ${pill(aspect === a.id)} py-2 text-sm`}>{a.id}</button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">Picked to match the image. Image mode's ratio is set to this when you start.</p>
            </div>

    </ImageClaudeShell>
  )
}
