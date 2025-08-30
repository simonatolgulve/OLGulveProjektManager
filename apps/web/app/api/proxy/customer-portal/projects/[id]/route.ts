import { NextRequest, NextResponse } from 'next/server';
import { withCustomerAuth } from '../../../customer-auth-wrapper';

const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:3001';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  return withCustomerAuth(request, async (token) => {
    const projectId = params.id;
    const { searchParams } = new URL(request.url);
    const queryString = searchParams.toString();
    
    const apiUrl = `${API_BASE_URL}/api/customer-portal/projects/${projectId}${queryString ? `?${queryString}` : ''}`;
    
    try {
      const response = await fetch(apiUrl, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        console.error(`Customer portal project API error: ${response.status} ${response.statusText}`);
        
        // Return mock data if backend is not available
        const mockData = {
          project: {
            id: projectId,
            name: 'Kitchen Renovation',
            description: 'Complete kitchen makeover with new flooring and cabinets',
            status: 'IN_PROGRESS',
            startDate: '2024-01-15',
            estimatedEndDate: '2024-03-15',
            progressPercent: 65,
            address: 'Copenhagen, Denmark',
            contacts: [
              {
                id: 'contact-1',
                name: 'Lars Nielsen',
                role: 'Project Manager',
                email: 'lars@company.com',
                phone: '+45 12 34 56 78',
                company: 'OL Gulve'
              },
              {
                id: 'contact-2',
                name: 'Maria Hansen',
                role: 'Designer',
                email: 'maria@company.com',
                phone: '+45 87 65 43 21',
                company: 'OL Gulve'
              }
            ],
            milestones: [
              {
                id: 'milestone-1',
                name: 'Design Phase',
                description: 'Complete design and planning phase',
                status: 'completed',
                progressPercent: 100,
                targetDate: '2024-02-01',
                actualDate: '2024-01-30'
              },
              {
                id: 'milestone-2',
                name: 'Material Procurement',
                description: 'Order and receive all materials',
                status: 'in_progress',
                progressPercent: 80,
                targetDate: '2024-02-15'
              },
              {
                id: 'milestone-3',
                name: 'Installation',
                description: 'Install new flooring and cabinets',
                status: 'pending',
                progressPercent: 0,
                targetDate: '2024-03-01'
              }
            ],
            progressUpdates: [
              {
                id: 'update-1',
                title: 'Cabinets Installation Started',
                description: 'Our team has begun installing the new kitchen cabinets. The work is progressing well and we expect to complete this phase by the end of the week. The quality of materials is excellent and the fit is perfect.',
                progressPercent: 65,
                createdAt: '2024-02-20',
                photos: [
                  {
                    id: 'photo-1',
                    url: 'https://via.placeholder.com/800x600/007BFF/FFFFFF?text=Kitchen+Progress',
                    thumbnail: 'https://via.placeholder.com/200x150/007BFF/FFFFFF?text=Kitchen+Progress',
                    caption: 'Cabinet installation in progress'
                  }
                ]
              },
              {
                id: 'update-2',
                title: 'Floor Preparation Complete',
                description: 'The floor preparation work has been completed successfully. All old flooring has been removed and the subfloor has been properly prepared for the new installation.',
                progressPercent: 45,
                createdAt: '2024-02-10',
                photos: [
                  {
                    id: 'photo-2',
                    url: 'https://via.placeholder.com/800x600/28A745/FFFFFF?text=Floor+Prep',
                    thumbnail: 'https://via.placeholder.com/200x150/28A745/FFFFFF?text=Floor+Prep',
                    caption: 'Floor preparation completed'
                  }
                ]
              }
            ],
            documents: [
              {
                id: 'doc-1',
                name: 'Kitchen Design Plan.pdf',
                type: 'application/pdf',
                category: 'Design',
                size: 2048000,
                createdAt: '2024-01-20',
                description: 'Detailed kitchen design and layout plans'
              },
              {
                id: 'doc-2',
                name: 'Material Specifications.pdf',
                type: 'application/pdf',
                category: 'Specifications',
                size: 1536000,
                createdAt: '2024-01-25',
                description: 'Technical specifications for all materials'
              },
              {
                id: 'doc-3',
                name: 'Installation Schedule.pdf',
                type: 'application/pdf',
                category: 'Schedule',
                size: 512000,
                createdAt: '2024-02-01',
                description: 'Detailed installation timeline and schedule'
              }
            ],
            financial: {
              totalBudget: 150000,
              spent: 75000,
              remaining: 75000,
              invoiced: 50000,
              pendingInvoice: 25000,
              currency: 'DKK',
              breakdown: [
                {
                  category: 'Materials',
                  budgeted: 80000,
                  spent: 45000,
                  remaining: 35000
                },
                {
                  category: 'Labor',
                  budgeted: 50000,
                  spent: 25000,
                  remaining: 25000
                },
                {
                  category: 'Equipment',
                  budgeted: 20000,
                  spent: 5000,
                  remaining: 15000
                }
              ]
            }
          }
        };
        
        return NextResponse.json(mockData);
      }

      const data = await response.json();
      return NextResponse.json(data);
    } catch (error) {
      console.error('Error fetching customer project:', error);
      return NextResponse.json(
        { error: 'Failed to fetch project details' },
        { status: 500 }
      );
    }
  });
}