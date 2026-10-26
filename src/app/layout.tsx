import { Metadata } from "next";
import Script from "next/script";
import { bellefair, lora, roboto } from "@/styles/fonts";
import "@/styles/styles.scss";
import AppChrome from "@/components/layout/AppChrome";
import { config } from "@fortawesome/fontawesome-svg-core";
import "@fortawesome/fontawesome-svg-core/styles.css";
config.autoAddCss = false; // Disable automatic addition of CSS

export const metadata: Metadata = {
  title: {
    template: "%s | Massage Reçu",
    default: "Massage Reçu",
  },
  description:
    "Massages à Janzé : du massage cocooning au massage dynamisant, trouvez celui qui vous correspond. Réservation en ligne et cartes cadeaux à imprimer immédiatement.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr">
      <body
        id="page-top"
        className={`antialiased ${bellefair.variable} ${roboto.variable} ${lora.variable}`}
      >
        <AppChrome>{children}</AppChrome>
        <Script
          type="module"
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon='{"token": "44618254abef46e7a6e6e67807b4750e"}'
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
