import { Metadata } from "next";
import Image from "next/image";
import TableauMassages from "@/components/layout/TableauMassages";

export const metadata: Metadata = {
  title: "Prestations",
};

export default function Prestations() {
  return (
    <>
      <section id="premiere-section" className="page-section prestations-page">
        <div className="container-lg">
          <div className="text-center">
            <h1 className="section-heading text-uppercase">Tarifs</h1>
            <p className="section-subheading text-muted">
              Toutes les informations en un coup d'œil
            </p>
          </div>

          <TableauMassages />
        </div>
      </section>

      <section id="portfolio" className="page-section prestations-showcase">
        <div className="container-lg">
          <div className="text-center">
            <h1 className="section-heading text-uppercase">
              Carte des massages
            </h1>
            <p className="section-subheading text-muted">
              Je propose différents types de massages pour répondre à vos envies
              : massage cocooning ou dynamique, massage huilé ou massage des
              pieds.
            </p>
          </div>

          <div className="row">
            <div className="col-lg-4 col-sm-6 mb-4">
              <div className="portfolio-item">
                <Image
                  src="/assets/img/massages/abhyanga.webp"
                  alt="Photo massage Abhyanga"
                  width={416}
                  height={277}
                  className="img-fluid"
                  unoptimized
                  priority
                />
                <div className="portfolio-caption">
                  <div className="portfolio-caption-heading">
                    Indien (Ayurvédique)
                  </div>
                  <div className="portfolio-caption-subheading text-muted">
                    Le massage détente par excellence. L'Abhyanga est le massage
                    traditionnel indien le plus connu, effectué avec une huile
                    chauffée qui vient calmer et apaiser le mental. C'est un
                    massage lent et enveloppant qui vous aide à retrouver
                    sérénité et apaisement.
                  </div>
                </div>
              </div>
            </div>

            <div className="col-lg-4 col-sm-6 mb-4">
              <div className="portfolio-item">
                <Image
                  src="/assets/img/massages/thai.webp"
                  alt="Photo massage Thaïlandais à l'huile"
                  width={416}
                  height={277}
                  className="img-fluid"
                  unoptimized
                  priority
                />
                <div className="portfolio-caption">
                  <div className="portfolio-caption-heading">
                    Thaïlandais huilé
                  </div>
                  <div className="portfolio-caption-subheading text-muted">
                    L'alternance des lissages, des pressions et des étirements
                    vient dénouer les tensions et réveiller le corps. Ce massage
                    vous conviendra particulièrement si vous appréciez des
                    pressions plus intenses et un rythme dynamique.
                  </div>
                </div>
              </div>
            </div>

            <div className="col-lg-4 col-sm-6 mb-4">
              <div className="portfolio-item">
                <Image
                  src="/assets/img/massages/balinais.webp"
                  alt="Photo massage Balinais"
                  width={416}
                  height={277}
                  className="img-fluid"
                  unoptimized
                />
                <div className="portfolio-caption">
                  <div className="portfolio-caption-heading">Balinais</div>
                  <div className="portfolio-caption-subheading text-muted">
                    Le massage drainant par excellence. En travaillant en
                    profondeur les tissus cutanés et les muscles, il aide à
                    délier les tensions et à entretenir une bonne condition
                    physique.
                  </div>
                </div>
              </div>
            </div>

            <div className="col-lg-4 col-sm-6 mb-4">
              <div className="portfolio-item">
                <Image
                  src="/assets/img/massages/shiatsu.webp"
                  alt="Photo massage Shiatsu"
                  width={416}
                  height={277}
                  className="img-fluid"
                  unoptimized
                />
                <div className="portfolio-caption">
                  <div className="portfolio-caption-heading">
                    Shiatsu détente
                  </div>
                  <div className="portfolio-caption-subheading text-muted">
                    Le shiatsu est l'art d'effectuer des pressions sur
                    l'ensemble du corps. La cadence, calme et régulière, vous
                    procure une sensation de sérénité et de repos. Le massage
                    peut être réalisé habillé, en tenue légère.
                  </div>
                </div>
              </div>
            </div>

            <div className="col-lg-4 col-sm-6 mb-4">
              <div className="portfolio-item">
                <Image
                  src="/assets/img/massages/californien.webp"
                  alt="Photo massage haut du corps"
                  width={416}
                  height={277}
                  className="img-fluid"
                  unoptimized
                />
                <div className="portfolio-caption">
                  <div className="portfolio-caption-heading">
                    Massage haut du corps
                  </div>
                  <div className="portfolio-caption-subheading text-muted">
                    Un massage ciblé qui invite à relâcher les tensions
                    accumulées dans le dos et les épaules. La séance se prolonge
                    naturellement vers la nuque, le visage ou les mains, selon
                    vos besoins et le temps du moment. Un soin enveloppant,
                    idéal pour vous recentrer et retrouver une sensation de
                    légèreté.
                  </div>
                </div>
              </div>
            </div>

            <div className="col-lg-4 col-sm-6 mb-4">
              <div className="portfolio-item">
                <Image
                  src="/assets/img/massages/reflexo.webp"
                  alt="Photo Réflexologie plantaire"
                  width={416}
                  height={277}
                  className="img-fluid"
                  unoptimized
                />
                <div className="portfolio-caption">
                  <div className="portfolio-caption-heading">
                    Réflexologie plantaire
                  </div>
                  <div className="portfolio-caption-subheading text-muted">
                    Soin des pieds par acupressions. La stimulation des zones
                    réflexes du pied agit sur l'ensemble de votre organisme pour
                    favoriser l'équilibre. Un moment de relâchement et de
                    bien-être.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
