import { Bell, Search, Menu, LayoutDashboard, Mail as MailIcon, FileText, UploadCloud, Package, Zap, Fuel, Pill, ShoppingCart, MessageSquare, Settings as SettingsIcon, LogOut } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NavLink, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTimePK } from "@/lib/format";
import { listNotifications, markNotificationRead, markNotificationsReadAll } from "@/lib/services";
import type { AppNotification } from "@/lib/services";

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
  { name: "Settings", href: "/settings", icon: SettingsIcon },
];

export function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const initials = (user?.full_name || user?.email || "U")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    let cancelled = false;

    async function loadUnread() {
      try {
        const payload = await listNotifications(1, 20);
        if (!cancelled) {
          setNotifications(payload.items);
          setUnreadCount(payload.unread_count);
        }
      } catch {
        if (!cancelled) {
          setNotifications([]);
          setUnreadCount(0);
        }
      }
    }

    loadUnread();
    const interval = window.setInterval(loadUnread, 30000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  function notificationTarget(type: AppNotification["type"]) {
    if (type === "utility_new_bill" || type === "utility_overdue" || type === "budget_alert") {
      return "/utility";
    }
    if (type === "medication_refill") {
      return "/medications";
    }
    if (type === "reminder") {
      return "/items";
    }
    return "/dashboard";
  }

  async function handleNotificationClick(entry: AppNotification) {
    try {
      if (!entry.read_at) {
        await markNotificationRead(entry.id);
        setNotifications((prev) =>
          prev.map((notification) =>
            notification.id === entry.id ? { ...notification, read_at: new Date().toISOString() } : notification
          )
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch {
      // Ignore read-mark failure and still navigate.
    }

    navigate(notificationTarget(entry.type));
  }

  async function handleMarkAllRead() {
    try {
      await markNotificationsReadAll();
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((notification) => ({ ...notification, read_at: now })));
      setUnreadCount(0);
    } catch {
      // Ignore mark-all failures to avoid noisy header errors.
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <header className="h-16 border-b bg-background/50 backdrop-blur-xl sticky top-0 z-30 flex items-center justify-between px-4 md:px-6">
      <div className="flex items-center gap-4 flex-1">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="md:hidden">
              <Menu className="w-5 h-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-64 p-0">
            <div className="p-6 flex items-center gap-3 border-b">
              <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center">
                <Zap className="w-5 h-5 text-primary-foreground" />
              </div>
              <span className="font-semibold text-lg tracking-tight">LifeSync AI</span>
            </div>
            <div className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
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
          </SheetContent>
        </Sheet>

        <form className="relative w-full max-w-md hidden md:block" onSubmit={handleSearchSubmit}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search documents, items, or utilities..."
            className="pl-9 pr-10 bg-secondary/50 border-none focus-visible:ring-1 rounded-full h-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </form>
      </div>
      
      <div className="flex items-center gap-2 md:gap-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative rounded-full">
              <Bell className="w-5 h-5 text-muted-foreground" />
              {unreadCount > 0 ? (
                <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground flex items-center justify-center">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between gap-2 px-2">
              <span>Notifications</span>
              {unreadCount > 0 ? (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={handleMarkAllRead}>
                  Read all
                </Button>
              ) : null}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <div className="px-3 py-4 text-sm text-muted-foreground">No notifications yet.</div>
            ) : (
              notifications.map((entry) => (
                <DropdownMenuItem key={entry.id} onClick={() => handleNotificationClick(entry)} className="items-start py-2">
                  <div className="flex w-full items-start gap-2">
                    {entry.read_at ? <span className="mt-1.5 h-2 w-2 rounded-full bg-transparent" /> : <span className="mt-1.5 h-2 w-2 rounded-full bg-blue-500" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{entry.title}</p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{entry.body}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">{formatDateTimePK(entry.created_at)}</p>
                    </div>
                  </div>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="h-8 w-[1px] bg-border mx-1 hidden md:block" />
        <Avatar className="w-8 h-8 border cursor-pointer hover:opacity-80 transition-opacity" title={user?.email || "User"}>
          <AvatarImage src="" />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <Button variant="ghost" size="icon" className="rounded-full" onClick={handleLogout}>
          <LogOut className="w-4 h-4" />
        </Button>
      </div>
    </header>
  );
}
