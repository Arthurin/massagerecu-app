"use client";

import { MassageOption } from "./types";

interface Props {
  options?: MassageOption[] | null;
  onSelect: (massage: MassageOption) => void;
  emptyMessage?: string;
}

export default function MassageSelector({
  options,
  onSelect,
  emptyMessage,
}: Props) {
  if (!Array.isArray(options) || options.length === 0) {
    return (
      <div className="massage-selector massage-selector--empty">
        <p className="massage-selector__empty">
          {emptyMessage ??
            "Aucune carte cadeau n’est disponible pour le moment."}
        </p>
      </div>
    );
  }

  return (
    <div className="massage-selector">
      {options.map((m) => (
        <div key={m.massagePriceId} className="massage-option">
          <div className="massage-option__content">
            <h4 className="massage-option__title">
              {m.title} - {m.unitPrice.toFixed(0)}€
            </h4>
            <p className="massage-option__description">{m.description}</p>
          </div>
          <div className="massage-option__actions">
            <button className="btn btn-secondary" onClick={() => onSelect(m)}>
              Acheter
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
