import { NavLink, useNavigate } from "react-router-dom";
import { 
  LayoutDashboard, 
  Mail as MailIcon,
  FileText, 
  UploadCloud, 
  Settings, 
  Search, 
  MessageSquare, 
  Zap, 
  Fuel,
  Pill,
  ShoppingCart,
  Package,
  LogOut
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";

const navItems = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Mail", href: "/mail", icon: MailIcon },
  { name: "Documents", href: "/documents", icon: FileText },
  { name: "Upload", href: "/upload", icon: UploadCloud },
  { name: "Items", href: "/items", icon: Package },
  { name: "Utility", href: "/utility", icon: Zap },
  { name: "Fuel", href: "/fuel", icon: Fuel },
  { name: "Medications", href: "/medications", icon: Pill },
  // GROCERIES_HIDDEN: Re-add when live price feed is integrated.
  // Component: Groceries.tsx — static data stub, not production ready.
  { name: "Replies", href: "/replies", icon: MessageSquare },
  { name: "Search", href: "/search", icon: Search },
  { name: "Settings", href: "/settings", icon: Settings },
];

export function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const initials = (user?.full_name || user?.email || "U")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <aside className="hidden md:flex flex-col w-64 border-r bg-background/50 backdrop-blur-xl h-screen sticky top-0">
      <div className="p-6 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center">
          <Zap className="w-5 h-5 text-primary-foreground" />
        </div>
        <span className="font-semibold text-lg tracking-tight">LifeSync AI</span>
      </div>
      
      <div className="flex-1 px-4 py-2 space-y-1 overflow-y-auto">
        <div className="text-xs font-medium text-muted-foreground mb-4 px-2 tracking-wider uppercase">Menu</div>
        {navItems.map((item) => (
          <NavLink
            key={item.name}
            to={item.href}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200",
                isActive 
                  ? "bg-primary/10 text-primary" 
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )
            }
          >
            <item.icon className="w-4 h-4" />
            {item.name}
          </NavLink>
        ))}
      </div>

      <div className="p-4 border-t space-y-3">
        <div className="px-3">
          <p className="text-xs text-muted-foreground">Signed in as</p>
          <p className="text-sm font-medium truncate">{user?.full_name || user?.email}</p>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all duration-200 w-full"
        >
          <span className="inline-flex w-5 h-5 items-center justify-center rounded-full bg-secondary text-xs font-semibold">{initials}</span>
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>
    </aside>
  );
}
