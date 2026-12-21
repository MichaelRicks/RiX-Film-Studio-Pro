import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Loader2, Sparkles, X } from 'lucide-react'
import { pathToFileUrl } from '../lib/file-url'
import { getLoraCard, setLoraCard, type LoraCard } from '../lib/lora-cards'

/**
 * "Prompt with Claude": turns a short idea (+ the reference image, if any) into a brief and
 * opens it, prefilled, in Claude Desktop's Code tab. Claude runs in the user's OWN Claude app
 * on their own plan (no API keys / per-call billing). It looks at the image through the RiX MCP
 * server, writes a multi-shot prompt (rix-prompt skill) and puts it in the prompt box with
 * set_generation_prompt. The user presses Send in Claude, then comes back to review it.
 */

// 1 = a single continuous shot (reference sheets only; rix-ingredients-prompt has a single-shot mode)
type ShotCount = 1 | 2 | 3 | 4
// 'first-frame': the image is the opening frame. 'sheet': a character/prop/location reference
// sheet used only as an ingredient (rix-ingredients-prompt skill), never shown or animated.
type ImageKind = 'first-frame' | 'sheet'

// Visual look, handled by the rix-lens skill. 'natural' adds nothing (plain rix-prompt wording);
// 'cinematic' adds lens character with soft readable light; 'blockbuster' adds the full lens +
// hard-light lock. Flare is a separate switch.
// 'keep' only exists in Revise mode: leave whatever look the prompt already has alone.
type Look = 'keep' | 'natural' | 'cinematic' | 'blockbuster' | 'phone'
const KEEP_LOOK = { id: 'keep' as Look, label: 'Keep', hint: 'Leave the look the prompt already has as it is.' }
const LOOKS: { id: Look; label: string; hint: string }[] = [
  { id: 'natural', label: 'Natural', hint: 'Plain, realistic light. Best for dialogue and groups.' },
  { id: 'cinematic', label: 'Cinematic', hint: 'Film lens look (oval bokeh, shallow focus, grain) with soft, readable light.' },
  { id: 'blockbuster', label: 'Blockbuster', hint: 'Film lens look with hard light, rim light and deep shadow.' },
  { id: 'phone', label: 'Phone', hint: 'Handheld phone-video look: plain, unflattering real-world light, no lens effects. For realism that must not look AI.' },
]

// Style: what the video is drawn as. 'photoreal' adds nothing (rix-prompt is live action by default);
// the others replace any photographic wording, and the Look row (lens/film looks) is hidden for them.
// 'keep' only exists in Revise mode.
type VideoStyle = 'keep' | 'photoreal' | '3d' | 'anime' | 'illustrated' | 'stop-motion'
const KEEP_STYLE = { id: 'keep' as VideoStyle, label: 'Keep', hint: 'Leave the style the prompt already has as it is.', text: '' }
const STYLES: { id: VideoStyle; label: string; hint: string; text: string }[] = [
  { id: 'photoreal', label: 'Photoreal', hint: 'Live action, like real camera footage.', text: 'photoreal live-action footage' },
  { id: '3d', label: '3D animated', hint: 'A stylised 3D animated-feature look.',
    text: 'stylised 3D animated feature: appealing simplified shapes, soft global illumination, clean materials' },
  { id: 'anime', label: 'Anime', hint: '2D hand-drawn anime: clean line art, cel shading, painted backgrounds.',
    text: '2D hand-drawn anime: clean line art, flat cel shading, painted backgrounds' },
  { id: 'illustrated', label: 'Illustrated', hint: 'A moving painting: visible brushwork and painted texture.',
    text: 'animated painterly illustration: visible brushwork, painted texture, soft painted light' },
  { id: 'stop-motion', label: 'Stop-motion', hint: 'Handmade clay or puppet animation on a miniature set.',
    text: 'stop-motion clay animation: handmade clay figures with fingerprint texture, a miniature handmade set, slightly stepped motion' },
]
const isDrawnStyle = (s: VideoStyle) => s !== 'keep' && s !== 'photoreal'

// Lens: framing and depth of field, written as plain visible effects. Tested 2026-12-09 on LTX 2.5
// (two seeds): bare "135mm" / "T1.4" did nothing, described wording worked. LTX's default is
// already wide and deep, so 'close' is the strong one. 'auto' adds nothing; 'keep' is Revise only.
type Lens = 'keep' | 'auto' | 'wide' | 'medium' | 'close'
const KEEP_LENS = { id: 'keep' as Lens, label: 'Keep', hint: 'Leave the framing the prompt already has as it is.' }
const LENSES: { id: Lens; label: string; hint: string; words: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'Claude frames each shot to suit the scene.', words: '' },
  { id: 'wide', label: 'Wide 24mm', hint: 'Subject small in frame, whole setting sharp. Close to LTX\'s own default, so the change is mild.',
    words: 'Wide 24mm lens stopped down: the subject is small in the frame, deep focus, the whole setting sharp and stretching far behind them.' },
  { id: 'medium', label: 'Medium 50mm', hint: 'Waist-up framing, background softly out of focus.',
    words: 'Normal 50mm lens: waist-up framing, moderate depth of field, the background softly out of focus but still readable.' },
  { id: 'close', label: 'Close 85mm', hint: 'Tight head-and-shoulders, very shallow focus, squashed background and big blurred lights. The strongest effect.',
    words: 'Long 85mm lens wide open: tight on the subject\'s head and shoulders, very shallow focus with only the eyes sharp, the background compressed close behind them and dissolving into large soft blurred circles of light.' },
]

export interface PromptBrief {
  // 'new' writes a fresh prompt; 'revise' changes the prompt already in the box and keeps the rest.
  mode: 'new' | 'revise'
  change: string
  resultVideoPath: string | null
  lookAtResult: boolean
  imagePath: string | null
  imageKind: ImageKind
  // The sheet is attached as the Ingredients IC-LoRA reference (IC-LoRA mode), not as a first frame.
  ingredients: boolean
  idea: string
  shots: ShotCount
  dialogue: boolean
  style: VideoStyle
  look: Look
  // Lens flare strength 0 to 1 (0 = off), set with a slider.
  flare: number
  lens: Lens
  existingPrompt: string
  // Clip length in seconds for quick test renders (null = let Claude choose).
  seconds: number | null
  // The user removed the first-frame image in this window: the prompt must stand on text alone.
  imageRemoved: boolean
  // Coverage preset (new prompts only, never reference sheets): wide, medium and close-up of one
  // scene in one 10-second render, with a set map. See the Coverage section of rix-prompt.
  coverage: boolean
  // The user's shot sizes for Coverage. null = not picked yet: text alone then uses the default
  // order, while a first-frame image waits for the user to say what size it is.
  coverageOrder: CoverageOrder | null
  // LoRAs selected in Create, with the user's character card for each (trigger word, looks).
  characterLoras: CharacterLora[]
}

export interface CharacterLora extends LoraCard { ref: string; name: string; scale: number }

/** Tell Claude who the selected LoRA draws, so it writes that person instead of inventing one. */
function characterLines(brief: PromptBrief): string[] {
  return brief.characterLoras.flatMap(l => {
    const trigger = l.trigger.trim()
    const desc = l.description.trim()
    return [
      '',
      `Character LoRA selected: "${l.name}" at strength ${l.scale.toFixed(2)}. It draws one specific character, so the main character of this prompt IS that character: never invent a different person, and add no other main character unless my idea asks for one. Follow the "Character LoRA" section of the skill.`,
      trigger
        ? `Trigger word: ${trigger}. Use it as the character's name at their first mention in EVERY shot, written exactly like that (for example "${trigger}, a woman in her early thirties..."), never with @ or quotes around it.`
        : 'No trigger word was given: refer to the character plainly and consistently in every shot.',
      desc
        ? `What the character looks like (use these words in every shot, ${brief.mode === 'revise' ? 'replace any description in the prompt that contradicts them, ' : ''}and add nothing that contradicts them): ${desc}`
        : 'No description was given: keep the character\'s appearance words few and plain (age, build, clothing) and let the LoRA supply the face. Do not invent hair colour, eye colour, scars or other distinctive features.',
      ...(l.imagePath ? [`Reference photo of this character (look at it with inspect_media and describe what you see, in the same words every shot): ${l.imagePath}`] : []),
    ]
  })
}

const LENGTHS = [5, 6, 8, 10] as const
const DEFAULT_SECONDS = 5
const COVERAGE_SECONDS = 10

export type ShotSize = 'wide' | 'medium' | 'closeup'
export type CoverageOrder = [ShotSize, ShotSize, ShotSize]
const SHOT_SIZES: { id: ShotSize; label: string; words: string }[] = [
  { id: 'wide', label: 'Wide', words: 'wide' },
  { id: 'medium', label: 'Medium', words: 'medium' },
  { id: 'closeup', label: 'Close-up', words: 'close-up' },
]
/** The order suggested once shot 1's size is known. The user can change shots 2 and 3. */
const SUGGESTED_ORDER: Record<ShotSize, CoverageOrder> = {
  wide: ['wide', 'medium', 'closeup'],
  medium: ['medium', 'closeup', 'medium'],
  closeup: ['closeup', 'medium', 'closeup'],
}
function coverageOrderOf(brief: PromptBrief): CoverageOrder | null {
  return brief.coverageOrder ?? (brief.imagePath ? null : SUGGESTED_ORDER.wide)
}
const sizeWords = (v: ShotSize) => SHOT_SIZES.find(x => x.id === v)!.words
/** What in this order has had little or no testing, in words for the person choosing it. */
function orderNotes(order: CoverageOrder, hasImage: boolean, dialogue: boolean): string[] {
  const notes: string[] = []
  if (order[0] !== 'wide' && order.slice(1).includes('wide')) {
    notes.push(`Experimental: a wide after a ${sizeWords(order[0])} ${hasImage ? 'start frame' : 'opening'} makes the model invent much more of the people and the room, so they may not match.`)
  } else if (!hasImage && order[0] !== 'wide') {
    notes.push('Experimental: starting close from text hides much of the room from the first shot.')
  }
  const speaking = order.filter(v => v !== 'wide').length
  if (dialogue && speaking === 0) notes.push('Wides stay silent, so this order has no room for dialogue.')
  else if (dialogue && speaking === 1) notes.push('Wides stay silent, so only one shot can carry a line.')
  return notes
}

/** Most shots that still read at a given length (about 2.5 s or more per shot). */
function maxShotsFor(seconds: number | null): ShotCount {
  if (seconds == null) return 4
  if (seconds <= 6) return 2
  if (seconds <= 8) return 3
  return 4
}

/** Coverage never applies to a revision or a reference sheet. */
function usesCoverage(brief: PromptBrief): boolean {
  return brief.coverage && brief.mode === 'new' && !(brief.imageKind === 'sheet' && !!brief.imagePath)
}

function lengthLines(brief: PromptBrief): string[] {
  const s = brief.seconds
  if (s == null) return []
  if (usesCoverage(brief)) {
    return [`Length: ${s} seconds total. Share the time according to my shot order and where the lines fall, as the Coverage section describes; a silent wide stays brief. Tell me to set the duration to ${s} s, with 540p and DFR on.`]
  }
  return brief.mode === 'revise'
    ? [`Length: make it a ${s}-second clip. Fit the prompt to ${s} seconds: cut or merge shots and trim actions so everything finishes in time, at most ${maxShotsFor(s)} shots. This overrides keeping the shot count. Tell me to set the duration to ${s} s.`]
    : [`Length: ${s} seconds total. Fit every shot into ${s} seconds, about ${(s / Math.min(brief.shots, maxShotsFor(s))).toFixed(1)} s per shot, with actions small enough to finish in that time. Tell me to set the duration to ${s} s.`]
}

/** Plain words for the flare slider, so rix-lens knows how strong to make it. */
function flareWords(v: number): string {
  if (v <= 0) return 'off'
  const pct = Math.round(v * 100)
  if (v <= 0.3) return `${pct}% strength: a barely visible, very faint streak off one light source`
  if (v <= 0.6) return `${pct}% strength: a thin, faint streak off one light source (keep it off face close-ups)`
  if (v <= 0.85) return `${pct}% strength: a clearly visible streak off one light source, no blowout (keep it off face close-ups)`
  return `${pct}% strength: a bold, bright streak off one light source, the strongest you can write without washing out the frame (keep it off face close-ups)`
}

/** The style lines shared by both modes. 'keep' (Revise only) and a new photoreal prompt add nothing. */
function styleLines(brief: PromptBrief, sheet: boolean): string[] {
  if (brief.style === 'keep') return []
  const revise = brief.mode === 'revise'
  const text = STYLES.find(s => s.id === brief.style)!.text
  // A style switch in Revise is a fresh rewrite (buildRestyleBrief): the old prompt's descriptions
  // carry its style, so they must not survive in any shot.
  const otherWords = STYLES.filter(s => s.id !== brief.style && s.id !== 'photoreal').map(s => `"${s.text}"`).join('; ')
  const switchLines = revise ? [
    `Use no wording of any other style anywhere, including these phrases and anything like them: ${otherWords}; also "animated", "cartoon", "stylised", "CG", "render", "Pixar-like", "cel", "clay", "illustration" and big-eyes or simplified character design. Describe every character, outfit, material and light in the new style's own terms.`,
  ] : []
  if (brief.style === 'photoreal') {
    if (!revise) return []
    return [
      'Style: photoreal live-action footage, as if filmed with a real camera. Open the prompt with "Photoreal live-action footage." and restate it at the start of every shot.',
      ...switchLines,
      'Write real people with natural skin texture and real proportions, real fabric, real materials and real-world light.',
      'Give each person an ordinary, specific real face, like a casting description (for example "a narrow face, thick dark eyebrows, a slightly crooked nose, a few small acne marks"). Never use cute-coded features, which LTX draws as an animated character: big, large, bright or warm eyes, freckles, a small, rounded or button nose, rosy cheeks, a round face, a cheerful face. Avoid the cute framing too: no tight close-up of a face peering straight into the lens.',
      'Cartoon acting also makes LTX draw a cartoon, so rewrite it as a live-action actor would play it: no squeaky, cartoonish or exaggerated voices, no big grins, mugging or comic-relief catchphrases, no cute or chibi character design. Keep the dialogue\'s meaning but make the delivery and wording natural and grounded. Cast a child or teen character as a real young actor and say so ("a teenage boy, a real young actor").',
      ...(brief.imagePath && !sheet ? ['If the first-frame image is not photoreal, tell me plainly in your reply: the video will keep the image\'s style whatever the prompt says, so I need a photoreal first frame.'] : []),
    ]
  }
  return [
    `Style: ${text}. Open the prompt with this style and restate it in the same words at the start of every shot. Keep the skill's rules for motion, anatomy and sound, but write no photoreal, realistic-skin, film-grain, lens-brand or camera wording that fights the style.`,
    ...switchLines.map(l => l.replace(/; also "animated".*?design\./, '; also "photoreal", "live-action", "realistic skin", "film grain" and any other style\'s wording.')),
    ...(brief.imagePath
      ? [sheet
        ? 'Draw the sheet\'s character, props and place in this style; keep their design, colours and costume.'
        : 'The first-frame image sets the look of the video, and LTX carries on its style. Describe it as it is in shot 1. If the image is not already in this style, tell me in your reply so I can make a matching first frame.']
      : []),
  ]
}

/** The look lines shared by both modes. 'keep' (Revise only) adds nothing. Drawn styles skip them. */
function lookLines(brief: PromptBrief, sheet: boolean): string[] {
  if (brief.look === 'keep' || isDrawnStyle(brief.style)) return []
  if (brief.look === 'natural') {
    return brief.mode === 'revise'
      ? ['Look: Natural. Remove any lens, bokeh, film-grain, flare or hard-light wording and keep plain, realistic light.']
      : []
  }
  if (brief.look === 'phone') {
    return [
      `Look: Phone. Use the rix-lens skill's PHONE look lock (no lens, flare or film wording) and restate it in the same words in every shot${brief.mode === 'revise' ? ', replacing any look wording already in the prompt' : ''}.`,
      ...(brief.imagePath && !sheet ? ['The first-frame image’s own light and framing win: describe them as they are in shot 1.'] : []),
    ]
  }
  return [
    `Look: ${brief.look === 'cinematic' ? 'Cinematic' : 'Blockbuster'}. Use the rix-lens skill to build the look lock and restate it in the same words in every shot${brief.mode === 'revise' ? ', replacing any look wording already in the prompt' : ''}. Flare (scale 0 to 1, see the flare strength section of rix-lens): ${flareWords(brief.flare)}.`,
    ...(brief.imagePath && !sheet ? ['The first-frame image\'s own light and framing win: describe them as they are in shot 1 and add the look from the first cut.'] : []),
  ]
}

/** Framing and depth wording, restated word for word in every shot. Coverage sets its own sizes. */
function lensLines(brief: PromptBrief, sheet: boolean): string[] {
  if (brief.lens === 'keep' || usesCoverage(brief)) return []
  if (brief.lens === 'auto') {
    return brief.mode === 'revise'
      ? ['Lens: Auto. Remove any lens, focal-length or depth-of-field wording and let each shot be framed to suit the scene.']
      : []
  }
  const words = LENSES.find(l => l.id === brief.lens)!.words
  const where = sheet ? 'in the "Generated video:" part' : 'in every shot, after the subject description'
  return [
    `Lens: put this sentence ${where}, word for word (write the subject's name or description in place of "the subject" if that reads better, but keep every effect): "${words}"${brief.mode === 'revise' ? ' Replace any lens, focal-length or depth-of-field wording already in the prompt.' : ''}`,
    'Describe the lens only by these visible effects; never add bare focal lengths or T-stops on their own, the model ignores them.',
    ...(brief.lens === 'close' ? ['A long lens tends to make the camera push in: say the camera holds still in each shot unless my idea asks for a move.'] : []),
    ...(brief.imagePath && !sheet ? ['The first-frame image\'s own framing wins in shot 1: describe it as it is there and use the lens sentence from the first cut.'] : []),
  ]
}

/**
 * Revise with a new style: editing the old prompt keeps its style in every description (a 3D prompt
 * revised to Photoreal rendered half-toon), while a fresh prompt came out clean. So take only the
 * story from the old prompt and write a new one in the new style.
 */
function buildRestyleBrief(brief: PromptBrief): string {
  const sheet = brief.imageKind === 'sheet' && !!brief.imagePath
  const styleName = STYLES.find(s => s.id === brief.style)!.label
  return [
    sheet
      ? `Write a brand-new RiX video prompt in a new style (${styleName}) with the rix-ingredients-prompt skill, in its "Reference sheet: ... Generated video: ..." format with its panel check, then put it in RiX's prompt box with set_generation_prompt.`
      : `Write a brand-new RiX video prompt in a new style (${styleName}) with the rix-prompt skill, then put it in RiX's prompt box with set_generation_prompt.`,
    '',
    'The old prompt is below. Do NOT edit it and do not reuse its sentences: its descriptions of faces, bodies, proportions, materials, light and acting carry the old style. Take from it only the story:',
    '- who is in it: their role, rough age and gender, and outfit items and colours. NOT their face or features: the old face was designed for the old style, so write a brand-new face (see below)',
    '- the place and time of day',
    '- what happens, in order, and the camera framing and moves',
    '- the dialogue: keep its meaning; the wording may change to suit the new style',
    '- the sound, the shot count and the length',
    'Then write every sentence fresh in the new style, following the skill\'s recipe as for a new prompt.',
    '',
    'Old prompt:',
    brief.existingPrompt.trim(),
    '',
    ...(brief.change.trim() ? [`Also change: ${brief.change.trim()}`] : []),
    ...(brief.imagePath
      ? [sheet
        ? `Reference sheet (look at it with inspect_media): ${brief.imagePath}`
        : `First-frame image (look at it with inspect_media): ${brief.imagePath}. Shot 1 starts on it.`]
      : []),
    ...(brief.imageRemoved
      ? ['The first-frame image has been removed: the video starts from text alone, so describe the character and the setting fully in words.']
      : []),
    ...(brief.lookAtResult && brief.resultVideoPath
      ? [`The video the old prompt produced is at ${brief.resultVideoPath}. It is in the OLD style: look at it with inspect_media only for what happens and the timing, never for how anything looks.`]
      : []),
    ...styleLines(brief, sheet),
    ...(isDrawnStyle(brief.style) ? [] : lookLines(brief, sheet)),
    ...lensLines(brief, sheet),
    ...(brief.look === 'keep' && brief.lens === 'keep' ? ['Keep the old prompt\'s framing and depth of field, written as visible effects in the new style.'] : []),
    ...lengthLines(brief),
    ...characterLines(brief),
    '',
    'Keep the whole prompt under 4500 characters (the LTX API refuses over 5000).',
    'Reply in one or two lines: what you kept from the story and what changed with the style, then the shot count and the duration to set. Do not generate anything.',
  ].join('\n')
}

function buildReviseBrief(brief: PromptBrief): string {
  if (brief.style !== 'keep') return buildRestyleBrief(brief)
  const sheet = brief.imageKind === 'sheet' && !!brief.imagePath
  return [
    'Revise the existing RiX video prompt below. Follow the rix-prompt skill\'s recipe (or, for a reference-sheet prompt, rix-ingredients-prompt\'s "Reference sheet: ... Generated video: ..." format and its panel check, converting an older two-heading prompt to it). Change ONLY what I ask for. Keep every other word, shot, line of dialogue and detail exactly as written, and keep the shot count unless I ask otherwise. Then put the COMPLETE revised prompt in RiX\'s prompt box with set_generation_prompt.',
    '',
    'Current prompt:',
    brief.existingPrompt.trim(),
    '',
    `What to change: ${brief.change.trim() || '(only the style, below)'}`,
    ...(brief.imagePath ? [`Reference image (look at it with inspect_media if it helps): ${brief.imagePath}`] : []),
    ...(brief.imageRemoved
      ? ['The first-frame image has been removed: the video now starts from text alone. Rewrite shot 1, and anything else that relied on the image, so the character (face, hair, build, clothing) and the setting are fully described in words.']
      : []),
    ...(brief.lookAtResult && brief.resultVideoPath
      ? [`The video this prompt just produced is at ${brief.resultVideoPath}. Look at a few frames with inspect_media and use what you see to fix real problems (warped hands, flat light, wrong framing). The prompt above is still the source of truth for what I intended.`]
      : []),
    ...styleLines(brief, sheet),
    ...lookLines(brief, sheet),
    ...lensLines(brief, sheet),
    ...lengthLines(brief),
    ...characterLines(brief),
    '',
    'Keep the whole revised prompt under 4500 characters (the LTX API refuses over 5000).',
    'Reply in one or two lines: what you changed, and the duration to set. Do not generate anything.',
  ].join('\n')
}

function coverageShotLines(brief: PromptBrief): string {
  const order = coverageOrderOf(brief) ?? SUGGESTED_ORDER.wide
  const list = order.map((v, i) => `${i + 1}. ${sizeWords(v)}${i === 0 && brief.imagePath ? ' (this is the first-frame image; I have labelled its size)' : ''}`).join(', ')
  return `Shots: 3, as Coverage. Follow the "Coverage" section of the rix-prompt skill. My shot order, which you must use exactly (never add, drop, move or resize a shot): ${list}. Each new shot is a hard cut. Include the set map and consistent screen direction.`
}

export function buildPromptBrief(brief: PromptBrief): string {
  if (brief.mode === 'revise') return buildReviseBrief(brief)
  const sheet = brief.imageKind === 'sheet' && !!brief.imagePath
  const lines = [
    sheet
      ? 'Write a video prompt for RiX with the rix-ingredients-prompt skill, then put it in RiX\'s prompt box with set_generation_prompt.'
      : 'Write a multi-shot video prompt for RiX with the rix-prompt skill, then put it in RiX\'s prompt box with set_generation_prompt.',
    '',
    brief.imagePath
      ? sheet
        ? brief.ingredients
          ? `Reference sheet (look at it with inspect_media, width 1280 or more): ${brief.imagePath}
It is attached to the Ingredients IC-LoRA as an appearance reference ONLY. Follow the "Ingredients IC-LoRA" section of the skill. Use the exact two-part format "Reference sheet: ... Generated video: ..." and do the panel check: show nothing on screen that has no panel, and tell me what panel is missing. The sheet may mix character, outfit, location and prop panels: take from each only what my idea needs. The video is a NEW scene: never show, copy or animate the sheet, its layout, borders, labels or its poses.`
          : `Reference sheet (look at it with inspect_media). It is an ingredient only: the video is a NEW scene that borrows the character, props and place from it. Never show or animate the sheet or its panels: ${brief.imagePath}`
        : `Reference image (it becomes the first frame; look at it with inspect_media): ${brief.imagePath}`
      : 'Reference image: none. Write the prompt from the idea alone.',
    `Idea: ${brief.idea.trim() || (sheet ? '(none given: write one simple, quiet action for this character in the sheet\'s own setting, using only what is on the sheet)' : '(none given: pick a simple, fitting scene from the image)')}`,
    usesCoverage(brief)
      ? coverageShotLines(brief)
      : brief.shots === 1
      ? sheet
        ? 'Shots: 1. Use the SINGLE-shot mode of rix-ingredients-prompt: one continuous shot, one camera, no cuts.'
        : 'Shots: 1, one continuous shot. Write it as one shot with no cuts and no "Shot 1:" label: one camera, one framing, at most one slow camera move. Follow the skill\'s rules for describing the subject, motion, anatomy, dialogue and sound, but ignore its multi-shot and cutting rules. Keep the action to one or two simple beats that fit the length.'
      : `Shots: ${brief.shots}`,
    brief.dialogue
      ? usesCoverage(brief)
        ? 'Dialogue: short spoken lines, at most one per shot and two in total, none in a wide. If my order leaves too few shots for the lines, tell me instead of changing the order.'
        : 'Dialogue: include a few short spoken lines if they suit the scene.'
      : 'Dialogue: none. Sound and ambience only.',
    ...styleLines(brief, sheet),
    ...lookLines(brief, sheet),
    ...lensLines(brief, sheet),
    ...characterLines(brief),
    // A new prompt starts clean: the old prompt-box text is never passed along, so nothing from the
    // previous scene (place, outfit, action, dialogue) leaks into it. Revise mode is for building on it.
    '',
    'This is a fresh prompt. Use only the image and the idea above; do not reuse anything from earlier prompts or conversations.',
    ...lengthLines(brief),
    '',
    'Keep the whole prompt under 4500 characters (the LTX API refuses over 5000).',
    'Write it, call set_generation_prompt, then tell me the shot count and the duration to set. Do not generate anything.',
  ]
  return lines.join('\n')
}

interface Run {
  runId: string
  sessionId?: string
  phase: 'running' | 'done' | 'error'
  lines: string[]
  reply: string
}

type McpStatus = Awaited<ReturnType<typeof window.electronAPI.mcpGetStatus>>
type ConnectStatus = Awaited<ReturnType<typeof window.electronAPI.claudeConnectStatus>>

export function PromptWithClaudeModal({ imagePath, existingPrompt, lastVideoPath, ingredients = false, onRemoveImage, onPickSeconds, loras, onClose }: {
  imagePath: string | null
  /** Clears the first-frame image in RiX too, so the next generation starts from text alone. */
  onRemoveImage?: () => void
  /** Sets RiX's Duration to the clip length picked here. */
  onPickSeconds?: (seconds: number) => void
  /** LoRAs selected in Create (refs relative to the models folder): Claude is told who they draw. */
  loras?: { ref: string; name: string; scale: number }[]
  /** IC-LoRA mode with Ingredients: the image is a reference sheet, never a first frame. */
  ingredients?: boolean
  existingPrompt: string
  /** The video the last generation made, so Revise mode can let Claude look at the result. */
  lastVideoPath?: string | null
  onClose: () => void
}) {
  const [status, setStatus] = useState<McpStatus | null>(null)
  const [conn, setConn] = useState<ConnectStatus | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [auth, setAuth] = useState<{ cliFound: boolean; loggedIn: boolean } | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const [followUp, setFollowUp] = useState('')
  const [brief, setBrief] = useState<PromptBrief>({
    mode: existingPrompt.trim() ? 'revise' : 'new', change: '',
    resultVideoPath: lastVideoPath ?? null, lookAtResult: !!lastVideoPath,
    imagePath, imageKind: ingredients ? 'sheet' : 'first-frame', ingredients, idea: '', shots: ingredients ? 1 : 2, dialogue: true,
    style: existingPrompt.trim() ? 'keep' : 'photoreal',
    look: existingPrompt.trim() ? 'keep' : 'natural', flare: 0, lens: existingPrompt.trim() ? 'keep' : 'auto', existingPrompt,
    // A new prompt starts at 5 seconds; a revision keeps the current length.
    seconds: existingPrompt.trim() ? null : DEFAULT_SECONDS, imageRemoved: false, coverage: false, coverageOrder: null,
    characterLoras: (loras ?? []).map(l => ({ ...l, ...getLoraCard(l.ref) })),
  })
  const set = <K extends keyof PromptBrief>(k: K, v: PromptBrief[K]) => setBrief(b => ({ ...b, [k]: v }))

  const refreshStatus = useCallback(() => {
    void window.electronAPI.mcpGetStatus().then(setStatus).catch(() => {})
    void window.electronAPI.claudeConnectStatus().then(setConn).catch(() => {})
  }, [])
  // The sign-in check starts a process, so it runs once and after sign-in, not on the 3 s poll.
  const refreshAuth = useCallback(() => {
    void window.electronAPI.claudeAuthStatus().then(setAuth).catch(() => {})
  }, [])
  useEffect(() => { refreshAuth() }, [refreshAuth])
  const signIn = async () => {
    setSigningIn(true)
    setError(null)
    try {
      const r = await window.electronAPI.claudeAuthLogin()
      if (!r.success) setError(r.error)
    } finally {
      setSigningIn(false)
      refreshAuth()
    }
  }
  useEffect(() => {
    refreshStatus()
    const t = setInterval(refreshStatus, 3000)
    return () => clearInterval(t)
  }, [refreshStatus])

  const connected = !!conn?.mcpRegistered && !!conn?.skillInstalled
  const ready = !!status?.running && connected
  // Background runs also need Claude Code signed in on its own (Claude Desktop's login isn't shared).
  const canRunHere = ready && !!auth?.loggedIn

  const connect = async (updateSkill = false) => {
    setConnecting(true)
    setError(null)
    try {
      const r = await window.electronAPI.claudeConnect({ updateSkill })
      if (!r.success) setError(r.error)
    } finally {
      setConnecting(false)
      refreshStatus()
    }
  }

  // Always the LIVE prompt box text: after a revision lands, a second revision must build on it.
  const prompt = useMemo(() => buildPromptBrief({ ...brief, existingPrompt }), [brief, existingPrompt])

  // Progress from the background Claude run (see electron/mcp/claude-runner.ts).
  useEffect(() => window.electronAPI.onClaudeRunEvent((e) => {
    // The saved login can expire mid-run: check again so the sign-in box shows.
    if (e.kind === 'error') refreshAuth()
    setRun((r) => {
      if (!r || r.runId !== e.runId) return r
      switch (e.kind) {
        case 'session': return { ...r, sessionId: e.sessionId ?? r.sessionId }
        case 'status': return e.text && !r.lines.includes(e.text) ? { ...r, lines: [...r.lines, e.text] } : r
        case 'done': return { ...r, phase: 'done', sessionId: e.sessionId ?? r.sessionId, reply: e.text ?? '' }
        case 'error': return { ...r, phase: 'error', reply: e.text ?? 'Something went wrong.' }
      }
    })
  }), [refreshAuth])

  const startRun = async (text: string, sessionId?: string) => {
    setError(null)
    const r = await window.electronAPI.claudeRunStart({ prompt: text, sessionId })
    if (!r.success) { setError(r.error); return }
    setRun({ runId: r.runId, sessionId, phase: 'running', lines: ['Starting Claude…'], reply: '' })
  }
  const revise = brief.mode === 'revise'
  const sheetKind = brief.imageKind === 'sheet' && !!brief.imagePath
  // Edits to a LoRA's character card are remembered for next time.
  const setCard = (i: number, patch: Partial<LoraCard>) => setBrief(b => {
    const next = b.characterLoras.map((l, j) => j === i ? { ...l, ...patch } : l)
    const l = next[i]
    setLoraCard(l.ref, { trigger: l.trigger, description: l.description, imagePath: l.imagePath })
    return { ...b, characterLoras: next }
  })
  const pickCardImage = async (i: number) => {
    const paths = await window.electronAPI.showOpenFileDialog({
      title: 'Select a photo of this character',
      filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    })
    if (paths && paths[0]) setCard(i, { imagePath: paths[0] })
  }
  const removeImage = () => {
    setBrief(b => ({ ...b, imagePath: null, imageKind: 'first-frame', imageRemoved: true }))
    onRemoveImage?.()
  }
  const pickSeconds = (v: number | null) => {
    setBrief(b => ({ ...b, seconds: v, shots: Math.min(b.shots, maxShotsFor(v)) as ShotCount }))
    if (v != null) onPickSeconds?.(v)
  }
  const coverage = usesCoverage(brief)
  const toggleCoverage = (on: boolean) => {
    const seconds = on ? COVERAGE_SECONDS : DEFAULT_SECONDS
    setBrief(b => ({ ...b, coverage: on, seconds, shots: on ? 3 : 2 }))
    onPickSeconds?.(seconds)
  }
  const order = coverageOrderOf(brief)
  const needsOrder = coverage && !order
  // Picking shot 1 brings in that size's suggested order; shots 2 and 3 change one at a time.
  const pickShot = (i: number, v: ShotSize) => setBrief(b => {
    const current = coverageOrderOf(b)
    if (i === 0) return current?.[0] === v ? b : { ...b, coverageOrder: SUGGESTED_ORDER[v] }
    if (!current) return b
    const next: CoverageOrder = [...current]
    next[i] = v
    return { ...b, coverageOrder: next }
  })
  const needsChange = revise && !brief.change.trim() && brief.style === 'keep'
  const setMode = (m: 'new' | 'revise') => setBrief(b => {
    const seconds = m === 'revise' ? null : DEFAULT_SECONDS
    return {
      ...b, mode: m, seconds, coverage: false, shots: Math.min(b.shots, maxShotsFor(seconds)) as ShotCount,
      style: m === 'revise' ? 'keep' : (b.style === 'keep' ? 'photoreal' : b.style),
      look: m === 'revise' ? 'keep' : (b.look === 'keep' ? 'natural' : b.look),
      lens: m === 'revise' ? 'keep' : (b.lens === 'keep' ? 'auto' : b.lens),
    }
  })
  // The default length is never clicked, so set RiX's Duration when the run starts too.
  const applySeconds = () => { if (brief.seconds != null) onPickSeconds?.(brief.seconds) }
  const writeHere = () => { applySeconds(); void startRun(prompt) }
  const sendFollowUp = () => {
    const t = followUp.trim()
    if (!t || !run?.sessionId) return
    setFollowUp('')
    void startRun(`${t}\n\nRevise the prompt and call set_generation_prompt again with the complete new prompt. Then tell me the shot count and the duration to set.`, run.sessionId)
  }
  const close = () => {
    if (run?.phase === 'running') void window.electronAPI.claudeRunCancel({ runId: run.runId })
    onClose()
  }

  const openInClaude = async () => {
    setOpening(true)
    setError(null)
    applySeconds()
    try {
      const r = await window.electronAPI.openClaudeCode({ prompt })
      if (!r.success) { setError(r.error); return }
      onClose()
    } finally {
      setOpening(false)
    }
  }

  const fieldCls = 'w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500'
  const labelCls = 'block text-xs font-medium text-zinc-400 mb-1.5'

  // Portaled to <body>: inside GenSpace an ancestor clips/offsets `fixed`, cutting off the footer.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div
        className="bg-zinc-900 rounded-2xl border border-zinc-700/50 shadow-2xl w-full max-w-lg relative overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[rgb(var(--accent))]" />
            <h2 className="text-lg font-bold text-white">Prompt with Claude</h2>
          </div>
          <button onClick={close} className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {conn && !connected ? (
            <div className="rounded-xl border border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.08)] px-4 py-3.5 space-y-2.5">
              <span className="text-sm font-semibold text-white">
                {conn.mcpRegistered || conn.skillInstalled ? 'Finish connecting Claude' : 'Connect Claude (one-time setup)'}
              </span>
              {conn.claudeFound ? (
                <>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Claude runs in your own Claude app, on your own Claude plan. Connecting adds RiX's tools to Claude Code and
                    installs the RiX skills in your Claude skills folder. It also lets Claude read your image and fill the prompt box without asking at each step.
                  </p>
                  <button
                    onClick={() => void connect()}
                    disabled={connecting}
                    className="px-4 py-2 rounded-lg bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition"
                  >
                    {connecting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Connect Claude
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Claude Code wasn't found on this computer. Install Claude Desktop, sign in, open its <span className="text-white">Code</span> tab once, then come back here.
                  </p>
                  <button
                    onClick={() => void window.electronAPI.openExternalUrl({ url: 'https://claude.com/download' })}
                    className="px-4 py-2 rounded-lg border border-zinc-600 hover:border-zinc-400 text-white text-sm font-medium flex items-center gap-2 transition-colors"
                  >
                    <ExternalLink className="h-4 w-4" />Get Claude Desktop
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 text-xs text-zinc-300">
                  <span className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${status?.running ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                  {status?.running ? 'Connected to Claude' : 'Connected to Claude, but RiX is closed to it — turn on the switch.'}
                </div>
                {status && !status.forcedOn && (
                  <label className="flex items-center gap-2 text-xs text-zinc-300 flex-shrink-0 cursor-pointer" title="Lets your Claude app talk to RiX through a private, local-only connection">
                    <input
                      type="checkbox"
                      checked={status.enabled}
                      onChange={(e) => void window.electronAPI.mcpSetEnabled({ enabled: e.target.checked }).then(refreshStatus)}
                      className="accent-[rgb(var(--accent))]"
                    />
                    Allow Claude to use RiX
                  </label>
                )}
              </div>
              {conn && !conn.skillCurrent && (
                <button onClick={() => void connect(true)} disabled={connecting} className="text-[11px] text-amber-300 hover:text-amber-200 underline underline-offset-2"
                  title="Your installed RiX skills differ from the ones in this version of RiX. Updating keeps a backup of any old file.">
                  Update the RiX skills
                </button>
              )}
            </div>
          )}

          {!run && connected && auth && auth.cliFound && !auth.loggedIn && (
            <div className="rounded-xl border border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.08)] px-4 py-3.5 space-y-2.5">
              <span className="text-sm font-semibold text-white">One more step to write prompts here</span>
              <p className="text-xs text-zinc-300 leading-relaxed">
                To run Claude in the background, sign in once to your Claude account. Your browser opens, you approve it, and you're done.
                It uses your own Claude plan and RiX never sees your login. You can still use "Open in the Claude app" without this.
              </p>
              <button
                onClick={() => void signIn()}
                disabled={signingIn}
                className="px-4 py-2 rounded-lg bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition"
              >
                {signingIn && <Loader2 className="h-4 w-4 animate-spin" />}
                {signingIn ? 'Waiting for sign-in in your browser…' : 'Sign in to Claude'}
              </button>
            </div>
          )}

          {!run && existingPrompt.trim() && (
            <div className="flex gap-2">
              {([['revise', 'Revise this prompt'], ['new', 'Write a new one']] as ['new' | 'revise', string][]).map(([m, label]) => (
                <button key={m} onClick={() => setMode(m)}
                  className={`flex-1 py-2 rounded-lg text-sm border transition-colors ${
                    brief.mode === m ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >{label}</button>
              ))}
            </div>
          )}

          {!run && (<>
          <div className="flex items-start gap-3">
            {brief.imagePath ? (
              <div className="flex-shrink-0 flex flex-col items-center gap-1">
                <img src={pathToFileUrl(brief.imagePath)} alt="" className="h-20 w-32 object-cover rounded-lg border border-zinc-700" />
                {!ingredients && (
                  <button type="button" onClick={removeImage}
                    title="Take the first frame out of RiX and write the prompt from text alone"
                    className="text-[11px] text-zinc-400 hover:text-red-300 transition-colors">
                    Remove image
                  </button>
                )}
              </div>
            ) : (
              <div className="h-20 w-32 rounded-lg border border-dashed border-zinc-700 flex items-center justify-center text-[11px] text-zinc-500 flex-shrink-0 text-center px-2">
                No image
              </div>
            )}
            <div className="space-y-2 min-w-0">
              {brief.imagePath && !ingredients && (
                <div className="flex gap-2">
                  {([['first-frame', 'First frame'], ['sheet', 'Reference sheet (Ingredients)']] as [ImageKind, string][]).map(([k, label]) => (
                    <button key={k} onClick={() => setBrief(b => {
                      // Switching kind drops Coverage, and its 10-second length with it.
                      if (k === b.imageKind) return b
                      const seconds = b.coverage ? DEFAULT_SECONDS : b.seconds
                      const shots = k === 'sheet' ? 1 : Math.min(b.shots === 1 ? 2 : b.shots, maxShotsFor(seconds))
                      return { ...b, imageKind: k, coverage: false, seconds, shots: shots as ShotCount }
                    })}
                      className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                        brief.imageKind === k ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                      }`}
                    >{label}</button>
                  ))}
                </div>
              )}
              <p className="text-xs text-zinc-400 leading-relaxed">
                {!brief.imagePath
                  ? ingredients
                    ? 'No reference sheet is loaded. Import one above first, so Claude can describe it.'
                    : brief.imageRemoved
                      ? 'Image removed. Claude will describe the character and setting in words, and the next generation starts without a first frame.'
                      : 'No first-frame image is set. Claude will write the prompt from your idea alone. Add an image first for the best consistency.'
                  : brief.imageKind === 'sheet'
                    ? ingredients
                      ? 'Claude will read this sheet (character, outfit, location, props) and write a new scene that uses only the parts your idea needs. The sheet is appearance reference only and is kept out of the picture.'
                      : 'Claude will read this sheet for the character, props and place, then write a new scene with them. The sheet itself is only a reference and is kept out of the prompt\'s scene.'
                    : 'Claude will look at this image and write shot 1 to match it exactly, then carry the same look through every cut.'}
              </p>
            </div>
          </div>

          {!run && brief.characterLoras.length > 0 && (
            <div className="space-y-2 rounded-lg border border-zinc-700/70 p-3">
              <p className="text-xs font-medium text-zinc-300">Character LoRA</p>
              <p className="text-[11px] text-zinc-500 leading-relaxed">Claude can't see inside a LoRA. Tell it who this one draws; RiX remembers it for next time.</p>
              {brief.characterLoras.map((l, i) => (
                <div key={l.ref} className="space-y-1.5 pt-1">
                  <p className="text-[11px] text-zinc-400 truncate">{l.name} <span className="text-zinc-600">· {l.scale.toFixed(2)}</span></p>
                  <input value={l.trigger} onChange={(e) => setCard(i, { trigger: e.target.value })}
                    placeholder="Trigger word (e.g. storm01)" className={fieldCls} />
                  <textarea value={l.description} onChange={(e) => setCard(i, { description: e.target.value })} rows={2}
                    placeholder="What they look like, e.g. woman, early thirties, long dark wavy hair, sharp dark eyes, worn black leather jacket"
                    className={`${fieldCls} resize-none`} />
                  <div className="flex items-center gap-2">
                    {l.imagePath && <img src={pathToFileUrl(l.imagePath)} alt="" className="h-10 w-10 object-cover rounded border border-zinc-700" />}
                    <button type="button" onClick={() => void pickCardImage(i)} className="text-[11px] text-zinc-400 hover:text-white">
                      {l.imagePath ? 'Change photo' : 'Add a photo of the character (optional)'}
                    </button>
                    {l.imagePath && (
                      <button type="button" onClick={() => setCard(i, { imagePath: undefined })} className="text-[11px] text-zinc-500 hover:text-red-300">Remove</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {revise && (
            <div className="space-y-3">
              <div>
                <label className={labelCls}>What should change?</label>
                <textarea value={brief.change} onChange={(e) => set('change', e.target.value)} rows={3} autoFocus
                  placeholder="e.g. slower camera, make the alien less dominant, darker and more tense"
                  className={`${fieldCls} resize-none`} />
                <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">Claude keeps everything else in your prompt exactly as written and changes only this.</p>
              </div>
              {lastVideoPath && (
                <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
                  <input type="checkbox" checked={brief.lookAtResult} onChange={(e) => set('lookAtResult', e.target.checked)} className="accent-[rgb(var(--accent))]" />
                  Let Claude look at the video I just made
                </label>
              )}
            </div>
          )}

          {!revise && (<>
          <div>
            <label className={labelCls}>What should the scene be about?</label>
            <textarea value={brief.idea} onChange={(e) => set('idea', e.target.value)} rows={4} autoFocus
              placeholder="e.g. She discovers the orb is showing her something she doesn't want to see"
              className={`${fieldCls} resize-none`} />
          </div>

          {!sheetKind && (
            <div>
              <label className={labelCls}>Shot plan</label>
              <div className="flex gap-2">
                {([[false, 'Custom'], [true, 'Coverage']] as [boolean, string][]).map(([on, label]) => (
                  <button key={label} onClick={() => { if (on !== brief.coverage) toggleCoverage(on) }}
                    className={`flex-1 py-2 rounded-lg text-sm border transition-colors ${
                      brief.coverage === on ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                    }`}
                  >{label}</button>
                ))}
              </div>
              {coverage && (
                <div className="mt-2 space-y-2">
                  {[0, 1, 2].map(i => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-24 flex-shrink-0 text-xs text-zinc-400">
                        {i === 0 && brief.imagePath ? 'Your image is' : `Shot ${i + 1}`}
                      </span>
                      {SHOT_SIZES.map(size => (
                        <button key={size.id} type="button" onClick={() => pickShot(i, size.id)} disabled={i > 0 && !order}
                          aria-pressed={order?.[i] === size.id}
                          className={`flex-1 py-1.5 rounded-lg text-xs border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                            order?.[i] === size.id ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                          }`}
                        >{size.label}</button>
                      ))}
                    </div>
                  ))}
                  {needsOrder && (
                    <p className="text-[11px] text-amber-300 leading-relaxed">Pick your image's shot size to continue. It becomes shot 1.</p>
                  )}
                  {order && orderNotes(order, !!brief.imagePath, brief.dialogue).map(note => (
                    <p key={note} className="text-[11px] text-amber-300 leading-relaxed">{note}</p>
                  ))}
                  <p className="text-[11px] text-zinc-500 leading-relaxed">
                    One 10-second render with hard cuts, in your order. Wides stay silent. Set <span className="text-zinc-300">540p</span> and turn <span className="text-zinc-300">DFR on</span>. Longer clips need a lot of GPU memory.
                  </p>
                </div>
              )}
            </div>
          )}

          {!coverage && (<div>
            <label className={labelCls}>Shots</label>
            <div className="flex gap-2">
              {([1, 2, 3, 4] as ShotCount[]).map(n => (
                <button key={n} onClick={() => set('shots', n)} disabled={n > maxShotsFor(brief.seconds)}
                  title={n > maxShotsFor(brief.seconds) ? `Too many shots for a ${brief.seconds}-second clip` : undefined}
                  className={`flex-1 py-2 rounded-lg text-sm border transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                    brief.shots === n ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >{n === 1 ? 'Single shot' : n}</button>
              ))}
            </div>
            {sheetKind && (
              <p className={`mt-1.5 text-[11px] leading-relaxed ${brief.shots > 1 ? 'text-amber-300' : 'text-zinc-500'}`}>
                Multi-shot does not work well with the Ingredients IC-LoRA. Single shot is recommended.
              </p>
            )}
          </div>)}

          </>)}

          {!coverage && (<div>
            <label className={labelCls}>Length</label>
            <div className="flex gap-2">
              {([null, ...LENGTHS] as (number | null)[]).map(v => (
                <button key={v ?? 'auto'} onClick={() => pickSeconds(v)}
                  className={`flex-1 py-2 rounded-lg text-sm border transition-colors ${
                    brief.seconds === v ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >{v == null ? (revise ? 'Keep' : 'Auto') : `${v} s`}</button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">
              {brief.seconds == null
                ? (revise ? 'Keep the current length.' : 'Claude picks the length.')
                : `Claude fits the prompt into ${brief.seconds} seconds and RiX's Duration is set to match.`}
            </p>
          </div>)}

          <div>
            <label className={labelCls}>Style</label>
            <div className="flex flex-wrap gap-2">
              {(revise ? [KEEP_STYLE, ...STYLES] : STYLES).map(st => (
                // Studying the old-style clip pulls Claude back to its look, so a style switch turns it off.
                <button key={st.id} onClick={() => setBrief(b => ({ ...b, style: st.id, lookAtResult: st.id === 'keep' ? b.lookAtResult : false }))} title={st.hint}
                  className={`flex-1 min-w-[5.5rem] py-2 rounded-lg text-sm border transition-colors ${
                    brief.style === st.id ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >{st.label}</button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">{[KEEP_STYLE, ...STYLES].find(st => st.id === brief.style)?.hint}</p>
            {revise && brief.style !== 'keep' && (
              <p className="mt-1 text-[11px] text-zinc-400 leading-relaxed">
                Claude writes a fresh prompt in this style from this prompt's story (who, where, what happens, the dialogue), so none of the old style's wording carries over.
              </p>
            )}
            {brief.style !== 'keep' && (isDrawnStyle(brief.style) || revise) && brief.imagePath && brief.imageKind === 'first-frame' && (
              <div className="mt-1.5 flex items-start gap-2">
                <p className="flex-1 text-[11px] text-amber-300/80 leading-relaxed">
                  There is a first-frame image{revise ? ' (Regenerate and Revise with Claude load the clip\'s own opening frame)' : ''}, and the video keeps its style whatever the prompt says.
                  Remove it to change the style, or start from an image in this style (Image mode's "Image prompt from an idea" can make one).
                </p>
                <button type="button" onClick={removeImage}
                  className="flex-shrink-0 px-2.5 py-1 rounded-lg border border-amber-300/50 hover:border-amber-200 text-[11px] text-amber-200 transition-colors">
                  Remove the image
                </button>
              </div>
            )}
          </div>

          {!isDrawnStyle(brief.style) && <div>
            <label className={labelCls}>Look</label>
            <div className="flex gap-2">
              {(revise ? [KEEP_LOOK, ...LOOKS] : LOOKS).map(l => (
                <button key={l.id} onClick={() => set('look', l.id)} title={l.hint}
                  className={`flex-1 py-2 rounded-lg text-sm border transition-colors ${
                    brief.look === l.id ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >{l.label}</button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">{[KEEP_LOOK, ...LOOKS].find(l => l.id === brief.look)?.hint}</p>
            {(brief.look === 'cinematic' || brief.look === 'blockbuster') && (
              <div className="mt-2 flex items-center gap-3 text-sm text-zinc-300">
                <span className="flex-shrink-0">Lens flare</span>
                <input type="range" min={0} max={1} step={0.1} value={brief.flare}
                  onChange={(e) => set('flare', Number(e.target.value))}
                  className="flex-1 accent-[rgb(var(--accent))]" />
                <span className="w-10 text-right text-xs text-zinc-400 tabular-nums">{brief.flare <= 0 ? 'Off' : brief.flare.toFixed(1)}</span>
              </div>
            )}
            {(brief.look === 'cinematic' || brief.look === 'blockbuster') && brief.imagePath && brief.imageKind === 'first-frame' && (
              <p className="mt-1.5 text-[11px] text-amber-300/80 leading-relaxed">
                Your first-frame image sets the light. To change the light itself, use a different image.
              </p>
            )}
          </div>}

          {!coverage && (<div>
            <label className={labelCls}>Lens</label>
            <div className="flex gap-2">
              {(revise ? [KEEP_LENS, ...LENSES] : LENSES).map(l => (
                <button key={l.id} onClick={() => set('lens', l.id)} title={l.hint}
                  className={`flex-1 py-2 rounded-lg text-sm border transition-colors ${
                    brief.lens === l.id ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.15)] text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'
                  }`}
                >{l.label}</button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 leading-relaxed">{[KEEP_LENS, ...LENSES].find(l => l.id === brief.lens)?.hint}</p>
            {brief.lens !== 'auto' && brief.lens !== 'keep' && brief.imagePath && brief.imageKind === 'first-frame' && (
              <p className="mt-1.5 text-[11px] text-amber-300/80 leading-relaxed">
                Your first-frame image sets the framing of shot 1. The lens applies from the first cut.
              </p>
            )}
          </div>)}

          {!revise && (
            <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
              <input type="checkbox" checked={brief.dialogue} onChange={(e) => set('dialogue', e.target.checked)} className="accent-[rgb(var(--accent))]" />
              Include short spoken lines
            </label>
          )}

          <details className="rounded-xl border border-zinc-800 bg-zinc-950/50">
            <summary className="px-4 py-2.5 text-xs text-zinc-400 cursor-pointer select-none">What Claude will receive</summary>
            <pre className="px-4 pb-3 text-[11px] leading-relaxed text-zinc-300 whitespace-pre-wrap font-mono">{prompt}</pre>
          </details>

          </>)}

          {run && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-4 py-4 space-y-3">
              <ul className="space-y-1.5">
                {run.lines.map((l, i) => {
                  const last = i === run.lines.length - 1
                  return (
                    <li key={l} className="flex items-center gap-2 text-sm text-zinc-300">
                      {run.phase === 'running' && last
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[rgb(var(--accent))]" />
                        : <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 mx-1" />}
                      {l}
                    </li>
                  )
                })}
              </ul>
              {run.phase !== 'running' && run.reply && (
                <p className={`text-sm leading-relaxed whitespace-pre-wrap ${run.phase === 'error' ? 'text-red-400' : 'text-zinc-200'}`}>{run.reply}</p>
              )}
              {run.phase === 'done' && (
                <p className="text-[11px] text-zinc-500">The prompt is in the prompt box. RiX will offer to save it.</p>
              )}
              {run.phase === 'done' && run.sessionId && (
                <div className="flex gap-2 pt-1">
                  <input value={followUp} onChange={(e) => setFollowUp(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') sendFollowUp() }}
                    placeholder="Ask for a change, e.g. make it darker, add a shot"
                    className={fieldCls} autoFocus />
                  <button onClick={sendFollowUp} disabled={!followUp.trim()}
                    className="px-4 rounded-lg bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-40 text-white text-sm font-semibold transition">
                    Send
                  </button>
                </div>
              )}
            </div>
          )}

          {error && <p className="text-sm text-red-400">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-zinc-800 space-y-2">
          {!run ? (
            <>
              <button
                onClick={writeHere}
                disabled={!canRunHere || needsChange || needsOrder}
                className="w-full py-3 rounded-xl bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
              >
                <Sparkles className="h-4 w-4" />
                {revise ? 'Revise the prompt here' : 'Write the prompt here'}
              </button>
              <button
                onClick={() => void openInClaude()}
                disabled={!ready || opening || needsChange || needsOrder}
                className="w-full py-2 rounded-xl border border-zinc-700 hover:border-zinc-500 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-300 text-sm flex items-center justify-center gap-2 transition-colors"
              >
                {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
                Open in the Claude app instead
              </button>
              <p className="text-[11px] text-zinc-500 text-center leading-relaxed">
                Claude runs in the background in your own Claude app, on your own Claude plan, and writes the prompt straight into the
                prompt box here. RiX never sees your Claude login. The image is shown to Claude by your own Claude app.
              </p>
            </>
          ) : run.phase === 'running' ? (
            <button onClick={() => void window.electronAPI.claudeRunCancel({ runId: run.runId })}
              className="w-full py-3 rounded-xl border border-zinc-600 hover:border-zinc-400 text-white text-sm font-medium transition-colors">
              Stop
            </button>
          ) : (
            <div className="flex gap-2">
              <button onClick={() => setRun(null)}
                className="flex-1 py-3 rounded-xl border border-zinc-700 hover:border-zinc-500 text-zinc-300 text-sm transition-colors">
                Change options
              </button>
              <button onClick={onClose}
                className="flex-1 py-3 rounded-xl bg-[rgb(var(--accent))] hover:brightness-110 text-white font-semibold text-sm transition">
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
