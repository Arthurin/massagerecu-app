"use client";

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

function CarouselImage({
  image,
  isPriority,
}: {
  image: NewsSlideImage;
  isPriority: boolean;
}) {
  return (
    <div className="newsImageFrame">
      <Image
        src={image.src}
        alt={image.alt}
        className="imageNews"
        width={image.width}
        height={image.height}
        sizes="(max-width: 768px) 100vw, 50vw"
        quality={90}
        loading={isPriority ? "eager" : "lazy"}
      />
    </div>
  );
}

function NewsSlideItem({
  slide,
  index,
  totalSlides,
}: {
  slide: NewsSlide;
  index: number;
  totalSlides: number;
}) {
  return (
    <div className={`carousel-item${index === 0 ? " active" : ""}`}>
      <article className="text-center newsInfoContainer">
        <div className="newsHeader">
          <button
            className="newsCarouselControl newsCarouselControlPrev"
            type="button"
            data-bs-target={`#${CAROUSEL_ID}`}
            data-bs-slide="prev"
            aria-label="Voir l'actualité précédente"
          >
            <span className="carousel-control-prev-icon" aria-hidden="true" />
            <span className="visually-hidden">Précédente</span>
          </button>

          <div className="newsHeaderContent">
            <h3>{slide.title}</h3>
            <div className="newsMetaRow">
              {index === 0 ? (
                <span className="newsBadge">Actualité la plus récente</span>
              ) : null}
              <p className="newsMeta">
                <time dateTime={slide.dateIso}>{slide.dateLabel}</time>
              </p>
            </div>
            <div className="newsHeaderIndicators newsCarouselIndicators">
              {Array.from({ length: totalSlides }).map((_, indicatorIndex) => (
                <button
                  key={`${slide.dateIso}-indicator-${indicatorIndex}`}
                  type="button"
                  data-bs-target={`#${CAROUSEL_ID}`}
                  data-bs-slide-to={indicatorIndex}
                  className={indicatorIndex === index ? "active" : undefined}
                  aria-current={indicatorIndex === index ? "true" : undefined}
                  aria-label={`Voir l'actualité ${indicatorIndex + 1}`}
                />
              ))}
            </div>
          </div>

          <button
            className="newsCarouselControl newsCarouselControlNext"
            type="button"
            data-bs-target={`#${CAROUSEL_ID}`}
            data-bs-slide="next"
            aria-label="Voir l'actualité suivante"
          >
            <span className="carousel-control-next-icon" aria-hidden="true" />
            <span className="visually-hidden">Suivante</span>
          </button>
        </div>
        <div className={`newsBody${slide.image ? "" : " noImage"}`}>
          {slide.image ? (
            <CarouselImage image={slide.image} isPriority={index === 0} />
          ) : null}
          <div className="newsTextBlock">
            <div className="newsTextContent">
              {slide.paragraphs.map((paragraph, index) => (
                <p key={`${index}-${slide.title}`}>{paragraph}</p>
              ))}
            </div>
          </div>
        </div>
      </article>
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
        <div className="carousel-inner">
          {slides.map((slide, index) => (
            <NewsSlideItem
              key={slide.dateIso + slide.title}
              slide={slide}
              index={index}
              totalSlides={slides.length}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
