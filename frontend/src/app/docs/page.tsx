'use client'
import { useState, useEffect, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { exportDocumentationToPdf } from '@/lib/pdf-exporter'
import { toast } from 'sonner'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  FileText,
  Printer,
  Loader2,
  FolderGit2,
  Sparkles,
  Copy,
  Check,
  ChevronRight,
  FileCheck,
  GitBranch,
  CheckCircle2,
  CircleDot,
  Layers,
} from 'lucide-react'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

function getHttpMethodBadge(text: string): string | null {
  const upper = text.trim().toUpperCase()
  switch (upper) {
    case 'GET':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
    case 'POST':
      return 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30'
    case 'PUT':
    case 'PATCH':
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
    case 'DELETE':
      return 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
    default:
      return null
  }
}

function extractText(node: any): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (node && typeof node === 'object' && node.props?.children !== undefined) {
    return extractText(node.props.children)
  }
  return ''
}

function MarkdownArticle({ content }: { content: string }) {
  return (
    <article className="max-w-none text-sm md:text-[15px] leading-7 text-foreground/90 break-words space-y-4">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground border-b border-border pb-2.5 mt-6 mb-4">
              {children}
            </h1>
          ),
          h2: ({ children }) => {
            const text = extractText(children).trim()
            const match = text.match(/^(\d+)\./)
            const chapterIdx = match ? parseInt(match[1], 10) - 1 : undefined
            return (
              <h2
                id={chapterIdx !== undefined ? `chapter-${chapterIdx}` : undefined}
                className="scroll-mt-24 text-lg md:text-xl font-bold tracking-tight text-primary border-b border-border/70 pb-2 mt-8 mb-4 flex items-center justify-between group"
              >
                <span>{children}</span>
                {chapterIdx !== undefined && (
                  <a
                    href={`#chapter-${chapterIdx}`}
                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-primary text-xs font-normal"
                  >
                    #
                  </a>
                )}
              </h2>
            )
          },
          h3: ({ children }) => (
            <h3 className="text-base font-semibold text-foreground mt-6 mb-2.5 flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary shrink-0" />
              <span>{children}</span>
            </h3>
          ),
          p: ({ children }) => (
            <p className="text-muted-foreground leading-7 my-2">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-none pl-0 space-y-2.5 my-3 text-muted-foreground">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-2 my-3 text-muted-foreground">{children}</ol>
          ),
          li: ({ children }) => (
            <li className="flex items-start gap-2.5 leading-relaxed">
              <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-1.5" />
              <div className="min-w-0 flex-1">{children}</div>
            </li>
          ),
          blockquote: ({ children }) => {
            const items = Array.isArray(children)
              ? children.filter((c) => c !== '\n' && c !== null && c !== undefined)
              : [children]
            return (
              <div className="rounded-xl border border-border/70 bg-muted/25 p-4 my-4 space-y-2.5">
                {items.map((child, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-muted-foreground [&>p]:my-0">
                    <CircleDot className="h-4 w-4 text-primary shrink-0 mt-1.5" />
                    <div className="min-w-0 flex-1">{child}</div>
                  </div>
                ))}
              </div>
            )
          },
          hr: () => <hr className="my-6 border-border" />,
          pre: ({ children }) => (
            <pre className="bg-slate-950 text-slate-100 p-4 rounded-xl border border-slate-800 overflow-x-auto text-xs font-mono my-4 shadow-sm">
              {children}
            </pre>
          ),
          code: ({ className, children }) => {
            const isBlock = Boolean(className?.includes('language-'))
            if (isBlock) {
              return <code className={className}>{children}</code>
            }
            const text = String(children || '')
            const methodStyle = getHttpMethodBadge(text)
            if (methodStyle) {
              return (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold font-mono border ${methodStyle}`}
                >
                  {text.trim().toUpperCase()}
                </span>
              )
            }
            return (
              <code className="text-primary bg-muted/80 px-1.5 py-0.5 rounded font-mono text-xs border border-border/40">
                {children}
              </code>
            )
          },
          table: ({ children }) => (
            <div className="my-4 w-full overflow-x-auto rounded-xl border border-border bg-card shadow-xs">
              <table className="w-full border-collapse text-left text-xs md:text-[13px]">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-muted/60 border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-border/60">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="hover:bg-muted/30 transition-colors">{children}</tr>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 font-semibold text-foreground whitespace-nowrap">
              {children}
            </th>
          ),
          td: ({ children }) => {
            const raw = String(children || '').trim()
            const methodStyle = getHttpMethodBadge(raw)
            if (methodStyle) {
              return (
                <td className="px-3.5 py-2.5 whitespace-nowrap align-top">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold font-mono border ${methodStyle}`}
                  >
                    {raw.toUpperCase()}
                  </span>
                </td>
              )
            }
            const isEndpoint = raw.startsWith('/') && !raw.includes(' ')
            if (isEndpoint) {
              return (
                <td className="px-3.5 py-2.5 whitespace-nowrap align-top">
                  <code className="font-mono text-xs text-foreground bg-muted/70 px-2 py-0.5 rounded border border-border/50">
                    {raw}
                  </code>
                </td>
              )
            }
            return (
              <td className="px-3.5 py-2.5 text-muted-foreground align-top leading-relaxed">
                {children}
              </td>
            )
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </article>
  )
}

function DocsContent() {
  const qc = useQueryClient()
  const searchParams = useSearchParams()
  const router = useRouter()
  const initialRepoId = Number(searchParams.get('repoId')) || 10
  const [repoId, setRepoId] = useState<number>(initialRepoId)
  const [copied, setCopied] = useState(false)
  const [activeSection, setActiveSection] = useState<number>(0)
  const [isExportingPdf, setIsExportingPdf] = useState(false)

  const reposQuery = useQuery({
    queryKey: ['repositories'],
    queryFn: () => api.get('/api/v1/repositories'),
  })

  const repoList: any[] = reposQuery.data || []

  useEffect(() => {
    const urlRepoId = Number(searchParams.get('repoId'))
    if (urlRepoId && urlRepoId !== repoId) {
      setRepoId(urlRepoId)
    }
  }, [searchParams, repoId])

  useEffect(() => {
    if (repoList.length > 0 && !repoList.some((r: any) => r.id === repoId)) {
      setRepoId(repoList[0].id)
    }
  }, [repoList, repoId])

  const currentRepo = repoList.find((r: any) => r.id === repoId)

  const masterDocQuery = useQuery({
    queryKey: ['master-doc', repoId],
    queryFn: () => api.get(`/api/v1/repositories/${repoId}/documentation/master`),
    enabled: !!repoId,
  })

  const doc = masterDocQuery.data

  const generateMutation = useMutation({
    mutationFn: () => api.post(`/api/v1/repositories/${repoId}/documentation/generate`, {}),
    onSuccess: () => {
      toast.success('AI Project Documentation regenerated!')
      qc.invalidateQueries({ queryKey: ['master-doc', repoId] })
      masterDocQuery.refetch()
    },
    onError: () => toast.error('Documentation generation failed'),
  })

  const handleRepoChange = (newId: number) => {
    setRepoId(newId)
    setActiveSection(0)
    router.push(`/docs?repoId=${newId}`)
  }

  const downloadAsPDF = () => {
    if (!doc?.content) {
      toast.error('No documentation content to export')
      return
    }
    setIsExportingPdf(true)
    const toastId = toast.loading('Generating vector PDF...')
    try {
      const totalPages = exportDocumentationToPdf({
        repoName: currentRepo?.name || 'Repository',
        title: (doc.title || `${currentRepo?.name || 'Repository'} — Project Documentation`).replace(/\bMaster\s+/gi, ''),
        summary: doc.summary,
        sections: sections.map((s: any) => s.title).filter(Boolean),
        content: doc.content,
      })
      toast.success(`PDF downloaded (${totalPages} pages)!`, { id: toastId })
    } catch (err) {
      console.error('PDF export failed:', err)
      toast.error('Failed to generate PDF', { id: toastId })
    } finally {
      setIsExportingPdf(false)
    }
  }

  const copyMarkdown = () => {
    if (!doc?.content) return
    navigator.clipboard.writeText(doc.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Complete documentation copied to clipboard')
  }

  const sections: any[] = [...(doc?.sections || [])].sort(
    (a, b) => (a.section_order ?? 0) - (b.section_order ?? 0)
  )

  const scrollToChapter = (sec: any, idx: number) => {
    const match = String(sec?.title || '').match(/^(\d+)\./)
    const targetIdx = match ? parseInt(match[1], 10) - 1 : idx
    setActiveSection(idx)
    const el = document.getElementById(`chapter-${targetIdx}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1440px] mx-auto">
      {/* Top Header & Actions Bar */}
      <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Project Documentation</h1>
            <Badge variant="secondary" className="text-xs bg-primary/10 text-primary border-primary/20">
              AI-Synthesized Dossier
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Executive technical specification, architecture narrative, API reference, and developer guide for{' '}
            <span className="font-semibold text-foreground">{currentRepo?.name || 'Repository'}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 bg-card border rounded-md px-3 py-1.5 shadow-sm text-sm">
            <FolderGit2 className="h-4 w-4 text-primary shrink-0" />
            <select
              value={repoId}
              onChange={(e) => handleRepoChange(Number(e.target.value))}
              className="bg-transparent font-medium focus:outline-none cursor-pointer pr-2"
            >
              {repoList.map((r: any) => (
                <option key={r.id} value={r.id} className="bg-background text-foreground">
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <Button
            size="sm"
            onClick={downloadAsPDF}
            disabled={!doc?.content || isExportingPdf}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium shadow-sm flex items-center gap-1.5"
            title="Download PDF directly"
          >
            {isExportingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
            {isExportingPdf ? 'Exporting...' : 'Download PDF'}
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={copyMarkdown}
            disabled={!doc?.content}
            title="Copy markdown text"
          >
            {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
          </Button>

          <Button
            size="sm"
            onClick={() => generateMutation.mutate()}
            disabled={generateMutation.isPending}
            className="flex items-center gap-1.5"
          >
            {generateMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generateMutation.isPending ? 'Generating with AI...' : 'Regenerate with AI'}
          </Button>
        </div>
      </div>

      {masterDocQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-3 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
          <div className="md:col-span-9 space-y-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        </div>
      ) : !doc?.content ? (
        <Card className="border-dashed">
          <CardContent className="p-12 text-center space-y-4">
            <FileText className="h-12 w-12 text-muted-foreground mx-auto" />
            <div className="space-y-1">
              <h3 className="text-lg font-semibold">No Project Documentation Found</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Generate a unified, AI-authored technical dossier covering everything about{' '}
                <span className="font-semibold text-foreground">{currentRepo?.name}</span>.
              </p>
            </div>
            <Button
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isPending}
              className="gap-2"
            >
              {generateMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Generate Project Documentation
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Sticky Table of Contents */}
          <div className="no-print lg:col-span-3 space-y-4 lg:sticky lg:top-6">
            <Card className="shadow-sm">
              <CardHeader className="pb-2 pt-4 px-4 border-b">
                <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground font-semibold flex items-center justify-between">
                  <span>Chapters</span>
                  <span className="font-mono text-[10px] lowercase text-primary font-normal">
                    {sections.length} sections
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-2 max-h-[calc(100vh-160px)] overflow-y-auto space-y-0.5">
                {sections.length > 0 ? (
                  sections.map((sec: any, idx: number) => {
                    const isActive = activeSection === idx
                    return (
                      <button
                        key={sec.id || idx}
                        onClick={() => scrollToChapter(sec, idx)}
                        className={`w-full text-left px-3 py-2 rounded-md text-xs font-medium transition-colors flex items-center justify-between group ${
                          isActive
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        }`}
                      >
                        <span className="truncate pr-2">{sec.title}</span>
                        <ChevronRight
                          className={`h-3 w-3 shrink-0 transition-transform ${
                            isActive ? 'text-primary-foreground' : 'opacity-0 group-hover:opacity-100'
                          }`}
                        />
                      </button>
                    )
                  })
                ) : (
                  <p className="text-xs text-muted-foreground p-3">Sections indexing...</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Executive Dossier Reader */}
          <div className="lg:col-span-9 space-y-5">
            {/* Theme-aware Document Cover Banner */}
            <Card className="overflow-hidden border-primary/25 shadow-sm bg-gradient-to-br from-primary/10 via-card to-card">
              <div className="px-6 py-6 md:px-8">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className="bg-primary/15 text-primary border-primary/30 text-[11px]">
                        Technical Dossier
                      </Badge>
                      <Badge variant="outline" className="text-[11px]">
                        v{doc.version || 1}.0
                      </Badge>
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground font-mono">
                        <GitBranch className="h-3 w-3" />
                        {currentRepo?.default_branch || 'main'}
                      </span>
                    </div>
                    <h2 className="text-2xl md:text-3xl font-bold text-foreground flex items-center gap-2.5">
                      <FileCheck className="h-6 w-6 text-primary shrink-0" />
                      {(doc.title || `${currentRepo?.name || 'Repository'} — Project Documentation`).replace(/\bMaster\s+/gi, '')}
                    </h2>
                    {sections.length > 0 ? (
                      <p className="text-sm text-muted-foreground max-w-3xl leading-relaxed">
                        Covers: {sections.map((s: any) => s.title).join(', ')}.
                      </p>
                    ) : doc.summary ? (
                      <p className="text-sm text-muted-foreground max-w-3xl leading-relaxed">
                        {doc.summary.replace(/\bmaster\b/gi, 'technical')}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-xs text-muted-foreground font-mono shrink-0 sm:text-right">
                    <div>Updated: {doc.updated_at ? new Date(doc.updated_at).toLocaleDateString() : 'Recently'}</div>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="border shadow-md">
              <CardContent className="p-6 md:p-8">
                <MarkdownArticle content={doc.content} />
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

export default function DocsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 space-y-4">
          <Skeleton className="h-12 w-64" />
          <Skeleton className="h-96 w-full" />
        </div>
      }
    >
      <DocsContent />
    </Suspense>
  )
}
