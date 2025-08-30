'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ProjectDetails from '../../../../components/customer-portal/ProjectDetails';
import MessageCenter from '../../../../components/customer-portal/MessageCenter';
import CustomerPortalLayout from '../../../../components/customer-portal/CustomerPortalLayout';
import { Button } from '../../../../components/ui/button';
import { ArrowLeft, MessageCircle } from 'lucide-react';

interface Customer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  company?: string;
}

const ProjectDetailPage: React.FC = () => {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;
  
  const [activeView, setActiveView] = useState<'details' | 'messages'>('details');
  const [customer] = useState<Customer>(() => {
    // Get customer from localStorage or JWT token
    const token = localStorage.getItem('customerToken');
    if (token) {
      try {
        const tokenData = JSON.parse(atob(token.split('.')[1]));
        return {
          id: tokenData.customerId,
          email: tokenData.email,
          firstName: tokenData.firstName || 'Customer',
          lastName: tokenData.lastName || '',
          company: tokenData.company
        };
      } catch (err) {
        console.error('Failed to parse customer token:', err);
      }
    }
    return {
      id: '',
      email: '',
      firstName: 'Customer',
      lastName: ''
    };
  });

  const handleBack = () => {
    router.push('/customer-portal?tab=projects');
  };

  const handleOpenMessages = () => {
    setActiveView('messages');
  };

  const handleBackToDetails = () => {
    setActiveView('details');
  };

  if (!projectId) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-semibold text-gray-900 mb-2">Project Not Found</h2>
          <p className="text-gray-600 mb-4">The requested project could not be found.</p>
          <Button onClick={() => router.push('/customer-portal')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <CustomerPortalLayout customer={customer} activeTab="projects">
      <div className="space-y-6">
        {/* Navigation */}
        <div className="flex items-center justify-between">
          <Button 
            variant="ghost" 
            onClick={handleBack}
            className="flex items-center"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Projects
          </Button>
          
          {activeView === 'details' && (
            <Button onClick={handleOpenMessages}>
              <MessageCircle className="h-4 w-4 mr-2" />
              Messages
            </Button>
          )}
          
          {activeView === 'messages' && (
            <Button variant="outline" onClick={handleBackToDetails}>
              View Project Details
            </Button>
          )}
        </div>

        {/* Content */}
        {activeView === 'details' ? (
          <ProjectDetails
            projectId={projectId}
            onBack={handleBack}
            onOpenMessages={handleOpenMessages}
          />
        ) : (
          <MessageCenter
            projectId={projectId}
            onBack={handleBackToDetails}
          />
        )}
      </div>
    </CustomerPortalLayout>
  );
};

export default ProjectDetailPage;