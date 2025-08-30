import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    // Mock customer lifetime value data that matches the frontend expectations
    const mockCustomerLTV = [
      {
        customerId: 'cust-001',
        totalRevenue: 450000,
        averageOrderValue: 75000,
        purchaseFrequency: 6,
        churnProbability: 0.15,
        predictedLifetimeValue: 850000
      },
      {
        customerId: 'cust-002',
        totalRevenue: 320000,
        averageOrderValue: 80000,
        purchaseFrequency: 4,
        churnProbability: 0.25,
        predictedLifetimeValue: 640000
      },
      {
        customerId: 'cust-003',
        totalRevenue: 180000,
        averageOrderValue: 45000,
        purchaseFrequency: 4,
        churnProbability: 0.30,
        predictedLifetimeValue: 315000
      },
      {
        customerId: 'cust-004',
        totalRevenue: 620000,
        averageOrderValue: 155000,
        purchaseFrequency: 4,
        churnProbability: 0.10,
        predictedLifetimeValue: 1240000
      },
      {
        customerId: 'cust-005',
        totalRevenue: 95000,
        averageOrderValue: 47500,
        purchaseFrequency: 2,
        churnProbability: 0.40,
        predictedLifetimeValue: 142500
      }
    ];

    console.log('[Financial Analytics Customer LTV] Returning mock data');
    return NextResponse.json(mockCustomerLTV);
    
  } catch (error) {
    console.error('[Financial Analytics Customer LTV] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch customer lifetime value data' }, 
      { status: 500 }
    );
  }
}