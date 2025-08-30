import { NextRequest, NextResponse } from 'next/server';
import { createProxyHandler } from '../../auth-wrapper';

const API_BASE_URL = process.env.API_URL || 'http://localhost:3001';

export async function GET(request: NextRequest) {
  return createProxyHandler(
    `${API_BASE_URL}/accounting/integrations`,
    request,
    {
      method: 'GET',
      requireAuth: true,
    }
  );
}

export async function POST(request: NextRequest) {
  return createProxyHandler(
    `${API_BASE_URL}/accounting/integrations`,
    request,
    {
      method: 'POST',
      requireAuth: true,
    }
  );
}