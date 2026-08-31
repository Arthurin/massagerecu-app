import { Metadata } from "next";
import Booking from "@/components/features/Booking";

export const metadata: Metadata = {
  title: "Réserver",
};

const bookingOptions = [
  { duration: "Massage de 1h", price: "60 €", namespace: "1h" },
  { duration: "Massage de 1h30", price: "80 €", namespace: "1h30" },
  { duration: "Massage de 2h", price: "100 €", namespace: "2h" },
  { duration: "Massage de 45 min", price: "50 €", namespace: "45min" },
];

export default function Reserver() {
  return (
    <section id="premiere-section" className="page-section reserver-page">
      <div className="container">
        <div className="text-center">
          <h1 className="section-heading text-uppercase">
            Prise de rendez-vous en ligne
          </h1>
          <p className="section-subheading text-muted">
            Service disponible 24/7, n&apos;attendez plus pour réserver !
          </p>
        </div>

        <div className="row justify-content-center">
          <div className="col-11 text-justify">
            <p>
              Le règlement s&apos;effectue lors du rendez-vous : en liquide, par
              CB ou avec une carte cadeau.
            </p>
            <p>
              Vous ne savez pas quel massage choisir ? Je conseille généralement
              de découvrir le massage Indien qui est très populaire et souvent
              apprécié pour la douceur qu&apos;il apporte. Au début du
              rendez-vous nous avons aussi un temps pour échanger et si besoin
              pour ajuster le choix du massage.
            </p>
          </div>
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
            <article className="booking-option" key={option.namespace}>
              <div>
                <p className="booking-duration">{option.duration}</p>
                <p className="booking-price">
                  {option.price} <span>la séance</span>
                </p>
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
