'use client'
import { usePathname } from 'next/navigation'
import { PageTransitionSkeleton } from '@/components/layout/dashboard-layout'

export default function Loading() {
  const pathname = usePathname()
  return <PageTransitionSkeleton targetPath={pathname} />
}
