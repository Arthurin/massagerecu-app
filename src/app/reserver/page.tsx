import { Metadata } from "next";
import Booking from "@/components/features/Booking";

export const metadata: Metadata = {
  title: "Réserver",
};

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

      <div className="container espacement">
        <div className="booking-wrapper">
          <Booking />
        </div>
      </div>
    </section>
  );
}
