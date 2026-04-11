import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import { registerUser } from "../api/auth";

const registerSchema = z.object({
  full_name: z.string().min(2, "Name is required"),
  email: z.string().email("Enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export default function Register() {
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values) => {
    try {
      setIsSubmitting(true);
      await registerUser(values);
      toast.success("Account created successfully");
      navigate("/login", { replace: true });
    } catch (error) {
      const backendDetail = error?.response?.data?.detail;
      const message = backendDetail || error?.message || "Registration failed";
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-shell flex min-h-screen items-center justify-center p-4">
      <div className="surface-card auth-card w-full max-w-md p-6">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Create LifeSync Account</h1>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)}>
          <div>
            <input
              className="w-full"
              type="text"
              placeholder="Full name"
              {...register("full_name")}
            />
            {errors.full_name && <p className="mt-1 text-sm text-red-600">{errors.full_name.message}</p>}
          </div>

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
            {isSubmitting ? "Creating account..." : "Register"}
          </button>
        </form>

        <p className="mt-4 text-sm muted">
          Already have an account? <Link className="font-semibold text-[var(--color-accent)]" to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
