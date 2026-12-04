import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, Mail, ShieldCheck } from "lucide-react";
import { useStaffAuth } from "../../hooks/useStaffAuth";
import { getErrorMessage } from "../../utils/format";

export function StaffLoginForm() {
  const { login } = useStaffAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login({ email, password });
      navigate("/");
    } catch (err) {
      setError(getErrorMessage(err, "Login failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F3FA] px-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#896D96]/15 phonepe-card-shadow overflow-hidden">
        <div className="phonepe-gradient p-7 text-white">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold">Nexus Bank</h1>
              <p className="text-xs text-white/80">Staff & Admin Operations Portal</p>
            </div>
          </div>
          <h2 className="font-display text-2xl font-bold">Staff Sign In</h2>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#4B4452] mb-1.5">
              Staff Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#7C7483] absolute left-3.5 top-3.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@nexusbank.in"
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
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] disabled:opacity-60 text-white font-semibold text-sm transition-colors"
          >
            {submitting ? "Verifying..." : "Sign In to Portal"}
          </button>
        </form>
      </div>
    </div>
  );
}
