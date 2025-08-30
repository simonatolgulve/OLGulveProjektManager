import { GET } from './route';

// Mock the fetch function
global.fetch = jest.fn();
const mockFetch = fetch as jest.MockedFunction<typeof fetch>;

// Mock NextRequest
class MockNextRequest {
  public url: string;
  public nextUrl: { searchParams: URLSearchParams };

  constructor(url: string) {
    this.url = url;
    const urlObj = new URL(url);
    this.nextUrl = {
      searchParams: urlObj.searchParams
    };
  }
}

describe('/api/proxy/documents', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_BASE_URL = 'http://localhost:3001';
  });

  it('should fetch documents for a project caseId', async () => {
    const mockDocuments = [
      {
        id: 'doc1',
        filename: 'test.pdf',
        originalName: 'test.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        status: 'COMPLETED',
        uploadPath: 'path/to/file',
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
        metadata: {
          aiResults: {
            roomCount: 2,
            totalArea: 50.5,
            confidence: 85,
            rooms: [],
            objects: []
          },
          processedImagePath: 'processed/image.jpg'
        }
      }
    ];

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockDocuments,
    } as Response);

    const request = new MockNextRequest('http://localhost:3000/api/proxy/documents?caseId=project-proj_001') as any;
    const response = await GET(request);
    const data = await response.json();

    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/projects/proj_001/documents',
      expect.objectContaining({
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      })
    );

    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      id: 'doc1',
      name: 'test.pdf',
      aiResults: {
        roomCount: 2,
        totalArea: 50.5,
        confidence: 85,
        rooms: [],
        objects: []
      },
      backgroundImageUrl: 'http://localhost:3001/api/documents/doc1/image'
    });
  });

  it('should return empty array for lead caseId', async () => {
    const request = new MockNextRequest('http://localhost:3000/api/proxy/documents?caseId=lead-lead_001');
    const response = await GET(request);
    const data = await response.json();

    expect(data).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('should return error for invalid caseId format', async () => {
    const request = new MockNextRequest('http://localhost:3000/api/proxy/documents?caseId=invalid-format');
    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Invalid case ID format');
  });

  it('should return error when neither projectId nor caseId provided', async () => {
    const request = new MockNextRequest('http://localhost:3000/api/proxy/documents');
    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Either projectId or caseId is required');
  });

  it('should handle API errors gracefully', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      text: async () => 'Project not found',
    } as Response);

    const request = new MockNextRequest('http://localhost:3000/api/proxy/documents?caseId=project-nonexistent');
    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.error).toBe('Failed to fetch documents');
  });

  it('should handle fetch errors', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const request = new MockNextRequest('http://localhost:3000/api/proxy/documents?caseId=project-proj_001') as any;
    const response = await GET(request);
    const data = await response.json();

    expect(response.status).toBe(500);
    expect(data.error).toBe('Internal Server Error');
  });
});