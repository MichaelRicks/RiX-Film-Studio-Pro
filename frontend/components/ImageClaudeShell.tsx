import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Loader2, Sparkles, Wand2, X } from 'lucide-react'
import type { useClaudeRun } from '../hooks/use-claude-run'

/**
 * The frame shared by Image mode's "Prompt with Claude" tools that write one still-image prompt
 * (Write an image prompt, Recreate an image's look): tabs, the Connect / sign-in boxes, the run's
 * progress and reply, a follow-up box and the footer buttons. Each tool supplies its own form.
 */

export type ImageClaudeTool = 'sheet' | 'idea' | 'recreate'

/** The Image-mode "with Claude" tools, shown at the top of each dialog. */
export function ImageClaudeTabs({ active, onSwitch }: { active: ImageClaudeTool; onSwitch?: (t: ImageClaudeTool) => void }) {
  if (!onSwitch) return null
  const tab = (t: ImageClaudeTool, label: string) => (
    <button type="button" onClick={() => t !== active && onSwitch(t)}
      className={`flex-1 py-2 text-xs font-medium border-b-2 transition-colors ${
        t === active ? 'border-[rgb(var(--accent))] text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'}`}>
      {label}
    </button>
  )
  return (
    <div className="flex border-b border-zinc-800 px-6">
      {tab('idea', 'Image prompt from an idea')}
      {tab('sheet', 'Make an Ingredients sheet')}
      {tab('recreate', 'Recreate an image\'s look')}
    </div>
  )
}

export function ImageClaudeShell({ c, title, active, onSwitch, prompt, canStart, onPrepare, onClose, followUpPlaceholder, doneHint, children }: {
  c: ReturnType<typeof useClaudeRun>
  title: string
  active: ImageClaudeTool
  onSwitch?: (t: ImageClaudeTool) => void
  /** The brief sent to Claude. */
  prompt: string
  /** The form is filled in enough to start. */
  canStart: boolean
  /** Runs just before Claude starts (clear the Image input, set the ratio). */
  onPrepare: () => void
  onClose: () => void
  followUpPlaceholder: string
  doneHint: string
  /** The form, shown until a run starts. */
  children: ReactNode
}) {
  const { conn, auth, run } = c
  const close = () => { c.cancel(); onClose() }
  const [opening, setOpening] = useState(false)
  const [followUp, setFollowUp] = useState('')
  const writeHere = () => { onPrepare(); void c.startRun(prompt) }
  const sendFollowUp = () => {
    const t = followUp.trim()
    if (!t || !c.run?.sessionId) return
    setFollowUp('')
    void c.startRun(`${t}\n\nRevise the prompt and call set_generation_prompt again with the complete new prompt (prompt text only, no image_path).`, c.run.sessionId)
  }
  const openInClaude = async () => {
    setOpening(true)
    c.setError(null)
    try {
      onPrepare()
      const r = await window.electronAPI.openClaudeCode({ prompt })
      if (!r.success) { c.setError(r.error); return }
      onClose()
    } finally { setOpening(false) }
  }
  const fieldCls = 'w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-blue-500'

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-zinc-900 rounded-2xl border border-zinc-700/50 shadow-2xl w-full max-w-lg relative overflow-hidden max-h-[calc(100dvh-2rem)] flex flex-col"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            <Wand2 className="h-5 w-5 text-[rgb(var(--accent))]" />
            <h2 className="text-lg font-bold text-white">{title}</h2>
          </div>
          <button onClick={close} className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>
        {!run && <ImageClaudeTabs active={active} onSwitch={onSwitch ? (t) => { c.cancel(); onSwitch(t) } : undefined} />}

        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {conn && !c.connected ? (
            <div className="rounded-xl border border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.08)] px-4 py-3.5 space-y-2.5">
              <span className="text-sm font-semibold text-white">Connect Claude</span>
              {conn.claudeFound ? (
                <>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Claude runs in your own Claude app, on your own plan. Connecting installs the RiX skills (including the new one for this window) and lets Claude fill the prompt box.
                  </p>
                  <button onClick={() => void c.connect(true)} disabled={c.connecting}
                    className="px-4 py-2 rounded-lg bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition">
                    {c.connecting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Connect Claude
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Claude Code wasn't found on this computer. Install Claude Desktop, sign in, open its <span className="text-white">Code</span> tab once, then come back here.
                  </p>
                  <button onClick={() => void window.electronAPI.openExternalUrl({ url: 'https://claude.com/download' })}
                    className="px-4 py-2 rounded-lg border border-zinc-600 hover:border-zinc-400 text-white text-sm font-medium flex items-center gap-2 transition-colors">
                    <ExternalLink className="h-4 w-4" />Get Claude Desktop
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-4 py-3 space-y-2">
              <div className="flex items-center gap-2.5 text-xs text-zinc-300">
                <span className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${c.status?.running ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                {c.status?.running ? 'Connected to Claude' : 'Connected to Claude, but RiX is closed to it. Turn on "Allow Claude to use RiX" in Prompt with Claude (Video mode).'}
              </div>
              {conn && !conn.skillCurrent && (
                <button onClick={() => void c.connect(true)} disabled={c.connecting}
                  className="text-[11px] text-amber-300 hover:text-amber-200 underline underline-offset-2"
                  title="Installs the new skills. Updating keeps a backup of any old file.">
                  Update the RiX skills
                </button>
              )}
            </div>
          )}

          {!run && c.connected && auth && auth.cliFound && !auth.loggedIn && (
            <div className="rounded-xl border border-[rgb(var(--accent)/0.5)] bg-[rgb(var(--accent)/0.08)] px-4 py-3.5 space-y-2.5">
              <span className="text-sm font-semibold text-white">One more step to write prompts here</span>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Sign in once to your Claude account so Claude can run in the background. You can still use "Open in the Claude app" without this.
              </p>
              <button onClick={() => void c.signIn()} disabled={c.signingIn}
                className="px-4 py-2 rounded-lg bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 transition">
                {c.signingIn && <Loader2 className="h-4 w-4 animate-spin" />}
                {c.signingIn ? 'Waiting for sign-in in your browser…' : 'Sign in to Claude'}
              </button>
            </div>
          )}

          {!run && (<>
            {children}
            {canStart && (
              <details className="rounded-xl border border-zinc-800 bg-zinc-950/50">
                <summary className="px-4 py-2.5 text-xs text-zinc-400 cursor-pointer select-none">What Claude will receive</summary>
                <pre className="px-4 pb-3 text-[11px] leading-relaxed text-zinc-300 whitespace-pre-wrap font-mono">{prompt}</pre>
              </details>
            )}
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
              {run.phase === 'done' && <p className="text-[11px] text-zinc-500">{doneHint}</p>}
              {run.phase === 'done' && run.sessionId && (
                <div className="flex gap-2 pt-1">
                  <input value={followUp} onChange={(e) => setFollowUp(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') sendFollowUp() }}
                    placeholder={followUpPlaceholder}
                    className={fieldCls} autoFocus />
                  <button onClick={sendFollowUp} disabled={!followUp.trim()}
                    className="px-4 rounded-lg bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-40 text-white text-sm font-semibold transition">
                    Send
                  </button>
                </div>
              )}
            </div>
          )}

          {c.error && <p className="text-sm text-red-400">{c.error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-zinc-800 space-y-2">
          {!run ? (
            <>
              <button onClick={writeHere} disabled={!c.canRunHere || !canStart}
                className="w-full py-3 rounded-xl bg-[rgb(var(--accent))] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm flex items-center justify-center gap-2 transition">
                <Sparkles className="h-4 w-4" />
                Write the prompt here
              </button>
              <button onClick={() => void openInClaude()} disabled={!c.ready || opening || !canStart}
                className="w-full py-2 rounded-xl border border-zinc-700 hover:border-zinc-500 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-300 text-sm flex items-center justify-center gap-2 transition-colors">
                {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
                Open in the Claude app instead
              </button>
            </>
          ) : run.phase === 'running' ? (
            <button onClick={c.cancel}
              className="w-full py-3 rounded-xl border border-zinc-600 hover:border-zinc-400 text-white text-sm font-medium transition-colors">
              Stop
            </button>
          ) : (
            <div className="flex gap-2">
              <button onClick={() => c.setRun(null)}
                className="flex-1 py-3 rounded-xl border border-zinc-700 hover:border-zinc-500 text-zinc-300 text-sm transition-colors">
                Change answers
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
