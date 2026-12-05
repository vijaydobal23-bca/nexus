import React, { useState } from "react";
import { Trash2, UserCog } from "lucide-react";
import { PanelCard, StatusPill } from "../../components/StatusPill";
import { adminApi } from "../../services/admin.api";
import { StaffUser, UserRole } from "../../types";
import { getErrorMessage, getInitials } from "../../utils/format";

export function UpsertEmployeeCard({ onSaved }: { onSaved: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("employee");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await adminApi.upsertEmployee({ name, email, password, role });
      setFeedback({ type: "ok", text: res.message });
      setName("");
      setEmail("");
      setPassword("");
      await onSaved();
    } catch (err) {
      setFeedback({ type: "err", text: getErrorMessage(err, "Failed to save employee") });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PanelCard className="p-5">
      <div className="flex items-center gap-2.5 mb-4">
        <div className="w-9 h-9 rounded-xl bg-[#5F259F]/10 text-[#5F259F] flex items-center justify-center">
          <UserCog className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-display text-base font-bold">Create Employee</h3>
          <p className="text-[11px] text-[#7C7483]">
            Creates a new staff login. Existing accounts are never modified.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full Name"
          className="w-full h-10 px-3 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Employee Email"
          className="w-full h-10 px-3 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        />
        <input
          type="password"
          required
          minLength={8}
          maxLength={72}
          pattern={"(?=.*[A-Za-z])(?=.*\\d).{8,72}"}
          title="8-72 characters with at least one letter and one number"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (8+ chars, a letter and a number)"
          className="w-full h-10 px-3 rounded-xl border border-[#D8D0E2] text-sm focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
          className="w-full h-10 px-3 rounded-xl border border-[#D8D0E2] text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#5F259F]"
        >
          <option value="employee">employee (Branch Staff)</option>
          <option value="manager">manager (Admin)</option>
        </select>

        {feedback && (
          <div
            className={`p-2.5 rounded-xl text-xs font-medium ${
              feedback.type === "ok"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-rose-50 text-rose-700 border border-rose-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-10 rounded-xl bg-[#5F259F] hover:bg-[#4B1B80] disabled:opacity-50 text-white font-semibold text-sm transition-colors"
        >
          {submitting ? "Creating..." : "Create Employee Account"}
        </button>
      </form>
    </PanelCard>
  );
}

export function EmployeeManagementPanel({
  employees,
  onRefresh,
}: {
  employees: StaffUser[];
  onRefresh: () => Promise<void>;
}) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  const handleDelete = async (emp: StaffUser, id: string) => {
    if (!window.confirm(`Disable ${emp.name}? They will be signed out and unable to log in.`)) {
      return;
    }
    setDeletingId(id);
    setListError(null);
    try {
      await adminApi.deleteEmployee(id);
      await onRefresh();
    } catch (err) {
      setListError(getErrorMessage(err, "Failed to disable employee"));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <PanelCard className="lg:col-span-7 p-5">
        <h2 className="font-display text-lg font-bold mb-4">Active Employees</h2>
        {listError && (
          <div className="mb-3 p-2.5 rounded-xl text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
            {listError}
          </div>
        )}
        {employees.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#7C7483]">No employees found.</p>
        ) : (
          <div className="divide-y divide-[#EFEBF5]">
            {employees.map((emp) => {
              const id = emp._id || emp.id;
              return (
                <div key={id} className="py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#5F259F] text-white text-xs font-bold flex items-center justify-center">
                      {getInitials(emp.name)}
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{emp.name}</p>
                      <p className="text-xs text-[#7C7483]">{emp.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill value={emp.role} />
                    <button
                      type="button"
                      disabled={deletingId === id}
                      onClick={() => handleDelete(emp, id)}
                      className="p-2 rounded-lg text-[#7C7483] hover:text-rose-600 hover:bg-rose-50"
                      title="Disable employee"
                      aria-label={`Disable ${emp.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PanelCard>

      <div className="lg:col-span-5">
        <UpsertEmployeeCard onSaved={onRefresh} />
      </div>
    </div>
  );
}
