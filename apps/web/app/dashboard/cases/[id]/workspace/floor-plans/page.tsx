import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { FloorPlanWorkspace } from '@/components/floor-plan-editor/FloorPlanWorkspace'

interface FloorPlanPageProps {
  params: Promise<{
    id: string
  }>
  searchParams: Promise<{
    documentId?: string
  }>
}

export default async function FloorPlanPage({ params, searchParams }: FloorPlanPageProps) {
  const session = await getServerSession(authOptions)

  if (!session) {
    redirect('/auth/signin')
  }

  const resolvedParams = await params
  const resolvedSearchParams = await searchParams

  return (
    <FloorPlanWorkspace 
      caseId={resolvedParams.id}
      documentId={resolvedSearchParams.documentId}
    />
  )
}