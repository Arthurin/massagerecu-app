"use client";

import type { StripeAddressElementOptions } from "@stripe/stripe-js";
import { useEffect, useRef, useState } from "react";
import MassageSelector from "./MassageSelector";
import CarteCadeauForm from "./CarteCadeauForm";
import StripeCheckout from "../stripe/StripeCheckout";
import PaymentSuccess from "./PaymentSuccess";
import StepIndicator from "./StepIndicator";
import { MassageOption, CarteCadeauFormData } from "./types";

type Step = 1 | 2 | 3 | 4 | 5;

export default function CarteCadeauFlow() {
  const [step, setStep] = useState<Step>(1);
  const [maxStepReached, setMaxStepReached] = useState<Step>(1);

  const [massage, setMassage] = useState<MassageOption | null>(null);
  const [formData, setFormData] = useState<CarteCadeauFormData | null>(null);
  const [massageCatalog, setMassageCatalog] = useState<MassageOption[]>([]);
  const [paymentIntentId, setPaymentIntentId] = useState<string>("");
  const formRef = useRef<HTMLFormElement | null>(null);
  const checkoutFormRef = useRef<HTMLFormElement | null>(null);
  const flowRef = useRef<HTMLDivElement | null>(null);
  const previousStepRef = useRef<Step | null>(null);
  const [checkoutEmail, setCheckoutEmail] = useState<string>("");
  const [checkoutAddress, setCheckoutAddress] = useState<
    StripeAddressElementOptions["defaultValues"] | null
  >(null);

  const getStickyHeaderOffset = () => {
    const nav = document.getElementById("mainNav");
    if (!nav) return 12;
    const navRect = nav.getBoundingClientRect();
    // Small breathing room under the sticky navbar.
    return Math.max(12, navRect.bottom + 12);
  };

  useEffect(() => {
    fetch("/api/catalog")
      .then((res) => res.json())
      .then((data) => {
        setMassageCatalog(data.items);
      });
  }, []);

  useEffect(() => {
    // Ignore initial mount: scroll only when user changes step.
    if (previousStepRef.current === null) {
      previousStepRef.current = step;
      return;
    }

    previousStepRef.current = step;

    const flowElement = flowRef.current;
    if (!flowElement) return;

    const { top } = flowElement.getBoundingClientRect();
    const targetViewportTop = getStickyHeaderOffset();
    // Scroll only if the flow start is above the safe area below navbar.
    if (top >= targetViewportTop - 8) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const targetY = window.scrollY + top - targetViewportTop;
    window.scrollTo({
      top: Math.max(0, targetY),
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, [step]);

  const goToStep = (next: Step) => {
    setStep(next);
    setMaxStepReached((prev) => (next > prev ? next : prev));
  };

  return (
    <div
      ref={flowRef}
      className="carte-cadeau-component gift-flow-container mx-auto px-4 px-sm-5 py-4"
    >
      {step !== 4 && step !== 1 && (
        <StepIndicator
          currentStep={step}
          maxStepReached={maxStepReached}
          onStepClick={(s) => {
            const targetStep = s as Step;

            if (targetStep === step) {
              return;
            }

            if (targetStep < step) {
              setStep(targetStep);
              return;
            }

            if (step === 2 && targetStep === 3) {
              formRef.current?.requestSubmit();
              return;
            }

            if (step === 3 && targetStep === 4) {
              checkoutFormRef.current?.requestSubmit();
              return;
            }

            if (targetStep <= maxStepReached) {
              setStep(targetStep);
            }
          }}
        />
      )}

      <div key={step} className="step-fade">
        {step === 1 && (
          <MassageSelector
            options={massageCatalog}
            onSelect={(m) => {
              setMassage(m);
              goToStep(2);
            }}
          />
        )}

        {step === 2 && massage && (
          <CarteCadeauForm
            massage={massage}
            initialData={formData}
            formRef={formRef}
            onSubmit={(data) => {
              setFormData(data);
              goToStep(3);
            }}
          />
        )}

        {step === 3 && massage && formData && (
          <StripeCheckout
            massage={massage}
            checkoutData={formData}
            formRef={checkoutFormRef}
            email={checkoutEmail}
            addressDefaultValues={checkoutAddress}
            onEmailChange={setCheckoutEmail}
            onAddressChange={setCheckoutAddress}
            onSuccess={(id) => {
              setPaymentIntentId(id);
              goToStep(4);
            }}
          />
        )}

        {step === 4 && <PaymentSuccess paymentIntentId={paymentIntentId} />}
      </div>
    </div>
  );
}
