'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { Check, Copy, RotateCcw, Sparkles, FolderGit2 } from 'lucide-react'
import { api } from '@/lib/api'
import { useAppStore } from '@/lib/store'
import { ThinkingOrb } from '@/components/chat/thinking-orb'
import AIComposer, {
  type ComposerMessage,
  type ComposerModel,
  type ComposerSource,
  type ComposerStatus,
} from '@/components/chat/ai-composer'
import { Button } from '@/components/ui/button'

interface ChatMessage {
  id: string
  role: 'user' | 'agent'
  content: string
  agent?: string
  sources?: string[]
  files?: string[]
}

const LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  yml: 'yaml',
  kt: 'kotlin',
  md: 'markdown',
}

function CodeBlock({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  const [copied, setCopied] = useState(false)
  const rawLang = (className || '').replace(/^language-/, '').trim().toLowerCase()
  const lang = LANG_ALIASES[rawLang] || rawLang || 'text'
  const raw = String(children ?? '').replace(/\n$/, '')

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(raw)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-[#2d2d2d] bg-[#1e1e1e] text-[#d4d4d4] shadow-sm">
      <div className="flex items-center justify-between border-b border-[#2d2d2d] bg-[#252526] px-3.5 py-1.5 text-[11px] font-medium text-zinc-400">
        <span className="font-mono lowercase">{rawLang || lang}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-zinc-400 transition-colors hover:bg-zinc-700/60 hover:text-zinc-100"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <SyntaxHighlighter
        language={lang}
        style={vscDarkPlus}
        PreTag="div"
        customStyle={{
          margin: 0,
          padding: '0.9rem 1rem',
          background: '#1e1e1e',
          fontSize: '13px',
          lineHeight: '1.6',
        }}
        codeTagProps={{
          style: {
            fontFamily: 'var(--font-mono), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          },
        }}
      >
        {raw}
      </SyntaxHighlighter>
    </div>
  )
}

function ChatMarkdown({ content }: { content: string }) {
  return (
    <div className="space-y-3 text-[14.5px] leading-7 text-foreground/95 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-2 border-b border-border/70 pb-1.5 text-lg font-semibold tracking-tight text-foreground first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 mb-2 text-base font-semibold tracking-tight text-foreground first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1.5 text-sm font-semibold text-foreground first:mt-0">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-2.5 mb-1 text-sm font-medium text-foreground first:mt-0">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="leading-7 text-foreground/90 [&:not(:last-child)]:mb-2">
              {children}
            </p>
          ),
          ul: ({ children }) => (
            <ul className="my-2 list-disc space-y-1.5 pl-5 text-foreground/90">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 list-decimal space-y-1.5 pl-5 text-foreground/90">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed [&>p]:my-0">{children}</li>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-r-lg border-l-2 border-violet-500/60 bg-muted/40 px-3.5 py-2 text-sm text-muted-foreground">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-border/70" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-violet-600 underline underline-offset-4 hover:text-violet-500 dark:text-violet-400"
            >
              {children}
            </a>
          ),
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const text = String(children ?? '')
            const isBlock =
              Boolean(className?.includes('language-')) || text.includes('\n')
            if (isBlock) {
              return <CodeBlock className={className}>{children}</CodeBlock>
            }
            return (
              <code className="rounded-md border border-border/50 bg-muted/80 px-1.5 py-0.5 font-mono text-[12.5px] text-foreground">
                {children}
              </code>
            )
          },
          table: ({ children }) => (
            <div className="my-3 w-full overflow-x-auto rounded-xl border border-border/70 bg-card/60">
              <table className="w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-border/70 bg-muted/60 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-border/50">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="transition-colors hover:bg-muted/30">{children}</tr>
          ),
          th: ({ children }) => (
            <th className="whitespace-nowrap px-3 py-2 font-semibold text-foreground">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 align-top text-foreground/90">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

const CHAT_MODELS: ComposerModel[] = [
  {
    name: 'Nemotron 3.5 (30B)',
    description: 'Fast code & repository analysis',
  },
  {
    name: 'Gemini 3.5 Flash Lite',
    description: 'Detailed explanations & long-form content',
  },
  {
    name: 'GLM 5.3 Flash',
    description: 'Reasoning & step-by-step analysis (NVIDIA NIM)',
  },
]

const STARTER_PROMPTS = [
  'Explain the overall architecture and core modules',
  'Summarize all API endpoints and authentication flow',
  'What is the impact of recent repository changes?',
  'Which files have the highest dependency coupling?',
]

export default function ChatPage() {
  const { activeRepoId, setActiveRepo } = useAppStore()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [status, setStatus] = useState<ComposerStatus>('ready')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null)
  const [draftSeed, setDraftSeed] = useState<{ key: number; text: string }>({
    key: 0,
    text: '',
  })
  const abortRef = useRef<AbortController | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const targetTextRef = useRef<string>('')
  const displayedLenRef = useRef<number>(0)
  const streamDoneRef = useRef<boolean>(true)

  const reposQuery = useQuery({
    queryKey: ['repositories'],
    queryFn: () => api.get('/api/v1/repositories'),
  })

  const repositories: any[] = Array.isArray(reposQuery.data) ? reposQuery.data : []
  const selectedRepoId = activeRepoId ?? repositories[0]?.id ?? null
  const selectedRepo = repositories.find((r) => r.id === selectedRepoId) ?? repositories[0]

  const filesQuery = useQuery({
    queryKey: ['chat-repo-files', selectedRepoId],
    queryFn: () => api.get(`/api/v1/repositories/${selectedRepoId}/files`),
    enabled: Boolean(selectedRepoId),
  })

  const docsQuery = useQuery({
    queryKey: ['chat-repo-docs', selectedRepoId],
    queryFn: () => api.get(`/api/v1/repositories/${selectedRepoId}/documentation`),
    enabled: Boolean(selectedRepoId),
  })

  const sources: ComposerSource[] = useMemo(() => {
    const fileList: any[] = Array.isArray(filesQuery.data) ? filesQuery.data : []
    const docList: any[] = Array.isArray(docsQuery.data) ? docsQuery.data : []

    const fileSources: ComposerSource[] = fileList.slice(0, 60).map((f) => {
      const filePath = String(f.relative_path || f.file_path || f.path || f.name || 'file')
      const parts = filePath.split(/[\\/]/)
      const label = parts[parts.length - 1] || filePath
      const sizeBytes = Number(f.size_bytes || 1200)
      return {
        id: `file-${f.id ?? filePath}`,
        label,
        kind: 'file',
        detail: filePath,
        tokens: Math.max(120, Math.round(sizeBytes / 4)),
      }
    })

    const docSources: ComposerSource[] = docList.slice(0, 20).map((d) => ({
      id: `doc-${d.id}`,
      label: String(d.title || `Doc #${d.id}`),
      kind: 'doc',
      detail: `${d.doc_type || 'Documentation'}`,
      tokens: 1800,
    }))

    return [...docSources, ...fileSources]
  }, [filesQuery.data, docsQuery.data])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, status])

  useEffect(() => {
    if (!streamingMsgId) return
    let rafId = 0

    const tick = () => {
      const target = targetTextRef.current
      const curLen = displayedLenRef.current
      if (curLen < target.length) {
        const remaining = target.length - curLen
        const step = Math.max(2, Math.min(18, Math.ceil(remaining / 10)))
        const nextLen = Math.min(target.length, curLen + step)
        displayedLenRef.current = nextLen
        const slice = target.slice(0, nextLen)
        setMessages((prev) =>
          prev.map((m) => (m.id === streamingMsgId ? { ...m, content: slice } : m))
        )
        bottomRef.current?.scrollIntoView({ behavior: 'auto' })
      }

      if (streamDoneRef.current && displayedLenRef.current >= targetTextRef.current.length) {
        setStreamingMsgId(null)
        setStatus('ready')
        return
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [streamingMsgId])

  const handleStop = () => {
    abortRef.current?.abort()
    abortRef.current = null
    streamDoneRef.current = true
    setStreamingMsgId(null)
    setStatus('ready')
  }

  const handleSubmit = async (
    composerMessage: ComposerMessage,
    { signal }: { signal: AbortSignal }
  ) => {
    const userText = composerMessage.text.trim()
    if (!userText && composerMessage.files.length === 0) return

    const controller = new AbortController()
    abortRef.current = controller
    const onExternalAbort = () => controller.abort()
    signal.addEventListener('abort', onExternalAbort, { once: true })

    const selectedEntities = composerMessage.sources.map((s) => s.detail || s.label)
    const fileNames = composerMessage.files.map((f) => f.name)

    const userMsgId = `u-${Date.now()}`
    const agentMsgId = `a-${Date.now() + 1}`

    targetTextRef.current = ''
    displayedLenRef.current = 0
    streamDoneRef.current = false

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: 'user',
        content: userText || `Attached ${fileNames.join(', ')}`,
        sources: composerMessage.sources.map((s) => s.label),
        files: fileNames,
      },
      {
        id: agentMsgId,
        role: 'agent',
        content: '',
        agent: 'AutoDocOps AI',
      },
    ])
    setStreamingMsgId(agentMsgId)
    setStatus('submitted')

    let promptForBackend = userText
    if (composerMessage.files.length > 0) {
      const snippets: string[] = []
      for (const file of composerMessage.files.slice(0, 3)) {
        if (file.type.startsWith('text/') || /\.(ts|tsx|js|jsx|py|md|json|yaml|yml)$/i.test(file.name)) {
          try {
            const text = await file.text()
            snippets.push(`File ${file.name}:\n\`\`\`\n${text.slice(0, 3000)}\n\`\`\``)
          } catch {
            snippets.push(`Attached file: ${file.name}`)
          }
        } else {
          snippets.push(`Attached file: ${file.name} (${file.type || 'binary'})`)
        }
      }
      if (snippets.length > 0) {
        promptForBackend = `${promptForBackend}\n\n${snippets.join('\n\n')}`
      }
    }

    const token =
      typeof window !== 'undefined' ? localStorage.getItem('access_token') : null
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    const payload = {
      message: promptForBackend,
      repository_id: selectedRepoId ?? 1,
      conversation_id: conversationId,
      selected_entities: selectedEntities,
      model: composerMessage.model.toLowerCase().includes('gemini')
        ? 'gemini'
        : composerMessage.model.toLowerCase().includes('glm')
          ? 'glm'
          : 'nemotron',
    }

    try {
      const res = await fetch(`${API_URL}/api/v1/ai/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      })

      if (!res.ok) throw new Error('Stream failed')

      setStatus('streaming')
      const reader = res.body?.getReader()
      const decoder = new TextDecoder()

      if (reader) {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          targetTextRef.current += decoder.decode(value, { stream: true })
        }
      }

      if (!targetTextRef.current.trim()) {
        throw new Error('Empty stream response')
      }
      streamDoneRef.current = true
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError') {
        streamDoneRef.current = true
        setStreamingMsgId(null)
        setStatus('ready')
        return
      }
      try {
        const data = await api.post('/api/v1/ai/chat', payload)
        if (data.conversation_id) setConversationId(data.conversation_id)
        targetTextRef.current = data.content || 'No response received.'
        streamDoneRef.current = true
        setMessages((prev) =>
          prev.map((m) =>
            m.id === agentMsgId
              ? { ...m, agent: data.agent_name || 'AutoDocOps AI' }
              : m
          )
        )
      } catch {
        streamDoneRef.current = true
        setStreamingMsgId(null)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === agentMsgId
              ? {
                  ...m,
                  content: 'Failed to reach the AI backend. Please verify the server is running.',
                  agent: 'system',
                }
              : m
          )
        )
        setStatus('ready')
      }
    } finally {
      signal.removeEventListener('abort', onExternalAbort)
      abortRef.current = null
    }
  }

  const resetChat = () => {
    handleStop()
    setMessages([])
    setConversationId(null)
  }

  return (
    <div className="relative flex h-full flex-col bg-background">
      {messages.length > 0 && (
        <div className="pointer-events-none absolute right-5 top-4 z-10 flex items-center gap-2">
          {selectedRepo && (
            <span className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/85 px-2.5 py-1 text-xs text-muted-foreground backdrop-blur">
              <FolderGit2 className="h-3.5 w-3.5" />
              {selectedRepo.name}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={resetChat}
            className="pointer-events-auto h-7 gap-1.5 rounded-full bg-background/85 px-2.5 text-xs backdrop-blur"
          >
            <RotateCcw className="h-3 w-3" />
            New chat
          </Button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6">
          {messages.length === 0 ? (
            <div className="my-auto flex w-full flex-col items-center justify-center py-10">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-border/60 bg-muted/50 shadow-sm">
                <Sparkles className="h-5 w-5 text-violet-500" />
              </div>
              <h1 className="text-center text-2xl font-semibold tracking-tight text-foreground">
                Ask AutoDocOps AI
              </h1>
              <p className="mt-2 max-w-md text-center text-sm text-muted-foreground">
                Type <span className="font-mono text-foreground">@</span> to reference repository files or generated docs, attach files, or ask anything about your codebase.
              </p>

              {repositories.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                  {repositories.map((repo) => {
                    const active = repo.id === selectedRepoId
                    return (
                      <button
                        key={repo.id}
                        type="button"
                        onClick={() => setActiveRepo(repo.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                          active
                            ? 'border-violet-500/40 bg-violet-500/10 text-violet-600 dark:text-violet-300'
                            : 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <FolderGit2 className="h-3 w-3" />
                        {repo.name}
                      </button>
                    )
                  })}
                </div>
              )}

              <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                {STARTER_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setDraftSeed((s) => ({ key: s.key + 1, text: q }))}
                    className="rounded-xl border border-border/70 bg-card/60 px-3.5 py-2.5 text-left text-xs text-muted-foreground transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 pb-4 pt-6">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'agent' && msg.id === streamingMsgId && (
                    <div className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center">
                      <ThinkingOrb
                        state={msg.content ? 'solving' : 'searching'}
                        size={22}
                      />
                    </div>
                  )}

                  <div
                    className={
                      msg.role === 'user'
                        ? 'max-w-[82%] rounded-2xl bg-zinc-900 px-4 py-2.5 text-sm text-zinc-50 dark:bg-zinc-100 dark:text-zinc-900'
                        : 'min-w-0 flex-1 pt-0.5 text-sm text-foreground'
                    }
                  >
                    {msg.role === 'user' ? (
                      <div className="whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </div>
                    ) : msg.id === streamingMsgId && !msg.content ? (
                      <div className="py-1 text-xs font-medium text-muted-foreground animate-pulse">
                        Thinking &amp; analyzing repository…
                      </div>
                    ) : (
                      <ChatMarkdown content={msg.content} />
                    )}
                  </div>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pb-2.5 pt-1">
        <div className="mx-auto flex w-full max-w-3xl justify-center">
          <AIComposer
            key={draftSeed.key}
            className="mx-auto max-w-2xl py-0"
            defaultValue={draftSeed.text}
            defaultModel={CHAT_MODELS[0].name}
            models={CHAT_MODELS}
            sources={sources}
            status={status}
            onSubmit={handleSubmit}
            onStop={handleStop}
            placeholder="Ask about your codebase, architecture, or @mention files and docs…"
          />
        </div>
      </div>
    </div>
  )
}
