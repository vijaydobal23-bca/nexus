import React from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  Building2,
  ClipboardCheck,
  History,
  LayoutDashboard,
  LogOut,
  Search,
  UserCog,
  Users,
} from "lucide-react";
import { useStaffAuth } from "../hooks/useStaffAuth";
import { getInitials } from "../utils/format";

const STAFF_NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true, adminOnly: false },
  { to: "/account-requests", label: "Account Requests", icon: ClipboardCheck, adminOnly: false },
  { to: "/employees", label: "Employee Management", icon: UserCog, adminOnly: true },
  { to: "/deposits", label: "Cash Deposits", icon: ArrowDownToLine, adminOnly: false },
  { to: "/withdrawals", label: "Withdrawals", icon: ArrowUpFromLine, adminOnly: false },
  { to: "/customers", label: "Customers", icon: Users, adminOnly: false },
  { to: "/transactions", label: "Audit & Transactions", icon: History, adminOnly: false },
];

export function StaffLayout() {
  const { user, isAdmin, logout } = useStaffAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen flex bg-[#F5F3FA] text-[#281235]">
      {/* Deep Royal Purple Persistent Sidebar */}
      <aside className="hidden lg:flex flex-col w-68 shrink-0 bg-[#5F259F] text-white p-5">
        <div className="flex items-center gap-3 pb-6 border-b border-white/15">
          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
            <Building2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-display text-lg font-extrabold leading-tight">Nexus Bank</h1>
            <p className="text-[11px] text-white/75">Staff & Admin Portal</p>
          </div>
        </div>

        <nav className="flex-1 py-5 space-y-1.5">
          {STAFF_NAV.filter((item) => !item.adminOnly || isAdmin).map(
            ({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? "bg-white text-[#5F259F] shadow-sm"
                      : "text-white/85 hover:bg-white/15 hover:text-white"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            )
          )}
        </nav>

        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-semibold transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-[#EFEBF5] px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="lg:hidden w-8 h-8 rounded-lg bg-[#5F259F] text-white flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="hidden sm:flex items-center bg-[#F5F3FA] rounded-full px-3.5 py-1.5 w-72">
              <Search className="w-4 h-4 text-[#7C7483] mr-2" />
              <input
                type="text"
                placeholder="Search customer, A/C number, request..."
                className="bg-transparent text-xs text-[#281235] placeholder-[#7C7483] focus:outline-none w-full"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Notifications"
              className="relative p-2 rounded-full hover:bg-[#F5F3FA] text-[#4B4452]"
            >
              <Bell className="w-5 h-5" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#5F259F]" />
            </button>

            <div className="flex items-center gap-2.5 bg-[#F5F3FA] rounded-full pl-1.5 pr-3 py-1">
              <div className="w-7 h-7 rounded-full bg-[#5F259F] text-white text-xs font-bold flex items-center justify-center">
                {getInitials(user?.name || "AD")}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-semibold">{user?.name}</p>
                <p className="text-[10px] font-bold uppercase text-[#5F259F]">
                  {user?.role === "manager" ? "ADMIN" : "EMPLOYEE"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden p-2 rounded-lg text-[#5F259F]"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
