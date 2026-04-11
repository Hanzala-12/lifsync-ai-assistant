import { Navigate } from "react-router-dom";

import LoadingSpinner from "./LoadingSpinner";
import { useAuth } from "../hooks/useAuth";

export default function ProtectedRoute({ children }) {
  const { token, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingSpinner label="Checking session..." />;
  }

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
