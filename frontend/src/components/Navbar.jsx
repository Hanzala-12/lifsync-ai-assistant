import { FileText, LayoutDashboard, ListChecks, Settings, Upload } from "lucide-react";
import { NavLink } from "react-router-dom";

import { useAuth } from "../hooks/useAuth";
import NotificationBell from "./NotificationBell";

const links = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/upload", label: "Upload", icon: Upload },
  { to: "/documents", label: "Documents", icon: FileText },
  { to: "/items", label: "Items", icon: ListChecks },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function Navbar() {
  const { user, logout } = useAuth();

  return (
    <header className="border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex items-center justify-between">
          <p className="text-xl font-black tracking-tight text-brand-ink">LifeSync</p>
          <div className="flex items-center gap-2 lg:hidden">
            <NotificationBell />
            <button className="rounded-lg border border-slate-300 px-3 py-1 text-sm lg:hidden" onClick={logout} type="button">
              Logout
            </button>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-2">
          {links.map((link) => (
            <NavLink
              className={({ isActive }) =>
                `inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold ${
                  isActive ? "bg-brand-ink text-white" : "text-slate-600 hover:bg-slate-100"
                }`
              }
              key={link.to}
              to={link.to}
            >
              <link.icon className="h-4 w-4" />
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <NotificationBell />
          <div className="text-right">
            <p className="text-sm font-semibold text-brand-ink">{user?.full_name || "LifeSync User"}</p>
            <p className="text-xs text-slate-500">{user?.email || ""}</p>
          </div>
          <button className="rounded-lg border border-slate-300 px-3 py-1 text-sm" onClick={logout} type="button">
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}
