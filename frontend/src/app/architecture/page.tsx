'use client'
import { useState, useEffect, useMemo, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DiagramCanvas } from '@/components/architecture/diagram-canvas'
import {
  buildDependencyMermaid,
  buildCallGraphMermaid,
  buildComponentMermaid,
  normalizeCallNodes,
  type NormalizedCallNode,
} from '@/lib/diagram-builders'
import { toast } from 'sonner'
import {
  Boxes,
  GitBranch,
  AlertTriangle,
  RefreshCw,
  FolderGit2,
  Loader2,
  Sparkles,
  Layers,
  Network,
  Download,
  Package,
  CheckCircle2,
} from 'lucide-react'

function ArchitecturePageContent() {
  const qc = useQueryClient()
  const router = useRouter()
  const searchParams = useSearchParams()

  const reposQuery = useQuery({
    queryKey: ['repositories'],
    queryFn: () => api.get('/api/v1/repositories'),
  })

  const repoList: any[] = reposQuery.data || []

  const paramRepoId = searchParams.get('repoId') ? Number(searchParams.get('repoId')) : null
  const [repoId, setRepoId] = useState<number>(paramRepoId || 9)
  const [includeExternalDeps, setIncludeExternalDeps] = useState(false)
  const [callModuleFilter, setCallModuleFilter] = useState('all')

  useEffect(() => {
    if (paramRepoId && paramRepoId !== repoId) {
      setRepoId(paramRepoId)
    }
  }, [paramRepoId, repoId])

  useEffect(() => {
    if (repoList.length > 0 && !repoList.some((r: any) => r.id === repoId)) {
      const defaultId = repoList[0].id
      setRepoId(defaultId)
      router.replace(`/architecture?repoId=${defaultId}`)
    }
  }, [repoList, repoId, router])

  const handleRepoChange = (newId: number) => {
    setRepoId(newId)
    setCallModuleFilter('all')
    router.replace(`/architecture?repoId=${newId}`)
  }

  const archListQuery = useQuery({
    queryKey: ['architecture', repoId],
    queryFn: () => api.get(`/api/v1/repositories/${repoId}/architecture`).catch(() => []),
    enabled: !!repoId,
  })

  const archModels: any[] = archListQuery.data || []

  const layerModel = archModels.find((m: any) => m.model_type === 'layers')
  const depModel = archModels.find((m: any) => m.model_type === 'dependencies')
  const callModel = archModels.find((m: any) => m.model_type === 'callgraph')
  const compModel = archModels.find((m: any) => m.model_type === 'components')

  const layerDetail = useQuery({
    queryKey: ['arch-model', layerModel?.id],
    queryFn: () => api.get(`/api/v1/architecture/${layerModel.id}`),
    enabled: !!layerModel?.id,
  })

  const depDetail = useQuery({
    queryKey: ['arch-model', depModel?.id],
    queryFn: () => api.get(`/api/v1/architecture/${depModel.id}`),
    enabled: !!depModel?.id,
  })

  const callDetail = useQuery({
    queryKey: ['arch-model', callModel?.id],
    queryFn: () => api.get(`/api/v1/architecture/${callModel.id}`),
    enabled: !!callModel?.id,
  })

  const compDetail = useQuery({
    queryKey: ['arch-model', compModel?.id],
    queryFn: () => api.get(`/api/v1/architecture/${compModel.id}`),
    enabled: !!compModel?.id,
  })

  const violationsQuery = useQuery({
    queryKey: ['arch-violations', repoId],
    queryFn: () => api.get(`/api/v1/repositories/${repoId}/architecture/violations`).catch(() => []),
    enabled: !!repoId,
  })

  const generateMutation = useMutation({
    mutationFn: () => api.post(`/api/v1/repositories/${repoId}/architecture/generate`, {}),
    onSuccess: (data: any) => {
      toast.success(`Architecture generated! ${data.models_created + data.models_updated} models, ${data.diagrams_generated} diagrams`)
      qc.invalidateQueries({ queryKey: ['architecture', repoId] })
      qc.invalidateQueries({ queryKey: ['arch-model'] })
      qc.invalidateQueries({ queryKey: ['arch-violations', repoId] })
    },
    onError: () => toast.error('Failed to generate architecture'),
  })

  const currentRepo = repoList.find((r: any) => r.id === repoId)

  // Raw Mermaid fallbacks
  const rawLayerMermaid = layerDetail.data?.diagrams?.find((d: any) => d.format === 'mermaid')?.content || ''
  const rawDepMermaid = depDetail.data?.diagrams?.find((d: any) => d.format === 'mermaid')?.content || ''
  const rawCallMermaid = callDetail.data?.diagrams?.find((d: any) => d.format === 'mermaid')?.content || ''
  const rawCompMermaid = compDetail.data?.diagrams?.find((d: any) => d.format === 'mermaid')?.content || ''

  // Structured data
  const layerData = layerDetail.data?.data?.layers || {}
  const depData = depDetail.data?.data || {}
  const callData = callDetail.data?.data || {}
  const compData = compDetail.data?.data || {}
  const violations: any[] = violationsQuery.data || []

  // Enhanced, readable Mermaid builders
  const depMermaid = useMemo(
    () => buildDependencyMermaid(depData, rawDepMermaid, includeExternalDeps),
    [depData, rawDepMermaid, includeExternalDeps]
  )
  const callMermaid = useMemo(
    () => buildCallGraphMermaid(callData, rawCallMermaid, callModuleFilter),
    [callData, rawCallMermaid, callModuleFilter]
  )
  const compMermaid = useMemo(
    () => buildComponentMermaid(compData, rawCompMermaid),
    [compData, rawCompMermaid]
  )

  // Derived stats for Dependencies & Call Graph
  const fileDependencies: Record<string, string[]> = depData?.file_dependencies || {}

  const callNodes: NormalizedCallNode[] = useMemo(() => {
    const raw: any[] = Array.isArray(callData?.nodes) ? callData.nodes : []
    return normalizeCallNodes(raw)
  }, [callData])

  const callModules = useMemo(() => {
    const mods = new Set<string>()
    callNodes.forEach((n) => mods.add(n.module))
    return Array.from(mods).sort()
  }, [callNodes])

  const componentEntries = Object.entries(compData?.components || {})

  const downloadDiagram = (type: string, content: string, format: string = 'mmd') => {
    if (!content) {
      toast.error('No diagram content to download')
      return
    }
    const filename = `${currentRepo?.name || 'repo'}_${type}_diagram.${format}`
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success(`Downloaded ${filename}`)
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Architecture Intelligence</h1>
          <p className="text-muted-foreground">
            Interactive architecture layers, dependency graphs, and call hierarchies for{' '}
            <span className="font-medium text-foreground">{currentRepo?.name || 'repository'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-card border rounded-md px-3 py-1.5 shadow-sm">
            <FolderGit2 className="h-4 w-4 text-primary" />
            <select
              value={repoId}
              onChange={(e) => handleRepoChange(Number(e.target.value))}
              className="bg-transparent text-sm font-medium focus:outline-none cursor-pointer"
            >
              {repoList.map((r: any) => (
                <option key={r.id} value={r.id} className="bg-background text-foreground">
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadDiagram('layer_architecture', rawLayerMermaid, 'mmd')}
            disabled={!rawLayerMermaid}
          >
            <Download className="h-4 w-4 mr-1.5" />
            Export Diagram
          </Button>

          <Button
            size="sm"
            onClick={() => generateMutation.mutate()}
            disabled={generateMutation.isPending}
            className="flex items-center gap-1.5"
          >
            {generateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {archModels.length > 0 ? 'Regenerate' : 'Generate Architecture'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              qc.invalidateQueries({ queryKey: ['architecture', repoId] })
              qc.invalidateQueries({ queryKey: ['arch-model'] })
              qc.invalidateQueries({ queryKey: ['arch-violations', repoId] })
            }}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-card/60">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Architecture Layers</p>
              <p className="text-2xl font-bold mt-0.5">{Object.keys(layerData).length}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <Layers className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/60">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Tracked Files / Imports</p>
              <p className="text-2xl font-bold mt-0.5">{Object.keys(fileDependencies).length}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
              <GitBranch className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/60">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Call Graph Functions</p>
              <p className="text-2xl font-bold mt-0.5">{callNodes.length}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-violet-500/10 text-violet-400 flex items-center justify-center">
              <Network className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/60">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Architecture Violations</p>
              <p className="text-2xl font-bold mt-0.5">{violations.length}</p>
            </div>
            <div
              className={`h-9 w-9 rounded-lg flex items-center justify-center ${
                violations.length > 0
                  ? 'bg-destructive/10 text-destructive'
                  : 'bg-emerald-500/10 text-emerald-400'
              }`}
            >
              {violations.length > 0 ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
            </div>
          </CardContent>
        </Card>
      </div>

      {archModels.length === 0 && !archListQuery.isLoading && (
        <Card className="border-dashed bg-muted/30">
          <CardContent className="p-8 text-center space-y-3">
            <Boxes className="h-10 w-10 text-muted-foreground mx-auto" />
            <div>
              <h3 className="font-semibold text-lg">No architecture models generated yet</h3>
              <p className="text-sm text-muted-foreground">
                Click below to analyze the codebase and generate diagrams for {currentRepo?.name}.
              </p>
            </div>
            <Button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending}>
              {generateMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
              Generate Architecture Now
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="layers">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="layers" className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            Architecture Layers ({Object.keys(layerData).length})
          </TabsTrigger>
          <TabsTrigger value="dependencies" className="flex items-center gap-1.5">
            <GitBranch className="h-3.5 w-3.5" />
            Dependencies ({Object.keys(fileDependencies).length})
          </TabsTrigger>
          <TabsTrigger value="callgraph" className="flex items-center gap-1.5">
            <Network className="h-3.5 w-3.5" />
            Call Graph ({callNodes.length})
          </TabsTrigger>
          <TabsTrigger value="components" className="flex items-center gap-1.5">
            <Boxes className="h-3.5 w-3.5" />
            Components ({componentEntries.length})
          </TabsTrigger>
          <TabsTrigger value="violations" className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            Violations ({violations.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: ARCHITECTURE LAYERS */}
        <TabsContent value="layers" className="mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  {currentRepo?.name} — Layer Diagram
                </CardTitle>
                <CardDescription>Extracted architectural boundaries and data flow (drag to pan, use toolbar to zoom)</CardDescription>
              </CardHeader>
              <CardContent>
                <DiagramCanvas
                  code={rawLayerMermaid}
                  title="Layer Architecture"
                  subtitle={`${Object.keys(layerData).length} layers`}
                  fileName={`${currentRepo?.name || 'repo'}_layers`}
                  emptyMessage='Click "Generate Architecture" to produce layer diagrams.'
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Layer Breakdown</CardTitle>
                <CardDescription>{currentRepo?.name} files by architectural layer</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {Object.keys(layerData).length > 0 ? (
                    Object.entries(layerData).map(([layer, files]: any) => (
                      <div key={layer} className="p-3 bg-muted/40 rounded-lg border">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-sm font-semibold uppercase tracking-wider text-primary">{layer}</span>
                          <Badge variant="secondary">{Array.isArray(files) ? files.length : 0} files</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground space-y-0.5 max-h-36 overflow-auto">
                          {Array.isArray(files) &&
                            files.map((f: string, idx: number) => (
                              <div key={idx} className="truncate font-mono">
                                {f}
                              </div>
                            ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">No layers available. Generate architecture above.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: DEPENDENCIES */}
        <TabsContent value="dependencies" className="mt-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <GitBranch className="h-4 w-4 text-primary" />
                    {currentRepo?.name} — Dependency Graph
                  </CardTitle>
                  <CardDescription>Module and file import dependencies extracted from source code</CardDescription>
                </div>
                <Button
                  variant={includeExternalDeps ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setIncludeExternalDeps((v) => !v)}
                  className="text-xs shrink-0"
                >
                  <Package className="h-3.5 w-3.5 mr-1.5" />
                  {includeExternalDeps ? 'Showing External Packages' : 'Show External Packages'}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {depDetail.isLoading ? (
                <Skeleton className="h-[320px] w-full rounded-xl" />
              ) : (
                <DiagramCanvas
                  code={depMermaid}
                  title="Module Dependency Graph"
                  subtitle={`${Object.keys(fileDependencies).length} files`}
                  fileName={`${currentRepo?.name || 'repo'}_dependencies`}
                  emptyMessage='Click "Generate Architecture" to analyze dependencies.'
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: CALL GRAPH */}
        <TabsContent value="callgraph" className="mt-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Network className="h-4 w-4 text-primary" />
                    {currentRepo?.name} — Function Call Graph
                  </CardTitle>
                  <CardDescription>
                    Clean module-grouped call hierarchy ({callNodes.length} functions)
                  </CardDescription>
                </div>
                {callModules.length > 0 && (
                  <select
                    value={callModuleFilter}
                    onChange={(e) => setCallModuleFilter(e.target.value)}
                    className="h-8 rounded-md border bg-card px-2.5 text-xs font-medium focus:outline-none cursor-pointer"
                  >
                    <option value="all">All Modules ({callNodes.length})</option>
                    {callModules.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {callDetail.isLoading ? (
                <Skeleton className="h-[320px] w-full rounded-xl" />
              ) : (
                <DiagramCanvas
                  code={callMermaid}
                  title="Function Call Graph"
                  subtitle={callModuleFilter === 'all' ? 'All modules' : `Module: ${callModuleFilter}`}
                  fileName={`${currentRepo?.name || 'repo'}_callgraph`}
                  emptyMessage='Click "Generate Architecture" to map function call chains.'
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: COMPONENTS */}
        <TabsContent value="components" className="mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Boxes className="h-4 w-4 text-primary" />
                  {currentRepo?.name} — Logical Components
                </CardTitle>
                <CardDescription>Subsystem and module boundaries identified in {currentRepo?.name}</CardDescription>
              </CardHeader>
              <CardContent>
                {compDetail.isLoading ? (
                  <Skeleton className="h-[500px] w-full rounded-xl" />
                ) : (
                  <DiagramCanvas
                    code={compMermaid}
                    title="Component Architecture"
                    subtitle={`${componentEntries.length} components`}
                    fileName={`${currentRepo?.name || 'repo'}_components`}
                    emptyMessage='Click "Generate Architecture" to detect components.'
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Component Inventory</CardTitle>
                <CardDescription>Detected subsystems and exported functions</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3 max-h-[480px] overflow-auto pr-1">
                  {componentEntries.length > 0 ? (
                    componentEntries.map(([compName, info]: [string, any]) => {
                      const fns =
                        typeof info?.functions === 'string'
                          ? info.functions
                              .split(/\s+/)
                              .filter((f: string) => f.length >= 2 && !f.includes('(') && !f.includes('='))
                          : []
                      return (
                        <div key={compName} className="p-3 bg-muted/40 rounded-lg border space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold uppercase tracking-wider text-primary">
                              {compName}
                            </span>
                            <Badge variant="secondary">{fns.length} functions</Badge>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {fns.slice(0, 12).map((fn: string, i: number) => (
                              <span
                                key={i}
                                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-background border text-muted-foreground"
                              >
                                {fn}()
                              </span>
                            ))}
                          </div>
                        </div>
                      )
                    })
                  ) : (
                    <p className="text-sm text-muted-foreground">No components available.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 5: VIOLATIONS */}
        <TabsContent value="violations" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                Architecture Violations
              </CardTitle>
              <CardDescription>Boundary violations and circular dependency alerts for {currentRepo?.name}</CardDescription>
            </CardHeader>
            <CardContent>
              {violations.length > 0 ? (
                <div className="space-y-3">
                  {violations.map((v: any, i: number) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 p-3 bg-destructive/10 border border-destructive/20 rounded-lg"
                    >
                      <AlertTriangle className="h-4 w-4 text-destructive mt-0.5" />
                      <div>
                        <p className="text-sm font-medium">{v.description || v.violation_type}</p>
                        <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                          {v.source_file} &rarr; {v.target_file}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center space-y-2">
                  <Badge variant="outline" className="text-emerald-500 border-emerald-500">
                    Clean Architecture
                  </Badge>
                  <p className="text-sm text-muted-foreground">
                    No architecture violations or circular dependencies detected in {currentRepo?.name}.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default function ArchitecturePage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <ArchitecturePageContent />
    </Suspense>
  )
}
