import { NextRequest } from 'next/server'
import { proxyRequest } from '../../../auth-wrapper'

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

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  return proxyRequest(
    request,
    `documents/${params.id}`,
    'PUT'
  )
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const params = await context.params;
  return proxyRequest(
    request,
    `documents/${params.id}`,
    'DELETE'
  )
}