import { Navigate, Route, Routes } from "react-router-dom";

import AIAssistant from "./components/AIAssistant";
import Navbar from "./components/Navbar";
import ProtectedRoute from "./components/ProtectedRoute";
import Dashboard from "./pages/Dashboard";
import DocumentDetail from "./pages/DocumentDetail";
import Documents from "./pages/Documents";
import Items from "./pages/Items";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ReportMonth from "./pages/ReportMonth";
import Replies from "./pages/Replies";
import Search from "./pages/Search";
import Settings from "./pages/Settings";
import Upload from "./pages/Upload";
import UtilityAccounts from "./pages/UtilityAccounts";

function ProtectedLayout({ children }) {
  return (
    <ProtectedRoute>
      <div className="app-shell">
        <Navbar />
        <main className="app-main">{children}</main>
        <AIAssistant />
      </div>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedLayout>
            <Dashboard />
          </ProtectedLayout>
        }
      />
      <Route
        path="/upload"
        element={
          <ProtectedLayout>
            <Upload />
          </ProtectedLayout>
        }
      />
      <Route
        path="/documents"
        element={
          <ProtectedLayout>
            <Documents />
          </ProtectedLayout>
        }
      />
      <Route
        path="/documents/:id"
        element={
          <ProtectedLayout>
            <DocumentDetail />
          </ProtectedLayout>
        }
      />
      <Route
        path="/items"
        element={
          <ProtectedLayout>
            <Items />
          </ProtectedLayout>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedLayout>
            <Settings />
          </ProtectedLayout>
        }
      />
      <Route
        path="/replies"
        element={
          <ProtectedLayout>
            <Replies />
          </ProtectedLayout>
        }
      />
      <Route
        path="/search"
        element={
          <ProtectedLayout>
            <Search />
          </ProtectedLayout>
        }
      />
      <Route
        path="/utility"
        element={
          <ProtectedLayout>
            <UtilityAccounts />
          </ProtectedLayout>
        }
      />
      <Route
        path="/reports/:month"
        element={
          <ProtectedLayout>
            <ReportMonth />
          </ProtectedLayout>
        }
      />

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
