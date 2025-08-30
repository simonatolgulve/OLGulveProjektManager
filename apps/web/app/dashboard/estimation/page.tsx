import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { AppLayout } from '@/components/layout/AppLayout'
import { EstimationInterfaceNew } from '@/components/estimation/EstimationInterfaceNew'

interface EstimationPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export default async function EstimationPage({ searchParams }: EstimationPageProps) {
  const session = await getServerSession(authOptions)

  if (!session) {
    redirect('/auth/signin')
  }

  // Await searchParams before using it
  const params = await searchParams
  
  // Check if leadId is present in URL params
  const leadId = params?.leadId as string | undefined

  // Redirect to sales-leads if no leadId is provided
  if (!leadId) {
    redirect('/dashboard/sales-leads')
  }

  return (
    <AppLayout>
      <div className="container-fluid">
        <div className="row">
          <div className="col-12">
            <div className="d-flex justify-content-between align-items-center mb-4">
              <h1 className="h3 mb-0">Prisberegning</h1>
              <nav aria-label="breadcrumb">
                <ol className="breadcrumb mb-0">
                  <li className="breadcrumb-item">
                    <Link href="/dashboard">Dashboard</Link>
                  </li>
                  <li className="breadcrumb-item">
                    <Link href="/dashboard/sales-leads">Salgs Leads</Link>
                  </li>
                  <li className="breadcrumb-item">
                    <Link href={`/dashboard/sales-leads/${leadId}`}>Lead Detaljer</Link>
                  </li>
                  <li className="breadcrumb-item active" aria-current="page">
                    Prisberegning
                  </li>
                </ol>
              </nav>
            </div>
            
            <EstimationInterfaceNew leadId={leadId} />
          </div>
        </div>
      </div>
    </AppLayout>
  )
}