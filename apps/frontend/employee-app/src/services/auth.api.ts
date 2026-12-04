import apiClient from "./api-client";
import { StaffUser } from "../types";

export const authApi = {
  async login(payload: { email: string; password: string }): Promise<StaffUser> {
    const { data } = await apiClient.post("/auth/login", payload);
    const u = data.user;
    if (u.role !== "manager" && u.role !== "employee") {
      await apiClient.post("/auth/logout");
      throw new Error("Access denied: Staff or Admin credentials required");
    }
    return {
      id: u.id || u._id,
      _id: u._id,
      name: u.name,
      email: u.email,
      role: u.role,
    };
  },

  async logout(): Promise<void> {
    await apiClient.post("/auth/logout");
  },

  async me(): Promise<StaffUser> {
    const { data } = await apiClient.get("/auth/me");
    const u = data.user;
    return {
      id: u.id || u._id,
      _id: u._id,
      name: u.name,
      email: u.email,
      role: u.role,
    };
  },
};
