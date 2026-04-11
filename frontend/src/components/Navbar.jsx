import { FileText, LayoutDashboard, ListChecks, LogOut, Mail, Settings, Upload } from "lucide-react";
import { NavLink } from "react-router-dom";

import { useAuth } from "../hooks/useAuth";
import NotificationBell from "./NotificationBell";

const links = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/documents", label: "Documents", icon: FileText },
  { to: "/items", label: "Items", icon: ListChecks },
  { to: "/replies", label: "Replies", icon: Mail },
];

export default function Navbar() {
  const { user, logout } = useAuth();
  const initials = (user?.full_name || "LS")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="top-nav">
      <div className="top-nav-inner">
        <div className="brand-logo">
          <span className="brand-dot" />
          LifeSync
        </div>

        <nav className="nav-center">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <NavLink
            to="/upload"
            className={({ isActive }) =>
              `inline-flex h-9 w-9 items-center justify-center rounded-lg border ${
                isActive ? "border-[var(--color-accent)] text-[var(--color-accent)]" : "border-[var(--color-border)] text-[var(--color-text-muted)]"
              }`
            }
            title="Upload"
          >
            <Upload className="h-4 w-4" />
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `inline-flex h-9 w-9 items-center justify-center rounded-lg border ${
                isActive ? "border-[var(--color-accent)] text-[var(--color-accent)]" : "border-[var(--color-border)] text-[var(--color-text-muted)]"
              }`
            }
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </NavLink>
          <NotificationBell />
          <div className="avatar-circle" title={user?.email || "LifeSync user"}>
            {initials}
          </div>
          <button
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            onClick={logout}
            type="button"
            title="Logout"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
