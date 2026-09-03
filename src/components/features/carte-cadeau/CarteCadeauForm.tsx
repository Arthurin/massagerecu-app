"use client";

import type { Ref } from "react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CarteCadeauFormData, MassageOption } from "./types";

interface Props {
  massage: MassageOption;
  onSubmit: (data: CarteCadeauFormData) => void;
  initialData?: CarteCadeauFormData | null;
  formRef?: Ref<HTMLFormElement>;
}

export default function CarteCadeauForm({
  massage,
  onSubmit,
  initialData,
  formRef,
}: Props) {
  const [recipientFirstName, setRecipientFirstName] = useState(
    initialData?.recipientFirstName ?? "",
  );
  const [recipientName, setRecipientName] = useState(
    initialData?.recipientName ?? "",
  );
  const [message, setMessage] = useState(initialData?.message ?? "");
  const [quantity, setQuantity] = useState(initialData?.quantity ?? 1);
  const [isIncorrect, setIsIncorrect] = useState(false);
  const recipientFirstNameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRecipientFirstName(initialData?.recipientFirstName ?? "");
    setRecipientName(initialData?.recipientName ?? "");
    setMessage(initialData?.message ?? "");
    setQuantity(initialData?.quantity ?? 1);
  }, [initialData]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (!recipientFirstName.trim() || !recipientName.trim()) {
      setIsIncorrect(true);
      recipientFirstNameRef.current?.focus();
      return;
    }

    setIsIncorrect(false);
    onSubmit({
      recipientFirstName: recipientFirstName.trim(),
      recipientName: recipientName.trim(),
      message: message.trim(),
      quantity,
    });
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit}>
      <h3 className="pb-4 text-center">
        {quantity > 1 ? `${quantity} x ` : ""}
        {massage.title}
      </h3>

      <div className="margin-input">
        <label className="form-label" htmlFor="giftcard-quantity">
          Quantité
        </label>
        <select
          id="giftcard-quantity"
          value={quantity}
          onChange={(event) => setQuantity(Number(event.target.value))}
          className="form-select"
        >
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>

      <div className="margin-input">
        <label className="form-label">Pour</label>
        <div className="row g-2">
          <div className="col-sm-6">
            <input
              type="text"
              ref={recipientFirstNameRef}
              value={recipientFirstName}
              onChange={(event) => {
                setRecipientFirstName(event.target.value);
                if (
                  isIncorrect &&
                  event.target.value.trim() &&
                  recipientName.trim()
                ) {
                  setIsIncorrect(false);
                }
              }}
              className={`form-control ${isIncorrect ? "form-input--error" : ""}`}
              placeholder="Prénom"
              aria-label="Prénom du bénéficiaire"
              aria-invalid={isIncorrect}
              aria-describedby={
                isIncorrect ? "recipient-name-error" : undefined
              }
            />
          </div>
          <div className="col-sm-6">
            <input
              type="text"
              value={recipientName}
              onChange={(event) => {
                setRecipientName(event.target.value);
                if (
                  isIncorrect &&
                  event.target.value.trim() &&
                  recipientFirstName.trim()
                ) {
                  setIsIncorrect(false);
                }
              }}
              className={`form-control ${isIncorrect ? "form-input--error" : ""}`}
              placeholder="Nom"
              aria-label="Nom du bénéficiaire"
              aria-invalid={isIncorrect}
              aria-describedby={
                isIncorrect ? "recipient-name-error" : undefined
              }
            />
          </div>
        </div>
        {isIncorrect && (
          <p id="recipient-name-error" className="form-error-text">
            Le prénom et le nom sont obligatoires.
          </p>
        )}
      </div>

      <div>
        <div className="form-label-row">
          <label className="form-label" htmlFor="carte-cadeau-message">
            Message personnalisé
          </label>
          <span id="carte-cadeau-message-help" className="form-helper">
            Facultatif - 250 caractères max.
          </span>
        </div>
        <textarea
          id="carte-cadeau-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          className="form-control"
          rows={3}
          maxLength={250}
          aria-describedby="carte-cadeau-message-help"
          placeholder="Ce petit mot sera inscrit sur la carte cadeau"
        />
      </div>

      <div className="pt-4">
        <button type="submit" className="w-100 btn btn-secondary btn-lg">
          Continuer
        </button>
      </div>
    </form>
  );
}
