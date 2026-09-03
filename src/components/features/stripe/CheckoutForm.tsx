"use client";

import type { Ref } from "react";
import React, { useState, FormEvent } from "react";
import {
  PaymentElement,
  useStripe,
  AddressElement,
  LinkAuthenticationElement,
  useElements,
} from "@stripe/react-stripe-js";
import type {
  StripeAddressElementOptions,
  StripePaymentElementOptions,
} from "@stripe/stripe-js";

interface CheckoutFormProps {
  onSuccess: (paymentIntentId: string) => void;
  onError?: (message: string) => void;
  formRef?: Ref<HTMLFormElement>;
  defaultEmail?: string;
  addressDefaultValues?: StripeAddressElementOptions["defaultValues"] | null;
  onEmailChange?: (email: string) => void;
  onAddressChange?: (
    address: StripeAddressElementOptions["defaultValues"],
  ) => void;
}

export default function CheckoutForm({
  onSuccess,
  onError,
  formRef,
  defaultEmail,
  addressDefaultValues,
  onEmailChange,
  onAddressChange,
}: CheckoutFormProps) {
  const stripe = useStripe();
  const elements = useElements();

  const [message, setMessage] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements) {
      // Stripe.js hasn't yet loaded.
      // Make sure to disable form submission until Stripe.js has loaded.
      return;
    }

    setIsLoading(true);

    const result = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
    });

    if (result.error) {
      console.error("Erreur de paiement Stripe :", result.error.type);
      let errorMessage = "Le paiement a échoué.";
      let errorMessageDetails =
        result.error.message ??
        "Si le problème persiste contactez-moi : j'aime résoudre les bugs 🤓";

      switch (result.error.type) {
        case "card_error":
          errorMessage = "La tentative de paiement a échoué.";
          break;
        case "validation_error":
          errorMessage =
            "Les champs sont incomplets ou erronés. Veuillez vérifier les informations saisies.";
          errorMessageDetails = `L'adresse est utilisée uniquement pour la facturation, vous pouvez refuser de la donner en saisissant : "refus - 35000 Rennes".`;
          break;
        case "invalid_request_error":
          errorMessage = result.error.message ?? "Le paiement a échoué.";
          errorMessageDetails =
            "Veuillez rafraichir la page et réessayer. Si le problème persiste contactez-moi : j'aime résoudre les bugs 🤓";
          break;
        default:
      }

      setMessage(errorMessage);
      setErrorDetails(errorMessageDetails);
      onError?.(errorMessage);
      setIsLoading(false);
      return;
    }

    if (result.paymentIntent?.status === "succeeded") {
      // Paiement confirmé
      onSuccess(result.paymentIntent.id);
    } else {
      console.error(
        "Résultat du paiement dans un état inattendu, status:",
        result.paymentIntent?.status ?? "undefined",
      );
    }

    setIsLoading(false);
  };

  const paymentElementOptions: StripePaymentElementOptions = {
    layout: {
      type: "tabs",
      defaultCollapsed: false,
    },
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit}>
      <h4 className="mb-3">Livraison par mail</h4>
      {/* Email + Link */}
      <LinkAuthenticationElement
        className="mb-3"
        options={{
          defaultValues: {
            email: defaultEmail ?? "",
          },
        }}
        onChange={(event) => onEmailChange?.(event.value.email ?? "")}
      />

      <h4 className="mb-3">Facturation</h4>
      {/* Adresse de facturation */}
      <AddressElement
        className="mb-3"
        options={{
          mode: "billing",
          display: {
            name: "split",
          },
          defaultValues: addressDefaultValues ?? undefined,
          fields: {
            phone: "never",
          },
        }}
        onChange={(event) => {
          if (event.complete) {
            onAddressChange?.({
              name: event.value.name,
              firstName: event.value.firstName,
              lastName: event.value.lastName,
              address: {
                line1: event.value.address.line1,
                line2: event.value.address.line2 ?? undefined,
                city: event.value.address.city,
                state: event.value.address.state,
                postal_code: event.value.address.postal_code,
                country: event.value.address.country,
              },
              phone: event.value.phone,
            });
          }
        }}
      />

      <h4 className="mb-3">Paiement</h4>
      <PaymentElement id="payment-element" options={paymentElementOptions} />

      <div className="d-grid mt-1">
        <div className="small text-muted lh-sm opacity-75 mb-3">
          En procédant au paiement, vous reconnaissez avoir pris connaissance et
          accepté les{" "}
          <a
            href="/conditions-generales-de-vente"
            target="_blank"
            className="text-muted text-decoration-underline"
          >
            Conditions Générales de Vente
          </a>
          .
        </div>
        <button
          disabled={isLoading || !stripe || !elements}
          className="btn btn-secondary btn-lg py-2"
        >
          {isLoading ? "Paiement en cours…" : "Payer maintenant"}
        </button>
        {/* Show any error or success messages */}
        {message && (
          <div
            id="payment-message"
            className="mt-1 alert alert-danger text-center"
          >
            {message}
            {errorDetails && (
              <>
                <br />
                {errorDetails}
              </>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
