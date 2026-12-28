import { clearShared } from "@/lib/saveFile";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Toaster } from "sonner";
import App from "./App.tsx";
import { startTranslating } from "../lib/translate";
import "./index.css";
import { applyAccent } from "./ui/theme";

applyAccent();
void clearShared();

startTranslating();
createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    <App />
    <Toaster position="top-center" theme="dark" duration={3000} toastOptions={{ style: { fontFamily: "var(--font-sans)", fontSize: "0.95rem" } }} offset={{ top: "calc(var(--safe-t) + 8px)" }} mobileOffset={{ top: "calc(var(--safe-t) + 8px)" }} />
  </BrowserRouter>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  });
}
