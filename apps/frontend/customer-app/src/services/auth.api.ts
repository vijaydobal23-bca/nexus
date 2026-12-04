import apiClient from "./api-client";
import { User } from "../types";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export const authApi = {
  async register(payload: RegisterPayload): Promise<{ message: string; user: User }> {
    const { data } = await apiClient.post("/auth/register", payload);
    return data;
  },

  async login(payload: LoginPayload): Promise<{ message: string; accessToken: string; user: User }> {
    const { data } = await apiClient.post("/auth/login", payload);
    return data;
  },

  async logout(): Promise<void> {
    await apiClient.post("/auth/logout");
  },

  async me(): Promise<User> {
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
