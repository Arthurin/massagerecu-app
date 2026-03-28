"use client";

import { useEffect } from "react";

export default function BootstrapNavbarBehavior() {
  useEffect(() => {
    const navbarCollapsible = document.body.querySelector("#mainNav");
    if (!navbarCollapsible) {
      return;
    }

    // Hysteresis avoids rapid toggling near the top of the page.
    const SHRINK_AT = 24;
    const EXPAND_AT = 8;
    let isShrunk = false;
    let rafId: number | null = null;
    const setHeaderOffset = () => {
      const rect = navbarCollapsible.getBoundingClientRect();
      const offset = Math.max(0, Math.ceil(rect.height + 12));
      document.documentElement.style.setProperty(
        "--header-offset",
        `${offset}px`,
      );
    };

    const navbarShrink = () => {
      const y = window.scrollY;

      if (!isShrunk && y >= SHRINK_AT) {
        navbarCollapsible.classList.add("navbar-shrink");
        isShrunk = true;
        setHeaderOffset();
        return;
      }

      if (isShrunk && y <= EXPAND_AT) {
        navbarCollapsible.classList.remove("navbar-shrink");
        isShrunk = false;
      }

      setHeaderOffset();
    };

    const onScroll = () => {
      if (rafId !== null) {
        return;
      }
      rafId = window.requestAnimationFrame(() => {
        navbarShrink();
        rafId = null;
      });
    };

    // Initial state
    navbarShrink();

    // Scroll listener
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    // Collapse responsive navbar
    const navbarToggler =
      document.body.querySelector<HTMLElement>(".navbar-toggler");
    const navbarResponsive =
      document.body.querySelector<HTMLElement>("#navbarResponsive");
    const responsiveNavItems = Array.from(
      document.querySelectorAll("#navbarResponsive a"),
    );
    const navbarBrand =
      document.body.querySelector<HTMLElement>(".navbar-brand");

    const isMobileMenuVisible = () =>
      !!navbarToggler &&
      window.getComputedStyle(navbarToggler).display !== "none";

    const handleNavItemClick = () => {
      if (navbarToggler && isMobileMenuVisible()) {
        navbarToggler.click();
      }
    };

    const handleBrandClick = () => {
      if (
        navbarToggler &&
        isMobileMenuVisible() &&
        navbarResponsive?.classList.contains("show")
      ) {
        navbarToggler.click();
      }
    };

    responsiveNavItems.forEach((item) =>
      item.addEventListener("click", handleNavItemClick),
    );
    navbarBrand?.addEventListener("click", handleBrandClick);

    // Cleanup (important en App Router)
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      responsiveNavItems.forEach((item) =>
        item.removeEventListener("click", handleNavItemClick),
      );
      navbarBrand?.removeEventListener("click", handleBrandClick);
    };
  }, []);

  return null;
}
