import { clearShared } from "@/lib/saveFile";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App.tsx";
import "./index.css";
import { applyAccent } from "./ui/theme";

applyAccent();
void clearShared();

createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    <App />
    <Toaster position="bottom-center" theme="system" duration={2500} offset={{ bottom: "calc(var(--safe-b) + 76px)" }} mobileOffset={{ bottom: "calc(var(--safe-b) + 76px)" }} />
  </BrowserRouter>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  });
}
