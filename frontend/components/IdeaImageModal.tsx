import { useState } from 'react'
import { useClaudeRun } from '../hooks/use-claude-run'
import { ImageClaudeShell, type ImageClaudeTool } from './ImageClaudeShell'
import { ASPECTS, ASPECT_WORDS, type Aspect } from './RecreateImageModal'

/**
 * "Prompt with Claude" in Image mode, first tab: the user types an idea and Claude
 * (rix-image-prompt skill) turns it into one detailed still-image prompt for Image mode.
 * Text only: nothing is attached and any Image input is cleared, so the result is a new picture.
 */

export type ImageStyle = 'photoreal' | 'cinematic' | 'phone' | '3d' | 'anime' | 'illustrated'
export const IMAGE_STYLES: { id: ImageStyle; label: string; hint: string; text: string }[] = [
  { id: 'photoreal', label: 'Photoreal', hint: 'A natural, true-to-life photograph.',
    text: 'Photoreal: a natural, true-to-life photograph with realistic light and skin.' },
  { id: 'cinematic', label: 'Cinematic', hint: 'A film still: shaped light, shallow focus, a colour grade and fine grain.',
    text: 'Cinematic: a film still with motivated, shaped light, shallow focus, a deliberate colour grade and fine grain.' },
  { id: 'phone', label: 'Phone photo', hint: 'An ordinary phone snapshot: plain real-world light, nothing staged. Least AI-looking.',
    text: 'Phone photo: an ordinary, unposed phone snapshot with plain real-world light (use the rix-lens skill\'s Phone wording).' },
  { id: '3d', label: '3D animated', hint: 'A stylised 3D animated-feature look.',
    text: '3D animated: a stylised 3D animated-feature render, soft global illumination, appealing shapes.' },
  { id: 'anime', label: 'Anime', hint: '2D anime: clean line art and cel shading.',
    text: 'Anime: 2D hand-drawn anime with clean line art, cel shading and painted backgrounds.' },
  { id: 'illustrated', label: 'Illustrated', hint: 'A painted or drawn illustration.',
    text: 'Illustrated: a painted illustration with visible brushwork (pick the medium that suits the idea).' },
]

type Purpose = 'image' | 'first-frame'

export interface IdeaImageBrief {
  idea: string
  style: ImageStyle
  purpose: Purpose
  aspect: Aspect
}

export function buildIdeaImageBrief(b: IdeaImageBrief): string {
  return [
    'Write a still-image prompt for RiX\'s Image mode using the rix-image-prompt skill. My answers are below, so do not ask me anything. Put the finished prompt in RiX\'s prompt box with set_generation_prompt (the prompt text only: no image_path, folder "Image Prompts"). Do not generate anything.',
    '',
    `Idea: ${b.idea.trim()}`,
    `Style: ${IMAGE_STYLES.find(s => s.id === b.style)!.text}`,
    b.purpose === 'first-frame'
      ? 'Use: the first frame of a video (it will go into Video mode next). Follow the skill\'s "First frame" rules.'
      : 'Use: a finished picture on its own.',
    `Canvas: ${ASPECT_WORDS[b.aspect]}. Say it in the first sentence of the prompt. RiX's Image mode is already set to ${b.aspect}.`,
    '',
    'Reply in a few lines: what you added to the idea (subject, place, light) and the one-line Look recipe.',
  ].join('\n')
}

// Kept while the app runs, so switching tabs or closing the window doesn't lose the answers.
let remembered: IdeaImageBrief = { idea: '', style: 'photoreal', purpose: 'image', aspect: '16:9' }

export function IdeaImageModal({ inputImage = null, onClearInput, onSetAspect, onSwitch, onClose }: {
  /** The Image-mode input image: cleared on start, so the result is a new image, not an edit. */
  inputImage?: string | null
  onClearInput?: () => void
  /** Sets Image mode's ratio to the shape picked here. */
  onSetAspect?: (a: Aspect) => void
  onSwitch?: (t: ImageClaudeTool) => void
  onClose: () => void
}) {
  const c = useClaudeRun()
  const [idea, setIdea] = useState(remembered.idea)
  const [style, setStyle] = useState<ImageStyle>(remembered.style)
  const [purpose, setPurpose] = useState<Purpose>(remembered.purpose)
  const [aspect, setAspect] = useState<Aspect>(remembered.aspect)
  remembered = { idea, style, purpose, aspect }

  const prompt = buildIdeaImageBrief({ idea, style, purpose, aspect })
  const prepare = () => {
    if (inputImage) onClearInput?.()
    onSetAspect?.(aspect)
  }

  const fieldCls = 'w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500'
  const labelCls = 'block text-xs font-medium text-zinc-400 mb-1.5'
  const pill = (on: boolean) => `px-3 py-1.5 rounded-lg text-xs border transition-colors ${
    on ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'}`

  return (
    <ImageClaudeShell c={c} title="Image prompt from an idea" active="idea" onSwitch={onSwitch}
      prompt={prompt} canStart={!!idea.trim()} onPrepare={prepare} onClose={onClose}
      followUpPlaceholder="Ask for a change, e.g. make it night, closer on her face, warmer light"
      doneHint="The prompt is in the prompt box. Generate 2-4 versions in Image mode.">
      <p className="text-xs text-zinc-400 leading-relaxed">
        Describe the picture in your own words. Claude fills in the shot, light, colour and texture and writes a detailed prompt for Image mode.
        {inputImage ? ' The Image input is cleared when you start, so you get a brand-new picture.' : ''}
      </p>

      <div>
        <label className={labelCls}>Your idea</label>
        <textarea value={idea} onChange={(e) => setIdea(e.target.value)} rows={4} autoFocus
          placeholder="e.g. a lone astronaut sitting on the hood of an old pickup in the desert at sunset, helmet beside her"
          className={`${fieldCls} resize-none`} />
      </div>

      <div>
        <label className={labelCls}>Style</label>
        <div className="grid grid-cols-3 gap-2">
          {IMAGE_STYLES.map(s => (
            <button key={s.id} type="button" onClick={() => setStyle(s.id)} title={s.hint} className={`${pill(style === s.id)} py-2 text-sm`}>{s.label}</button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">{IMAGE_STYLES.find(s => s.id === style)?.hint}</p>
      </div>

      <div>
        <label className={labelCls}>What is it for?</label>
        <div className="flex gap-2">
          {([['image', 'A picture'], ['first-frame', 'First frame of a video']] as [Purpose, string][]).map(([v, label]) => (
            <button key={v} type="button" onClick={() => setPurpose(v)} className={`flex-1 ${pill(purpose === v)} py-2 text-sm`}>{label}</button>
          ))}
        </div>
        {purpose === 'first-frame' && (
          <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">
            Claude frames it to animate well: a clear subject, a still moment just before the action, and room to move.
          </p>
        )}
      </div>

      <div>
        <label className={labelCls}>Shape</label>
        <div className="flex gap-2">
          {ASPECTS.map(a => (
            <button key={a.id} type="button" onClick={() => setAspect(a.id)} className={`flex-1 ${pill(aspect === a.id)} py-2 text-sm`}>{a.id}</button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">Image mode's ratio is set to this when you start.</p>
      </div>
    </ImageClaudeShell>
  )
}
