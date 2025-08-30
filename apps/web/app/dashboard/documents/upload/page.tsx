import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { AppLayout } from '@/components/layout/AppLayout'
import { DocumentUploadForm } from '@/components/uploads/DocumentUploadForm'

export default async function DocumentUploadPage() {
  const session = await getServerSession(authOptions)

  return (
    <AppLayout>
      <div className="container-fluid">
        <div className="row">
          <div className="col-12">
            <h1 className="h2 mb-4">Upload Dokument</h1>
            <div className="card">
              <div className="card-body">
                <DocumentUploadForm />
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  )
}