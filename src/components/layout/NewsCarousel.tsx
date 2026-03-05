"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

type NewsSlideImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

export type NewsSlide = {
  title: string;
  dateLabel: string;
  dateIso: string;
  paragraphs: string[];
  image?: NewsSlideImage;
};

type NewsCarouselProps = {
  slides: NewsSlide[];
};

const CAROUSEL_ID = "newsCarousel";

export default function NewsCarousel({ slides }: NewsCarouselProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const element = carouselRef.current;
    if (!element) {
      return;
    }

    const handleSlid = (event: Event) => {
      const detail = event as Event & { to?: number };
      if (typeof detail.to === "number") {
        setActiveIndex(detail.to);
      }
    };

    element.addEventListener("slid.bs.carousel", handleSlid as EventListener);

    return () => {
      element.removeEventListener(
        "slid.bs.carousel",
        handleSlid as EventListener,
      );
    };
  }, []);

  if (!slides.length) {
    return null;
  }

  return (
    <section aria-label="Carrousel des actualités">
      <p className="visually-hidden" aria-live="polite">
        Actualité {activeIndex + 1} sur {slides.length} :{" "}
        {slides[activeIndex].title}
      </p>

      <div
        id={CAROUSEL_ID}
        ref={carouselRef}
        className="newsCarousel carousel slide"
        data-bs-interval="false"
        data-bs-touch="true"
      >
        <div className="carousel-indicators newsCarouselIndicators">
          {slides.map((slide, index) => (
            <button
              key={slide.dateIso + index}
              type="button"
              data-bs-target={`#${CAROUSEL_ID}`}
              data-bs-slide-to={index}
              className={index === 0 ? "active" : undefined}
              aria-current={index === activeIndex ? "true" : undefined}
              aria-label={`Voir l'actualité ${index + 1}`}
            />
          ))}
        </div>

        <div className="carousel-inner">
          {slides.map((slide, index) => (
            <div
              key={slide.dateIso + slide.title}
              className={`carousel-item${index === 0 ? " active" : ""}`}
            >
              <article className="text-center newsInfoContainer">
                <div className="newsHeader">
                  {index === 0 ? (
                    <span className="newsBadge">Actualité la plus récente</span>
                  ) : null}
                  <h3>{slide.title}</h3>
                  <p className="newsMeta">
                    <time dateTime={slide.dateIso}>{slide.dateLabel}</time>
                  </p>
                </div>
                <div className="newsBody">
                  {slide.image ? (
                    <Image
                      src={slide.image.src}
                      alt={slide.image.alt}
                      className="imageNews"
                      width={slide.image.width}
                      height={slide.image.height}
                      quality={90}
                      loading={index === 0 ? "eager" : "lazy"}
                    />
                  ) : null}
                  {slide.paragraphs.map((paragraph) => (
                    <p key={`${slide.dateIso}-${paragraph.slice(0, 24)}`}>
                      {paragraph}
                    </p>
                  ))}
                </div>
              </article>
            </div>
          ))}
        </div>

        <button
          className="carousel-control-prev newsCarouselControl"
          type="button"
          data-bs-target={`#${CAROUSEL_ID}`}
          data-bs-slide="prev"
          aria-label="Voir l'actualité précédente"
        >
          <span className="carousel-control-prev-icon" aria-hidden="true" />
          <span className="visually-hidden">Précédente</span>
        </button>

        <button
          className="carousel-control-next newsCarouselControl"
          type="button"
          data-bs-target={`#${CAROUSEL_ID}`}
          data-bs-slide="next"
          aria-label="Voir l'actualité suivante"
        >
          <span className="carousel-control-next-icon" aria-hidden="true" />
          <span className="visually-hidden">Suivante</span>
        </button>
      </div>
    </section>
  );
}
