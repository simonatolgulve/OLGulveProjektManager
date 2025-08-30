import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { AppLayout } from '@/components/layout/AppLayout'
import { NewCaseForm } from '@/components/cases/NewCaseForm'

export default async function NewCasePage() {
  const session = await getServerSession(authOptions)

  return (
    <AppLayout>
      <div className="container-fluid">
        <div className="row">
          <div className="col-12">
            <h1 className="h2 mb-4">Ny Sag</h1>
            <div className="card">
              <div className="card-body">
                <NewCaseForm />
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  )
}