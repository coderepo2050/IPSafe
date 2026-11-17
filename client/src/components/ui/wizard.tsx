import * as React from "react";
import { ChevronLeft, ChevronRight, Check } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./card";

export interface WizardStep {
  title: string;
  description?: string;
  component: React.ReactNode;
  isValid?: boolean;
}

interface WizardProps {
  steps: WizardStep[];
  onComplete: (data?: any) => void | Promise<void>;
  currentStepIndex?: number;
  onStepChange?: (stepIndex: number) => void;
  className?: string;
  showStepIndicator?: boolean;
  isLoading?: boolean;
}

export function Wizard({
  steps,
  onComplete,
  currentStepIndex: controlledStep,
  onStepChange,
  className,
  showStepIndicator = true,
  isLoading = false,
}: WizardProps) {
  const [internalStep, setInternalStep] = React.useState(0);
  
  const currentStep = controlledStep !== undefined ? controlledStep : internalStep;
  const setCurrentStep = onStepChange || setInternalStep;

  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === steps.length - 1;
  const currentStepData = steps[currentStep];

  const handleNext = () => {
    if (!isLastStep) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handlePrevious = () => {
    if (!isFirstStep) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleComplete = async () => {
    if (isLastStep) {
      await onComplete();
    }
  };

  return (
    <div className={cn("w-full space-y-6", className)}>
      {/* Step Indicator */}
      {showStepIndicator && (
        <div className="flex items-center justify-center">
          <div className="flex items-center space-x-2">
            {steps.map((step, index) => (
              <React.Fragment key={index}>
                <button
                  type="button"
                  onClick={() => setCurrentStep(index)}
                  className={cn(
                    "flex items-center justify-center w-10 h-10 rounded-full border-2 transition-all",
                    index < currentStep &&
                      "bg-primary border-primary text-primary-foreground",
                    index === currentStep &&
                      "border-primary text-primary font-semibold",
                    index > currentStep &&
                      "border-muted-foreground/30 text-muted-foreground"
                  )}
                  aria-label={`Step ${index + 1}: ${step.title}`}
                  aria-current={index === currentStep ? "step" : undefined}
                >
                  {index < currentStep ? (
                    <Check className="w-5 h-5" />
                  ) : (
                    <span className="text-sm">{index + 1}</span>
                  )}
                </button>
                {index < steps.length - 1 && (
                  <div
                    className={cn(
                      "w-16 h-0.5 transition-colors",
                      index < currentStep ? "bg-primary" : "bg-muted-foreground/30"
                    )}
                  />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {/* Step Content */}
      <Card>
        <CardHeader>
          <CardTitle>{currentStepData.title}</CardTitle>
          {currentStepData.description && (
            <CardDescription>{currentStepData.description}</CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <div className="min-h-[300px]">{currentStepData.component}</div>
        </CardContent>
      </Card>

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="outline"
          onClick={handlePrevious}
          disabled={isFirstStep || isLoading}
          className="gap-2"
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </Button>

        <div className="text-sm text-muted-foreground">
          Step {currentStep + 1} of {steps.length}
        </div>

        {isLastStep ? (
          <Button
            type="button"
            onClick={handleComplete}
            disabled={isLoading || (currentStepData.isValid === false)}
            className="gap-2"
          >
            {isLoading ? "Completing..." : "Complete"}
            <ChevronRight className="w-4 h-4" />
          </Button>
        ) : (
          <Button
            type="button"
            onClick={handleNext}
            disabled={isLoading || (currentStepData.isValid === false)}
            className="gap-2"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
