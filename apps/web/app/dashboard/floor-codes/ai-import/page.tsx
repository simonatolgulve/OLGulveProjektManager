'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { 
  Upload, 
  FileSpreadsheet, 
  AlertCircle, 
  CheckCircle,
  ArrowRight,
  Loader2
} from 'lucide-react';

interface AIAnalysisResult {
  floorType: string;
  location: string;
  totalSquareMeters: number;
  averageRoomSize: number;
  numberOfRooms: number;
  roomDetails: any[];
  confidence: number;
  arkNumber?: number;
}

export default function AIImportPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [projectId, setProjectId] = useState<string>('');
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState<AIAnalysisResult[]>([]);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/signin');
    } else {
      const urlParams = new URLSearchParams(window.location.search);
      const pid = urlParams.get('projectId');
      if (pid) setProjectId(pid);
    }
  }, [status, router]);

  // Sample AI analysis data for testing
  const generateSampleAnalysis = (): AIAnalysisResult[] => {
    return [
      {
        floorType: 'Badeværelse Epoxy',
        location: 'Badeværelse',
        totalSquareMeters: 125.5,
        averageRoomSize: 12.55,
        numberOfRooms: 10,
        roomDetails: [],
        confidence: 0.92,
        arkNumber: 1
      },
      {
        floorType: 'Køkken Opretning',
        location: 'Køkken',
        totalSquareMeters: 85.3,
        averageRoomSize: 28.43,
        numberOfRooms: 3,
        roomDetails: [],
        confidence: 0.88,
        arkNumber: 2
      },
      {
        floorType: 'Stue Isolering',
        location: 'Stue/Opholdsstue',
        totalSquareMeters: 245.8,
        averageRoomSize: 35.11,
        numberOfRooms: 7,
        roomDetails: [],
        confidence: 0.85,
        arkNumber: 3
      },
      {
        floorType: 'Gang Lyddæmpning',
        location: 'Gang/Entre',
        totalSquareMeters: 45.2,
        averageRoomSize: 9.04,
        numberOfRooms: 5,
        roomDetails: [],
        confidence: 0.90,
        arkNumber: 4
      },
      {
        floorType: 'Soveværelse Varmegulv',
        location: 'Soveværelse',
        totalSquareMeters: 180.0,
        averageRoomSize: 20.0,
        numberOfRooms: 9,
        roomDetails: [],
        confidence: 0.87,
        arkNumber: 5
      }
    ];
  };

  const handleProcessAI = async () => {
    setProcessing(true);
    setError('');
    
    try {
      // Simulate AI processing delay
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Generate sample results
      const sampleResults = generateSampleAnalysis();
      setResults(sampleResults);
    } catch (err) {
      setError('Fejl ved AI analyse. Prøv venligst igen.');
    } finally {
      setProcessing(false);
    }
  };

  const handleImport = async () => {
    if (!projectId || results.length === 0) return;
    
    setProcessing(true);
    setError('');
    
    try {
      const res = await fetch(`/api/proxy/floor-codes/projects/${projectId}/bulk-create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aiAnalysisResults: results })
      });
      
      if (res.ok) {
        setSuccess(true);
        setTimeout(() => {
          router.push('/dashboard/floor-codes');
        }, 2000);
      } else {
        throw new Error('Import failed');
      }
    } catch (err) {
      setError('Fejl ved import af gulvkoder. Prøv venligst igen.');
    } finally {
      setProcessing(false);
    }
  };

  const formatNumber = (num: number, decimals: number = 2) => {
    return new Intl.NumberFormat('da-DK', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(num);
  };

  if (status === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">AI Gulvkode Import</h1>
              <p className="text-gray-600 mt-1">
                Analyser tegninger og opret gulvkoder automatisk
              </p>
            </div>
            <button
              onClick={() => router.push('/dashboard/floor-codes')}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Tilbage
            </button>
          </div>
        </div>

        {/* Import Section */}
        {!results.length && !success && (
          <div className="bg-white rounded-lg shadow-sm p-8">
            <div className="max-w-2xl mx-auto text-center">
              <FileSpreadsheet className="w-16 h-16 text-blue-600 mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-gray-900 mb-2">
                Start AI Analyse
              </h2>
              <p className="text-gray-600 mb-6">
                AI vil analysere projekt tegninger og identificere gulvtyper, 
                rum størrelser og oprette gulvkoder automatisk
              </p>
              
              <button
                onClick={handleProcessAI}
                disabled={processing}
                className="px-6 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 flex items-center gap-2 mx-auto"
              >
                {processing ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Analyserer...
                  </>
                ) : (
                  <>
                    <Upload className="w-5 h-5" />
                    Start AI Analyse
                  </>
                )}
              </button>
              
              {error && (
                <div className="mt-4 p-4 bg-red-50 text-red-600 rounded-lg flex items-center gap-2">
                  <AlertCircle className="w-5 h-5" />
                  {error}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Results Section */}
        {results.length > 0 && !success && (
          <div className="bg-white rounded-lg shadow-sm p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-semibold text-gray-900">
                AI Analyse Resultater
              </h2>
              <div className="flex items-center gap-4">
                <span className="text-sm text-gray-500">
                  {results.length} gulvkoder identificeret
                </span>
                <button
                  onClick={handleImport}
                  disabled={processing}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 flex items-center gap-2"
                >
                  {processing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Importerer...
                    </>
                  ) : (
                    <>
                      <ArrowRight className="w-4 h-4" />
                      Importer Alle
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Ark Nr.
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Gulvtype
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Lokation
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      Total m²
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      Antal Rum
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      Gns. m²/rum
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                      Confidence
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {results.map((result, index) => (
                    <tr key={index} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm font-medium text-gray-900">
                        Ark {result.arkNumber || index + 1}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {result.floorType}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900">
                        {result.location}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900 text-right">
                        {formatNumber(result.totalSquareMeters, 2)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900 text-right">
                        {result.numberOfRooms}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-900 text-right">
                        {formatNumber(result.averageRoomSize, 1)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center">
                          <div className={`px-2 py-1 rounded-full text-xs font-medium ${
                            result.confidence > 0.9 ? 'bg-green-100 text-green-700' :
                            result.confidence > 0.8 ? 'bg-yellow-100 text-yellow-700' :
                            'bg-red-100 text-red-700'
                          }`}>
                            {(result.confidence * 100).toFixed(0)}%
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 p-4 bg-blue-50 rounded-lg">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 text-blue-600 mt-0.5" />
                <div className="text-sm text-blue-900">
                  <p className="font-medium mb-1">AI Analyse Information</p>
                  <p>
                    Gulvkoder vil blive oprettet med standard templates baseret på gulvtype. 
                    Du kan redigere komponenter og priser efter import.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Success Message */}
        {success && (
          <div className="bg-white rounded-lg shadow-sm p-8">
            <div className="max-w-md mx-auto text-center">
              <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-gray-900 mb-2">
                Import Gennemført!
              </h2>
              <p className="text-gray-600 mb-4">
                {results.length} gulvkoder er blevet oprettet succesfuldt
              </p>
              <p className="text-sm text-gray-500">
                Omdirigerer til oversigt...
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}