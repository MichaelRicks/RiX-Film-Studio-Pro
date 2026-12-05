// Size limits for "Enhance detail". Mirrors backend/services/detail_pass/video_io.py, which has
// the final say.

export type EnhanceScale = 1 | 2

export interface ClipInfo {
  width: number
  height: number
  seconds: number
}

export const ENHANCE_MAX_SECONDS = 5.1
const MAX_SAME_SIZE_PIXELS = 640_000
const MAX_DOUBLED_SOURCE_PIXELS = 768 * 384

/** Why this clip can't be enhanced at `scale` (1 = same size, 2 = doubled), or null if it can. */
export function enhanceBlockedReason(clip: ClipInfo, scale: EnhanceScale): string | null {
  if (clip.seconds > ENHANCE_MAX_SECONDS) return 'Clips up to 5 seconds only'
  const pixels = clip.width * clip.height
  if (scale === 2) {
    if (pixels > MAX_DOUBLED_SOURCE_PIXELS) return 'Clips up to 768x384 only'
    return clip.width % 32 || clip.height % 32 ? 'Width and height must divide by 32' : null
  }
  if (pixels > MAX_SAME_SIZE_PIXELS) return 'Clips up to 540p only'
  return clip.width % 64 || clip.height % 64 ? 'Width and height must divide by 64' : null
}
