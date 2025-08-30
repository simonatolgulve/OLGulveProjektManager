import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { DashboardWrapper } from './DashboardWrapper'
import { AppLayout } from '@/components/layout/AppLayout'
import { ModernDashboard } from '@/components/dashboard/ModernDashboard'
import { SessionDebugger } from '@/components/debug/SessionDebugger'

// Force this page to be dynamic since it uses server session
export const dynamic = 'force-dynamic'

export default async function Dashboard() {
  // The middleware already handles authentication redirects
  // We only fetch the session for display purposes
  let session
  try {
    session = await getServerSession(authOptions)
  } catch (error) {
    console.error('Session error:', error)
    session = null
  }

  return (
    <DashboardWrapper>
      <AppLayout>
        <ModernDashboard />
        {process.env.NODE_ENV === 'development' && <SessionDebugger />}
      </AppLayout>
    </DashboardWrapper>
  )
}