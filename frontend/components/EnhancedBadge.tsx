import { Wand2 } from 'lucide-react'
import type { EnhanceMethod, EnhanceScale } from './EnhanceDetailDialog'

/** Enhanced copies look like their original at a glance, so say which is which. */
export function EnhancedBadge({
  method,
  scale,
  className = '',
}: {
  method: EnhanceMethod
  scale: EnhanceScale
  /** Where the badge sits on its clip. */
  className?: string
}) {
  return (
    <div
      className={`absolute flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/90 text-black text-[10px] font-semibold z-10 pointer-events-none ${className}`}
      title="Made with Enhance detail. The original clip is unchanged."
    >
      <Wand2 className="h-2.5 w-2.5" />
      Enhanced · {method === 'refine' ? 'Refine' : 'Full rebuild'}
      {scale === 2 ? ' 2x' : ''}
    </div>
  )
}
