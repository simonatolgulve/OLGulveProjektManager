'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { 
  Brain, 
  Plus, 
  Settings, 
  Play,
  Pause,
  Edit,
  Trash2,
  Save,
  X,
  AlertTriangle
} from 'lucide-react';

interface ScoringAlgorithm {
  id: string;
  name: string;
  version: string;
  description?: string;
  isDefault: boolean;
  isActive: boolean;
  trafficPercent: number;
  testGroup?: string;
  config: {
    demographic: number;
    engagement: number;
    behavior: number;
    company: number;
    factors: {
      hasCompany: number;
      hasPhone: number;
      businessEmail: number;
      recentEngagement: number;
      engagementVariety: number;
      timeToFirstEngagement: number;
      companySize: number;
    };
  };
  createdAt: string;
}

interface AlgorithmManagerProps {
  algorithms: ScoringAlgorithm[];
  onRefresh: () => void;
}

export function AlgorithmManager({ algorithms, onRefresh }: AlgorithmManagerProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    version: '1.0',
    description: '',
    config: {
      demographic: 0.25,
      engagement: 0.3,
      behavior: 0.25,
      company: 0.2,
      factors: {
        hasCompany: 10,
        hasPhone: 5,
        businessEmail: 15,
        recentEngagement: 20,
        engagementVariety: 10,
        timeToFirstEngagement: 15,
        companySize: 8
      }
    }
  });

  const resetForm = () => {
    setFormData({
      name: '',
      version: '1.0',
      description: '',
      config: {
        demographic: 0.25,
        engagement: 0.3,
        behavior: 0.25,
        company: 0.2,
        factors: {
          hasCompany: 10,
          hasPhone: 5,
          businessEmail: 15,
          recentEngagement: 20,
          engagementVariety: 10,
          timeToFirstEngagement: 15,
          companySize: 8
        }
      }
    });
  };

  const createAlgorithm = async () => {
    try {
      setLoading(true);
      
      const response = await fetch('/api/proxy/lead-scoring/algorithms', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        resetForm();
        setShowCreateForm(false);
        onRefresh();
      } else {
        const errorData = await response.json();
        console.error('Failed to create algorithm:', errorData);
      }
    } catch (error) {
      console.error('Error creating algorithm:', error);
    } finally {
      setLoading(false);
    }
  };

  const activateAlgorithm = async (id: string) => {
    try {
      setLoading(true);
      
      const response = await fetch(`/api/proxy/lead-scoring/algorithms/${id}/activate`, {
        method: 'POST',
        credentials: 'include',
      });

      if (response.ok) {
        onRefresh();
      }
    } catch (error) {
      console.error('Error activating algorithm:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (algorithm: ScoringAlgorithm) => {
    if (algorithm.isActive) {
      return <Badge className="bg-green-100 text-green-800">Aktiv</Badge>;
    }
    if (algorithm.isDefault) {
      return <Badge className="bg-blue-100 text-blue-800">Standard</Badge>;
    }
    return <Badge variant="outline">Inaktiv</Badge>;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-2">
          <Brain className="h-6 w-6" />
          <h2 className="text-xl font-bold">Scoring Algoritmer</h2>
        </div>
        <Button onClick={() => setShowCreateForm(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Ny Algoritme
        </Button>
      </div>

      {/* Create Form */}
      {showCreateForm && (
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Opret Ny Scoring Algoritme</CardTitle>
              <Button variant="outline" size="sm" onClick={() => {
                setShowCreateForm(false);
                resetForm();
              }}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* Basic Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Navn</Label>
                  <Input
                    id="name"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="f.eks. AI Enhanced Scoring v2"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="version">Version</Label>
                  <Input
                    id="version"
                    value={formData.version}
                    onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                    placeholder="f.eks. 2.1"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Beskrivelse</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Beskriv algoritmen og dens formål..."
                  rows={3}
                />
              </div>

              {/* Weight Configuration */}
              <div className="space-y-4">
                <h4 className="font-semibold">Vægtning af Kategorier</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label>Demografi ({Math.round(formData.config.demographic * 100)}%)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="1"
                      step="0.05"
                      value={formData.config.demographic}
                      onChange={(e) => setFormData({
                        ...formData,
                        config: {
                          ...formData.config,
                          demographic: parseFloat(e.target.value)
                        }
                      })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Engagement ({Math.round(formData.config.engagement * 100)}%)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="1"
                      step="0.05"
                      value={formData.config.engagement}
                      onChange={(e) => setFormData({
                        ...formData,
                        config: {
                          ...formData.config,
                          engagement: parseFloat(e.target.value)
                        }
                      })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Adfærd ({Math.round(formData.config.behavior * 100)}%)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="1"
                      step="0.05"
                      value={formData.config.behavior}
                      onChange={(e) => setFormData({
                        ...formData,
                        config: {
                          ...formData.config,
                          behavior: parseFloat(e.target.value)
                        }
                      })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Firma ({Math.round(formData.config.company * 100)}%)</Label>
                    <Input
                      type="number"
                      min="0"
                      max="1"
                      step="0.05"
                      value={formData.config.company}
                      onChange={(e) => setFormData({
                        ...formData,
                        config: {
                          ...formData.config,
                          company: parseFloat(e.target.value)
                        }
                      })}
                    />
                  </div>
                </div>

                {/* Total weight warning */}
                {(() => {
                  const totalWeight = formData.config.demographic + formData.config.engagement + 
                                   formData.config.behavior + formData.config.company;
                  return Math.abs(totalWeight - 1) > 0.01 && (
                    <div className="flex items-center gap-2 text-yellow-600">
                      <AlertTriangle className="h-4 w-4" />
                      <span className="text-sm">Total vægtning er {Math.round(totalWeight * 100)}% - bør være 100%</span>
                    </div>
                  );
                })()}
              </div>

              {/* Factor Configuration */}
              <div className="space-y-4">
                <h4 className="font-semibold">Faktor Point</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {Object.entries(formData.config.factors).map(([key, value]) => (
                    <div key={key} className="space-y-2">
                      <Label>{key.replace(/([A-Z])/g, ' $1').toLowerCase()}</Label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        value={value}
                        onChange={(e) => setFormData({
                          ...formData,
                          config: {
                            ...formData.config,
                            factors: {
                              ...formData.config.factors,
                              [key]: parseInt(e.target.value)
                            }
                          }
                        })}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <Button onClick={createAlgorithm} disabled={loading}>
                  {loading ? (
                    <>Loading...</>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" />
                      Opret Algoritme
                    </>
                  )}
                </Button>
                <Button variant="outline" onClick={() => {
                  setShowCreateForm(false);
                  resetForm();
                }}>
                  Annuller
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Algorithms List */}
      <div className="grid grid-cols-1 gap-6">
        {algorithms.map((algorithm) => (
          <Card key={algorithm.id}>
            <CardHeader>
              <div className="flex justify-between items-start">
                <div>
                  <div className="flex items-center gap-3">
                    <CardTitle>{algorithm.name}</CardTitle>
                    {getStatusBadge(algorithm)}
                  </div>
                  <div className="flex items-center gap-4 mt-2 text-sm text-gray-500">
                    <span>Version: {algorithm.version}</span>
                    <span>Trafik: {algorithm.trafficPercent}%</span>
                    <span>Oprettet: {new Date(algorithm.createdAt).toLocaleDateString('da-DK')}</span>
                  </div>
                  {algorithm.description && (
                    <p className="text-sm text-gray-600 mt-2">{algorithm.description}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  {!algorithm.isActive && (
                    <Button
                      size="sm"
                      onClick={() => activateAlgorithm(algorithm.id)}
                      disabled={loading}
                    >
                      <Play className="h-4 w-4 mr-1" />
                      Aktiver
                    </Button>
                  )}
                  <Button variant="outline" size="sm">
                    <Edit className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Configuration Display */}
                <div>
                  <h5 className="font-medium mb-3">Kategori Vægtning</h5>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="text-center p-2 border rounded">
                      <div className="text-sm text-gray-500">Demografi</div>
                      <div className="font-semibold">{Math.round(algorithm.config.demographic * 100)}%</div>
                    </div>
                    <div className="text-center p-2 border rounded">
                      <div className="text-sm text-gray-500">Engagement</div>
                      <div className="font-semibold">{Math.round(algorithm.config.engagement * 100)}%</div>
                    </div>
                    <div className="text-center p-2 border rounded">
                      <div className="text-sm text-gray-500">Adfærd</div>
                      <div className="font-semibold">{Math.round(algorithm.config.behavior * 100)}%</div>
                    </div>
                    <div className="text-center p-2 border rounded">
                      <div className="text-sm text-gray-500">Firma</div>
                      <div className="font-semibold">{Math.round(algorithm.config.company * 100)}%</div>
                    </div>
                  </div>
                </div>

                {/* Factor Points */}
                <div>
                  <h5 className="font-medium mb-3">Faktor Point</h5>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                    {Object.entries(algorithm.config.factors).map(([key, value]) => (
                      <div key={key} className="flex justify-between p-2 bg-gray-50 rounded">
                        <span className="text-gray-600 capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                        <span className="font-medium">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {algorithms.length === 0 && (
        <Card>
          <CardContent className="text-center py-8">
            <Brain className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Ingen algoritmer endnu</h3>
            <p className="text-gray-500 mb-4">Opret din første scoring algoritme for at begynde at score leads</p>
            <Button onClick={() => setShowCreateForm(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Opret Algoritme
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}