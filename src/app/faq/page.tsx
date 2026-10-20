import { Metadata } from "next";

export const metadata: Metadata = {
  title: "FAQ",
};

export default function FAQPage() {
  return (
    <section id="premiere-section" className="page-section faq-page">
      <div className="container">
        <div className="text-center">
          <h1 className="section-heading text-uppercase">FAQ</h1>
          <p className="section-subheading text-muted">
            Je répond à vos questions !
          </p>
        </div>

        <div className="row justify-content-center">
          <div className="accordion">
            <div className="accordion-item">
              <h2 className="accordion-header" id="headingOne">
                <button
                  className="accordion-button"
                  type="button"
                  data-bs-toggle="collapse"
                  data-bs-target="#collapseOne"
                  aria-expanded="true"
                  aria-controls="collapseOne"
                >
                  Comment puis-je me préparer pour notre rendez-vous ?
                </button>
              </h2>
              <div
                id="collapseOne"
                className="accordion-collapse collapse show"
                aria-labelledby="headingOne"
                data-bs-parent="#accordionExample"
              >
                <div className="accordion-body faq-reponse">
                  <p>
                    Prévoyez d’arriver à l’heure afin de profiter pleinement de
                    votre séance. Gardez également une dizaine de minutes après
                    le massage pour vous rhabiller tranquillement et reprendre
                    vos esprits.
                  </p>
                  <p>
                    Évitez les repas copieux juste avant la séance, tout en
                    veillant à ne pas arriver le ventre vide. Inutile également
                    de boire une grande quantité d'eau juste avant le massage.
                  </p>
                  <p>
                    Pensez à mettre votre téléphone en silencieux… et profitez
                    de ce moment pour vous !
                  </p>
                </div>
              </div>
            </div>
            <div className="accordion-item">
              <h2 className="accordion-header" id="headingTwo">
                <button
                  className="accordion-button collapsed"
                  type="button"
                  data-bs-toggle="collapse"
                  data-bs-target="#collapseTwo"
                  aria-expanded="false"
                  aria-controls="collapseTwo"
                >
                  Quel est le rapport au corps et à l'intimité lors des séances
                  ?
                </button>
              </h2>
              <div
                id="collapseTwo"
                className="accordion-collapse collapse"
                aria-labelledby="headingTwo"
                data-bs-parent="#accordionExample"
              >
                <div className="accordion-body faq-reponse">
                  <p>
                    Le massage bien-être n'a aucune vocation érotique ou
                    sexuelle. Je ne masse ni le sexe ni la poitrine, et je
                    m'octroie le droit d'arrêter la séance en cas de
                    comportement irrespectueux.
                  </p>
                  <p>
                    Le respect de votre intimité est garanti, tant lors du
                    massage que lors du déshabillage et de l'habillage.
                  </p>
                  <p>
                    Pour certaines personnes ce n'est pas tant une partie du
                    corps en particulier qui engage la pudeur, mais plutôt le
                    sentiment d'être exposé, corps entier.
                  </p>
                  <p>
                    C'est pourquoi je propose à chaque massage d'utiliser un
                    drap qui couvre le corps et que je soulève uniquement pour
                    masser la zone.
                  </p>
                  <p>
                    Ma carte des massages indique ceux pour lesquels il est
                    nécessaire d'être en sous-vêtements : optez pour le moins
                    couvrant possible afin de ne pas limiter les gestes de
                    massage, mais privilégier avant tout le confort. Des strings
                    jetables sont aussi à disposition.
                  </p>
                </div>
              </div>
            </div>
            <div className="accordion-item">
              <h2 className="accordion-header" id="headingThree">
                <button
                  className="accordion-button collapsed"
                  type="button"
                  data-bs-toggle="collapse"
                  data-bs-target="#collapseThree"
                  aria-expanded="false"
                  aria-controls="collapseThree"
                >
                  J'ai des problèmes de santé, dois-je les signaler ?
                </button>
              </h2>
              <div
                id="collapseThree"
                className="accordion-collapse collapse"
                aria-labelledby="headingThree"
                data-bs-parent="#accordionExample"
              >
                <div className="accordion-body faq-reponse">
                  <p>
                    Certains problèmes de santé peuvent nécessiter de reporter
                    un massage ou d'adapter la séance. C'est notamment le cas en
                    présence de fièvre, de phlébite, d'inflammation aiguë ou
                    d'une crise récente (sciatique, lumbago…).
                  </p>
                  <p>
                    Signalez-le-moi avant la séance afin que nous puissions voir
                    ensemble ce qui est le plus adapté à votre situation.
                  </p>
                </div>
              </div>
            </div>

            <div className="accordion-item">
              <h2 className="accordion-header" id="headingSix">
                <button
                  className="accordion-button collapsed"
                  type="button"
                  data-bs-toggle="collapse"
                  data-bs-target="#collapseSix"
                  aria-expanded="false"
                  aria-controls="collapseSix"
                >
                  Que dois-je faire en cas d'annulation ?
                </button>
              </h2>
              <div
                id="collapseSix"
                className="accordion-collapse collapse"
                aria-labelledby="headingSix"
                data-bs-parent="#accordionExample"
              >
                <div className="accordion-body faq-reponse">
                  <p>
                    Vous pouvez annuler ou reporter votre rendez-vous en me
                    contactant au moins 24 heures à l'avance. Passé ce délai, la
                    séance reste due, sauf situation exceptionnelle.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
