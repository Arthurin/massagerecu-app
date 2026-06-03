import { ReactNode } from "react";
import AdminNavigation from "./AdminNavigation";
import styles from "./layout.module.scss";

type AdminLayoutProps = {
  children: ReactNode;
};

export default function AdminLayout({ children }: AdminLayoutProps) {
  return (
    <div className={styles.adminShell}>
      <AdminNavigation />
      {children}
    </div>
  );
}
