'use client'

import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileDiff,
  FolderGit2,
  GitCommit,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useAppStore } from '@/lib/store'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface RepoCommit {
  sha: string
  short_sha: string
  message: string
  author: string
  date: string
}

interface ChangedFile {
  filename: string
  status: string
  additions: number
  deletions: number
  changes: number
  patch?: string
}

interface CompareResult {
  repository_id: number
  repository_name: string
  start_commit: string
  end_commit: string
  commits_count: number
  files_changed: number
  total_additions: number
  total_deletions: number
  risk_level: 'low' | 'medium' | 'high'
  commits: RepoCommit[]
  files: ChangedFile[]
  explanation: string
}

function ExplanationMarkdown({ content }: { content: string }) {
  return (
    <div className="space-y-3 text-sm leading-7 text-foreground/95 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-2 border-b border-border/70 pb-1.5 text-lg font-semibold text-foreground first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-4 mb-2 text-base font-semibold text-foreground first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 mb-1.5 text-sm font-semibold text-foreground first:mt-0">
              {children}
            </h3>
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
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          code: ({ className, children }) => {
            const text = String(children ?? '')
            const isBlock = Boolean(className?.includes('language-')) || text.includes('\n')
            if (isBlock) {
              return (
                <pre className="my-3 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-100">
                  <code>{text}</code>
                </pre>
              )
            }
            return (
              <code className="rounded border border-border/50 bg-muted/80 px-1.5 py-0.5 font-mono text-xs text-foreground">
                {children}
              </code>
            )
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

function statusBadgeStyle(status: string) {
  switch (status) {
    case 'added':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
    case 'removed':
      return 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
    case 'renamed':
      return 'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400'
    default:
      return 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
  }
}

function riskBadgeStyle(risk: string) {
  switch (risk) {
    case 'high':
      return 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
    case 'medium':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
    default:
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
  }
}

export default function ImpactPage() {
  const { activeRepoId, setActiveRepo } = useAppStore()
  const [repoId, setRepoId] = useState<number>(activeRepoId ?? 0)
  const [startCommit, setStartCommit] = useState<string>('')
  const [endCommit, setEndCommit] = useState<string>('')
  const [result, setResult] = useState<CompareResult | null>(null)
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({})

  const reposQuery = useQuery({
    queryKey: ['repositories'],
    queryFn: () => api.get('/api/v1/repositories'),
  })

  const repoList: any[] = Array.isArray(reposQuery.data) ? reposQuery.data : []

  useEffect(() => {
    if (repoList.length > 0 && !repoList.some((r) => r.id === repoId)) {
      const nextId = activeRepoId && repoList.some((r) => r.id === activeRepoId)
        ? activeRepoId
        : repoList[0].id
      setRepoId(nextId)
    }
  }, [repoList, repoId, activeRepoId])

  const commitsQuery = useQuery({
    queryKey: ['impact-commits', repoId],
    queryFn: () => api.get(`/api/v1/repositories/${repoId}/impact/commits?limit=30`),
    enabled: Boolean(repoId),
  })

  const commits: RepoCommit[] = commitsQuery.data?.commits || []

  const compareMutation = useMutation({
    mutationFn: (vars: { rId: number; start: string; end: string }) =>
      api.post(`/api/v1/repositories/${vars.rId}/impact/compare`, {
        start_commit: vars.start,
        end_commit: vars.end,
      }),
    onSuccess: (data: CompareResult) => {
      setResult(data)
      setExpandedFiles({})
    },
  })

  useEffect(() => {
    if (!repoId || commits.length === 0) return
    const latest = commits[0]?.sha || ''
    const previous = commits[1]?.sha || latest
    setEndCommit(latest)
    setStartCommit(previous)
    setResult(null)
    compareMutation.mutate({ rId: repoId, start: previous, end: latest })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoId, commits.length, commits[0]?.sha])

  const handleCompare = () => {
    if (!repoId || !startCommit || !endCommit) return
    compareMutation.mutate({ rId: repoId, start: startCommit, end: endCommit })
  }

  const selectLatestVsPrevious = () => {
    if (commits.length === 0) return
    const latest = commits[0].sha
    const previous = commits[1]?.sha || latest
    setStartCommit(previous)
    setEndCommit(latest)
    compareMutation.mutate({ rId: repoId, start: previous, end: latest })
  }

  const toggleFilePatch = (filename: string) => {
    setExpandedFiles((prev) => ({ ...prev, [filename]: !prev[filename] }))
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Impact Analysis</h1>
          <p className="text-sm text-muted-foreground">
            Compare start and end commits to see what changed from the previous version with plain-text explanation
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-md border bg-card px-3 py-1.5 shadow-sm">
            <FolderGit2 className="h-4 w-4 text-primary" />
            <select
              value={repoId}
              onChange={(e) => {
                const next = Number(e.target.value)
                setRepoId(next)
                setActiveRepo(next)
              }}
              className="cursor-pointer bg-transparent text-sm font-medium focus:outline-none"
            >
              {repoList.map((r) => (
                <option key={r.id} value={r.id} className="bg-background text-foreground">
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => commitsQuery.refetch()}
            disabled={commitsQuery.isFetching}
          >
            <RefreshCw className={`mr-1.5 h-4 w-4 ${commitsQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Commit Range Selector: Start -> End */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4 text-primary" />
                Commit Range Comparison
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs">
                Select a Start Commit (older base) and End Commit (newer target) to analyze what changed
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={selectLatestVsPrevious}
              disabled={commits.length < 2 || compareMutation.isPending}
              className="h-8 text-xs"
            >
              Reset to Latest vs Previous
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {commitsQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr_auto]">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-8" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-36" />
            </div>
          ) : commits.length === 0 ? (
            <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              No commits found for this repository. Sync the repository first to load commit history.
            </div>
          ) : (
            <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_auto_1fr_auto]">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  Start Commit (Old / Base)
                </label>
                <select
                  value={startCommit}
                  onChange={(e) => setStartCommit(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {commits.map((c) => (
                    <option key={`start-${c.sha}`} value={c.sha}>
                      {c.short_sha} — {c.message.slice(0, 55)}
                      {c.date ? ` (${new Date(c.date).toLocaleDateString()})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="hidden h-10 items-center justify-center px-1 text-muted-foreground md:flex">
                <ArrowRight className="h-4 w-4" />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  End Commit (Recent / Head)
                </label>
                <select
                  value={endCommit}
                  onChange={(e) => setEndCommit(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {commits.map((c) => (
                    <option key={`end-${c.sha}`} value={c.sha}>
                      {c.short_sha} — {c.message.slice(0, 55)}
                      {c.date ? ` (${new Date(c.date).toLocaleDateString()})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                onClick={handleCompare}
                disabled={compareMutation.isPending || !startCommit || !endCommit}
                className="h-10 px-5"
              >
                {compareMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Analyzing…
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-4 w-4" />
                    Analyze Changes
                  </>
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Metrics Strip */}
      {result && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1.5">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Commits in Range
              </CardTitle>
              <GitCommit className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{result.commits_count}</div>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                {result.start_commit.slice(0, 7)} → {result.end_commit.slice(0, 7)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1.5">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Files Changed
              </CardTitle>
              <FileDiff className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{result.files_changed}</div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Across {result.repository_name}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1.5">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Line Changes
              </CardTitle>
              <FileCode2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline gap-2 text-2xl font-bold">
                <span className="text-emerald-600 dark:text-emerald-400">
                  +{result.total_additions}
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  -{result.total_deletions}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Additions / deletions</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1.5">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Change Risk
              </CardTitle>
              <ShieldAlert className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <Badge
                variant="outline"
                className={`mt-0.5 px-2.5 py-0.5 text-sm font-semibold capitalize ${riskBadgeStyle(result.risk_level)}`}
              >
                {result.risk_level}
              </Badge>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Based on diff scope &amp; deletions
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Text & Explanation */}
      <Card>
        <CardHeader className="border-b border-border/60 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-violet-500" />
            Change Summary &amp; Explanation
          </CardTitle>
          <CardDescription className="text-xs">
            Detailed text breakdown of what changed from the start commit to the end commit
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          {compareMutation.isPending ? (
            <div className="space-y-3">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-5 w-1/4 pt-2" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          ) : compareMutation.isError ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-400">
              Failed to compare commits. Verify the repository has valid GitHub or local git history and try again.
            </div>
          ) : result ? (
            <ExplanationMarkdown content={result.explanation} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Select a Start Commit and End Commit above and click <strong>Analyze Changes</strong>.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Commits & Changed Files Breakdown */}
      {result && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Commits Included ({result.commits.length})</CardTitle>
              <CardDescription className="text-xs">
                Commits between {result.start_commit.slice(0, 7)} and {result.end_commit.slice(0, 7)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {result.commits.length === 0 ? (
                <p className="text-sm text-muted-foreground">No commits in this range.</p>
              ) : (
                <div className="space-y-2.5">
                  {result.commits.map((c) => (
                    <div
                      key={c.sha}
                      className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{c.message}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {c.author}
                          {c.date ? ` • ${new Date(c.date).toLocaleString()}` : ''}
                        </p>
                      </div>
                      <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
                        {c.short_sha}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Changed Files ({result.files.length})</CardTitle>
              <CardDescription className="text-xs">
                Click any file to inspect its line-by-line diff
              </CardDescription>
            </CardHeader>
            <CardContent>
              {result.files.length === 0 ? (
                <p className="text-sm text-muted-foreground">No file changes detected.</p>
              ) : (
                <div className="space-y-2">
                  {result.files.map((f) => {
                    const open = Boolean(expandedFiles[f.filename])
                    return (
                      <div
                        key={f.filename}
                        className="overflow-hidden rounded-lg border border-border/60 bg-card"
                      >
                        <button
                          type="button"
                          onClick={() => toggleFilePatch(f.filename)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {f.patch ? (
                              open ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              )
                            ) : (
                              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            )}
                            <span className="truncate font-mono text-xs text-foreground">
                              {f.filename}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                              +{f.additions}
                            </span>
                            <span className="font-mono text-[11px] text-rose-600 dark:text-rose-400">
                              -{f.deletions}
                            </span>
                            <Badge
                              variant="outline"
                              className={`text-[10px] capitalize ${statusBadgeStyle(f.status)}`}
                            >
                              {f.status}
                            </Badge>
                          </div>
                        </button>
                        {open && f.patch && (
                          <pre className="max-h-72 overflow-auto border-t border-border/60 bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                            {f.patch}
                          </pre>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
