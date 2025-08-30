'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
  User,
  Home,
  FolderOpen,
  MessageCircle,
  Bell,
  LogOut,
  Settings,
  Menu,
  X
} from 'lucide-react';
import { Button } from '../ui/button';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { Badge } from '../ui/badge';
import NotificationBell from './NotificationBell';

interface CustomerPortalLayoutProps {
  children: React.ReactNode;
  customer?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    company?: string;
  };
  activeTab?: string;
  onTabChange?: (tab: string) => void;
}

interface NavigationItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

const CustomerPortalLayout: React.FC<CustomerPortalLayoutProps> = ({
  children,
  customer,
  activeTab = 'dashboard',
  onTabChange
}) => {
  const router = useRouter();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  // Navigation items
  const navigationItems: NavigationItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: <Home className="h-5 w-5" />
    },
    {
      id: 'projects',
      label: 'My Projects',
      icon: <FolderOpen className="h-5 w-5" />
    },
    {
      id: 'messages',
      label: 'Messages',
      icon: <MessageCircle className="h-5 w-5" />,
      badge: unreadMessages
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="h-5 w-5" />,
      badge: unreadNotifications
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings className="h-5 w-5" />
    }
  ];

  // Fetch notification counts
  useEffect(() => {
    const fetchCounts = async () => {
      try {
        const token = localStorage.getItem('customerToken');
        if (!token) return;

        const [notificationsRes, messagesRes] = await Promise.all([
          fetch('/api/customer-portal/notifications?unreadOnly=true', {
            headers: { 'Authorization': `Bearer ${token}` }
          }),
          fetch('/api/customer-portal/dashboard', {
            headers: { 'Authorization': `Bearer ${token}` }
          })
        ]);

        if (notificationsRes.ok) {
          const notifications = await notificationsRes.json();
          setUnreadNotifications(notifications.length);
        }

        if (messagesRes.ok) {
          const dashboard = await messagesRes.json();
          setUnreadMessages(dashboard.unreadMessages || 0);
        }
      } catch (error) {
        console.error('Error fetching counts:', error);
      }
    };

    fetchCounts();
    // Refresh counts every minute
    const interval = setInterval(fetchCounts, 60000);
    return () => clearInterval(interval);
  }, []);

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('customerToken');
      if (token) {
        await fetch('/api/customer-portal/logout', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
      
      localStorage.removeItem('customerToken');
      router.push('/customer-portal/login');
    } catch (error) {
      console.error('Logout error:', error);
      // Still redirect even if API call fails
      localStorage.removeItem('customerToken');
      router.push('/customer-portal/login');
    }
  };

  const handleNavigation = (itemId: string) => {
    if (onTabChange) {
      onTabChange(itemId);
    }
    setIsMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile header */}
      <div className="lg:hidden bg-white shadow-sm border-b">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center space-x-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-2"
            >
              {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
            <h1 className="text-xl font-semibold text-gray-900">Customer Portal</h1>
          </div>
          
          {customer && (
            <div className="flex items-center space-x-3">
              <NotificationBell 
                className=""
                onNotificationClick={(notification) => {
                  if (notification.actionUrl) {
                    // Handle navigation based on notification type
                    if (notification.type === 'PROJECT_UPDATE' && notification.projectId) {
                      onTabChange?.('project-detail');
                    } else if (notification.type === 'MESSAGE_RECEIVED') {
                      onTabChange?.('messages');
                    }
                  }
                }}
              />
              <Avatar className="h-8 w-8">
                <div className="bg-blue-500 text-white text-sm font-medium flex items-center justify-center h-full">
                  {customer.firstName[0]}{customer.lastName[0]}
                </div>
              </Avatar>
            </div>
          )}
        </div>

        {/* Mobile menu */}
        {isMobileMenuOpen && (
          <div className="border-t bg-white">
            <nav className="px-4 py-2">
              {navigationItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleNavigation(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                    activeTab === item.id
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    {item.icon}
                    <span className="font-medium">{item.label}</span>
                  </div>
                  {item.badge && item.badge > 0 && (
                    <Badge variant="destructive" className="text-xs">
                      {item.badge}
                    </Badge>
                  )}
                </button>
              ))}
              
              <button
                onClick={handleLogout}
                className="w-full flex items-center space-x-3 px-3 py-2 mt-4 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <LogOut className="h-5 w-5" />
                <span className="font-medium">Logout</span>
              </button>
            </nav>
          </div>
        )}
      </div>

      <div className="lg:flex">
        {/* Desktop sidebar */}
        <div className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0">
          <div className="flex flex-col flex-grow bg-white shadow-sm border-r">
            {/* Logo/Brand */}
            <div className="flex items-center px-6 py-4 border-b">
              <h1 className="text-xl font-bold text-gray-900">Customer Portal</h1>
            </div>

            {/* Customer info */}
            {customer && (
              <div className="px-6 py-4 border-b">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <Avatar className="h-10 w-10">
                      <div className="bg-blue-500 text-white font-medium flex items-center justify-center h-full">
                        {customer.firstName[0]}{customer.lastName[0]}
                      </div>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {customer.firstName} {customer.lastName}
                      </p>
                      <p className="text-sm text-gray-500 truncate">{customer.email}</p>
                      {customer.company && (
                        <p className="text-xs text-gray-400 truncate">{customer.company}</p>
                      )}
                    </div>
                  </div>
                  <NotificationBell 
                    onNotificationClick={(notification) => {
                      if (notification.actionUrl) {
                        // Handle navigation based on notification type
                        if (notification.type === 'PROJECT_UPDATE' && notification.projectId) {
                          onTabChange?.('project-detail');
                        } else if (notification.type === 'MESSAGE_RECEIVED') {
                          onTabChange?.('messages');
                        }
                      }
                    }}
                  />
                </div>
              </div>
            )}

            {/* Navigation */}
            <nav className="flex-1 px-4 py-4 space-y-1">
              {navigationItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleNavigation(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                    activeTab === item.id
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    {item.icon}
                    <span className="font-medium">{item.label}</span>
                  </div>
                  {item.badge && item.badge > 0 && (
                    <Badge variant="destructive" className="text-xs">
                      {item.badge}
                    </Badge>
                  )}
                </button>
              ))}
            </nav>

            {/* Logout */}
            <div className="px-4 py-4 border-t">
              <button
                onClick={handleLogout}
                className="w-full flex items-center space-x-3 px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <LogOut className="h-5 w-5" />
                <span className="font-medium">Logout</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main content */}
        <div className="lg:pl-64 flex-1">
          <main className="p-4 lg:p-8">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
};

export default CustomerPortalLayout;