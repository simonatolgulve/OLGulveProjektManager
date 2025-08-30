import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    // Mock project forecast data that matches the frontend expectations
    const mockProjectForecasts = [
      {
        projectId: 'proj-001',
        projectName: 'Køkken Renovation - Villa Hellerup',
        projectedRevenue: 450000,
        projectedExpenses: 320000,
        projectedProfit: 130000,
        confidenceLevel: 0.85
      },
      {
        projectId: 'proj-002',
        projectName: 'Badeværelse Upgrade - Apartment CPH',
        projectedRevenue: 280000,
        projectedExpenses: 200000,
        projectedProfit: 80000,
        confidenceLevel: 0.78
      },
      {
        projectId: 'proj-003',
        projectName: 'Komplet Gulv - Kontorlokaler',
        projectedRevenue: 650000,
        projectedExpenses: 450000,
        projectedProfit: 200000,
        confidenceLevel: 0.92
      },
      {
        projectId: 'proj-004',
        projectName: 'Udendørs Terrasse - Sommerhus',
        projectedRevenue: 180000,
        projectedExpenses: 130000,
        projectedProfit: 50000,
        confidenceLevel: 0.65
      },
      {
        projectId: 'proj-005',
        projectName: 'Gulv Reparation - Restaurant',
        projectedRevenue: 95000,
        projectedExpenses: 65000,
        projectedProfit: 30000,
        confidenceLevel: 0.88
      }
    ];

    console.log('[Financial Analytics Project Forecasts] Returning mock data');
    return NextResponse.json(mockProjectForecasts);
    
  } catch (error) {
    console.error('[Financial Analytics Project Forecasts] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch project forecasts' }, 
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { projectId, projectedRevenue, projectedExpenses, confidenceLevel } = body;

    // Mock creation of new project forecast
    const mockCreatedForecast = {
      projectId: projectId || `proj-${Date.now()}`,
      projectedRevenue: projectedRevenue || 100000,
      projectedExpenses: projectedExpenses || 75000,
      projectedProfit: (projectedRevenue || 100000) - (projectedExpenses || 75000),
      confidenceLevel: confidenceLevel || 0.75,
      createdAt: new Date().toISOString(),
      id: `forecast-${Date.now()}`
    };

    console.log('[Financial Analytics Project Forecasts] Created forecast:', mockCreatedForecast);
    return NextResponse.json(mockCreatedForecast, { status: 201 });
    
  } catch (error) {
    console.error('[Financial Analytics Project Forecasts POST] Error:', error);
    return NextResponse.json(
      { error: 'Failed to create project forecast' }, 
      { status: 500 }
    );
  }
}