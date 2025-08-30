import { NextRequest, NextResponse } from 'next/server';
import { createProxyHandler } from '../../../auth-wrapper';

const API_BASE_URL = process.env.API_URL || 'http://localhost:3001';

export async function POST(request: NextRequest) {
  return createProxyHandler(
    `${API_BASE_URL}/accounting/vat/calculate`,
    request,
    {
      method: 'POST',
      requireAuth: true,
    }
  );
}