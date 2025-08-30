'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { X, Save } from 'lucide-react';

interface Campaign {
  id: string;
  name: string;
  description?: string;
}

interface CampaignBuilderProps {
  campaign?: Campaign | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function CampaignBuilder({ campaign, onClose, onSuccess }: CampaignBuilderProps) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: campaign?.name || '',
    description: campaign?.description || '',
    triggerType: 'MANUAL',
    targetAudience: {
      leadStatus: [],
      scoreRange: {},
      sources: [],
      tags: []
    }
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      setLoading(true);
      
      const url = campaign 
        ? `/api/proxy/nurturing-campaigns/${campaign.id}`
        : '/api/proxy/nurturing-campaigns';
      
      const method = campaign ? 'PUT' : 'POST';
      
      const response = await fetch(url, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        onSuccess();
      } else {
        const errorData = await response.json();
        console.error('Failed to save campaign:', errorData);
      }
    } catch (error) {
      console.error('Error saving campaign:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <Card className="w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle>
              {campaign ? 'Rediger Kampagne' : 'Opret Ny Kampagne'}
            </CardTitle>
            <Button variant="outline" size="sm" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Kampagne Navn *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Beskrivelse</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={3}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="triggerType">Trigger Type</Label>
              <select
                id="triggerType"
                value={formData.triggerType}
                onChange={(e) => setFormData({ ...formData, triggerType: e.target.value })}
                className="w-full px-3 py-2 border rounded-md"
              >
                <option value="MANUAL">Manuel</option>
                <option value="LEAD_CREATED">Nyt Lead</option>
                <option value="SCORE_THRESHOLD">Score Tærskel</option>
                <option value="TIME_BASED">Tidsbaseret</option>
                <option value="BEHAVIOR_TRIGGER">Adfærd</option>
              </select>
            </div>

            <div className="flex gap-2 pt-4">
              <Button type="submit" disabled={loading}>
                {loading ? (
                  'Gemmer...'
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    {campaign ? 'Opdater Kampagne' : 'Opret Kampagne'}
                  </>
                )}
              </Button>
              <Button type="button" variant="outline" onClick={onClose}>
                Annuller
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}