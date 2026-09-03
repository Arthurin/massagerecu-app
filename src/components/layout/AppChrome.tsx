"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import BootstrapClient from "@/components/features/BootstrapClient";
import BootstrapNavbarBehavior from "@/components/features/BootstrapNavbarBehavior";
import Footer from "@/components/layout/Footer";
import Header from "@/components/layout/Header";

type AppChromeProps = {
  children: ReactNode;
};

export default function AppChrome({ children }: AppChromeProps) {
  const pathname = usePathname();
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");

  if (isAdminRoute) {
    return (
      <>
        <BootstrapClient />
        {children}
      </>
    );
  }

  return (
    <>
      <Header />
      <BootstrapClient />
      <BootstrapNavbarBehavior />
      {children}
      <Footer />
    </>
  );
}
