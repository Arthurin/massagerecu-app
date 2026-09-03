"use client";

import { useState, useEffect } from "react";

interface PaymentSuccessProps {
  paymentIntentId: string;
}

type PaymentStatus =
  | "init"
  | "processing"
  | "completed"
  | "failed"
  | "error"
  | "timeout"
  | "fetch_failed";

type StepState = "pending" | "active" | "done" | "error";

const MAX_RETRIES = 30;
const RETRY_DELAY_MS = 1000;
const INITIAL_DELAY_MS = 1500;

export default function PaymentSuccess({
  paymentIntentId,
}: PaymentSuccessProps) {
  const [status, setStatus] = useState<PaymentStatus>("init");
  const [email, setEmail] = useState<string | null>(null);
  const [hasResult, setHasResult] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [lastKnownStatus, setLastKnownStatus] = useState<"init" | "processing">(
    "init",
  );
  const isProcessing = status === "init" || status === "processing";
  const isSuccess = status === "completed";
  const isError = status === "failed" || status === "error";
  const isTimeout = status === "timeout";
  const isFetchFailed = status === "fetch_failed";
  const isPending = isProcessing || isTimeout || isFetchFailed;
  const statusTone = isSuccess ? "success" : isPending ? "processing" : "error";

  const errorStep =
    status === "failed" ? 3 : status === "error" ? (hasResult ? 2 : 1) : null;

  const getStepState = (step: 1 | 2 | 3): StepState => {
    if (errorStep) {
      if (step < errorStep) return "done";
      if (step === errorStep) return "error";
      return "error";
    }

    if (isFetchFailed) {
      return "pending";
    }

    if (!hasResult) {
      return step === 1 ? "active" : "pending";
    }

    if (status === "timeout") {
      if (lastKnownStatus === "processing") {
        if (step === 3) return "pending";
        return "done";
      }

      if (step === 1) return "done";
      return "pending";
    }

    if (status === "init") {
      if (step === 1) return "done";
      if (step === 2) return "active";
      return "pending";
    }

    if (status === "processing") {
      if (step === 3) return "active";
      return "done";
    }

    if (status === "completed") {
      return "done";
    }

    return "pending";
  };

  const step1State = getStepState(1);
  const step2State = getStepState(2);
  const step3State = getStepState(3);

  useEffect(() => {
    if (!paymentIntentId) {
      console.error("paymentIntentId is empty");
      setFetchFailed(true);
      setStatus("fetch_failed");
      return;
    }

    let retries = 0;
    let cancelled = false;

    const fetchResult = async () => {
      try {
        const res = await fetch(`/api/payment-result/${paymentIntentId}`, {
          cache: "no-store",
        });

        if (!res.ok) {
          // 404 = webhook pas encore passé -> retry
          if (res.status === 404 && retries < MAX_RETRIES) {
            retries++;
            setTimeout(fetchResult, RETRY_DELAY_MS);
            return;
          }

          setFetchFailed(true);
          setStatus("fetch_failed");
          return;
        }

        const data = await res.json();
        if (cancelled) return;
        setHasResult(true);

        if (data.status === "completed") {
          setEmail(data.email ?? null);
          setStatus("completed");
          return;
        }

        if (data.status === "failed") {
          setStatus("failed");
          return;
        }

        if (data.status === "processing") {
          setLastKnownStatus("processing");
          setStatus("processing");
        } else if (data.status === "init") {
          setLastKnownStatus("init");
          setStatus("init");
        }

        // processing -> retry
        if (retries < MAX_RETRIES) {
          retries++;
          setTimeout(fetchResult, RETRY_DELAY_MS);
        } else {
          // trop de retries
          setStatus("timeout");
        }
      } catch (err) {
        if (!cancelled) {
          const safeMessage =
            err instanceof Error ? err.message : "Erreur inconnue";
          console.error("Erreur fetch payment-result :", safeMessage);
          setFetchFailed(true);
          setStatus("fetch_failed");
        }
      }
    };

    const initialTimeout = setTimeout(fetchResult, INITIAL_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(initialTimeout);
    };
  }, [paymentIntentId]);

  const renderStepIcon = (state: StepState) => {
    if (state === "done") {
      return <span className="payment-success__step-check">✅</span>;
    }

    if (state === "error") {
      return <span className="payment-success__step-cross">❌</span>;
    }

    if (isTimeout || isFetchFailed) {
      return <span className="payment-success__step-hourglass">⏳</span>;
    }

    return <span className="payment-success__step-spinner" />;
  };

  const getStepClass = (state: StepState) => {
    if (state === "done") return "payment-success__step--done";
    if (state === "error") return "payment-success__step--error";
    if (state === "active") return "payment-success__step--active";
    return "payment-success__step--pending";
  };

  return (
    <section
      className={`payment-success payment-success--${statusTone}`}
      aria-live="polite"
    >
      <h3 className="payment-success__title">Merci pour votre achat ✅</h3>
      {/* INTRO */}
      <p className="payment-success__intro-lead">
        <strong>
          Votre paiement a bien été pris en compte. <br />
          Votre carte cadeau vous sera envoyée par email une fois prête.
        </strong>
        <br />
        Le traitement de votre commande se fait en arrière-plan. <br />
        Vous pouvez quitter cette page et poursuivre votre navigation.
      </p>

      <h4>Suivi de l’avancement</h4>

      {/* ETAPES */}
      <div className="payment-success__steps" aria-label="Suivi du traitement">
        <div className={`payment-success__step ${getStepClass(step1State)}`}>
          <div className="payment-success__step-icon" aria-hidden="true">
            {renderStepIcon(step1State)}
          </div>
          <div className="payment-success__step-text">
            Enregistrement de votre commande.
          </div>
        </div>

        <div className={`payment-success__step ${getStepClass(step2State)}`}>
          <div className="payment-success__step-icon" aria-hidden="true">
            {renderStepIcon(step2State)}
          </div>
          <div className="payment-success__step-text">
            Préparation de votre carte cadeau.
          </div>
        </div>

        <div className={`payment-success__step ${getStepClass(step3State)}`}>
          <div className="payment-success__step-icon" aria-hidden="true">
            {renderStepIcon(step3State)}
          </div>
          <div className="payment-success__step-text">
            Envoi de votre carte cadeau par email.
          </div>
        </div>
      </div>

      {/* SUCCESS */}
      {isSuccess && (
        <div className="payment-success__stack">
          <div className="payment-success__panel payment-success__panel--success">
            <p className="payment-success__paragraph">
              {email
                ? "Votre carte cadeau vient d'être envoyée à : "
                : "Votre carte cadeau vous a été envoyée par email."}

              {email && <span className="payment-success__email">{email}</span>}
            </p>
          </div>

          <p className="payment-success__hint">
            Si vous ne la recevez pas dans les prochaines minutes, pensez à
            vérifier vos spams ou à me contacter.
          </p>
        </div>
      )}

      {/* FAILED / ERROR */}
      {isTimeout && (
        <div className="payment-success__stack">
          <p>
            Le traitement de votre commande prend plus de temps que prévu. Votre
            paiement est bien validé, et votre carte cadeau sera envoyée dès que
            le traitement sera terminé.
          </p>
          <div className="payment-success__panel">
            <p>
              Si vous n’avez rien reçu d’ici 30 minutes, contactez‑moi afin que
              je puisse corriger la situation rapidement.
            </p>
            <a
              href="mailto:massagerecu@gmail.com"
              aria-label="Contacter moi par email"
              className="payment-success__link"
            >
              massagerecu@gmail.com
            </a>
          </div>
        </div>
      )}

      {isFetchFailed && (
        <div className="payment-success__stack">
          <p>
            Impossible de vérifier l’avancement de la commande pour le moment
            (erreur de connexion serveur). Votre paiement est bien validé et
            votre carte cadeau sera envoyée dès qu’elle sera prête.
          </p>
          <div className="payment-success__panel">
            <p>
              Si vous n’avez rien reçu d’ici 30 minutes, contactez‑moi afin que
              je puisse corriger la situation rapidement en me précisant que
              vous voyez le message "erreur de connexion serveur".
            </p>
            <a
              href="mailto:massagerecu@gmail.com"
              aria-label="Contacter moi par email"
              className="payment-success__link"
            >
              massagerecu@gmail.com
            </a>
          </div>
        </div>
      )}

      {isError && (
        <div className="payment-success__stack">
          <p>
            Une erreur est survenue lors du traitement de votre commande. Votre
            demande est bien enregistrée, rien n’est perdu. Je suis là pour
            régler ce genre de problème et faire en sorte que vous receviez
            votre carte cadeau au plus vite.
          </p>

          <div className="payment-success__panel payment-success__panel--error">
            <p>
              Merci de me contacter afin que je puisse corriger la situation
              rapidement. Précisez dans votre message votre nom et la date
              approximative de votre commande.
            </p>
            <a
              href="mailto:massagerecu@gmail.com"
              aria-label="Contacter moi par email"
              className="payment-success__link"
            >
              massagerecu@gmail.com
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
