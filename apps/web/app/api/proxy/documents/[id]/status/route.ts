import { NextRequest } from 'next/server'
import { proxyRequest } from '../../../auth-wrapper'

// GET /api/proxy/documents/[id]/status
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  return proxyRequest(
    request,
    `documents/${params.id}`,
    'GET'
  )
}

// PUT /api/proxy/documents/[id]/status
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  return proxyRequest(
    request,
    `documents/${params.id}/status`,
    'PUT'
  )
}