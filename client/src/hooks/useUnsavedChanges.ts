import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'wouter';

interface UseUnsavedChangesOptions {
  initialValues: Record<string, any>;
  currentValues: Record<string, any>;
  onSave?: () => void;
  navigateBackPath: string;
}

export function useUnsavedChanges({
  initialValues,
  currentValues,
  onSave,
  navigateBackPath,
}: UseUnsavedChangesOptions) {
  const [, setLocation] = useLocation();
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Check if there are unsaved changes
  const hasUnsavedChanges = useCallback(() => {
    return Object.keys(currentValues).some((key) => {
      const initial = initialValues[key];
      const current = currentValues[key];
      
      // Handle different types of comparisons
      if (typeof current === 'string') {
        return current.trim() !== (initial || '').toString().trim();
      }
      if (typeof current === 'boolean') {
        return current !== initial;
      }
      if (current === null || current === undefined) {
        return initial !== null && initial !== undefined;
      }
      return current !== initial;
    });
  }, [initialValues, currentValues]);

  // Get list of changed fields
  const getChangedFields = useCallback(() => {
    return Object.keys(currentValues)
      .filter((key) => {
        const initial = initialValues[key];
        const current = currentValues[key];
        
        if (typeof current === 'string') {
          return current.trim() !== (initial || '').toString().trim();
        }
        if (typeof current === 'boolean') {
          return current !== initial;
        }
        if (current === null || current === undefined) {
          return initial !== null && initial !== undefined;
        }
        return current !== initial;
      })
      .map((key) => {
        // Convert camelCase to readable format
        return key.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());
      });
  }, [initialValues, currentValues]);

  // Handle back navigation
  const handleBackClick = useCallback((e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
    }
    
    if (hasUnsavedChanges()) {
      setShowUnsavedDialog(true);
    } else {
      setLocation(navigateBackPath);
    }
  }, [hasUnsavedChanges, navigateBackPath, setLocation]);

  // Handle discard changes
  const handleDiscardChanges = useCallback(() => {
    setShowUnsavedDialog(false);
    setLocation(navigateBackPath);
  }, [navigateBackPath, setLocation]);

  // Handle save from dialog
  const handleSaveFromDialog = useCallback(async () => {
    if (onSave) {
      setIsSaving(true);
      try {
        await onSave();
        setShowUnsavedDialog(false);
      } catch (error) {
        // Error handling is done in the onSave function
      } finally {
        setIsSaving(false);
      }
    }
  }, [onSave]);

  return {
    showUnsavedDialog,
    setShowUnsavedDialog,
    hasUnsavedChanges: hasUnsavedChanges(),
    getChangedFields: getChangedFields(),
    handleBackClick,
    handleDiscardChanges,
    handleSaveFromDialog,
    isSaving,
  };
}
