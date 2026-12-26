import { NavLink } from "react-router-dom";
import { 
  LayoutDashboard, 
  FileText, 
  UploadCloud, 
  Settings, 
  Search, 
  Zap, 
  Fuel,
  Pill,
  ShoppingCart,
  Package
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Documents", href: "/documents", icon: FileText },
  { name: "Upload", href: "/upload", icon: UploadCloud },
  { name: "Items", href: "/items", icon: Package },
  { name: "Utility", href: "/utility", icon: Zap },
  { name: "Fuel", href: "/fuel", icon: Fuel },
  { name: "Medications", href: "/medications", icon: Pill },
  // GROCERIES_HIDDEN: Re-add when live price feed is integrated.
  // Component: Groceries.tsx — static data stub, not production ready.
  { name: "Search", href: "/search", icon: Search },
  { name: "Settings", href: "/settings", icon: Settings },
];

export function Sidebar() {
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

      <p className="p-4 border-t text-xs text-muted-foreground">Your data is saved on this phone.</p>
    </aside>
  );
}
