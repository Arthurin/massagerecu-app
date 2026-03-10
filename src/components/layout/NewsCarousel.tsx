"use client";

import { useState } from "react";
import Image from "next/image";

type NewsSlideImage = {
  src: string;
  alt: string;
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

type ImageNaturalSize = {
  width: number;
  height: number;
};

const CAROUSEL_ID = "newsCarousel";
const FALLBACK_IMAGE_SIZE: ImageNaturalSize = { width: 1200, height: 800 };

function CarouselImage({
  image,
  isPriority,
}: {
  image: NewsSlideImage;
  isPriority: boolean;
}) {
  const [naturalSize, setNaturalSize] =
    useState<ImageNaturalSize>(FALLBACK_IMAGE_SIZE);

  return (
    <div className="newsImageFrame">
      <Image
        src={image.src}
        alt={image.alt}
        className="imageNews"
        width={naturalSize.width}
        height={naturalSize.height}
        sizes="(max-width: 768px) 100vw, 60vw"
        quality={90}
        loading={isPriority ? "eager" : "lazy"}
        onLoad={(event) => {
          const img = event.currentTarget;
          const width = img.naturalWidth;
          const height = img.naturalHeight;

          if (!width || !height) {
            return;
          }

          setNaturalSize((prev) => {
            if (prev.width === width && prev.height === height) {
              return prev;
            }

            return { width, height };
          });
        }}
      />
    </div>
  );
}

export default function NewsCarousel({ slides }: NewsCarouselProps) {
  if (!slides.length) {
    return null;
  }

  return (
    <section aria-label="Carrousel des actualités">
      <div
        id={CAROUSEL_ID}
        className="newsCarousel carousel"
        data-bs-wrap="false"
        data-bs-interval="false"
      >
        <div className="carousel-indicators newsCarouselIndicators">
          {slides.map((slide, index) => (
            <button
              key={slide.dateIso + index}
              type="button"
              data-bs-target={`#${CAROUSEL_ID}`}
              data-bs-slide-to={index}
              className={index === 0 ? "active" : undefined}
              aria-current={index === 0 ? "true" : undefined}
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
                  <h3>{slide.title}</h3>
                  <div className="newsMetaRow">
                    {index === 0 ? (
                      <span className="newsBadge">
                        Actualité la plus récente
                      </span>
                    ) : null}
                    <p className="newsMeta">
                      <time dateTime={slide.dateIso}>{slide.dateLabel}</time>
                    </p>
                  </div>
                </div>
                <div className="newsBody">
                  {slide.image ? (
                    <CarouselImage
                      image={slide.image}
                      isPriority={index === 0}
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
