'use client'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { Sidebar } from './sidebar'
import { ErrorBoundary } from '@/components/error-boundary'
import { Skeleton } from '@/components/ui/skeleton'
import { useAppStore } from '@/lib/store'

const publicPaths = ['/login', '/signup']
const MIN_SKELETON_MS = 2000

function HeaderSkeleton({ hasActions = true }: { hasActions?: boolean }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {hasActions && (
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-32" />
        </div>
      )}
    </div>
  )
}

export function PageTransitionSkeleton({ targetPath }: { targetPath?: string | null }) {
  const path = targetPath || '/'

  // Documentation (/docs): Sticky Chapters list + Cover Banner + Document Reader
  if (path.startsWith('/docs')) {
    return (
      <div className="p-4 md:p-6 space-y-6 max-w-[1440px] mx-auto animate-in fade-in duration-150">
        <HeaderSkeleton />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-3 space-y-2 border rounded-xl p-3">
            <Skeleton className="h-5 w-24 mb-3" />
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <Skeleton key={i} className="h-8 w-full rounded-md" />
            ))}
          </div>
          <div className="lg:col-span-9 space-y-5">
            <Skeleton className="h-32 w-full rounded-xl" />
            <div className="border rounded-xl p-6 space-y-4">
              <Skeleton className="h-6 w-64" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-44 w-full rounded-lg" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Architecture (/architecture): 4 KPI cards + Tabs + Full-width Diagram Canvas
  if (path.startsWith('/architecture')) {
    return (
      <div className="p-6 space-y-6 animate-in fade-in duration-150">
        <HeaderSkeleton />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-9 w-32 rounded-md" />
          ))}
        </div>
        <div className="border rounded-xl p-5 space-y-4">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-[420px] w-full rounded-xl" />
        </div>
      </div>
    )
  }

  // Repositories (/repositories): Tabs + Stacked Repo Cards
  if (path.startsWith('/repositories')) {
    return (
      <div className="p-6 space-y-6 animate-in fade-in duration-150">
        <HeaderSkeleton />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-40 rounded-md" />
          <Skeleton className="h-9 w-40 rounded-md" />
        </div>
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="border rounded-xl p-5 space-y-4">
              <div className="flex justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-6 w-48" />
                  <Skeleton className="h-4 w-64" />
                </div>
                <Skeleton className="h-8 w-28" />
              </div>
              <div className="grid grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((j) => (
                  <Skeleton key={j} className="h-14 rounded-lg" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // AI Chat (/chat): Chat history sidebar + Message thread + Input bar
  if (path.startsWith('/chat')) {
    return (
      <div className="p-6 h-full flex flex-col gap-4 animate-in fade-in duration-150">
        <HeaderSkeleton hasActions={false} />
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[480px]">
          <div className="lg:col-span-3 border rounded-xl p-3 space-y-2">
            <Skeleton className="h-9 w-full rounded-md" />
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-md" />
            ))}
          </div>
          <div className="lg:col-span-9 border rounded-xl p-4 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <Skeleton className="h-14 w-2/3 rounded-xl" />
              <Skeleton className="h-24 w-3/4 rounded-xl ml-auto" />
              <Skeleton className="h-16 w-1/2 rounded-xl" />
            </div>
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        </div>
      </div>
    )
  }

  // Impact Analysis (/impact): Repo selector + 2 Charts + Impact list
  if (path.startsWith('/impact')) {
    return (
      <div className="p-6 space-y-6 animate-in fade-in duration-150">
        <HeaderSkeleton />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    )
  }

  // Search (/search): Search bar + Filter chips + Result cards
  if (path.startsWith('/search')) {
    return (
      <div className="p-6 space-y-6 max-w-5xl mx-auto animate-in fade-in duration-150">
        <HeaderSkeleton hasActions={false} />
        <Skeleton className="h-12 w-full rounded-xl" />
        <div className="flex gap-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-7 w-20 rounded-full" />
          ))}
        </div>
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      </div>
    )
  }

  // Integrations (/integrations): Connector Card Grid
  if (path.startsWith('/integrations')) {
    return (
      <div className="p-6 space-y-6 animate-in fade-in duration-150">
        <HeaderSkeleton />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      </div>
    )
  }

  // Jobs (/jobs): Filter Tabs + Job Rows
  if (path.startsWith('/jobs')) {
    return (
      <div className="p-6 space-y-6 animate-in fade-in duration-150">
        <HeaderSkeleton />
        <div className="flex gap-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-9 w-24 rounded-md" />
          ))}
        </div>
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      </div>
    )
  }

  // Settings (/settings): Tabs + Connect Form Card + Connected Repos List
  if (path.startsWith('/settings')) {
    return (
      <div className="p-6 space-y-6 animate-in fade-in duration-150">
        <HeaderSkeleton hasActions={false} />
        <div className="flex gap-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-28 rounded-md" />
          ))}
        </div>
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    )
  }

  // Dashboard (/): 4 KPI cards + 2 Charts + Monitoring/Sync row + Indexed Repos
  return (
    <div className="p-6 space-y-6 max-w-[1440px] mx-auto animate-in fade-in duration-150">
      <HeaderSkeleton />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Skeleton className="lg:col-span-2 h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
      <Skeleton className="h-56 rounded-xl" />
    </div>
  )
}

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { navigatingTo, navStartedAt, finishNavigation } = useAppStore()
  const isPublicPath = publicPaths.includes(pathname)

  useEffect(() => {
    if (!navigatingTo) return

    const hasArrived =
      navigatingTo === '/' ? pathname === '/' : pathname.startsWith(navigatingTo)

    if (!hasArrived) return

    const elapsed = navStartedAt ? Date.now() - navStartedAt : MIN_SKELETON_MS
    const remaining = Math.max(0, MIN_SKELETON_MS - elapsed)

    const timer = setTimeout(() => {
      finishNavigation()
    }, remaining)

    return () => clearTimeout(timer)
  }, [pathname, navigatingTo, navStartedAt, finishNavigation])

  if (isPublicPath) {
    return (
      <main className="flex-1 overflow-y-auto">
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
      </main>
    )
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <ErrorBoundary>
          {navigatingTo ? <PageTransitionSkeleton targetPath={navigatingTo} /> : children}
        </ErrorBoundary>
      </main>
    </div>
  )
}
