import { Metadata } from "next";
import Booking from "@/components/features/Booking";

export const metadata: Metadata = {
  title: "Réserver",
};

const bookingOptions = [
  { duration: "Massage de 1h", price: "60 €", namespace: "1h" },
  {
    duration: "Massage de 1h30",
    price: "80 €",
    namespace: "1h30",
    isRecommended: true,
  },
  { duration: "Massage de 2h", price: "100 €", namespace: "2h" },
  { duration: "Massage de 45 min", price: "50 €", namespace: "45min" },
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
            Choisissez votre durée et réservez votre créneau en quelques
            instants, à toute heure.
          </p>
        </div>

        <div className="reservation-information">
          <div className="reservation-information-main">
            <p>
              Le règlement s&apos;effectue sur place, en espèces, par carte
              bancaire ou avec une carte cadeau.
            </p>
            <p>
              Vous hésitez sur le massage à choisir ? Aucun souci : nous prenons
              quelques minutes au début de la séance pour échanger sur vos
              envies et vos besoins. Nous pourrons alors choisir, ou ajuster
              ensemble, le massage le plus adapté à votre moment.
            </p>
          </div>
          <aside className="first-session-note">
            <span>Première séance ?</span>
            <p>
              Le massage Indien est souvent une belle première découverte, pour
              son rythme enveloppant et profondément relaxant.
            </p>
          </aside>
        </div>
      </div>

      <div className="container espacement booking-container">
        <div className="booking-introduction text-center">
          <span className="booking-eyebrow">Choisissez votre moment</span>
          <h2>Votre parenthèse bien-être commence ici</h2>
          <p>
            Sélectionnez la durée qui vous convient, puis choisissez simplement
            le créneau idéal dans l&apos;agenda.
          </p>
        </div>

        <div className="booking-options">
          {bookingOptions.map((option) => (
            <article
              className={`booking-option${option.isRecommended ? " booking-option-recommended" : ""}`}
              key={option.namespace}
            >
              {option.isRecommended && (
                <span className="booking-recommendation">Durée optimale</span>
              )}
              <div>
                <p className="booking-duration">{option.duration}</p>
                <p className="booking-price">
                  {option.price} <span>la séance</span>
                </p>
                {option.isRecommended && (
                  <p className="booking-benefit">
                    Le meilleur équilibre pour prendre son temps.
                  </p>
                )}
              </div>
              <Booking
                namespace={option.namespace}
                calLink={`massagerecu/${option.namespace}`}
                label="Choisir ce créneau"
              />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
