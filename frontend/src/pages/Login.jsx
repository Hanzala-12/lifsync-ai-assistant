import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import { loginUser } from "../api/auth";
import { useAuth } from "../hooks/useAuth";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values) => {
    try {
      setIsSubmitting(true);
      const response = await loginUser(values);
      login(response.access_token);
      toast.success("Welcome back");
      navigate("/dashboard", { replace: true });
    } catch (error) {
      const detail = error?.response?.data?.detail;
      const message = detail || (error?.code === "ERR_NETWORK"
        ? "Cannot reach backend API at http://localhost:8000"
        : "Login failed");
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-shell flex min-h-screen items-center justify-center p-4">
      <div className="surface-card auth-card w-full max-w-md p-6">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">LifeSync Login</h1>
        <p className="mt-1 text-sm muted">Sign in to manage your life admin.</p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <div>
            <input
              className="w-full"
              type="email"
              placeholder="Email"
              {...register("email")}
            />
            {errors.email && <p className="mt-1 text-sm text-red-600">{errors.email.message}</p>}
          </div>

          <div>
            <input
              className="w-full"
              type="password"
              placeholder="Password"
              {...register("password")}
            />
            {errors.password && <p className="mt-1 text-sm text-red-600">{errors.password.message}</p>}
          </div>

          <button
            className="btn-primary w-full font-semibold"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="mt-4 text-sm muted">
          New to LifeSync? <Link className="font-semibold text-[var(--color-accent)]" to="/register">Create account</Link>
        </p>
      </div>
    </div>
  );
}
