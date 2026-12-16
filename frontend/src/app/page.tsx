'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts'
import {
  FolderGit2,
  FileCode2,
  Network,
  GitCommitHorizontal,
  CheckCircle2,
  XCircle,
  GitBranch,
  Boxes,
  FileText,
  ArrowUpRight,
  Clock,
  Sparkles,
  RefreshCw,
  Radar,
} from 'lucide-react'

const CHART_COLORS = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6']

export default function DashboardPage() {
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => api.get('/api/v1/health'),
    refetchInterval: 15000,
  })

  const reposQuery = useQuery({
    queryKey: ['repositories'],
    queryFn: () => api.get('/api/v1/repositories').catch(() => []),
    refetchInterval: 15000,
  })

  const ghReposQuery = useQuery({
    queryKey: ['gh-repos'],
    queryFn: () => api.get('/api/v1/github/repositories?account_id=1').catch(() => []),
    refetchInterval: 15000,
  })

  const monitoringQuery = useQuery({
    queryKey: ['github-monitoring'],
    queryFn: () => api.get('/api/v1/github/monitoring').catch(() => []),
    refetchInterval: 30000,
  })

  const healthData = healthQuery.data
  const repoList: any[] = Array.isArray(reposQuery.data) ? reposQuery.data : []
  const ghRepoList: any[] = Array.isArray(ghReposQuery.data) ? ghReposQuery.data : []
  const monitoringList: any[] = Array.isArray(monitoringQuery.data) ? monitoringQuery.data : []

  // Real aggregated metrics
  const metrics = useMemo(() => {
    const totalFiles = repoList.reduce((acc, r) => acc + (r.total_files || 0), 0)
    const totalNodes = repoList.reduce((acc, r) => acc + (r.graph_nodes || 0), 0)
    const totalEdges = repoList.reduce((acc, r) => acc + (r.graph_relationships || 0), 0)
    const totalScans = repoList.reduce((acc, r) => acc + (r.total_scans || 0), 0)
    return { totalFiles, totalNodes, totalEdges, totalScans }
  }, [repoList])

  // Real per-repository comparison data for BarChart
  const repoChartData = useMemo(() => {
    return repoList.map((r) => ({
      name: r.name,
      Files: r.total_files || 0,
      Nodes: r.graph_nodes || 0,
      Edges: r.graph_relationships || 0,
    }))
  }, [repoList])

  // Real language distribution across all repositories
  const languagePieData = useMemo(() => {
    const counts: Record<string, number> = {}
    repoList.forEach((r) => {
      const langs: string[] = Array.isArray(r.languages) ? r.languages : []
      langs.forEach((lang) => {
        counts[lang] = (counts[lang] || 0) + 1
      })
    })
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
  }, [repoList])

  const latestCommit = monitoringList[0]

  const isLoading = healthQuery.isLoading && reposQuery.isLoading

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
            <Badge
              variant={healthData?.status === 'healthy' ? 'success' : 'destructive'}
              className="capitalize"
            >
              {healthData?.status === 'healthy' ? (
                <CheckCircle2 className="h-3 w-3 mr-1" />
              ) : (
                <XCircle className="h-3 w-3 mr-1" />
              )}
              {healthData?.status || 'Unknown'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Live repository intelligence, AST graph telemetry, and infrastructure status
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/repositories">
            <Button variant="outline" size="sm" className="gap-1.5">
              <FolderGit2 className="h-4 w-4 text-primary" />
              Repositories
            </Button>
          </Link>
          <Link href="/chat">
            <Button size="sm" className="gap-1.5">
              <Sparkles className="h-4 w-4" />
              Ask AI Assistant
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Strip (100% Real Data) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-primary/15 bg-card/70">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Active Repositories</p>
              <p className="text-3xl font-bold mt-1">{repoList.length}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {ghRepoList.length} linked on GitHub
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
              <FolderGit2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-primary/15 bg-card/70">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Indexed Source Files</p>
              <p className="text-3xl font-bold mt-1">{metrics.totalFiles}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Across {metrics.totalScans} completed scans
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
              <FileCode2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-primary/15 bg-card/70">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Code Graph Entities</p>
              <p className="text-3xl font-bold mt-1">{metrics.totalNodes.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {metrics.totalEdges.toLocaleString()} semantic relationships
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <Network className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-primary/15 bg-card/70">
          <CardContent className="p-5 flex items-center justify-between">
            <div className="min-w-0 pr-2">
              <p className="text-xs font-medium text-muted-foreground">Latest Commit</p>
              <p className="text-xl font-bold mt-1 font-mono truncate">
                {latestCommit?.commit_sha || '—'}
              </p>
              <p className="text-xs text-muted-foreground mt-1 truncate">
                {latestCommit?.full_name || 'No commits tracked'}
              </p>
            </div>
            <div className="h-11 w-11 rounded-xl bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0">
              <GitCommitHorizontal className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row (Real Data) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Repository Graph & File Telemetry</CardTitle>
            <CardDescription className="text-xs">
              Real file counts, Neo4j AST nodes, and relationships per indexed repository
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {repoChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={repoChartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                  <XAxis dataKey="name" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      color: 'hsl(var(--foreground))',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))', fontWeight: 600 }}
                    itemStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Files" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Nodes" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Edges" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                No repositories indexed yet. Connect a repository in Settings.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold">Detected Languages</CardTitle>
            <CardDescription className="text-xs">
              Language presence across active repositories
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {languagePieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={languagePieData}
                    cx="50%"
                    cy="46%"
                    innerRadius={55}
                    outerRadius={82}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {languagePieData.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      color: 'hsl(var(--foreground))',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))', fontWeight: 600 }}
                    itemStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                No language telemetry available yet.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Operational Row: Monitoring & GitHub Sync Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monitoring: Latest Committed Connected Repositories */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Radar className="h-4 w-4 text-primary" />
                Monitoring
              </CardTitle>
              <CardDescription className="text-xs">
                Latest commits across connected repositories
              </CardDescription>
            </div>
            <Link href="/impact">
              <Button variant="ghost" size="sm" className="text-xs gap-1">
                View All <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {monitoringQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : monitoringList.length > 0 ? (
              monitoringList.map((item: any) => (
                <Link
                  key={item.connected_repo_id}
                  href="/impact"
                  className="block p-3 rounded-lg border bg-muted/20 hover:border-primary/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground truncate">
                      {item.full_name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.commit_sha && (
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {item.commit_sha}
                        </Badge>
                      )}
                      <Badge variant="secondary" className="text-[10px] font-mono">
                        {item.branch}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 truncate">
                    {item.commit_message || 'No commit message available'}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-1.5">
                    <span>{item.commit_author ? `by ${item.commit_author}` : 'GitHub'}</span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {item.commit_date ? new Date(item.commit_date).toLocaleString() : 'Recently'}
                    </span>
                  </div>
                </Link>
              ))
            ) : (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No connected repositories being monitored.
              </p>
            )}
          </CardContent>
        </Card>

        {/* GitHub Sync Status */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-primary" />
              GitHub Sync Status
            </CardTitle>
            <CardDescription className="text-xs">Connected repository pipelines</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {ghRepoList.length > 0 ? (
              ghRepoList.map((cr: any) => (
                <div
                  key={cr.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border bg-muted/20"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{cr.full_name}</p>
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Clock className="h-3 w-3" />
                      {cr.last_synced_at
                        ? new Date(cr.last_synced_at).toLocaleDateString()
                        : 'Pending initial sync'}
                    </p>
                  </div>
                  <Badge
                    variant={
                      cr.sync_status === 'synced'
                        ? 'success'
                        : cr.sync_status === 'failed'
                        ? 'destructive'
                        : 'secondary'
                    }
                    className="text-[10px] capitalize shrink-0"
                  >
                    {cr.sync_status || 'pending'}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground py-4 text-center">
                No GitHub repositories connected.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Active Repositories Overview */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-semibold">Indexed Repositories</CardTitle>
            <CardDescription className="text-xs">
              Quick access to architecture diagrams and generated documentation
            </CardDescription>
          </div>
          <Link href="/repositories">
            <Button variant="ghost" size="sm" className="text-xs gap-1">
              View All <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {repoList.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {repoList.map((repo) => (
                <div
                  key={repo.id}
                  className="p-4 rounded-xl border bg-muted/20 hover:border-primary/30 transition-colors space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-base truncate">{repo.name}</span>
                        <Badge
                          variant={repo.sync_status === 'synced' ? 'success' : 'secondary'}
                          className="text-[10px] capitalize"
                        >
                          {repo.sync_status || 'indexed'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground font-mono flex items-center gap-1 mt-0.5 truncate">
                        <GitBranch className="h-3 w-3 shrink-0" />
                        {repo.github_full_name || repo.url} ({repo.default_branch || 'main'})
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-background border">
                      <span className="text-muted-foreground block text-[10px]">Files</span>
                      <span className="font-bold">{repo.total_files || 0}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-background border">
                      <span className="text-muted-foreground block text-[10px]">Graph Nodes</span>
                      <span className="font-bold text-primary">{repo.graph_nodes || 0}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-background border">
                      <span className="text-muted-foreground block text-[10px]">Edges</span>
                      <span className="font-bold">{repo.graph_relationships || 0}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <div className="flex flex-wrap gap-1">
                      {(repo.languages || []).slice(0, 4).map((lang: string) => (
                        <Badge key={lang} variant="outline" className="text-[10px]">
                          {lang}
                        </Badge>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Link href={`/architecture?repoId=${repo.id}`}>
                        <Button size="sm" variant="secondary" className="h-7 text-xs gap-1">
                          <Boxes className="h-3 w-3" />
                          Architecture
                        </Button>
                      </Link>
                      <Link href={`/docs?repoId=${repo.id}`}>
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
                          <FileText className="h-3 w-3" />
                          Docs
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No repositories indexed yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
