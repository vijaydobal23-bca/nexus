import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Building2, Lock, Mail, User as UserIcon } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { getErrorMessage } from "../../utils/format";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        await login({ email, password });
        navigate("/");
      } else {
        await register({ name, email, password });
        setSuccess("Account registered! Redirecting to login...");
        setTimeout(() => navigate("/login"), 900);
      }
    } catch (err) {
      setError(getErrorMessage(err, "Authentication failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F3FA] px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#896D96]/15 phonepe-card-shadow overflow-hidden">
        <div className="phonepe-gradient px-6 py-7 text-white">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold">Nexus Bank</h1>
              <p className="text-xs text-white/80">Fast, secure payments & banking</p>
            </div>
          </div>
          <h2 className="font-display text-2xl font-bold">
            {mode === "login" ? "Welcome back" : "Create your account"}
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
              {success}
            </div>
          )}

          {mode === "register" && (
            <div>
              <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#7C7483] absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#7C7483] absolute left-3.5 top-3.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#7C7483] absolute left-3.5 top-3.5" />
              <input
                type="password"
                required
                minLength={mode === "register" ? 8 : undefined}
                maxLength={72}
                pattern={mode === "register" ? "(?=.*[A-Za-z])(?=.*\\d).{8,72}" : undefined}
                title={mode === "register" ? "8-72 characters with at least one letter and one number" : undefined}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "8+ characters, a letter and a number" : "Your password"}
                className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] disabled:opacity-60 text-white font-semibold text-sm transition-colors"
          >
            {submitting
              ? "Please wait..."
              : mode === "login"
                ? "Sign In"
                : "Register Customer Account"}
          </button>

          <p className="text-center text-xs text-[#4B4452] pt-2">
            {mode === "login" ? (
              <>
                New to Nexus Bank?{" "}
                <Link to="/register" className="text-[#5F259F] font-semibold hover:underline">
                  Create account
                </Link>
              </>
            ) : (
              <>
                Already registered?{" "}
                <Link to="/login" className="text-[#5F259F] font-semibold hover:underline">
                  Sign in
                </Link>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
