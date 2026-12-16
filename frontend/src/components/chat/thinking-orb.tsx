'use client'

import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

export type ThinkingOrbState = 'thinking' | 'searching' | 'solving'

interface ThinkingOrbProps {
  state?: ThinkingOrbState
  size?: number
  className?: string
}

interface DotPoint {
  theta: number
  phi: number
  phase: number
}

const DOT_COUNT = 42
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

const POINTS: DotPoint[] = Array.from({ length: DOT_COUNT }, (_, i) => {
  const y = 1 - (i / (DOT_COUNT - 1)) * 2
  const phi = Math.acos(Math.max(-1, Math.min(1, y)))
  const theta = GOLDEN_ANGLE * i
  return { theta, phi, phase: i * 0.37 }
})

export function ThinkingOrb({
  state = 'thinking',
  size = 28,
  className,
}: ThinkingOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    const start = performance.now()

    const render = (now: number) => {
      const dpr = window.devicePixelRatio || 1
      const targetPx = Math.round(size * dpr)
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx
        canvas.height = targetPx
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size, size)

      const isDark = document.documentElement.classList.contains('dark')
      const t = (now - start) / 1000
      const cx = size / 2
      const cy = size / 2

      const speed =
        state === 'searching' ? 2.1 : state === 'solving' ? 1.55 : 1.05
      const baseRadius = size * 0.33
      const breathe =
        state === 'searching'
          ? 1 + 0.14 * Math.sin(t * 4.2)
          : state === 'solving'
            ? 1 + 0.08 * Math.sin(t * 3.0)
            : 1 + 0.1 * Math.sin(t * 2.1)

      const rotY = t * speed * 0.9
      const rotX = t * speed * 0.45 + 0.35

      const cosY = Math.cos(rotY)
      const sinY = Math.sin(rotY)
      const cosX = Math.cos(rotX)
      const sinX = Math.sin(rotX)

      const projected: {
        x: number
        y: number
        z: number
        r: number
        alpha: number
      }[] = []

      for (const pt of POINTS) {
        const wave =
          state === 'searching'
            ? 0.16 * Math.sin(t * 5 + pt.phi * 3)
            : state === 'solving'
              ? 0.1 * Math.cos(t * 4 + pt.phase)
              : 0.08 * Math.sin(t * 2.5 + pt.phase)

        const r3 = baseRadius * (breathe + wave)
        const sx = Math.sin(pt.phi) * Math.cos(pt.theta)
        const sy = Math.cos(pt.phi)
        const sz = Math.sin(pt.phi) * Math.sin(pt.theta)

        // Rotate around Y then X
        const x1 = sx * cosY - sz * sinY
        const z1 = sx * sinY + sz * cosY
        const y2 = sy * cosX - z1 * sinX
        const z2 = sy * sinX + z1 * cosX

        const depth = (z2 + 1) / 2 // 0 (back) .. 1 (front)
        const px = cx + x1 * r3
        const py = cy + y2 * r3
        const dotR = Math.max(0.75, (size / 28) * (0.85 + depth * 1.15))
        const alpha = 0.22 + depth * 0.78

        projected.push({ x: px, y: py, z: z2, r: dotR, alpha })
      }

      projected.sort((a, b) => a.z - b.z)

      for (const dot of projected) {
        ctx.beginPath()
        ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2)
        if (state === 'searching') {
          ctx.fillStyle = isDark
            ? `rgba(167, 139, 250, ${dot.alpha})`
            : `rgba(109, 40, 217, ${dot.alpha})`
        } else if (state === 'solving') {
          ctx.fillStyle = isDark
            ? `rgba(196, 181, 253, ${dot.alpha})`
            : `rgba(124, 58, 237, ${dot.alpha})`
        } else {
          ctx.fillStyle = isDark
            ? `rgba(228, 228, 231, ${dot.alpha})`
            : `rgba(39, 39, 42, ${dot.alpha})`
        }
        ctx.fill()
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(rafId)
  }, [size, state])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn('shrink-0', className)}
    />
  )
}

interface ThinkingStatusProps {
  state?: ThinkingOrbState
  label?: string
  size?: number
  className?: string
}

export function ThinkingStatus({
  state = 'thinking',
  label = 'Thinking…',
  size = 24,
  className,
}: ThinkingStatusProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-2.5 text-xs font-medium text-muted-foreground',
        className
      )}
    >
      <ThinkingOrb state={state} size={size} />
      <span className="animate-pulse">{label}</span>
    </div>
  )
}
