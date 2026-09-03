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
type CatalogStatus = "loading" | "ready" | "error";

function getCatalogErrorMessage(responseStatus: number, data: unknown): string {
  if (data && typeof data === "object" && "error" in data) {
    const error = (data as { error?: unknown }).error;
    if (typeof error === "string" && error.trim()) {
      return error;
    }
  }

  if (responseStatus >= 500) {
    return "Le catalogue des cartes cadeau est momentanément indisponible.";
  }

  return `Impossible de charger le catalogue des cartes cadeau (HTTP ${responseStatus}).`;
}

export default function CarteCadeauFlow() {
  const [step, setStep] = useState<Step>(1);
  const [maxStepReached, setMaxStepReached] = useState<Step>(1);

  const [massage, setMassage] = useState<MassageOption | null>(null);
  const [formData, setFormData] = useState<CarteCadeauFormData | null>(null);
  const [massageCatalog, setMassageCatalog] = useState<MassageOption[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>("loading");
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [paymentIntentId, setPaymentIntentId] = useState<string>("");
  const formRef = useRef<HTMLFormElement | null>(null);
  const checkoutFormRef = useRef<HTMLFormElement | null>(null);
  const flowRef = useRef<HTMLDivElement | null>(null);
  const previousStepRef = useRef<Step | null>(null);
  const [checkoutEmail, setCheckoutEmail] = useState<string>("");
  const [checkoutAddress, setCheckoutAddress] = useState<
    StripeAddressElementOptions["defaultValues"] | null
  >(null);

  // the sticky header cover the top of the flow. This function calculates the offset needed to scroll the flow into view without being covered by the header.
  const getStickyHeaderOffset = () => {
    const nav = document.getElementById("mainNav");
    if (!nav) return 12;
    const navRect = nav.getBoundingClientRect();
    // Small breathing room under the sticky navbar.
    return Math.max(12, navRect.bottom + 18);
  };

  useEffect(() => {
    let cancelled = false;

    async function loadCatalog() {
      setCatalogStatus("loading");
      setCatalogError(null);

      try {
        const response = await fetch("/api/catalog", {
          headers: {
            Accept: "application/json",
          },
        });
        const data = (await response.json().catch(() => null)) as unknown;

        if (!response.ok) {
          throw new Error(getCatalogErrorMessage(response.status, data));
        }

        if (
          !data ||
          typeof data !== "object" ||
          !("items" in data) ||
          !Array.isArray((data as { items?: unknown }).items)
        ) {
          throw new Error(
            "Le catalogue des cartes cadeau ne peut pas être chargé pour le moment.",
          );
        }

        if (cancelled) return;
        setMassageCatalog((data as { items: MassageOption[] }).items);
        setCatalogStatus("ready");
      } catch (error: unknown) {
        if (cancelled) return;
        setMassageCatalog([]);
        setCatalogStatus("error");
        setCatalogError(
          error instanceof Error
            ? error.message
            : "Le catalogue des cartes cadeau ne peut pas être chargé pour le moment.",
        );
      }
    }

    void loadCatalog();

    return () => {
      cancelled = true;
    };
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

    // Calculate the Y position to scroll to, we remove the targetViewportTop from the element's top to ensure it is not hidden behind the sticky header.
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
    <div ref={flowRef} className="gift-flow__panel">
      <div className="carte-cadeau-component gift-flow-container mx-auto py-4">
        {catalogStatus === "loading" && (
          <div className="alert alert-info mb-4" role="status">
            Chargement des cartes cadeau en cours...
          </div>
        )}

        {catalogStatus === "error" && (
          <div
            className="alert alert-warning mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3"
            role="alert"
          >
            <div>
              <strong>Impossible de charger les cartes cadeau.</strong>
              <div>{catalogError}</div>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setCatalogStatus("loading");
                setCatalogError(null);
                void fetch("/api/catalog", {
                  headers: { Accept: "application/json" },
                })
                  .then(async (response) => {
                    const data = (await response.json().catch(() => null)) as
                      | unknown
                      | null;

                    if (!response.ok) {
                      throw new Error(
                        getCatalogErrorMessage(response.status, data),
                      );
                    }

                    if (
                      !data ||
                      typeof data !== "object" ||
                      !("items" in data) ||
                      !Array.isArray((data as { items?: unknown }).items)
                    ) {
                      throw new Error(
                        "Le catalogue des cartes cadeau ne peut pas être chargé pour le moment.",
                      );
                    }

                    setMassageCatalog(
                      (data as { items: MassageOption[] }).items,
                    );
                    setCatalogStatus("ready");
                  })
                  .catch((error: unknown) => {
                    setMassageCatalog([]);
                    setCatalogStatus("error");
                    setCatalogError(
                      error instanceof Error
                        ? error.message
                        : "Le catalogue des cartes cadeau ne peut pas être chargé pour le moment.",
                    );
                  });
              }}
            >
              Réessayer
            </button>
          </div>
        )}

        {catalogStatus === "ready" && step !== 4 && step !== 1 && (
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
          {step === 1 && catalogStatus === "ready" && (
            <MassageSelector
              options={massageCatalog}
              emptyMessage="Aucune carte cadeau n’est disponible pour le moment."
              onSelect={(m) => {
                setMassage(m);
                goToStep(2);
              }}
            />
          )}

          {step === 2 && catalogStatus === "ready" && massage && (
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

          {step === 3 && catalogStatus === "ready" && massage && formData && (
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

          {step === 4 && catalogStatus === "ready" && (
            <PaymentSuccess paymentIntentId={paymentIntentId} />
          )}
        </div>
      </div>
    </div>
  );
}
