'use client';

import React, { useState, useEffect } from 'react';
import { useEstimationWebSocket, EstimationResult } from '../../hooks/useEstimationWebSocket';

interface RealtimeEstimationDemoProps {
  projectId?: string;
  roomId?: string;
  userId?: string;
}

export function RealtimeEstimationDemo({ projectId = 'demo-project', roomId, userId }: RealtimeEstimationDemoProps) {
  const {
    isConnected,
    isCalculating,
    currentEstimation,
    error,
    subscribe,
    unsubscribe,
    triggerCalculation,
    connectionStats
  } = useEstimationWebSocket({ userId });

  const [isSubscribed, setIsSubscribed] = useState(false);
  const [estimationHistory, setEstimationHistory] = useState<EstimationResult[]>([]);
  const [simulatedChanges, setSimulatedChanges] = useState(0);

  // Auto-subscribe when connected
  useEffect(() => {
    if (isConnected && projectId && !isSubscribed) {
      subscribe(projectId, roomId);
      setIsSubscribed(true);
    }
  }, [isConnected, projectId, roomId, subscribe, isSubscribed]);

  // Update estimation history when new estimation arrives
  useEffect(() => {
    if (currentEstimation) {
      setEstimationHistory(prev => {
        const newHistory = [currentEstimation, ...prev];
        return newHistory.slice(0, 10); // Keep only last 10 estimations
      });
    }
  }, [currentEstimation]);

  const handleSubscribe = () => {
    if (projectId) {
      subscribe(projectId, roomId);
      setIsSubscribed(true);
    }
  };

  const handleUnsubscribe = () => {
    if (projectId) {
      unsubscribe(projectId, roomId);
      setIsSubscribed(false);
    }
  };

  const handleRefresh = () => {
    if (projectId) {
      triggerCalculation(projectId, roomId);
    }
  };

  // Simulate specification changes for demo purposes
  const simulateChange = async () => {
    try {
      const response = await fetch('/api/estimation/trigger-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId,
          roomId,
          changeType: `demo_change_${Date.now()}`
        }),
      });

      if (response.ok) {
        setSimulatedChanges(prev => prev + 1);
      }
    } catch (error) {
      console.error('Error simulating change:', error);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('da-DK', {
      style: 'currency',
      currency: 'DKK'
    }).format(amount);
  };

  const formatTime = (date: Date) => {
    return new Intl.DateTimeFormat('da-DK', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(new Date(date));
  };

  return (
    <div className="bg-white shadow-lg rounded-lg p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">
          Real-time Estimation Demo
        </h2>
        <div className="flex items-center space-x-3">
          {/* Connection Status */}
          <div className={`flex items-center space-x-2 px-3 py-1 rounded-full text-sm font-medium ${
            isConnected 
              ? 'bg-green-100 text-green-800' 
              : 'bg-red-100 text-red-800'
          }`}>
            <div className={`w-2 h-2 rounded-full ${
              isConnected ? 'bg-green-500' : 'bg-red-500'
            }`}></div>
            <span>{isConnected ? 'Connected' : 'Disconnected'}</span>
          </div>

          {/* Subscription Status */}
          {isConnected && (
            <button
              onClick={isSubscribed ? handleUnsubscribe : handleSubscribe}
              className={`px-3 py-1 rounded text-sm font-medium ${
                isSubscribed
                  ? 'bg-blue-100 text-blue-800 hover:bg-blue-200'
                  : 'bg-gray-100 text-gray-800 hover:bg-gray-200'
              }`}
            >
              {isSubscribed ? 'Subscribed' : 'Subscribe'}
            </button>
          )}
        </div>
      </div>

      {/* Demo Controls */}
      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
        <h3 className="text-lg font-medium text-yellow-800 mb-3">Demo Controls</h3>
        <div className="flex items-center space-x-4">
          <button
            onClick={handleRefresh}
            disabled={!isConnected || isCalculating}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
          >
            {isCalculating && (
              <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            )}
            <span>Manual Refresh</span>
          </button>

          <button
            onClick={simulateChange}
            disabled={!isConnected}
            className="px-4 py-2 bg-orange-600 text-white rounded hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Simulate Change
          </button>

          <div className="text-sm text-gray-600">
            Simulated changes: {simulatedChanges}
          </div>
        </div>
      </div>

      {/* Error Display */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-md p-4">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800">Error</h3>
              <div className="mt-2 text-sm text-red-700">
                {error}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Context Info */}
      <div className="bg-gray-50 rounded-lg p-4">
        <h3 className="text-lg font-medium text-gray-900 mb-2">Context</h3>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="font-medium text-gray-700">Project ID:</span>
            <span className="ml-2 text-gray-900 font-mono">{projectId}</span>
          </div>
          {roomId && (
            <div>
              <span className="font-medium text-gray-700">Room ID:</span>
              <span className="ml-2 text-gray-900 font-mono">{roomId}</span>
            </div>
          )}
        </div>
      </div>

      {/* Calculating Indicator */}
      {isCalculating && (
        <div className="bg-blue-50 border border-blue-200 rounded-md p-4">
          <div className="flex items-center">
            <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-blue-600" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            <span className="text-blue-800 font-medium">Calculating estimation...</span>
          </div>
        </div>
      )}

      {/* Current Estimation */}
      {currentEstimation && (
        <div className="space-y-6">
          <h3 className="text-lg font-medium text-gray-900">Current Estimation</h3>
          
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg p-6 text-white">
              <h4 className="text-lg font-medium mb-2">Final Total</h4>
              <p className="text-3xl font-bold">{formatCurrency(currentEstimation.finalTotal)}</p>
              <p className="text-blue-200 text-sm mt-1">
                Including markup & margin
              </p>
            </div>

            <div className="bg-gradient-to-r from-green-500 to-green-600 rounded-lg p-6 text-white">
              <h4 className="text-lg font-medium mb-2">Materials</h4>
              <p className="text-3xl font-bold">{formatCurrency(currentEstimation.subtotal)}</p>
              <p className="text-green-200 text-sm mt-1">
                {currentEstimation.materials.length} items
              </p>
            </div>

            <div className="bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg p-6 text-white">
              <h4 className="text-lg font-medium mb-2">Labor</h4>
              <p className="text-3xl font-bold">{formatCurrency(currentEstimation.laborCost)}</p>
              <p className="text-purple-200 text-sm mt-1">
                {currentEstimation.labor.reduce((sum, labor) => sum + labor.hours, 0).toFixed(1)} hours
              </p>
            </div>
          </div>

          {/* Pricing Summary */}
          <div className="bg-gray-50 rounded-lg p-6">
            <h4 className="text-lg font-medium text-gray-900 mb-4">Pricing Breakdown</h4>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-gray-700">Subtotal (Materials):</span>
                <span className="font-medium">{formatCurrency(currentEstimation.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-700">Labor Cost:</span>
                <span className="font-medium">{formatCurrency(currentEstimation.laborCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-700">Markup ({currentEstimation.markupPercentage}%):</span>
                <span className="font-medium">{formatCurrency(currentEstimation.markupAmount)}</span>
              </div>
              <div className="flex justify-between font-bold text-xl text-blue-600 border-t pt-3">
                <span>Final Total:</span>
                <span>{formatCurrency(currentEstimation.finalTotal)}</span>
              </div>
            </div>
          </div>

          {/* Estimation Metadata */}
          <div className="text-sm text-gray-500 flex justify-between">
            <span>
              Calculated at: {formatTime(currentEstimation.timestamp)}
            </span>
            <span>
              Calculation time: {currentEstimation.calculationTime}ms
            </span>
          </div>
        </div>
      )}

      {/* Estimation History */}
      {estimationHistory.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-medium text-gray-900">Recent Estimations</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {estimationHistory.map((estimation, index) => (
              <div key={index} className="bg-gray-50 rounded-lg p-3 flex justify-between items-center">
                <div>
                  <span className="font-medium">{formatCurrency(estimation.finalTotal)}</span>
                  <span className="text-sm text-gray-500 ml-2">
                    {formatTime(estimation.timestamp)}
                  </span>
                </div>
                <div className="text-sm text-gray-500">
                  {estimation.calculationTime}ms
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Connection Stats */}
      <details className="bg-gray-50 rounded-lg p-4">
        <summary className="cursor-pointer text-sm font-medium text-gray-700">
          Connection Statistics
        </summary>
        <div className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span>Connected at:</span>
            <span>{connectionStats.connectedAt ? formatTime(connectionStats.connectedAt) : 'N/A'}</span>
          </div>
          <div className="flex justify-between">
            <span>Reconnect attempts:</span>
            <span>{connectionStats.reconnectAttempts}</span>
          </div>
          {connectionStats.lastError && (
            <div className="flex justify-between">
              <span>Last error:</span>
              <span className="text-red-600">{connectionStats.lastError}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Estimations received:</span>
            <span>{estimationHistory.length}</span>
          </div>
        </div>
      </details>
    </div>
  );
}