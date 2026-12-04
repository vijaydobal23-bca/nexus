import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useStaffAuth } from "../hooks/useStaffAuth";
import { StaffLayout } from "../layouts/StaffLayout";
import {
  AccountRequestsPage,
  AuditTransactionsPage,
  CustomersPage,
  DepositsPage,
  EmployeesPage,
  OverviewPage,
  StaffLoginPage,
  WithdrawalsPage,
} from "../pages/PortalPages";

function ProtectedStaffRoute({
  children,
  requireAdmin = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
}) {
  const { user, loading, isAdmin } = useStaffAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F3FA] text-sm font-medium text-[#5F259F]">
        Verifying staff session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (requireAdmin && !isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function PortalRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<StaffLoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedStaffRoute>
            <StaffLayout />
          </ProtectedStaffRoute>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="account-requests" element={<AccountRequestsPage />} />
        <Route
          path="employees"
          element={
            <ProtectedStaffRoute requireAdmin>
              <EmployeesPage />
            </ProtectedStaffRoute>
          }
        />
        <Route path="deposits" element={<DepositsPage />} />
        <Route path="withdrawals" element={<WithdrawalsPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="transactions" element={<AuditTransactionsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
