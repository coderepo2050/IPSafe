import React, { useState, useEffect } from 'react';
import { EvaluationDashboard } from './components/EvaluationDashboard';
import { RunNewEvaluation } from './components/RunNewEvaluation';
import { EvaluationDetails } from './components/EvaluationDetails';
import { EvaluationResults } from './components/EvaluationResults';
import { EvaluationComparison } from './components/EvaluationComparison';

type ViewType = 'dashboard' | 'new-evaluation' | 'details' | 'results' | 'comparison';

interface NavigationState {
  view: ViewType;
  apiName?: string;
  apiVersion?: number;
  runId?: string;
  compareRunId?: string;
}

const SELECTED_API_KEY = 'evaluation_metrics_selected_api';

export default function EvaluationMetricsNewPage() {
  const [navigation, setNavigation] = useState<NavigationState>({ view: 'dashboard' });
  const [selectedApi, setSelectedApi] = useState<string>(() => {
    // Initialize from localStorage on mount
    if (typeof window !== 'undefined') {
      return localStorage.getItem(SELECTED_API_KEY) || '';
    }
    return '';
  });

  // Persist selectedApi to localStorage whenever it changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (selectedApi) {
        localStorage.setItem(SELECTED_API_KEY, selectedApi);
      } else {
        localStorage.removeItem(SELECTED_API_KEY);
      }
    }
  }, [selectedApi]);

  const handleNewEvaluation = (apiName?: string, apiVersion?: number) => {
    if (apiName) {
      setSelectedApi(apiName);
    }
    setNavigation({ view: 'new-evaluation', apiName, apiVersion });
  };

  const handleEvaluationSuccess = (runId: string) => {
    setNavigation({ view: 'results', runId });
  };

  const handleViewDetails = (runId: string) => {
    setNavigation({ view: 'details', runId });
  };

  const handleCompare = (runId: string) => {
    setNavigation({ view: 'comparison', compareRunId: runId });
  };

  const handleBack = () => {
    setNavigation({ view: 'dashboard' });
  };

  const renderView = () => {
    switch (navigation.view) {
      case 'dashboard':
        return (
          <EvaluationDashboard 
            selectedApi={selectedApi}
            onApiChange={setSelectedApi}
            onNewEvaluation={handleNewEvaluation} 
            onViewDetails={handleViewDetails} 
          />
        );
      
      case 'new-evaluation':
        return (
          <RunNewEvaluation 
            apiName={navigation.apiName}
            apiVersion={navigation.apiVersion}
            onBack={handleBack}
            onSuccess={handleEvaluationSuccess}
          />
        );
      
      case 'details':
        return (
          <EvaluationDetails 
            runId={navigation.runId || ''}
            onBack={handleBack}
            onViewResults={handleEvaluationSuccess}
            onCompare={handleCompare}
          />
        );
      
      case 'results':
        return (
          <EvaluationResults 
            runId={navigation.runId || ''}
            onBack={handleBack}
          />
        );
      
      case 'comparison':
        return (
          <EvaluationComparison 
            compareRunId={navigation.compareRunId || ''}
            onBack={handleBack}
          />
        );
      
      default:
        return (
          <EvaluationDashboard 
            selectedApi={selectedApi}
            onApiChange={setSelectedApi}
            onNewEvaluation={handleNewEvaluation} 
            onViewDetails={handleViewDetails} 
          />
        );
    }
  };

  return (
    <div className="min-h-full bg-muted/30">
      {/* Keyed wrapper so switching views plays a soft fade-in transition */}
      <div key={navigation.view} className="animate-in fade-in duration-300">
        {renderView()}
      </div>
    </div>
  );
}
