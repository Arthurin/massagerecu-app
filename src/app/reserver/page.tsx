import { Metadata } from "next";
import Booking from "@/components/features/Booking";

export const metadata: Metadata = {
  title: "Réserver",
};

const bookingOptions = [
  {
    duration: "Massage de 1h",
    price: "75 €",
    namespace: "1h",
    massages: [
      "Massage Indien",
      "Massage Balinais",
      "Massage Thaïlandais",
      "Massage Haut du corps",
      "Reflexologie plantaire",
    ],
  },
  {
    duration: "Massage de 1h30",
    price: "100 €",
    namespace: "1h30",
    isRecommended: true,
    massages: [
      "Massage Indien",
      "Massage Balinais",
      "Massage Thaïlandais",
      "Massage Haut du corps",
      "Shiatsu",
    ],
  },
  {
    duration: "Massage de 2h",
    price: "120 €",
    namespace: "2h",
    massages: [
      "Massage Indien",
      "Massage Balinais",
      "Massage Thaïlandais",
      "Shiatsu",
    ],
  },
  {
    duration: "Massage de 45min",
    price: "60 €",
    namespace: "45min",
    massages: ["Massage Haut du corps", "Reflexologie plantaire"],
  },
];

export default function Reserver() {
  return (
    <section id="premiere-section" className="page-section reserver-page">
      <div className="container">
        <div className="text-center">
          <h1 className="section-heading text-uppercase">
            Réserver votre massage
          </h1>
          <p className="section-subheading text-muted">
            Votre parenthèse bien-être commence ici.
          </p>
        </div>

        <div className="espacement booking-container">
          <div className="booking-introduction text-center">
            <span className="booking-eyebrow">Choisissez votre durée</span>
            <h2>Quelle durée souhaitez-vous ?</h2>
          </div>

          <div className="booking-options">
            {bookingOptions.map((option) => (
              <article
                className={`booking-option${option.isRecommended ? " booking-option-recommended" : ""}`}
                key={option.namespace}
              >
                {option.isRecommended && (
                  <span className="booking-recommendation">
                    Durée recommandée
                  </span>
                )}
                <div className="booking-option-details">
                  <p className="booking-duration">{option.duration}</p>
                  <p className="booking-price">{option.price}</p>
                  <div className="booking-massages">
                    {option.massages.map((massageName) => (
                      <p key={massageName} className="booking-massage">
                        - {massageName}
                      </p>
                    ))}
                  </div>
                </div>
                <Booking
                  namespace={option.namespace}
                  calLink={`massagerecu/${option.namespace}`}
                  label="Voir les créneaux"
                />
                {option.isRecommended && (
                  <p className="booking-benefit">
                    Idéale pour profiter pleinement de la séance.
                  </p>
                )}
              </article>
            ))}
          </div>

          <aside className="booking-complementary-info">
            <p className="booking-reassurance">
              Vous hésitez sur le massage à choisir ? Aucun souci, nous
              prendrons quelques minutes pour choisir ensemble celui qui vous
              convient.
            </p>
            <span className="booking-eyebrow">À savoir</span>
            <div className="booking-practical-details">
              <p>
                Vous recevrez un e-mail de confirmation après votre réservation.
              </p>
              <p>
                Le règlement s'effectue sur place, en espèces, par carte
                bancaire ou avec une carte cadeau.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
