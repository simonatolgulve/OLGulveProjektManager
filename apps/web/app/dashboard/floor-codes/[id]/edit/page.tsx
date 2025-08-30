'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useParams } from 'next/navigation';
import { 
  Save, 
  X, 
  Plus, 
  Trash2, 
  GripVertical,
  Calculator,
  Layers,
  Package,
  AlertCircle
} from 'lucide-react';

interface Product {
  id: string;
  code: string;
  name: string;
  defaultPrice: number;
  unit: string;
  category: string;
}

interface Component {
  id?: string;
  type: string;
  productId?: string;
  product?: Product;
  customProduct?: string;
  thickness?: number;
  quantity: number;
  unit: string;
  unitPrice: number;
  pricePerSquareMeter: number;
  totalPrice: number;
  stackOrder: number;
}

interface AdditionalItem {
  id?: string;
  name: string;
  description?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
}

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
  squareMetersPerHour: number;
  components: Component[];
  additionalItems: AdditionalItem[];
  materialCost: number;
  laborCost: number;
  dbPercentage: number;
  dbAmount: number;
  totalPrice: number;
  pricePerSquareMeter: number;
  status: string;
}

const COMPONENT_TYPES = [
  { value: 'FLYDESMORTEL', label: 'Flydesmørtel', unit: 'kg' },
  { value: 'STOJREDUKTION', label: 'Støjreduktion', unit: 'm²' },
  { value: 'LYDMATTE', label: 'Lydmåtte', unit: 'm²' },
  { value: 'ISOLERING', label: 'Isolering', unit: 'm²' },
  { value: 'KANTBAND', label: 'Kantbånd', unit: 'lm' },
  { value: 'PRIMER', label: 'Primer', unit: 'L' },
  { value: 'RENHOVLING', label: 'Renhøvling', unit: 'm²' },
  { value: 'NIVELERING', label: 'Nivelering', unit: 'm²' },
  { value: 'VARMEGULV', label: 'Varmegulv', unit: 'm²' },
  { value: 'TOPCOAT', label: 'Topcoat', unit: 'L' },
  { value: 'OTHER', label: 'Andet', unit: 'm²' }
];

const TEMPLATE_TYPES = [
  { value: 'OPRETNING', label: 'Opretning' },
  { value: 'OPRETNING_HULDAEK', label: 'Opretning på Huldæk' },
  { value: 'ISOLERING', label: 'Isolering' },
  { value: 'LYDDUG', label: 'Lyddug' },
  { value: 'VARMEGULV', label: 'Varmegulv' },
  { value: 'EPOXY', label: 'Epoxy' },
  { value: 'COMBINED', label: 'Kombineret' }
];

const ROOM_CATEGORIES = [
  { value: 'SMALL_ROOM', label: 'Lille rum (< 15m²)' },
  { value: 'STANDARD_ROOM', label: 'Standard rum (15-50m²)' },
  { value: 'LARGE_ROOM', label: 'Stort rum (> 50m²)' }
];

export default function EditFloorCodePage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string;
  
  const [floorCode, setFloorCode] = useState<FloorCode | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/auth/signin');
    } else if (status === 'authenticated' && id && id !== 'new') {
      fetchFloorCode();
      fetchProducts();
    } else if (id === 'new') {
      initializeNewFloorCode();
      fetchProducts();
    }
  }, [status, id, router]);

  const initializeNewFloorCode = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const projectId = urlParams.get('projectId') || '';
    
    setFloorCode({
      id: '',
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
      components: [],
      additionalItems: [],
      materialCost: 0,
      laborCost: 0,
      dbPercentage: 28.57,
      dbAmount: 0,
      totalPrice: 0,
      pricePerSquareMeter: 0,
      status: 'DRAFT'
    });
    setLoading(false);
  };

  const fetchFloorCode = async () => {
    try {
      const res = await fetch(`/api/proxy/floor-codes/${id}`);
      if (res.ok) {
        const data = await res.json();
        setFloorCode(data);
      }
    } catch (error) {
      console.error('Error fetching floor code:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchProducts = async () => {
    try {
      const res = await fetch('/api/proxy/pricebook');
      if (res.ok) {
        const data = await res.json();
        // Transform pricebook items to products
        const products = data.map((item: any) => ({
          id: item.id,
          code: item.sku || item.itemNumber,
          name: item.name,
          defaultPrice: item.unitPrice,
          unit: item.unit,
          category: item.category
        }));
        setProducts(products);
      }
    } catch (error) {
      console.error('Error fetching products:', error);
    }
  };

  const handleSave = async () => {
    if (!floorCode) return;
    
    setSaving(true);
    try {
      const method = id === 'new' ? 'POST' : 'PUT';
      const url = id === 'new' 
        ? '/api/proxy/floor-codes'
        : `/api/proxy/floor-codes/${id}`;
      
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(floorCode)
      });
      
      if (res.ok) {
        router.push('/dashboard/floor-codes');
      }
    } catch (error) {
      console.error('Error saving floor code:', error);
    } finally {
      setSaving(false);
    }
  };

  const addComponent = () => {
    if (!floorCode) return;
    
    const newComponent: Component = {
      type: 'FLYDESMORTEL',
      quantity: floorCode.totalSquareMeters,
      unit: 'kg',
      unitPrice: 0,
      pricePerSquareMeter: 0,
      totalPrice: 0,
      stackOrder: floorCode.components.length
    };
    
    setFloorCode({
      ...floorCode,
      components: [...floorCode.components, newComponent]
    });
  };

  const updateComponent = (index: number, updates: Partial<Component>) => {
    if (!floorCode) return;
    
    const updatedComponents = [...floorCode.components];
    const component = { ...updatedComponents[index], ...updates };
    
    // Recalculate prices
    if (updates.quantity !== undefined || updates.unitPrice !== undefined) {
      component.totalPrice = component.quantity * component.unitPrice;
      component.pricePerSquareMeter = component.totalPrice / floorCode.totalSquareMeters;
    }
    
    // Update unit based on type
    if (updates.type) {
      const typeConfig = COMPONENT_TYPES.find(t => t.value === updates.type);
      if (typeConfig) {
        component.unit = typeConfig.unit;
      }
    }
    
    updatedComponents[index] = component;
    setFloorCode({
      ...floorCode,
      components: updatedComponents
    });
    
    recalculateTotals({ ...floorCode, components: updatedComponents });
  };

  const removeComponent = (index: number) => {
    if (!floorCode) return;
    
    const updatedComponents = floorCode.components.filter((_, i) => i !== index);
    setFloorCode({
      ...floorCode,
      components: updatedComponents
    });
    
    recalculateTotals({ ...floorCode, components: updatedComponents });
  };

  const addAdditionalItem = () => {
    if (!floorCode) return;
    
    const newItem: AdditionalItem = {
      name: '',
      quantity: 1,
      unit: 'stk',
      unitPrice: 0,
      totalPrice: 0
    };
    
    setFloorCode({
      ...floorCode,
      additionalItems: [...floorCode.additionalItems, newItem]
    });
  };

  const updateAdditionalItem = (index: number, updates: Partial<AdditionalItem>) => {
    if (!floorCode) return;
    
    const updatedItems = [...floorCode.additionalItems];
    const item = { ...updatedItems[index], ...updates };
    
    // Recalculate total price
    if (updates.quantity !== undefined || updates.unitPrice !== undefined) {
      item.totalPrice = item.quantity * item.unitPrice;
    }
    
    updatedItems[index] = item;
    setFloorCode({
      ...floorCode,
      additionalItems: updatedItems
    });
    
    recalculateTotals({ ...floorCode, additionalItems: updatedItems });
  };

  const removeAdditionalItem = (index: number) => {
    if (!floorCode) return;
    
    const updatedItems = floorCode.additionalItems.filter((_, i) => i !== index);
    setFloorCode({
      ...floorCode,
      additionalItems: updatedItems
    });
    
    recalculateTotals({ ...floorCode, additionalItems: updatedItems });
  };

  const recalculateTotals = (fc: FloorCode) => {
    const materialCost = fc.components.reduce((sum, c) => sum + c.totalPrice, 0);
    const additionalCost = fc.additionalItems.reduce((sum, i) => sum + i.totalPrice, 0);
    const laborHours = fc.totalSquareMeters / fc.squareMetersPerHour;
    const laborCost = laborHours * 450; // Default hourly rate
    
    const subtotal = materialCost + additionalCost + laborCost;
    const dbAmount = subtotal * (fc.dbPercentage / 100);
    const totalPrice = subtotal + dbAmount;
    const pricePerSquareMeter = totalPrice / fc.totalSquareMeters;
    
    setFloorCode({
      ...fc,
      materialCost,
      laborCost,
      dbAmount,
      totalPrice,
      pricePerSquareMeter
    });
  };

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    
    if (!floorCode) return;
    
    const draggedComponent = floorCode.components[draggedIndex];
    const newComponents = [...floorCode.components];
    newComponents.splice(draggedIndex, 1);
    newComponents.splice(index, 0, draggedComponent);
    
    // Update stack orders
    newComponents.forEach((c, i) => {
      c.stackOrder = i;
    });
    
    setFloorCode({
      ...floorCode,
      components: newComponents
    });
    setDraggedIndex(index);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK',
      minimumFractionDigits: 2
    }).format(amount);
  };

  const formatNumber = (num: number, decimals: number = 2) => {
    return new Intl.NumberFormat('da-DK', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(num);
  };

  if (status === 'loading' || loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!floorCode) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <p className="text-gray-600">Gulvkode ikke fundet</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                {id === 'new' ? 'Ny Gulvkode' : 'Rediger Gulvkode'}
              </h1>
              <p className="text-gray-600 mt-1">
                {floorCode.arkNumber} - {floorCode.code || 'Ikke defineret'}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.push('/dashboard/floor-codes')}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center gap-2"
              >
                <X className="w-4 h-4" />
                Annuller
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Gemmer...' : 'Gem'}
              </button>
            </div>
          </div>

          {/* Basic Information */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Ark Nummer
              </label>
              <input
                type="text"
                value={floorCode.arkNumber}
                onChange={(e) => setFloorCode({ ...floorCode, arkNumber: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Kode
              </label>
              <input
                type="text"
                value={floorCode.code}
                onChange={(e) => setFloorCode({ ...floorCode, code: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Navn
              </label>
              <input
                type="text"
                value={floorCode.name}
                onChange={(e) => setFloorCode({ ...floorCode, name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Lokation
              </label>
              <input
                type="text"
                value={floorCode.location}
                onChange={(e) => setFloorCode({ ...floorCode, location: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mt-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Template Type
              </label>
              <select
                value={floorCode.templateType}
                onChange={(e) => setFloorCode({ ...floorCode, templateType: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {TEMPLATE_TYPES.map(type => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Kategori
              </label>
              <select
                value={floorCode.category}
                onChange={(e) => setFloorCode({ ...floorCode, category: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {ROOM_CATEGORIES.map(cat => (
                  <option key={cat.value} value={cat.value}>{cat.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Total m²
              </label>
              <input
                type="number"
                value={floorCode.totalSquareMeters}
                onChange={(e) => {
                  const newValue = parseFloat(e.target.value) || 0;
                  setFloorCode({ ...floorCode, totalSquareMeters: newValue });
                  recalculateTotals({ ...floorCode, totalSquareMeters: newValue });
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Antal Rum
              </label>
              <input
                type="number"
                value={floorCode.numberOfRooms}
                onChange={(e) => {
                  const rooms = parseInt(e.target.value) || 1;
                  const avgSize = floorCode.totalSquareMeters / rooms;
                  setFloorCode({ 
                    ...floorCode, 
                    numberOfRooms: rooms,
                    averageRoomSize: avgSize
                  });
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                m²/time
              </label>
              <input
                type="number"
                value={floorCode.squareMetersPerHour}
                onChange={(e) => {
                  const newValue = parseFloat(e.target.value) || 1;
                  setFloorCode({ ...floorCode, squareMetersPerHour: newValue });
                  recalculateTotals({ ...floorCode, squareMetersPerHour: newValue });
                }}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Components Section */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Layers className="w-5 h-5" />
              Lag Komponenter
            </h2>
            <button
              onClick={addComponent}
              className="px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2 text-sm"
            >
              <Plus className="w-4 h-4" />
              Tilføj Lag
            </button>
          </div>

          <div className="space-y-2">
            {floorCode.components.map((component, index) => (
              <div
                key={index}
                draggable
                onDragStart={() => handleDragStart(index)}
                onDragOver={(e) => handleDragOver(e, index)}
                className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <GripVertical className="w-5 h-5 text-gray-400 cursor-move" />
                
                <select
                  value={component.type}
                  onChange={(e) => updateComponent(index, { type: e.target.value })}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {COMPONENT_TYPES.map(type => (
                    <option key={type.value} value={type.value}>{type.label}</option>
                  ))}
                </select>

                <input
                  type="text"
                  placeholder="Produkt"
                  value={component.customProduct || ''}
                  onChange={(e) => updateComponent(index, { customProduct: e.target.value })}
                  className="w-32 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <input
                  type="number"
                  placeholder="Tykkelse"
                  value={component.thickness || ''}
                  onChange={(e) => updateComponent(index, { thickness: parseFloat(e.target.value) || 0 })}
                  className="w-20 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <span className="text-sm text-gray-500">mm</span>

                <input
                  type="number"
                  placeholder="Mængde"
                  value={component.quantity}
                  onChange={(e) => updateComponent(index, { quantity: parseFloat(e.target.value) || 0 })}
                  className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <span className="text-sm text-gray-500 w-8">{component.unit}</span>

                <input
                  type="number"
                  placeholder="Enhedspris"
                  value={component.unitPrice}
                  onChange={(e) => updateComponent(index, { unitPrice: parseFloat(e.target.value) || 0 })}
                  className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <div className="w-28 text-right text-sm font-medium">
                  {formatCurrency(component.totalPrice)}
                </div>

                <button
                  onClick={() => removeComponent(index)}
                  className="p-2 text-red-600 hover:bg-red-50 rounded"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Additional Items Section */}
        <div className="bg-white rounded-lg shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Package className="w-5 h-5" />
              Tillægsposter
            </h2>
            <button
              onClick={addAdditionalItem}
              className="px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2 text-sm"
            >
              <Plus className="w-4 h-4" />
              Tilføj Post
            </button>
          </div>

          <div className="space-y-2">
            {floorCode.additionalItems.map((item, index) => (
              <div key={index} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                <input
                  type="text"
                  placeholder="Navn (f.eks. Pumpetillæg)"
                  value={item.name}
                  onChange={(e) => updateAdditionalItem(index, { name: e.target.value })}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <input
                  type="text"
                  placeholder="Beskrivelse"
                  value={item.description || ''}
                  onChange={(e) => updateAdditionalItem(index, { description: e.target.value })}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <input
                  type="number"
                  placeholder="Antal"
                  value={item.quantity}
                  onChange={(e) => updateAdditionalItem(index, { quantity: parseFloat(e.target.value) || 0 })}
                  className="w-20 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <input
                  type="text"
                  placeholder="Enhed"
                  value={item.unit}
                  onChange={(e) => updateAdditionalItem(index, { unit: e.target.value })}
                  className="w-20 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <input
                  type="number"
                  placeholder="Pris"
                  value={item.unitPrice}
                  onChange={(e) => updateAdditionalItem(index, { unitPrice: parseFloat(e.target.value) || 0 })}
                  className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <div className="w-28 text-right text-sm font-medium">
                  {formatCurrency(item.totalPrice)}
                </div>

                <button
                  onClick={() => removeAdditionalItem(index)}
                  className="p-2 text-red-600 hover:bg-red-50 rounded"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Pricing Summary */}
        <div className="bg-white rounded-lg shadow-sm p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Calculator className="w-5 h-5" />
            Prisberegning
          </h2>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">Materialer</div>
              <div className="text-xl font-semibold">{formatCurrency(floorCode.materialCost)}</div>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">Arbejde</div>
              <div className="text-xl font-semibold">{formatCurrency(floorCode.laborCost)}</div>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">DB ({floorCode.dbPercentage}%)</div>
              <div className="text-xl font-semibold">{formatCurrency(floorCode.dbAmount)}</div>
            </div>
            <div className="bg-blue-50 p-3 rounded">
              <div className="text-sm text-gray-600">Total</div>
              <div className="text-xl font-bold text-blue-600">{formatCurrency(floorCode.totalPrice)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mt-4">
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">Pris per m²</div>
              <div className="text-lg font-semibold">{formatCurrency(floorCode.pricePerSquareMeter)}</div>
            </div>
            <div className="bg-gray-50 p-3 rounded">
              <div className="text-sm text-gray-600">Arbejdstimer</div>
              <div className="text-lg font-semibold">
                {formatNumber(floorCode.totalSquareMeters / floorCode.squareMetersPerHour, 1)} timer
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}