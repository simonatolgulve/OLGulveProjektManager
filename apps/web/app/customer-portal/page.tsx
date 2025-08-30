'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import CustomerPortalLayout from '../../components/customer-portal/CustomerPortalLayout';
import CustomerDashboard from '../../components/customer-portal/CustomerDashboard';
import ProjectDetailView from '../../components/customer-portal/ProjectDetailView';
import ProjectList from '../../components/customer-portal/ProjectList';
import ProjectDetails from '../../components/customer-portal/ProjectDetails';
import MessageCenter from '../../components/customer-portal/MessageCenter';
import NotificationBell from '../../components/customer-portal/NotificationBell';
import NotificationCenter from '../../components/customer-portal/NotificationCenter';
import CustomerSettings from '../../components/customer-portal/CustomerSettings';

interface Customer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  company?: string;
}

const CustomerPortalPage: React.FC = () => {
  const router = useRouter();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  useEffect(() => {
    // Check if customer is authenticated
    const token = localStorage.getItem('customerToken');
    if (!token) {
      router.push('/customer-portal/login');
      return;
    }

    // Validate token and get customer info
    const validateToken = async () => {
      try {
        const response = await fetch('/api/customer-portal/dashboard', {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error('Invalid token');
        }

        // Extract customer info from response (if included) or make separate call
        // For now, we'll parse the JWT token to get customer info
        const tokenData = JSON.parse(atob(token.split('.')[1]));
        setCustomer({
          id: tokenData.customerId,
          email: tokenData.email,
          firstName: tokenData.firstName || 'Customer',
          lastName: tokenData.lastName || '',
          company: tokenData.company
        });
      } catch (error) {
        console.error('Token validation failed:', error);
        localStorage.removeItem('customerToken');
        router.push('/customer-portal/login');
      } finally {
        setLoading(false);
      }
    };

    validateToken();
  }, [router]);

  const handleNavigation = (section: string, projectId?: string) => {
    setActiveTab(section);
    if (projectId) {
      setSelectedProjectId(projectId);
      setActiveTab('project-detail');
    } else {
      setSelectedProjectId(null);
    }
  };

  const handleBackToProjects = () => {
    setActiveTab('projects');
    setSelectedProjectId(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <CustomerPortalLayout 
      customer={customer}
      activeTab={activeTab}
      onTabChange={handleNavigation}
    >
      {activeTab === 'dashboard' && (
        <CustomerDashboard onNavigate={handleNavigation} />
      )}
      
      {activeTab === 'project-detail' && selectedProjectId && (
        <ProjectDetails 
          projectId={selectedProjectId}
          onBack={() => handleNavigation('projects')}
          onOpenMessages={() => handleNavigation('messages', selectedProjectId)}
        />
      )}
      
      {activeTab === 'projects' && (
        <ProjectList 
          onProjectSelect={(projectId) => handleNavigation('project-detail', projectId)}
          onViewDetails={(projectId) => handleNavigation('project-detail', projectId)}
        />
      )}
      
      {activeTab === 'messages' && (
        <MessageCenter 
          projectId={selectedProjectId || undefined}
          onBack={() => handleNavigation('dashboard')}
        />
      )}
      
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <h1 className="text-3xl font-bold text-gray-900">Notifications</h1>
          <NotificationCenter />
        </div>
      )}
      
      {activeTab === 'settings' && (
        <div className="space-y-6">
          <h1 className="text-3xl font-bold text-gray-900">Settings</h1>
          <CustomerSettings />
        </div>
      )}
    </CustomerPortalLayout>
  );
};

export default CustomerPortalPage;