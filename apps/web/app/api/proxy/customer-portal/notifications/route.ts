import { NextRequest, NextResponse } from 'next/server';
import { proxyCustomerRequest } from '../../customer-auth-wrapper';

export async function GET(request: NextRequest) {
  return proxyCustomerRequest(request, 'customer-portal/notifications');
}