'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Plus, Mail } from 'lucide-react';

interface EmailTemplateEditorProps {
  onRefresh: () => void;
}

export function EmailTemplateEditor({ onRefresh }: EmailTemplateEditorProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex justify-between items-center">
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            Email Templates
          </CardTitle>
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            Ny Template
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-center py-8 text-gray-500">
          <Mail className="h-12 w-12 text-gray-300 mx-auto mb-4" />
          <p>Email template editor kommer snart</p>
        </div>
      </CardContent>
    </Card>
  );
}