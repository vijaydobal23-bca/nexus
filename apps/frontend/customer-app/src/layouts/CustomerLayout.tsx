import React, { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  Bell,
  Building2,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Search,
  Users,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { getInitials } from "../utils/format";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/accounts", label: "My Accounts", icon: Landmark },
  { to: "/payments", label: "Send Money", icon: ArrowLeftRight },
  { to: "/transactions", label: "Transactions", icon: History },
  { to: "/beneficiaries", label: "Beneficiaries", icon: Users },
];

export function CustomerLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F3FA] text-[#281235]">
      {/* PhonePe Royal Purple Top Bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between px-4 sm:px-6 py-3 bg-[#5F259F] text-white shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center">
            <Building2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight block leading-none">
              Nexus Bank
            </span>
            <span className="text-[11px] text-white/75 font-medium">
              Instant Digital Banking
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchQuery.trim()) {
                navigate(`/transactions?q=${encodeURIComponent(searchQuery.trim())}`);
              }
            }}
            className="hidden md:flex items-center bg-white/15 hover:bg-white/20 transition-colors rounded-full px-3.5 py-1.5 w-64"
          >
            <Search className="w-4 h-4 text-white/80 mr-2 shrink-0" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search transactions, payees..."
              className="bg-transparent text-sm text-white placeholder-white/70 focus:outline-none w-full"
            />
          </form>

          <button
            type="button"
            aria-label="Notifications"
            className="relative p-2 rounded-full hover:bg-white/15 transition-colors"
          >
            <Bell className="w-5 h-5 text-white" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
          </button>

          <div className="flex items-center gap-2.5 bg-white/15 rounded-full pl-1.5 pr-3 py-1">
            <div className="w-7 h-7 rounded-full bg-white text-[#5F259F] text-xs font-bold flex items-center justify-center">
              {getInitials(user?.name || "NB")}
            </div>
            <div className="hidden sm:block text-left leading-tight">
              <p className="text-xs font-semibold">{user?.name || "Customer"}</p>
              <p className="text-[10px] text-white/75 uppercase">{user?.role}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Logout"
            className="p-2 rounded-full hover:bg-white/15 transition-colors"
          >
            <LogOut className="w-4 h-4 text-white" />
          </button>
        </div>
      </header>

      <div className="flex flex-1 max-w-[1360px] w-full mx-auto">
        {/* Left Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 p-4 gap-1.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all ${
                  isActive
                    ? "bg-[#5F259F] text-white shadow-md shadow-[#5F259F]/20"
                    : "text-[#4B4452] hover:bg-white hover:text-[#5F259F]"
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </NavLink>
          ))}
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 min-w-0">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E6DFEF] flex justify-around py-2 px-1">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[11px] font-semibold ${
                isActive ? "text-[#5F259F]" : "text-[#7C7483]"
              }`
            }
          >
            <Icon className="w-4 h-4" />
            <span>{label.split(" ").pop()}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
