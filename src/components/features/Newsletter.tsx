"use client";

import React, { FormEvent, useState } from "react";

type Status = "idle" | "loading" | "success" | "error";

type SubscribeResponse = {
  ok?: boolean;
  error?: string;
};

export default function Newsletter() {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus("loading");
    setMessage("");

    const formElement = event.currentTarget as HTMLFormElement;
    const formData = new FormData(formElement);
    const currentPath =
      typeof window !== "undefined" ? window.location.pathname : "unknown";
    formData.set("source", currentPath);

    const email = String(formData.get("email") ?? "")
      .trim()
      .toLowerCase();

    if (!email) {
      setStatus("error");
      setMessage("Veuillez saisir une adresse email valide.");
      return;
    }

    try {
      const response = await fetch("/api/subscribe-newsletter", {
        method: "POST",
        body: formData,
      });

      if (response.ok) {
        setStatus("success");
        setMessage("Votre inscription est confirmée. Merci !");
        formElement.reset();
        return;
      }

      let payload: SubscribeResponse | null = null;
      try {
        payload = (await response.json()) as SubscribeResponse;
      } catch {
        payload = null;
      }

      setStatus("error");
      if (response.status === 400 && payload?.error === "Adresse email invalide") {
        setMessage("Adresse email invalide. Merci de vérifier votre saisie.");
      } else {
        setMessage("Impossible de finaliser l'inscription. Réessayez plus tard.");
      }
    } catch (error) {
      console.log("error while subscribing to newsletter:", error);
      setStatus("error");
      setMessage("Erreur réseau. Réessayez dans quelques instants.");
    }
  };

  return (
    <div className="newsletterFormWrap">
      <form
        name="newsletterForm"
        id="newsletterForm"
        onSubmit={handleSubmit}
        className="Form_Inscription_Newsletter_300"
      >
        <input
          type="text"
          name="company"
          tabIndex={-1}
          autoComplete="off"
          className="newsletterHoneypot"
          aria-hidden="true"
        />

        <label hidden htmlFor="mailArrondi">
          Email:{" "}
        </label>
        <input
          type="email"
          name="email"
          placeholder="Email"
          required
          id="mailArrondi"
          autoComplete="email"
          disabled={status === "loading"}
        />

        <button
          type="submit"
          id="validerNewsletter"
          disabled={status === "loading"}
          aria-label="Valider l'inscription newsletter"
        >
          {status === "loading" ? (
            <span
              className="spinner-border spinner-border-sm"
              role="status"
              aria-hidden="true"
            />
          ) : (
            "OK"
          )}
        </button>
      </form>

      {status !== "idle" && (
        <p
          className={`newsletterFeedback newsletterFeedback--${status}`}
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      )}
    </div>
  );
}
