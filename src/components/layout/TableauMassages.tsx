"use client";

import { faArrowRight, faCircleInfo } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useCallback, useEffect, useRef, useState } from "react";

export default function TableauMassages() {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const scrollTableToRight = useCallback(() => {
    const scrollContainer = scrollContainerRef.current;

    if (!scrollContainer) {
      return;
    }

    scrollContainer.scrollTo({
      left: scrollContainer.scrollWidth,
      behavior: "smooth",
    });
  }, []);

  const updateScrollState = useCallback(() => {
    const scrollContainer = scrollContainerRef.current;

    if (!scrollContainer) {
      return;
    }

    const overflow =
      scrollContainer.scrollWidth - scrollContainer.clientWidth > 1;
    const canScrollToRight =
      overflow &&
      scrollContainer.scrollLeft + scrollContainer.clientWidth <
        scrollContainer.scrollWidth - 1;

    setHasHorizontalOverflow(overflow);
    setCanScrollRight(canScrollToRight);
  }, []);

  useEffect(() => {
    updateScrollState();

    const scrollContainer = scrollContainerRef.current;

    if (!scrollContainer) {
      return;
    }

    const handleResize = () => updateScrollState();
    window.addEventListener("resize", handleResize);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => updateScrollState());
      resizeObserver.observe(scrollContainer);
      if (scrollContainer.firstElementChild) {
        resizeObserver.observe(scrollContainer.firstElementChild);
      }
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
    };
  }, [updateScrollState]);

  return (
    <div className="prestationsSection tableauMassagesContainer">
      {hasHorizontalOverflow ? (
        <button
          type="button"
          className="tableauScrollHint"
          onClick={scrollTableToRight}
          disabled={!canScrollRight}
          aria-label="Defiler le tableau vers la droite"
        >
          <span className="tableauScrollHintText">
            D&#233;filer pour voir la suite
          </span>
          <FontAwesomeIcon
            icon={faArrowRight}
            className={`tableauScrollHintIcon${
              canScrollRight ? "" : " tableauScrollHintIconHidden"
            }`}
          />
        </button>
      ) : null}

      <div
        ref={scrollContainerRef}
        className="table-responsive-xl"
        onScroll={updateScrollState}
      >
        <table className="color-printable table table-bordered tableauMassages tailleGrande">
          <caption>
            <div className="legende">
              <strong>Légende :</strong>
              <ul className="liste-legende">
                <li>
                  <img
                    className="tenueIcon"
                    src="https://www.massagerecu.fr/assets/img/massages/string.svg"
                    alt="Tenue dénudée couverte"
                  />{" "}
                  Sous-vêtement (string jetable fourni si besoin)
                </li>
                <li>
                  <img
                    className="tenueIcon"
                    src="./assets/img/massages/pantalon.svg"
                    alt="Pantalon confortable"
                  />{" "}
                  Pantalon confortable, non serré à la taille
                </li>
              </ul>
            </div>
          </caption>
          <thead className="theadRecapMassages">
            <tr>
              <th className="colonneMassage" scope="col"></th>
              <th className="colonnePression" scope="col">
                Pression
              </th>
              <th className="colonneTenue" scope="col">
                Tenue
              </th>
              <th className="colonnePrix" scope="col">
                45'
              </th>
              <th className="colonnePrix" scope="col">
                1h
              </th>
              <th className="colonnePrix" scope="col">
                1h30
              </th>
              <th className="colonnePrix" scope="col">
                2h
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th className="massage_cat" colSpan={7} scope="colgroup">
                Massages complets
              </th>
            </tr>
            <tr>
              <td className="colonneMassage">
                <div className="titreMassage">
                  <div className="texteTitreMassage maTooltip">
                    <img
                      className="massage_icon"
                      src="https://www.massagerecu.fr/assets/img/massages/icone_indien.png"
                    />
                    Massage Indien{" "}
                    <FontAwesomeIcon
                      icon={faCircleInfo}
                      className="align-icon info-icon"
                    />
                    <div className="textDescriptionMassage maTooltipTexte">
                      Mouvements fluides et enveloppants tout en douceur
                    </div>
                  </div>
                </div>
              </td>
              <td className="pressionContainer maTooltip">
                <div className="circle pression1"></div>
                <div className="circle pression2"></div>
                <div className="circle pression3"></div>
                <div className="circle"></div>
                <div className="pressionTexte maTooltipTexte">
                  Légère à Appuyée
                </div>
              </td>
              <td>
                <img
                  className="tenueIcon"
                  src="https://www.massagerecu.fr/assets/img/massages/string.svg"
                  alt="Tenue nudité couverte ou sous-vêtement"
                />
              </td>
              <td></td>
              <td>75 €</td>
              <td>100 €</td>
              <td>
                120 €
                <div className="textExtraPrixMassage">
                  (Massage 1h30 + Réflexologie 30min)
                </div>
              </td>
            </tr>
            <tr>
              <td className="colonneMassage">
                <div className="titreMassage">
                  <div className="texteTitreMassage maTooltip">
                    <img
                      className="massage_icon"
                      src="https://www.massagerecu.fr/assets/img/massages/icone_balinais.png"
                    />
                    Massage Balinais{" "}
                    <FontAwesomeIcon
                      icon={faCircleInfo}
                      className="align-icon info-icon"
                    />
                    <div className="textDescriptionMassage maTooltipTexte">
                      Travail en profondeur des tissus et des muscles
                    </div>
                  </div>
                </div>
              </td>
              <td className="pressionContainer maTooltip">
                <div className="circle"></div>
                <div className="circle pression2"></div>
                <div className="circle pression3"></div>
                <div className="circle"></div>
                <div className="pressionTexte maTooltipTexte">
                  Modérée à Appuyée
                </div>
              </td>
              <td>
                <img
                  className="tenueIcon"
                  src="https://www.massagerecu.fr/assets/img/massages/string.svg"
                  alt="Tenue nudité couverte ou sous-vêtement"
                />
              </td>
              <td></td>
              <td>75 €</td>
              <td>100 €</td>
              <td>
                120 €
                <div className="textExtraPrixMassage">
                  (Massage 1h30 + Réflexologie 30min)
                </div>
              </td>
            </tr>

            <tr>
              <td className="colonneMassage">
                <div className="titreMassage">
                  <div className="texteTitreMassage maTooltip">
                    <img
                      className="massage_icon"
                      src="https://www.massagerecu.fr/assets/img/massages/icone_thailandais.png"
                    />
                    Massage Thaïlandais huilé{" "}
                    <FontAwesomeIcon
                      icon={faCircleInfo}
                      className="align-icon info-icon"
                    />
                    <div className="textDescriptionMassage maTooltipTexte">
                      Lissages, pressions toniques et étirements
                    </div>
                  </div>
                </div>
              </td>
              <td className="pressionContainer maTooltip">
                <div className="circle"></div>
                <div className="circle"></div>
                <div className="circle pression3"></div>
                <div className="circle pression4"></div>
                <div className="pressionTexte maTooltipTexte">
                  Appuyée à Intense
                </div>
              </td>
              <td>
                <img
                  className="tenueIcon"
                  src="https://www.massagerecu.fr/assets/img/massages/string.svg"
                  alt="Tenue nudité couverte ou sous-vêtement"
                />
              </td>
              <td></td>
              <td>75 €</td>
              <td>100 €</td>
              <td>
                120 €
                <div className="textExtraPrixMassage">
                  (Massage 1h30 + Réflexologie 30min)
                </div>
              </td>
            </tr>

            <tr>
              <td className="colonneMassage">
                <div className="titreMassage">
                  <div className="texteTitreMassage maTooltip">
                    <img
                      className="massage_icon"
                      src="https://www.massagerecu.fr/assets/img/massages/icone_japonais.png"
                    />
                    Shiatsu détente{" "}
                    <FontAwesomeIcon
                      icon={faCircleInfo}
                      className="align-icon info-icon"
                    />
                    <div className="textDescriptionMassage maTooltipTexte">
                      Pressions profondes et régulières. Pas ou peu d’huile de
                      massage
                    </div>
                  </div>
                </div>
              </td>
              <td className="pressionContainer maTooltip">
                <div className="circle"></div>
                <div className="circle pression2"></div>
                <div className="circle pression3"></div>
                <div className="circle"></div>
                <div className="pressionTexte maTooltipTexte">
                  Modérée à Appuyée
                </div>
              </td>
              <td>
                <div className="tenueContainer">
                  <img
                    className="tenueIcon"
                    src="https://www.massagerecu.fr/assets/img/massages/string.svg"
                    alt="Tenue nudité couverte ou sous-vêtement"
                  />
                  <div className="choixTenue">/</div>
                  <img
                    className="tenueIcon"
                    src="./assets/img/massages/pantalon.svg"
                    alt="Pantalon confortable"
                  />
                </div>
              </td>
              <td></td>
              <td></td>
              <td>100 €</td>
              <td>
                120 €
                <div className="textExtraPrixMassage">
                  (Massage 1h30 + Réflexologie 30min)
                </div>
              </td>
            </tr>

            <tr>
              <th className="massage_cat" colSpan={7} scope="colgroup">
                Massages spécifiques
              </th>
            </tr>

            <tr>
              <td className="colonneMassage">
                <div className="titreMassage">
                  <div className="texteTitreMassage maTooltip">
                    <img
                      className="massage_icon"
                      src="https://www.massagerecu.fr/assets/img/massages/icone_ciblé.png"
                    />
                    Massage haut du corps{" "}
                    <FontAwesomeIcon
                      icon={faCircleInfo}
                      className="align-icon info-icon"
                    />
                    <div className="textDescriptionMassage maTooltipTexte">
                      Massage du dos, prolongé par la nuque, le visage et les
                      mains
                    </div>
                  </div>
                </div>
              </td>
              <td className="pressionContainer maTooltip">
                <div className="pressionCircles">
                  <div className="circle pression1"></div>
                  <div className="circle pression2"></div>
                  <div className="circle pression3"></div>
                  <div className="circle"></div>
                </div>
                <div className="pressionTexte maTooltipTexte">
                  Légère à Appuyée
                </div>
              </td>
              <td>
                <div className="tenueContainer">
                  <img
                    className="tenueIcon"
                    src="https://www.massagerecu.fr/assets/img/massages/string.svg"
                    alt="Tenue nudité couverte ou sous-vêtement"
                  />
                  <div className="choixTenue">/</div>
                  <img
                    className="tenueIcon"
                    src="./assets/img/massages/pantalon.svg"
                    alt="Pantalon confortable"
                  />
                </div>
              </td>
              <td>60 €</td>
              <td>75 €</td>
              <td>100 €</td>
              <td></td>
            </tr>

            <tr>
              <td className="colonneMassage">
                <div className="titreMassage">
                  <div className="texteTitreMassage maTooltip">
                    <img
                      className="massage_icon"
                      src="https://www.massagerecu.fr/assets/img/massages/icone_pieds.png"
                    />
                    Réflexologie plantaire{" "}
                    <FontAwesomeIcon
                      icon={faCircleInfo}
                      className="align-icon info-icon"
                    />
                    <div className="textDescriptionMassage maTooltipTexte">
                      Pressions sur les zones réflexes des pieds
                    </div>
                  </div>
                </div>
              </td>
              <td className="pressionContainer maTooltip">
                <div className="circle"></div>
                <div className="circle pression2"></div>
                <div className="circle pression3"></div>
                <div className="circle pression4"></div>
                <div className="pressionTexte maTooltipTexte">
                  Modérée à Intense
                </div>
              </td>
              <td>
                <div className="tenueContainer">
                  <img
                    className="tenueIcon"
                    src="https://www.massagerecu.fr/assets/img/massages/tshirt.svg"
                    alt="Tenue habillée décontractée"
                  />
                  <div className="choixTenue"> </div>
                  <img
                    className="tenueIcon"
                    src="./assets/img/massages/pantalon.svg"
                    alt="Pantalon confortable"
                  />
                </div>
              </td>
              <td>60 €</td>
              <td>75 €</td>
              <td></td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
