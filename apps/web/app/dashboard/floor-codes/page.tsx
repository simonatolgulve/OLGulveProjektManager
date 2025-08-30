'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { 
  Plus, 
  Edit2, 
  Trash2, 
  Calculator, 
  FileSpreadsheet,
  Layers,
  DollarSign,
  AlertCircle,
  ChevronRight
} from 'lucide-react';

interface FloorCode {
  id: string;
  arkNumber: string;
  code: string;
  name: string;
  location: string;
  category: string;
  templateType: string;
  totalSquareMeters: number;
  averageRoomSize: number;
  numberOfRooms: number;
  layerDescription: string;
  pricePerSquareMeter: number;
  totalPrice: number;
  materialCost: number;
  laborCost: number;
  dbPercentage: number;
  dbAmount: number;
  status: string;
}

export default function FloorCodesPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [floorCodes, setFloorCodes] = useState<FloorCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [projects, setProjects] = useState<any[]>([]);
  const [totals, setTotals] = useState({
    totalM2: 0,
    totalMaterials: 0,
    totalLabor: 0,
    totalDB: 0,
    totalPrice: 0
  });

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/signin');
    } else if (status === 'authenticated') {
      fetchProjects();
    }
  }, [status, router]);

  useEffect(() => {
    if (selectedProjectId) {
      fetchFloorCodes(selectedProjectId);
    }
  }, [selectedProjectId]);

  const fetchProjects = async () => {
    try {
      const res = await fetch('/api/proxy/projects');
      if (res.ok) {
        const data = await res.json();
        const projectList = data.items || data || [];
        setProjects(projectList);
        if (projectList.length > 0) {
          setSelectedProjectId(projectList[0].id);
        }
      }
    } catch (error) {
      console.error('Error fetching projects:', error);
    }
  };

  const fetchFloorCodes = async (projectId: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/proxy/floor-codes/projects/${projectId}`);
      if (res.ok) {
        const data = await res.json();
        setFloorCodes(data);
        calculateTotals(data);
      }
    } catch (error) {
      console.error('Error fetching floor codes:', error);
    } finally {
      setLoading(false);
    }
  };

  const calculateTotals = (codes: FloorCode[]) => {
    const totals = codes.reduce((acc, fc) => ({
      totalM2: acc.totalM2 + fc.totalSquareMeters,
      totalMaterials: acc.totalMaterials + fc.materialCost,
      totalLabor: acc.totalLabor + fc.laborCost,
      totalDB: acc.totalDB + fc.dbAmount,
      totalPrice: acc.totalPrice + fc.totalPrice
    }), {
      totalM2: 0,
      totalMaterials: 0,
      totalLabor: 0,
      totalDB: 0,
      totalPrice: 0
    });
    setTotals(totals);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount);
  };

  const formatNumber = (num: number, decimals: number = 2) => {
    return new Intl.NumberFormat('da-DK', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(num);
  };

  const getDBStatusColor = (percentage: number) => {
    if (percentage < 25) return 'text-red-600 bg-red-50';
    if (percentage < 28) return 'text-yellow-600 bg-yellow-50';
    return 'text-green-600 bg-green-50';
  };

  const handleEdit = (id: string) => {
    router.push(`/dashboard/floor-codes/${id}/edit`);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Er du sikker på at du vil slette denne gulvkode?')) return;
    
    try {
      const res = await fetch(`/api/proxy/floor-codes/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        fetchFloorCodes(selectedProjectId);
      }
    } catch (error) {
      console.error('Error deleting floor code:', error);
    }
  };

  const handleCreateNew = () => {
    router.push(`/dashboard/floor-codes/new?projectId=${selectedProjectId}`);
  };

  const handleBulkImport = () => {
    router.push(`/dashboard/floor-codes/ai-import?projectId=${selectedProjectId}`);
  };

  if (status === 'loading' || loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-full mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">SUB Gulvkoder</h1>
              <p className="text-gray-600 mt-1">Projekt-niveau gulvkode estimering</p>
            </div>
            <div className="flex items-center gap-4">
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {projects.map(project => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <button
                onClick={handleBulkImport}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4" />
                AI Import
              </button>
              <button
                onClick={handleCreateNew}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Ny Gulvkode
              </button>
            </div>
          </div>

          {/* Summary Stats */}
          <div className="grid grid-cols-5 gap-4 mt-6">
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">Total m²</div>
              <div className="text-xl font-semibold">{formatNumber(totals.totalM2, 2)}</div>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">Materialer</div>
              <div className="text-xl font-semibold">{formatCurrency(totals.totalMaterials)}</div>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">Arbejde</div>
              <div className="text-xl font-semibold">{formatCurrency(totals.totalLabor)}</div>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">DB</div>
              <div className="text-xl font-semibold">{formatCurrency(totals.totalDB)}</div>
            </div>
            <div className="bg-blue-50 p-3 rounded">
              <div className="text-sm text-gray-600">Total Pris</div>
              <div className="text-xl font-bold text-blue-600">{formatCurrency(totals.totalPrice)}</div>
            </div>
          </div>
        </div>

        {/* Floor Codes Table */}
        <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Ark Nr.
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Kode
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Navn / Lokation
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Lag Beskrivelse
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    m²
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Rum
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Gns. m²
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Pris/m²
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Total
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                    DB %
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Handlinger
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {floorCodes.map((fc) => (
                  <tr key={fc.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">
                      {fc.arkNumber}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900">
                      {fc.code}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium text-gray-900">{fc.name}</div>
                      <div className="text-xs text-gray-500">{fc.location}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs text-gray-600 max-w-xs truncate" title={fc.layerDescription}>
                        <Layers className="w-3 h-3 inline mr-1" />
                        {fc.layerDescription || 'Ingen lag defineret'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900 text-right">
                      {formatNumber(fc.totalSquareMeters, 2)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900 text-right">
                      {fc.numberOfRooms}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900 text-right">
                      {formatNumber(fc.averageRoomSize, 1)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-900 text-right">
                      {formatCurrency(fc.pricePerSquareMeter)}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900 text-right">
                      {formatCurrency(fc.totalPrice)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-1 text-xs font-medium rounded-full ${getDBStatusColor(fc.dbPercentage)}`}>
                        {formatNumber(fc.dbPercentage, 1)}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-1 text-xs font-medium rounded-full 
                        ${fc.status === 'ACTIVE' ? 'bg-green-100 text-green-600' : 
                          fc.status === 'DRAFT' ? 'bg-gray-100 text-gray-600' : 
                          'bg-yellow-100 text-yellow-600'}`}>
                        {fc.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => handleEdit(fc.id)}
                          className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                          title="Rediger"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => router.push(`/dashboard/floor-codes/${fc.id}/calculate`)}
                          className="p-1 text-green-600 hover:bg-green-50 rounded"
                          title="Beregn"
                        >
                          <Calculator className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(fc.id)}
                          className="p-1 text-red-600 hover:bg-red-50 rounded"
                          title="Slet"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {floorCodes.length === 0 && !loading && (
            <div className="text-center py-12">
              <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">Ingen gulvkoder fundet</h3>
              <p className="text-gray-500 mb-4">Start med at oprette en ny gulvkode eller importer fra AI analyse</p>
              <div className="flex items-center justify-center gap-4">
                <button
                  onClick={handleBulkImport}
                  className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  AI Import
                </button>
                <button
                  onClick={handleCreateNew}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Opret Ny
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}