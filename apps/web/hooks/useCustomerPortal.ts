'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

// Types
interface Project {
  id: string;
  name: string;
  description?: string;
  status: string;
  startDate?: string;
  endDate?: string;
  progressPercent: number;
  milestones: Array<{
    id: string;
    name: string;
    status: string;
    progressPercent: number;
    targetDate?: string;
  }>;
  progressUpdates: Array<{
    id: string;
    title: string;
    description: string;
    createdAt: string;
    photos: string[];
  }>;
  messages: Array<{
    id: string;
    content: string;
    isRead: boolean;
  }>;
}

interface Message {
  id: string;
  subject: string;
  content: string;
  senderId: string;
  senderName: string;
  isRead: boolean;
  createdAt: string;
  projectId?: string;
  projectName?: string;
}

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  projectId?: string;
  projectName?: string;
}

interface WebSocketMessage {
  type: 'notification' | 'message' | 'project_update';
  data: any;
}

// Custom hook for fetching projects
export const useProjects = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProjects = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const token = localStorage.getItem('customerToken');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const response = await fetch('/api/proxy/customer-portal/projects', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      setProjects(data.projects || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch projects');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const refetch = useCallback(() => {
    fetchProjects();
  }, [fetchProjects]);

  return { projects, loading, error, refetch };
};

// Custom hook for fetching a single project
export const useProject = (projectId: string) => {
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProject = useCallback(async () => {
    if (!projectId) return;

    try {
      setLoading(true);
      setError(null);
      
      const token = localStorage.getItem('customerToken');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const response = await fetch(`/api/proxy/customer-portal/projects/${projectId}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      setProject(data.project);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch project');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchProject();
  }, [fetchProject]);

  const refetch = useCallback(() => {
    fetchProject();
  }, [fetchProject]);

  return { project, loading, error, refetch };
};

// Custom hook for messaging
export const useMessages = (projectId?: string) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMessages = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const token = localStorage.getItem('customerToken');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const url = projectId 
        ? `/api/proxy/customer-portal/projects/${projectId}/messages`
        : '/api/proxy/customer-portal/messages';

      const response = await fetch(url, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      setMessages(data.messages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch messages');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  const sendMessage = useCallback(async (messageData: {
    subject: string;
    content: string;
    priority: string;
    attachments?: File[];
    projectId?: string;
  }) => {
    try {
      const token = localStorage.getItem('customerToken');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const formData = new FormData();
      formData.append('subject', messageData.subject);
      formData.append('content', messageData.content);
      formData.append('priority', messageData.priority);
      
      if (messageData.projectId) {
        formData.append('projectId', messageData.projectId);
      }
      
      messageData.attachments?.forEach(file => {
        formData.append('attachments', file);
      });

      const response = await fetch('/api/proxy/customer-portal/messages', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      // Refresh messages after sending
      await fetchMessages();
      
      return await response.json();
    } catch (err) {
      throw err instanceof Error ? err : new Error('Failed to send message');
    }
  }, [fetchMessages]);

  const markAsRead = useCallback(async (messageId: string) => {
    try {
      const token = localStorage.getItem('customerToken');
      await fetch(`/api/proxy/customer-portal/messages/${messageId}/read`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      setMessages(prev => prev.map(msg => 
        msg.id === messageId ? { ...msg, isRead: true } : msg
      ));
    } catch (err) {
      console.error('Failed to mark message as read:', err);
    }
  }, []);

  const refetch = useCallback(() => {
    fetchMessages();
  }, [fetchMessages]);

  return { messages, loading, error, sendMessage, markAsRead, refetch };
};

// Custom hook for notifications
export const useNotifications = () => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      
      const token = localStorage.getItem('customerToken');
      if (!token) {
        throw new Error('No authentication token found');
      }

      const response = await fetch('/api/proxy/customer-portal/notifications', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      setNotifications(data.notifications || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const markAsRead = useCallback(async (notificationId: string) => {
    try {
      const token = localStorage.getItem('customerToken');
      await fetch(`/api/proxy/customer-portal/notifications/${notificationId}/read`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      setNotifications(prev => prev.map(notification => 
        notification.id === notificationId 
          ? { ...notification, isRead: true }
          : notification
      ));
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      const token = localStorage.getItem('customerToken');
      const unreadIds = notifications.filter(n => !n.isRead).map(n => n.id);
      
      await Promise.all(
        unreadIds.map(id => 
          fetch(`/api/proxy/customer-portal/notifications/${id}/read`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`
            }
          })
        )
      );

      setNotifications(prev => prev.map(notification => ({ 
        ...notification, 
        isRead: true 
      })));
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
    }
  }, [notifications]);

  const deleteNotification = useCallback(async (notificationId: string) => {
    try {
      const token = localStorage.getItem('customerToken');
      await fetch(`/api/proxy/customer-portal/notifications/${notificationId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      setNotifications(prev => prev.filter(n => n.id !== notificationId));
    } catch (err) {
      console.error('Failed to delete notification:', err);
    }
  }, []);

  const refetch = useCallback(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  return { 
    notifications, 
    loading, 
    error, 
    markAsRead, 
    markAllAsRead, 
    deleteNotification, 
    refetch 
  };
};

// Custom hook for WebSocket connection
export const useCustomerWebSocket = () => {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [messageHandlers, setMessageHandlers] = useState<{
    [key: string]: (data: any) => void;
  }>({});

  const connect = useCallback(() => {
    const token = localStorage.getItem('customerToken');
    if (!token) {
      setError('No authentication token found');
      return;
    }

    try {
      // For customer portal, we need to connect to the backend WebSocket directly
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsHost = process.env.NODE_ENV === 'production' 
        ? window.location.host 
        : 'localhost:3001';
      const wsUrl = `${wsProtocol}//${wsHost}/ws?customerToken=${token}`;
      
      console.log('Connecting to WebSocket:', wsUrl);
      wsRef.current = new WebSocket(wsUrl);

      wsRef.current.onopen = () => {
        console.log('Customer portal WebSocket connected');
        setIsConnected(true);
        setError(null);
        
        // Clear any existing reconnect timeout
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }
      };

      wsRef.current.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          const handler = messageHandlers[message.type];
          if (handler) {
            handler(message.data);
          }
        } catch (err) {
          console.error('Failed to parse WebSocket message:', err);
        }
      };

      wsRef.current.onerror = (error) => {
        console.error('Customer portal WebSocket error:', error);
        setError('WebSocket connection error');
      };

      wsRef.current.onclose = () => {
        console.log('Customer portal WebSocket disconnected');
        setIsConnected(false);
        
        // Attempt to reconnect after 5 seconds
        if (localStorage.getItem('customerToken')) {
          reconnectTimeoutRef.current = setTimeout(() => {
            connect();
          }, 5000);
        }
      };
    } catch (err) {
      setError('Failed to establish WebSocket connection');
      console.error('WebSocket connection error:', err);
    }
  }, [messageHandlers]);

  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    
    setIsConnected(false);
  }, []);

  const subscribe = useCallback((messageType: string, handler: (data: any) => void) => {
    setMessageHandlers(prev => ({
      ...prev,
      [messageType]: handler
    }));
  }, []);

  const unsubscribe = useCallback((messageType: string) => {
    setMessageHandlers(prev => {
      const { [messageType]: removed, ...rest } = prev;
      return rest;
    });
  }, []);

  useEffect(() => {
    connect();
    
    return () => {
      disconnect();
    };
  }, [connect, disconnect]);

  return {
    isConnected,
    error,
    subscribe,
    unsubscribe,
    connect,
    disconnect
  };
};

// Combined hook for dashboard data
export const useCustomerDashboard = () => {
  const { projects, loading: projectsLoading, error: projectsError, refetch: refetchProjects } = useProjects();
  const { messages, loading: messagesLoading, error: messagesError, refetch: refetchMessages } = useMessages();
  const { notifications, loading: notificationsLoading, error: notificationsError, refetch: refetchNotifications } = useNotifications();
  
  // Set up real-time updates
  const { subscribe, unsubscribe } = useCustomerWebSocket();
  
  useEffect(() => {
    // Subscribe to real-time updates
    subscribe('project_update', () => {
      refetchProjects();
    });
    
    subscribe('message', () => {
      refetchMessages();
    });
    
    subscribe('notification', () => {
      refetchNotifications();
    });
    
    return () => {
      unsubscribe('project_update');
      unsubscribe('message');
      unsubscribe('notification');
    };
  }, [subscribe, unsubscribe, refetchProjects, refetchMessages, refetchNotifications]);

  const loading = projectsLoading || messagesLoading || notificationsLoading;
  const error = projectsError || messagesError || notificationsError;
  
  const dashboardData = {
    projects,
    notifications,
    unreadMessages: messages.filter(m => !m.isRead).length,
    totalProjects: projects.length
  };

  const refetchAll = useCallback(() => {
    refetchProjects();
    refetchMessages();
    refetchNotifications();
  }, [refetchProjects, refetchMessages, refetchNotifications]);

  return {
    dashboardData,
    loading,
    error,
    refetch: refetchAll
  };
};