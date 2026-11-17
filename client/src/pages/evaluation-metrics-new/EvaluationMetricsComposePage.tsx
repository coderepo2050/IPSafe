import React, { useState, useEffect } from 'react';
import { EvaluationDashboard } from './components/EvaluationDashboard';
import { RunNewEvaluation } from './components/RunNewEvaluation';
import { EvaluationDetails } from './components/EvaluationDetails';
import { EvaluationResults } from './components/EvaluationResults';

type ViewType = 'dashboard' | 'new-evaluation' | 'details' | 'results';

interface NavigationState {
  view: ViewType;
  apiName?: string;
  runId?: string;
}

const SELECTED_API_KEY = 'evaluation_metrics_selected_api';

export default function EvaluationMetricsComposePage() {
  const [navigation, setNavigation] = useState<NavigationState>({ view: 'dashboard' });
  const [selectedApi, setSelectedApi] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(SELECTED_API_KEY) || '';
    }
    return '';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (selectedApi) {
        localStorage.setItem(SELECTED_API_KEY, selectedApi);
      } else {
        localStorage.removeItem(SELECTED_API_KEY);
      }
    }
  }, [selectedApi]);

  const handleNewEvaluation = (apiName?: string) => {
    if (apiName) {
      setSelectedApi(apiName);
    }
    setNavigation({ view: 'new-evaluation', apiName });
  };

  const handleEvaluationSuccess = (runId: string) => {
    setNavigation({ view: 'results', runId });
  };

  const handleViewDetails = (runId: string) => {
    setNavigation({ view: 'details', runId });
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
          />
        );

      case 'results':
        return (
          <EvaluationResults
            runId={navigation.runId || ''}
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
