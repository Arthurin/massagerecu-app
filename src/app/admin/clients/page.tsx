import { Suspense } from "react";
import AdminClientsPageClient from "./AdminClientsPageClient";

export default function AdminClientsPage() {
  return (
    <Suspense fallback={null}>
      <AdminClientsPageClient />
    </Suspense>
  );
}
