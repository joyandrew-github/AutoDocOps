'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  AlertTriangle,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { toast } from 'sonner'

interface DiagramCanvasProps {
  code: string
  title?: string
  subtitle?: string
  fileName?: string
  emptyMessage?: string
  minHeight?: string
}

export function DiagramCanvas({
  code,
  title,
  subtitle,
  fileName = 'diagram',
  emptyMessage = 'No diagram data available.',
}: DiagramCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [svg, setSvg] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const panStart = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null)

  useEffect(() => {
    const cleanMermaidStray = () => {
      if (typeof document !== 'undefined') {
        document.querySelectorAll('div[id^="dmermaid"]').forEach((el) => el.remove())
      }
    }

    if (!code || !code.trim()) {
      setSvg('')
      setError(null)
      setLoading(false)
      cleanMermaidStray()
      return
    }

    setLoading(true)
    setError(null)
    setZoom(1)
    let cancelled = false

    import('mermaid')
      .then(async (m) => {
        try {
          m.default.initialize({
            startOnLoad: false,
            theme: 'base',
            securityLevel: 'loose',
            suppressErrorRendering: true,
            maxEdges: 2500,
            maxTextSize: 200000,
            flowchart: {
              curve: 'basis',
              htmlLabels: true,
              padding: 18,
              nodeSpacing: 40,
              rankSpacing: 55,
            },
            themeVariables: {
              darkMode: true,
              background: 'transparent',
              fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
              fontSize: '13px',
              primaryColor: '#1e293b',
              primaryTextColor: '#f8fafc',
              primaryBorderColor: '#6366f1',
              lineColor: '#64748b',
              secondaryColor: '#0f172a',
              tertiaryColor: '#1e1b4b',
              clusterBkg: 'rgba(30, 41, 59, 0.55)',
              clusterBorder: '#475569',
              edgeLabelBackground: '#0f172a',
            },
          } as any)

          cleanMermaidStray()

          const isValid = await m.default.parse(code, { suppressErrors: true }).catch(() => false)
          if (!isValid) {
            if (!cancelled) {
              cleanMermaidStray()
              setError('Diagram definition could not be parsed by Mermaid.')
              setLoading(false)
            }
            return
          }

          const id = 'mermaid_' + Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 8)
          const { svg: renderedSvg } = await m.default.render(id, code)

          if (!cancelled) {
            cleanMermaidStray()
            setSvg(renderedSvg)
            setLoading(false)
          }
        } catch (err: any) {
          if (!cancelled) {
            cleanMermaidStray()
            setError(err?.message || 'Error rendering Mermaid diagram')
            setLoading(false)
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          cleanMermaidStray()
          setError('Failed to load Mermaid module')
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
      cleanMermaidStray()
    }
  }, [code])

  const handleDownloadMmd = () => {
    if (!code) return
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${fileName}.mmd`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success(`Exported ${fileName}.mmd`)
  }

  const handleDownloadSvg = () => {
    if (!svg) return
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${fileName}.svg`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success(`Exported ${fileName}.svg`)
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return
    setIsPanning(true)
    panStart.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: containerRef.current.scrollLeft,
      scrollTop: containerRef.current.scrollTop,
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPanning || !panStart.current || !containerRef.current) return
    const dx = e.clientX - panStart.current.x
    const dy = e.clientY - panStart.current.y
    containerRef.current.scrollLeft = panStart.current.scrollLeft - dx
    containerRef.current.scrollTop = panStart.current.scrollTop - dy
  }

  const stopPan = () => {
    setIsPanning(false)
    panStart.current = null
  }

  if (!code || !code.trim()) {
    return (
      <div className="min-h-[240px] flex flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-8 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </div>
    )
  }

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-4 z-50 flex flex-col rounded-xl border bg-slate-950 shadow-2xl'
          : 'flex flex-col rounded-xl border border-slate-800/80 bg-slate-950/95 shadow-sm overflow-hidden'
      }
    >
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/80 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          {title && <span className="text-xs font-semibold text-slate-200 truncate">{title}</span>}
          {subtitle && (
            <Badge variant="outline" className="text-[10px] border-slate-700 text-slate-400 font-normal">
              {subtitle}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="w-11 text-center text-[11px] font-mono text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={() => setZoom(1)}
            title="Reset zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>

          <div className="mx-1 h-4 w-px bg-slate-800" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px] text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={handleDownloadSvg}
            disabled={!svg}
          >
            <Download className="h-3 w-3 mr-1" />
            SVG
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px] text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={handleDownloadMmd}
          >
            <Download className="h-3 w-3 mr-1" />
            MMD
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      {/* Viewport */}
      {loading ? (
        <div className={`${isFullscreen ? 'flex-1' : 'min-h-[260px]'} flex flex-col items-center justify-center gap-2 text-slate-400`}>
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
          <span className="text-xs">Rendering architecture diagram...</span>
        </div>
      ) : error ? (
        <div className="p-4 m-4 rounded-lg border border-amber-500/30 bg-amber-950/20 space-y-2">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
            <AlertTriangle className="h-4 w-4" />
            <span>Diagram Render Warning</span>
          </div>
          <p className="text-xs text-slate-300">{error}</p>
          <pre className="text-xs bg-slate-900/90 p-3 rounded font-mono overflow-auto max-h-60 whitespace-pre text-slate-300">
            {code}
          </pre>
        </div>
      ) : isFullscreen ? (
        <div
          ref={containerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={stopPan}
          onMouseLeave={stopPan}
          className={`flex-1 relative overflow-auto select-none bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:18px_18px] p-6 ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div
            className="inline-flex min-w-full min-h-full items-center justify-center transition-transform duration-100 ease-out origin-top"
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center top' }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      ) : (
        <div className="w-full bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:18px_18px] p-6">
          <div
            className="w-full flex justify-center items-center transition-transform duration-100 ease-out [&>svg]:max-w-full [&>svg]:h-auto"
            style={zoom !== 1 ? { transform: `scale(${zoom})`, transformOrigin: 'center top' } : undefined}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      )}
    </div>
  )
}
