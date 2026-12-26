/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Routes, Route, Navigate } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { Dashboard } from "./pages/Dashboard";
import { Documents } from "./pages/Documents";
import { Upload } from "./pages/Upload";
import { Items } from "./pages/Items";
import { UtilityAccounts } from "./pages/UtilityAccounts";
import { FuelPage } from "./pages/FuelPage";
import { MedicationPage } from "./pages/MedicationPage";
import { Groceries } from "./pages/Groceries";
import { Search } from "./pages/Search";
import { Settings } from "./pages/Settings";
import { DocumentDetail } from "./pages/DocumentDetail";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/documents/:id" element={<DocumentDetail />} />
        <Route path="/upload" element={<Upload />} />
        <Route path="/items" element={<Items />} />
        <Route path="/utility" element={<UtilityAccounts />} />
        <Route path="/fuel" element={<FuelPage />} />
        <Route path="/medications" element={<MedicationPage />} />
        <Route path="/groceries" element={<Groceries />} />
        <Route path="/search" element={<Search />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

