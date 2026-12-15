function safeId(raw: string): string {
  return 'n_' + raw.replace(/[^a-zA-Z0-9_]/g, '_')
}

function safeLabel(raw: string): string {
  return raw.replace(/"/g, "'").replace(/[\r\n]+/g, ' ').trim()
}

export function isNoisySymbol(name: string): boolean {
  const s = name.trim()
  if (!s || s.length < 2) return true
  if (s.includes('(') || s.includes('=') || s.startsWith('async ') || s === 'ync') return true
  return false
}

export interface NormalizedCallNode {
  key: string
  name: string
  module: string
  filePath?: string
}

export function normalizeCallNodes(rawNodes: any[]): NormalizedCallNode[] {
  const seen = new Set<string>()
  const result: NormalizedCallNode[] = []

  for (const n of rawNodes) {
    let moduleName = 'core'
    let fnName = ''
    let filePath: string | undefined

    if (typeof n === 'string') {
      if (n.includes(':')) {
        const parts = n.split(':')
        moduleName = parts[0] || 'core'
        fnName = parts.slice(1).join(':')
      } else {
        fnName = n
      }
    } else if (n && typeof n === 'object') {
      fnName = String(n.name || '')
      filePath = typeof n.file_path === 'string' ? n.file_path : undefined
      if (filePath) {
        const parts = filePath.split('/')
        moduleName = parts.length > 1 ? parts[0] : 'root'
      } else if (typeof n.id === 'string' && n.id.includes(':')) {
        const idParts = n.id.split(':')
        fnName = fnName || idParts[idParts.length - 1]
      }
    }

    if (isNoisySymbol(fnName)) continue
    const key = `${moduleName}:${fnName}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ key, name: fnName, module: moduleName, filePath })
  }

  return result
}

/**
 * Build a clean, module-grouped Dependency Graph from file_dependencies JSON.
 */
export function buildDependencyMermaid(
  depData: any,
  fallbackMermaid: string,
  includeExternal: boolean = false
): string {
  const fileDeps: Record<string, string[]> | undefined = depData?.file_dependencies
  if (!fileDeps || Object.keys(fileDeps).length === 0) {
    return fallbackMermaid
  }

  const lines: string[] = ['flowchart LR']
  const groups: Record<string, string[]> = {}
  const edges: string[] = []
  const externalSet = new Set<string>()

  const getGroup = (filePath: string) => {
    const parts = filePath.split('/')
    return parts.length > 1 ? parts[0] : 'root'
  }

  const fileKeys = Object.keys(fileDeps)
  fileKeys.forEach((file) => {
    const grp = getGroup(file)
    if (!groups[grp]) groups[grp] = []
    groups[grp].push(file)
  })

  Object.entries(groups).forEach(([grp, files]) => {
    lines.push(`  subgraph ${safeId('grp_' + grp)}["${safeLabel(grp.toUpperCase())}"]`)
    files.forEach((f) => {
      const shortName = f.split('/').pop() || f
      lines.push(`    ${safeId(f)}["${safeLabel(shortName)}"]`)
    })
    lines.push('  end')
  })

  fileKeys.forEach((src) => {
    const deps = Array.isArray(fileDeps[src]) ? fileDeps[src] : []
    deps.forEach((dep) => {
      if (typeof dep !== 'string') return
      const cleanDep = dep.replace(/^\.\.?\//, '').replace(/^\.\//, '')
      const matchedTarget = fileKeys.find(
        (k) =>
          k === cleanDep ||
          k === `${cleanDep}.js` ||
          k === `${cleanDep}.ts` ||
          k.endsWith(`/${cleanDep}.js`) ||
          k.endsWith(`/${cleanDep}`)
      )
      if (matchedTarget && matchedTarget !== src) {
        edges.push(`  ${safeId(src)} --> ${safeId(matchedTarget)}`)
      } else if (includeExternal && !dep.startsWith('.')) {
        externalSet.add(dep)
        edges.push(`  ${safeId(src)} -.-> ${safeId('ext_' + dep)}`)
      }
    })
  })

  if (includeExternal && externalSet.size > 0) {
    lines.push(`  subgraph ext_packages["EXTERNAL PACKAGES"]`)
    Array.from(externalSet)
      .slice(0, 20)
      .forEach((pkg) => {
        lines.push(`    ${safeId('ext_' + pkg)}(["${safeLabel(pkg)}"])`)
      })
    lines.push('  end')
  }

  if (edges.length === 0 && !includeExternal) {
    return buildDependencyMermaid(depData, fallbackMermaid, true)
  }

  lines.push(...Array.from(new Set(edges)).slice(0, 120))
  lines.push('  classDef default fill:#1e293b,stroke:#6366f1,stroke-width:1.5px,color:#f8fafc,rx:6,ry:6;')
  return lines.join('\n')
}

/**
 * Build a clean, readable Call Graph grouped by module, filtering noisy parser artifacts.
 */
export function buildCallGraphMermaid(
  callData: any,
  fallbackMermaid: string,
  moduleFilter: string = 'all'
): string {
  const rawNodes: any[] = Array.isArray(callData?.nodes) ? callData.nodes : []
  const rawEdges: Array<{ source: string; target: string; type?: string }> = Array.isArray(callData?.edges)
    ? callData.edges
    : []

  const cleanNodes = normalizeCallNodes(rawNodes)
  if (cleanNodes.length === 0) {
    return fallbackMermaid
  }

  const filteredNodes =
    moduleFilter === 'all'
      ? cleanNodes
      : cleanNodes.filter((n) => n.module === moduleFilter)

  const nodeKeySet = new Set(filteredNodes.map((n) => n.key))
  const grouped: Record<string, NormalizedCallNode[]> = {}

  filteredNodes.forEach((n) => {
    if (!grouped[n.module]) grouped[n.module] = []
    grouped[n.module].push(n)
  })

  const lines: string[] = ['flowchart LR']

  Object.entries(grouped).forEach(([mod, funcs]) => {
    lines.push(`  subgraph ${safeId('mod_' + mod)}["${safeLabel(mod.toUpperCase())}"]`)
    funcs.slice(0, 22).forEach((fn) => {
      lines.push(`    ${safeId(fn.key)}["${safeLabel(fn.name)}()"]`)
    })
    lines.push('  end')
  })

  const visibleKeys = new Set(
    Object.values(grouped).flatMap((arr) => arr.slice(0, 22).map((n) => n.key))
  )

  const crossEdges: string[] = []
  const seenIntraSrc = new Set<string>()
  const prunedIntra: string[] = []

  rawEdges.forEach((e) => {
    if (typeof e?.source !== 'string' || typeof e?.target !== 'string') return
    if (!nodeKeySet.has(e.source) || !nodeKeySet.has(e.target)) return
    if (!visibleKeys.has(e.source) || !visibleKeys.has(e.target)) return
    if (e.source === e.target) return

    const srcMod = e.source.split(':')[0]
    const tgtMod = e.target.split(':')[0]
    if (srcMod !== tgtMod) {
      crossEdges.push(`  ${safeId(e.source)} --> ${safeId(e.target)}`)
    } else if (!seenIntraSrc.has(e.source)) {
      seenIntraSrc.add(e.source)
      prunedIntra.push(`  ${safeId(e.source)} -.-> ${safeId(e.target)}`)
    }
  })

  lines.push(...Array.from(new Set(crossEdges)).slice(0, 50))
  lines.push(...prunedIntra.slice(0, 35))
  lines.push('  classDef default fill:#0f172a,stroke:#06b6d4,stroke-width:1.5px,color:#f8fafc,rx:6,ry:6;')

  return lines.join('\n')
}

/**
 * Build a clean Component Architecture diagram from components JSON.
 */
export function buildComponentMermaid(compData: any, fallbackMermaid: string): string {
  const comps: Record<string, any> | undefined = compData?.components
  if (!comps || Object.keys(comps).length === 0) {
    return fallbackMermaid
  }

  const lines: string[] = ['flowchart TB']
  Object.entries(comps).forEach(([compName, info]) => {
    const rawFns = typeof info?.functions === 'string' ? info.functions.split(/\s+/) : []
    const cleanFns = rawFns.filter((f: string) => !isNoisySymbol(f)).slice(0, 8)
    lines.push(`  subgraph ${safeId('comp_' + compName)}["${safeLabel(compName.toUpperCase())}"]`)
    if (cleanFns.length === 0) {
      lines.push(`    ${safeId(compName + '_empty')}["${safeLabel(compName)} module"]`)
    } else {
      cleanFns.forEach((fn: string) => {
        lines.push(`    ${safeId(compName + '_' + fn)}["${safeLabel(fn)}()"]`)
      })
    }
    lines.push('  end')
  })

  lines.push('  classDef default fill:#1e293b,stroke:#8b5cf6,stroke-width:1.5px,color:#f8fafc,rx:6,ry:6;')
  return lines.join('\n')
}
