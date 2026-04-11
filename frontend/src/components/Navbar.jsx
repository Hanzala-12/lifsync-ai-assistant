import { FileText, LayoutDashboard, ListChecks, LogOut, Mail, Search, Settings, Upload, Zap } from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import { useState } from "react";

import { useAuth } from "../hooks/useAuth";
import NotificationBell from "./NotificationBell";

const links = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/documents", label: "Documents", icon: FileText },
  { to: "/items", label: "Items", icon: ListChecks },
  { to: "/replies", label: "Replies", icon: Mail },
  { to: "/utility", label: "Utilities", icon: Zap },
];

export default function Navbar() {
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState("");
  const { user, logout } = useAuth();
  const initials = (user?.full_name || "LS")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const query = searchInput.trim();
    if (query.length < 2) return;
    navigate(`/search?q=${encodeURIComponent(query)}`);
  };

  return (
    <header className="top-nav">
      <div className="top-nav-inner">
        <div className="brand-logo">
          <span className="brand-dot" />
          <div className="leading-tight">
            <span>LifeSync</span>
            <span className="brand-tag">Command Center</span>
          </div>
        </div>

        <nav className="nav-center">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              >
                <Icon className="nav-link-icon" />
                <span className="nav-label">{link.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <form className="nav-search" onSubmit={handleSearchSubmit}>
          <Search className="h-4 w-4 text-[var(--color-text-muted)]" />
          <input
            type="text"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Global search"
            className="nav-search-input"
          />
        </form>

        <div className="flex items-center gap-2">
          <NavLink
            to="/upload"
            className={({ isActive }) =>
              `icon-action-button ${isActive ? "is-active" : ""}`
            }
            title="Upload"
          >
            <Upload className="h-4 w-4" />
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `icon-action-button ${isActive ? "is-active" : ""}`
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
            className="icon-action-button"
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
