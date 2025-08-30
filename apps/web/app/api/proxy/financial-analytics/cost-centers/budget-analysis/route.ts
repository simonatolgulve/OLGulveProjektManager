import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const year = searchParams.get('year') || new Date().getFullYear().toString();

    // Mock cost center data that matches the frontend expectations
    const mockCostCenters = [
      {
        costCenterId: 'cc-001',
        name: 'Projekt Alpha',
        budgetedAmount: 500000,
        actualAmount: 480000,
        variance: -20000,
        variancePercentage: -4.0
      },
      {
        costCenterId: 'cc-002', 
        name: 'Projekt Beta',
        budgetedAmount: 750000,
        actualAmount: 820000,
        variance: 70000,
        variancePercentage: 9.3
      },
      {
        costCenterId: 'cc-003',
        name: 'Projekt Gamma',
        budgetedAmount: 300000,
        actualAmount: 285000,
        variance: -15000,
        variancePercentage: -5.0
      },
      {
        costCenterId: 'cc-004',
        name: 'Overhead Omkostninger',
        budgetedAmount: 200000,
        actualAmount: 210000,
        variance: 10000,
        variancePercentage: 5.0
      }
    ];

    console.log(`[Financial Analytics Cost Centers] Returning mock data for year ${year}`);
    return NextResponse.json(mockCostCenters);
    
  } catch (error) {
    console.error('[Financial Analytics Cost Centers] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch cost center budget analysis' }, 
      { status: 500 }
    );
  }
}