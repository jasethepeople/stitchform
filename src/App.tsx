import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import Stitchform from "./pages/stitchform";
const ScanPatternPage = lazy(() => import("./pages/scan-pattern"));
const DesignKitDemo = lazy(() => import("./pages/_design"));
import { ThemeProvider } from "@/components/theme-provider";

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/_design" element={<Suspense fallback={<div className="p-8 text-muted-foreground">Loading design kit…</div>}><DesignKitDemo /></Suspense>} />
          <Route path="/scan" element={<Suspense fallback={<main className="stitchform-app scan-loading"><p>Loading the printed-pattern scanner…</p></main>}><ScanPatternPage /></Suspense>} />
          <Route path="/" element={<Stitchform />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
