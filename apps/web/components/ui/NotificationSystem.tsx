'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Toast, ToastContainer } from 'react-bootstrap';

export interface Notification {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title?: string;
  message: string;
  duration?: number;
  sound?: boolean;
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface NotificationSystemProps {
  children?: React.ReactNode;
}

// Global notification state
const notifications: Notification[] = [];
const subscribers: ((notifications: Notification[]) => void)[] = [];

// Global functions for managing notifications
export const addNotification = (notification: Omit<Notification, 'id'>): string => {
  const id = Math.random().toString(36).substring(7);
  const newNotification: Notification = {
    id,
    duration: 5000, // Default 5 seconds
    sound: false,
    ...notification
  };
  
  notifications.push(newNotification);
  
  // Play sound if requested
  if (newNotification.sound && typeof window !== 'undefined') {
    playNotificationSound(newNotification.type);
  }
  
  // Auto-remove after duration
  if (newNotification.duration && newNotification.duration > 0) {
    setTimeout(() => {
      removeNotification(id);
    }, newNotification.duration);
  }
  
  notifySubscribers();
  return id;
};

export const removeNotification = (id: string): void => {
  const index = notifications.findIndex(n => n.id === id);
  if (index > -1) {
    notifications.splice(index, 1);
    notifySubscribers();
  }
};

export const clearAllNotifications = (): void => {
  notifications.length = 0;
  notifySubscribers();
};

// Convenience functions
export const showSuccessNotification = (message: string, options?: Partial<Notification>) => {
  return addNotification({ type: 'success', message, ...options });
};

export const showErrorNotification = (message: string, options?: Partial<Notification>) => {
  return addNotification({ type: 'error', message, duration: 8000, ...options });
};

export const showWarningNotification = (message: string, options?: Partial<Notification>) => {
  return addNotification({ type: 'warning', message, ...options });
};

export const showInfoNotification = (message: string, options?: Partial<Notification>) => {
  return addNotification({ type: 'info', message, ...options });
};

export const showProcessingCompleteNotification = (documentName: string, navigateToResults?: () => void) => {
  return addNotification({
    type: 'success',
    title: 'Processing Complete',
    message: `${documentName} has been processed successfully`,
    sound: true,
    duration: 10000,
    action: navigateToResults ? {
      label: 'View Results',
      onClick: navigateToResults
    } : undefined
  });
};

export const showProcessingFailedNotification = (documentName: string, error: string, retryFn?: () => void) => {
  return addNotification({
    type: 'error',
    title: 'Processing Failed',
    message: `${documentName}: ${error}`,
    sound: true,
    duration: 15000,
    action: retryFn ? {
      label: 'Retry',
      onClick: retryFn
    } : undefined
  });
};

const notifySubscribers = () => {
  subscribers.forEach(callback => callback([...notifications]));
};

const playNotificationSound = (type: Notification['type']) => {
  // Create audio context for notification sounds
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    // Different frequencies for different notification types
    const frequencies = {
      success: [523.25, 659.25, 783.99], // C5, E5, G5 (C major chord)
      error: [466.16, 369.99], // Bb4, F#4 (dissonant)
      warning: [440, 554.37], // A4, C#5
      info: [523.25] // C5
    };
    
    const freq = frequencies[type] || frequencies.info;
    
    // Play sequence of tones
    freq.forEach((frequency, index) => {
      setTimeout(() => {
        oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
        gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.3);
        
        if (index === 0) {
          oscillator.start(audioContext.currentTime);
        }
        if (index === freq.length - 1) {
          oscillator.stop(audioContext.currentTime + 0.3);
        }
      }, index * 200);
    });
    
  } catch (error) {
    console.warn('Could not play notification sound:', error);
  }
};

export function NotificationSystem({ children }: NotificationSystemProps) {
  const [currentNotifications, setCurrentNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    const handleUpdate = (notifications: Notification[]) => {
      setCurrentNotifications(notifications);
    };
    
    subscribers.push(handleUpdate);
    
    return () => {
      const index = subscribers.indexOf(handleUpdate);
      if (index > -1) {
        subscribers.splice(index, 1);
      }
    };
  }, []);

  const getToastBg = (type: Notification['type']) => {
    switch (type) {
      case 'success': return 'success';
      case 'error': return 'danger';
      case 'warning': return 'warning';
      case 'info': return 'info';
      default: return 'light';
    }
  };

  const getToastIcon = (type: Notification['type']) => {
    switch (type) {
      case 'success': return '✅';
      case 'error': return '❌';
      case 'warning': return '⚠️';
      case 'info': return 'ℹ️';
      default: return '📢';
    }
  };

  return (
    <>
      {children}
      
      {/* Toast Container */}
      <ToastContainer 
        position="top-end" 
        className="p-3"
        style={{ zIndex: 9999 }}
      >
        {currentNotifications.map(notification => (
          <Toast
            key={notification.id}
            bg={getToastBg(notification.type)}
            onClose={() => removeNotification(notification.id)}
            show={true}
            autohide={false} // We handle auto-hide manually
          >
            <Toast.Header closeButton>
              <span className="me-2">{getToastIcon(notification.type)}</span>
              <strong className="me-auto">
                {notification.title || 
                 (notification.type.charAt(0).toUpperCase() + notification.type.slice(1))}
              </strong>
            </Toast.Header>
            <Toast.Body className={notification.type === 'success' ? 'text-white' : ''}>
              <div className="mb-2">{notification.message}</div>
              
              {notification.action && (
                <div className="d-flex justify-content-end">
                  <button
                    className={`btn btn-sm ${
                      notification.type === 'success' ? 'btn-light' : 
                      notification.type === 'error' ? 'btn-outline-light' :
                      'btn-primary'
                    }`}
                    onClick={() => {
                      notification.action!.onClick();
                      removeNotification(notification.id);
                    }}
                  >
                    {notification.action.label}
                  </button>
                </div>
              )}
            </Toast.Body>
          </Toast>
        ))}
      </ToastContainer>
    </>
  );
}

// Hook for using notifications in components
export function useNotifications() {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    const handleUpdate = (notifications: Notification[]) => {
      setNotifications([...notifications]);
    };
    
    subscribers.push(handleUpdate);
    
    return () => {
      const index = subscribers.indexOf(handleUpdate);
      if (index > -1) {
        subscribers.splice(index, 1);
      }
    };
  }, []);

  return {
    notifications,
    addNotification,
    removeNotification,
    clearAllNotifications,
    showSuccessNotification,
    showErrorNotification,
    showWarningNotification,
    showInfoNotification,
    showProcessingCompleteNotification,
    showProcessingFailedNotification
  };
}