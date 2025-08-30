'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  Save, 
  Plus, 
  Trash2, 
  ArrowLeft,
  Calculator,
  Layers
} from 'lucide-react';

export default function NewFloorCodePage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectId = searchParams.get('projectId');
  
  const [formData, setFormData] = useState({
    arkNumber: 'Ark 1',
    code: '',
    name: '',
    location: '',
    category: 'STANDARD_ROOM',
    templateType: 'OPRETNING',
    totalSquareMeters: 100,
    averageRoomSize: 25,
    numberOfRooms: 4,
    squareMetersPerHour: 12,
    dbPercentage: 28.57
  });

  const [components, setComponents] = useState<any[]>([]);
  const [additionalItems, setAdditionalItems] = useState<any[]>([]);
  const [pricing, setPricing] = useState({
    materialCost: 0,
    laborCost: 0,
    dbAmount: 0,
    totalPrice: 0,
    pricePerSquareMeter: 0
  });

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/signin');
    }
  }, [status, router]);

  const addComponent = () => {
    setComponents([...components, {
      id: Date.now(),
      type: 'FLYDESMORTEL',
      customProduct: '',
      thickness: 15,
      quantity: formData.totalSquareMeters,
      unit: 'kg',
      unitPrice: 100,
      totalPrice: 0,
      stackOrder: components.length + 1
    }]);
  };

  const addAdditionalItem = () => {
    setAdditionalItems([...additionalItems, {
      id: Date.now(),
      name: '',
      quantity: 1,
      unit: 'stk',
      unitPrice: 0,
      totalPrice: 0
    }]);
  };

  const updateComponent = (id: number, field: string, value: any) => {
    setComponents(components.map(comp => {
      if (comp.id === id) {
        const updated = { ...comp, [field]: value };
        if (field === 'quantity' || field === 'unitPrice') {
          updated.totalPrice = updated.quantity * updated.unitPrice;
        }
        return updated;
      }
      return comp;
    }));
  };

  const updateAdditionalItem = (id: number, field: string, value: any) => {
    setAdditionalItems(additionalItems.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };
        if (field === 'quantity' || field === 'unitPrice') {
          updated.totalPrice = updated.quantity * updated.unitPrice;
        }
        return updated;
      }
      return item;
    }));
  };

  const calculatePricing = () => {
    const materialCost = components.reduce((sum, comp) => sum + comp.totalPrice, 0) +
                        additionalItems.reduce((sum, item) => sum + item.totalPrice, 0);
    const laborHours = formData.totalSquareMeters / formData.squareMetersPerHour;
    const laborCost = laborHours * 400; // 400 DKK/hour
    const subtotal = materialCost + laborCost;
    const dbAmount = subtotal * (formData.dbPercentage / 100);
    const totalPrice = subtotal + dbAmount;
    const pricePerSquareMeter = totalPrice / formData.totalSquareMeters;

    setPricing({
      materialCost,
      laborCost,
      dbAmount,
      totalPrice,
      pricePerSquareMeter
    });
  };

  useEffect(() => {
    calculatePricing();
  }, [components, additionalItems, formData]);

  const handleSave = async () => {
    // Save logic would go here
    alert('Floor code saved successfully!');
    router.push('/dashboard/floor-codes');
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 2
    }).format(amount);
  };

  if (status === 'loading') {
    return <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.push('/dashboard/floor-codes')}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 className="text-2xl font-bold text-gray-900">Ny Gulvkode</h1>
            </div>
            <button
              onClick={handleSave}
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              Gem
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column - Basic Info & Components */}
          <div className="lg:col-span-2 space-y-6">
            {/* Basic Information */}
            <div className="bg-white rounded-lg shadow-sm p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Grundlæggende Information</h2>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ark Nr.</label>
                  <input
                    type="text"
                    value={formData.arkNumber}
                    onChange={(e) => setFormData({...formData, arkNumber: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kode</label>
                  <input
                    type="text"
                    placeholder="Kode"
                    value={formData.code}
                    onChange={(e) => setFormData({...formData, code: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Navn</label>
                  <input
                    type="text"
                    placeholder="Navn"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Lokation</label>
                  <input
                    type="text"
                    placeholder="Lokation"
                    value={formData.location}
                    onChange={(e) => setFormData({...formData, location: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Template Type</label>
                  <select
                    value={formData.templateType}
                    onChange={(e) => setFormData({...formData, templateType: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="OPRETNING">Opretning</option>
                    <option value="EPOXY">Epoxy</option>
                    <option value="ISOLERING">Isolering</option>
                    <option value="LYDGULV">Lydgulv</option>
                    <option value="VARMEGULV">Varmegulv</option>
                    <option value="FUGT">Fugt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Kategori</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({...formData, category: e.target.value})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="SMALL_ROOM">Små Rum (&lt;15m²)</option>
                    <option value="STANDARD_ROOM">Standard Rum (15-30m²)</option>
                    <option value="LARGE_ROOM">Store Rum (&gt;30m²)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Total m²</label>
                  <input
                    type="number"
                    value={formData.totalSquareMeters}
                    onChange={(e) => setFormData({...formData, totalSquareMeters: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">m²/time</label>
                  <input
                    type="number"
                    value={formData.squareMetersPerHour}
                    onChange={(e) => setFormData({...formData, squareMetersPerHour: Number(e.target.value)})}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Components */}
            <div className="bg-white rounded-lg shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900">Lag Komponenter</h2>
                <button
                  onClick={addComponent}
                  className="px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-1 text-sm"
                >
                  <Plus className="w-4 h-4" />
                  Tilføj Lag
                </button>
              </div>
              
              <div className="space-y-3">
                {components.map((comp, index) => (
                  <div key={comp.id} className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
                    <Layers className="w-4 h-4 text-gray-500" />
                    <select
                      value={comp.type}
                      onChange={(e) => updateComponent(comp.id, 'type', e.target.value)}
                      className="px-2 py-1 border border-gray-300 rounded text-sm"
                    >
                      <option value="FLYDESMORTEL">Flydesmørtel</option>
                      <option value="ISOLERING">Isolering</option>
                      <option value="PRIMER">Primer</option>
                      <option value="EPOXY">Epoxy</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Produkt"
                      value={comp.customProduct}
                      onChange={(e) => updateComponent(comp.id, 'customProduct', e.target.value)}
                      className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm"
                    />
                    <input
                      type="number"
                      placeholder="Tykkelse"
                      value={comp.thickness}
                      onChange={(e) => updateComponent(comp.id, 'thickness', Number(e.target.value))}
                      className="w-20 px-2 py-1 border border-gray-300 rounded text-sm"
                    />
                    <input
                      type="number"
                      placeholder="Mængde"
                      value={comp.quantity}
                      onChange={(e) => updateComponent(comp.id, 'quantity', Number(e.target.value))}
                      className="w-24 px-2 py-1 border border-gray-300 rounded text-sm"
                    />
                    <input
                      type="number"
                      placeholder="Enhedspris"
                      value={comp.unitPrice}
                      onChange={(e) => updateComponent(comp.id, 'unitPrice', Number(e.target.value))}
                      className="w-24 px-2 py-1 border border-gray-300 rounded text-sm"
                    />
                    <button
                      onClick={() => setComponents(components.filter(c => c.id !== comp.id))}
                      className="p-1 hover:bg-red-100 rounded text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Additional Items */}
            <div className="bg-white rounded-lg shadow-sm p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900">Ekstra Poster</h2>
                <button
                  onClick={addAdditionalItem}
                  className="px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-1 text-sm"
                >
                  <Plus className="w-4 h-4" />
                  Tilføj Post
                </button>
              </div>
              
              <div className="space-y-3">
                {additionalItems.map((item) => (
                  <div key={item.id} className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
                    <input
                      type="text"
                      placeholder="Navn (f.eks. Pumpetillæg)"
                      value={item.name}
                      onChange={(e) => updateAdditionalItem(item.id, 'name', e.target.value)}
                      className="flex-1 px-2 py-1 border border-gray-300 rounded text-sm"
                    />
                    <input
                      type="number"
                      placeholder="Antal"
                      value={item.quantity}
                      onChange={(e) => updateAdditionalItem(item.id, 'quantity', Number(e.target.value))}
                      className="w-20 px-2 py-1 border border-gray-300 rounded text-sm"
                    />
                    <input
                      type="number"
                      placeholder="Pris"
                      value={item.unitPrice}
                      onChange={(e) => updateAdditionalItem(item.id, 'unitPrice', Number(e.target.value))}
                      className="w-24 px-2 py-1 border border-gray-300 rounded text-sm"
                    />
                    <button
                      onClick={() => setAdditionalItems(additionalItems.filter(i => i.id !== item.id))}
                      className="p-1 hover:bg-red-100 rounded text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column - Pricing */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-lg shadow-sm p-6 sticky top-4">
              <div className="flex items-center gap-2 mb-4">
                <Calculator className="w-5 h-5 text-blue-600" />
                <h2 className="text-lg font-semibold text-gray-900">Prisberegning</h2>
              </div>
              
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">Materialer:</span>
                  <span className="font-medium">{formatCurrency(pricing.materialCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Arbejde:</span>
                  <span className="font-medium">{formatCurrency(pricing.laborCost)}</span>
                </div>
                <div className="border-t pt-3">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Subtotal:</span>
                    <span className="font-medium">{formatCurrency(pricing.materialCost + pricing.laborCost)}</span>
                  </div>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">DB ({formData.dbPercentage}%):</span>
                  <span className="font-medium">{formatCurrency(pricing.dbAmount)}</span>
                </div>
                <div className="border-t pt-3">
                  <div className="flex justify-between text-lg font-bold">
                    <span>Total:</span>
                    <span className="text-green-600">{formatCurrency(pricing.totalPrice)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-gray-600 mt-2">
                    <span>Pris per m²:</span>
                    <span>{formatCurrency(pricing.pricePerSquareMeter)}</span>
                  </div>
                </div>
              </div>
              
              <div className="mt-6 p-4 bg-blue-50 rounded-lg">
                <div className="text-sm text-blue-900">
                  <p className="font-medium mb-1">Arbejdstimer</p>
                  <p>{(formData.totalSquareMeters / formData.squareMetersPerHour).toFixed(1)} timer</p>
                  <p className="text-xs text-blue-700 mt-1">
                    Baseret på {formData.squareMetersPerHour} m²/time
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}