import { Metadata } from "next";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowDown } from "@fortawesome/free-solid-svg-icons";

export const metadata: Metadata = {
  title: "Massage en entreprise",
  description:
    "Offrez à vos équipes une pause bien-être avec des massages assis directement dans vos locaux. Interventions à Janzé et dans les environs.",
};

const benefits = [
  {
    title: "Délier les tensions musculaires",
    description: "Favoriser le relâchement du dos et de la nuque.",
  },
  {
    title: "Apaiser le mental",
    description: "S’accorder une pause et laisser retomber la pression.",
  },
  {
    title: "Redynamiser le corps",
    description: "Retrouver une sensation de légèreté et de vitalité.",
  },
  {
    title: "Favoriser la concentration",
    description:
      "Profiter du moment de déconnexion pour retrouver de la disponibilité mentale.",
  },
];

export default function MassageEnEntreprisePage() {
  return (
    <div className="entreprise-page">
      <section
        id="premiere-section"
        className="entreprise-hero"
        aria-labelledby="massage-entreprise-title"
      >
        <div className="container">
          <div className="entreprise-hero__content">
            <h1 id="massage-entreprise-title">Massage en entreprise</h1>
            <p className="entreprise-hero__lead">
              Le bien-être au travail se cultive aussi à travers de petites
              attentions.
              <br />
              Interventions à Janzé et dans les environs.
            </p>
            <a className="btn btn-primary entreprise-hero__cta" href="#tarifs">
              <span>Découvrir les formules</span>
              <FontAwesomeIcon
                icon={faArrowDown}
                className="entreprise-hero__cta-icon"
                aria-hidden="true"
              />
            </a>
          </div>
        </div>
      </section>

      <section
        className="entreprise-intro"
        aria-labelledby="entreprise-intro-title"
      >
        <div className="container">
          <div className="entreprise-section-heading">
            <h2 id="entreprise-intro-title">
              Une pause bien-être pour vos équipes
            </h2>
          </div>
          <div className="entreprise-copy">
            <p>
              Offrez à vos collaborateurs un temps de pause pour souffler et
              prendre soin d’eux, au cœur de leur journée de travail. Le massage
              assis peut trouver sa place dans une démarche de qualité de vie et
              des conditions de travail (QVCT), lors d’une journée dédiée au
              bien-être ou à l’occasion d’un événement d’entreprise.
            </p>
          </div>
        </div>
      </section>

      <section
        className="entreprise-chair"
        aria-labelledby="massage-assis-title"
      >
        <div className="container">
          <div className="entreprise-chair__intro">
            <h2 id="massage-assis-title">
              Le massage assis : les bienfaits en quelques minutes
            </h2>
            <p>
              Le massage assis se pratique habillé et sans huile. À l’aide de
              pressions sur le dos, la nuque et le crâne, il offre un moment de
              relâchement ciblé, tout en permettant de reprendre facilement le
              cours de la journée.
            </p>
          </div>

          <div className="entreprise-benefits">
            <h3>Les bienfaits du massage assis</h3>
            <ul>
              {benefits.map((benefit, index) => (
                <li key={benefit.title} data-step={`0${index + 1}`}>
                  <h4>{benefit.title}</h4>
                  <p>{benefit.description}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section
        id="tarifs"
        className="entreprise-rates"
        aria-labelledby="tarifs-title"
      >
        <div className="container">
          <div className="entreprise-rates__header">
            <h2 id="tarifs-title">Formules et tarifs</h2>
            <p>
              Je vous propose des séances de{" "}
              <strong>25 minutes par personne</strong>, avec 5 minutes de
              battement entre chaque rendez-vous pour faciliter l’accueil et la
              transition.
            </p>
          </div>

          <div
            className="entreprise-rate-table"
            role="region"
            aria-label="Tarifs des massages en entreprise"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Durée de l’intervention</th>
                  <th scope="col">Tarif</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td data-label="Durée de l’intervention">
                    2 heures <span>(jusqu’à 4 personnes)</span>
                  </td>
                  <td data-label="Tarif">350 €</td>
                </tr>
                <tr className="entreprise-rate-table__featured">
                  <td data-label="Durée de l’intervention">
                    4 heures <span>(jusqu’à 8 personnes)</span>
                  </td>
                  <td data-label="Tarif">600 €</td>
                </tr>
                <tr>
                  <td data-label="Durée de l’intervention">Sur mesure</td>
                  <td data-label="Tarif">Sur devis</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="entreprise-rates__details">
            <div className="entreprise-included">
              <h3>Des tarifs tout compris</h3>
              <p>
                Le tarif comprend le temps de déplacement et d’installation,
                ainsi que les frais kilométriques dans un rayon de 25 km autour
                de mon cabinet.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section
        className="entreprise-contact entreprise-chair"
        aria-labelledby="entreprise-contact-title"
      >
        <div className="container">
          <div className="entreprise-contact__content">
            <h2 id="entreprise-contact-title">Organisons votre intervention</h2>
            <p>
              Vous souhaitez proposer un moment de détente à vos équipes ?
              Échangeons sur votre projet pour définir ensemble les modalités de
              l’intervention.
            </p>
            <Link
              className="btn btn-primary entreprise-contact__cta"
              href="/contact"
            >
              Me contacter pour organiser une prestation
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
