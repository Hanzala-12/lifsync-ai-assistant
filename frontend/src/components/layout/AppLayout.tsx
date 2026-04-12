import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { AIAssistant } from "../AIAssistant";
import { cn } from "@/lib/utils";

export function AppLayout() {
  const location = useLocation();
  const isMailRoute = location.pathname.startsWith("/mail");

  return (
    <div className="flex min-h-screen bg-background text-foreground selection:bg-primary/20">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Header />
        <main className={cn(
          "flex-1 overflow-y-auto w-full",
          !isMailRoute && "p-6 md:p-8"
        )}>
          <div className={cn("w-full mx-auto", !isMailRoute && "max-w-6xl")}>
            <Outlet />
          </div>
        </main>
      </div>
      <AIAssistant />
    </div>
  );
}
