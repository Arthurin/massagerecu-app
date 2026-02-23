"use client";

interface StepIndicatorProps {
  currentStep: number;
  maxStepReached: number;
  onStepClick: (step: number) => void;
}

export default function StepIndicator({
  currentStep,
  maxStepReached,
  onStepClick,
}: StepIndicatorProps) {
  const steps = [1, 2, 3, 4];

  return (
    <div className="d-flex gap-3 justify-content-center mb-4">
      {steps.map((step) => {
        const canClickNextStep =
          step === currentStep + 1 && (currentStep === 2 || currentStep === 3);
        const disabled = step > maxStepReached && !canClickNextStep;
        const isCurrent = step === currentStep;
        const isFurtherStep = step > currentStep;
        const baseClass = "rounded-circle p-0 dot-app border-0 gift-step-dot";
        const currentClass = "gift-step-dot--current";
        return (
          <button
            key={step}
            disabled={disabled}
            onClick={() => onStepClick(step)}
            aria-label={`Étape ${step}`}
            className={`${baseClass} ${
              isCurrent ? currentClass : isFurtherStep ? "dot-next-steps" : ""
            }`}
          >
            <span className="visually-hidden">{step}</span>
          </button>
        );
      })}
    </div>
  );
}
