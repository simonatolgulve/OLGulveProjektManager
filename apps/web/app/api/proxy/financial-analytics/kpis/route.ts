import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    // Mock KPI data that matches the frontend expectations
    const mockKPIs = {
      totalRevenue: 2500000,
      totalExpenses: 1800000,
      netProfit: 700000,
      profitMargin: 28.0,
      revenueGrowth: 12.5,
      operatingCashFlow: 850000
    };

    console.log('[Financial Analytics KPIs] Returning mock data');
    return NextResponse.json(mockKPIs);
    
  } catch (error) {
    console.error('[Financial Analytics KPIs] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch financial KPIs' }, 
      { status: 500 }
    );
  }
}