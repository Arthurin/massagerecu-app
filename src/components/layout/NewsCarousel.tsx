"use client";

import { useEffect, useRef, useState } from "react";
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

type CarouselSlideEvent = Event & {
  from?: number;
  to?: number;
};

type ImageNaturalSize = {
  width: number;
  height: number;
};

const CAROUSEL_ID = "newsCarousel";
const FALLBACK_IMAGE_SIZE: ImageNaturalSize = { width: 1200, height: 800 };

function getHeaderOffset() {
  const root = document.documentElement;
  const cssValue = window
    .getComputedStyle(root)
    .getPropertyValue("--header-offset")
    .trim();

  const offsetFromCss = Number.parseFloat(cssValue);
  if (Number.isFinite(offsetFromCss) && offsetFromCss > 0) {
    return offsetFromCss;
  }

  const mainNav = document.getElementById("mainNav");
  if (mainNav) {
    return Math.ceil(mainNav.getBoundingClientRect().height + 12);
  }

  return 96;
}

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
  const carouselRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncMotionPreference = () => {
      setPrefersReducedMotion(mediaQuery.matches);
    };

    syncMotionPreference();
    mediaQuery.addEventListener("change", syncMotionPreference);

    return () => {
      mediaQuery.removeEventListener("change", syncMotionPreference);
    };
  }, []);

  useEffect(() => {
    const element = carouselRef.current;
    if (!element) {
      return;
    }

    const handleSlid = (event: Event) => {
      const detail = event as CarouselSlideEvent;
      if (typeof detail.to !== "number") {
        return;
      }

      setActiveIndex(detail.to);

      const headerOffset = getHeaderOffset();
      const minVisibleTop = headerOffset + 8;
      const currentTop = element.getBoundingClientRect().top;

      if (currentTop >= minVisibleTop) {
        return;
      }

      const targetTop = Math.max(
        0,
        window.scrollY + currentTop - minVisibleTop,
      );

      window.scrollTo({
        top: targetTop,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    };

    element.addEventListener("slid.bs.carousel", handleSlid as EventListener);

    return () => {
      element.removeEventListener(
        "slid.bs.carousel",
        handleSlid as EventListener,
      );
    };
  }, [prefersReducedMotion]);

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
              className={index === activeIndex ? "active" : undefined}
              aria-current={index === activeIndex ? "true" : undefined}
              aria-label={`Voir l'actualité ${index + 1}`}
            />
          ))}
        </div>

        <div className="carousel-inner">
          {slides.map((slide, index) => (
            <div
              key={slide.dateIso + slide.title}
              className={`carousel-item${index === activeIndex ? " active" : ""}`}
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
