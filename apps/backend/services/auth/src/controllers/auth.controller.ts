import { Request, Response } from "express";
import userModel from "../model/user.model.js";
import { UserRole } from "../types/user.types.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
} from "../utils/token.utils.js";
import {
  REFRESH_COOKIE,
  setRefreshCookie,
  clearRefreshCookie,
  setAccessCookie,
  clearAccessCookie,
} from "../utils/cookie.util.js";

function handleAccountError(error: any, res: Response) {
  if (error.code === 11000) {
    return res.status(409).json({ message: "Email already exists" });
  }
  if (error.name === "ValidationError") {
    return res.status(400).json({ message: error.message });
  }
  return res.status(500).json({ message: "Internal server error" });
}

export const register = async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Name, email and password are required" });
    }

    const exists = await userModel.findOne({ email: String(email).toLowerCase() });
    if (exists) {
      return res.status(409).json({ message: "Email already exists" });
    }

    const user = await userModel.create({ name, email, password });

    return res.status(201).json({
      message: "User registered successfully",
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
    });
  } catch (error: any) {
    return handleAccountError(error, res);
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await userModel
      .findOne({ email: String(email).toLowerCase() })
      .select("+password");

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const payload = { id: user._id.toString(), role: user.role };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);

    await userModel.updateOne({ _id: user._id }, { refreshToken: hashToken(refreshToken) });

    setRefreshCookie(res, refreshToken);
    setAccessCookie(res, accessToken);
    return res.status(200).json({
      message: "Login successful",
      accessToken,
      user: { id: payload.id, name: user.name, email: user.email, role: user.role },
    });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const refresh = async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) {
      return res.status(401).json({ message: "Refresh token missing" });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      return res.status(401).json({ message: "Invalid or expired refresh token" });
    }

    const user = await userModel.findById(decoded.id).select("+refreshToken");

    if (!user || !user.refreshToken || user.refreshToken !== hashToken(token)) {
      // reuse of an old token: revoke the session
      if (user) await userModel.updateOne({ _id: user._id }, { $unset: { refreshToken: 1 } });
      clearRefreshCookie(res);
      clearAccessCookie(res);
      return res.status(401).json({ message: "Refresh token revoked" });
    }

    const payload = { id: user._id.toString(), role: user.role };
    const newAccessToken = signAccessToken(payload);
    const newRefreshToken = signRefreshToken(payload);

    await userModel.updateOne({ _id: user._id }, { refreshToken: hashToken(newRefreshToken) });

    setRefreshCookie(res, newRefreshToken);
    setAccessCookie(res, newAccessToken);
    return res.status(200).json({ accessToken: newAccessToken });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (token) {
      await userModel.updateOne(
        { refreshToken: hashToken(token) },
        { $unset: { refreshToken: 1 } }
      );
    }
    clearRefreshCookie(res);
    clearAccessCookie(res);
    return res.status(200).json({ message: "Logged out" });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const me = async (req: Request, res: Response) => {
  const user = await userModel.findById(req.user!.id);
  if (!user) return res.status(404).json({ message: "User not found" });
  return res.status(200).json({ user });
};


export const createEmployee = async (req: Request, res: Response) => {
  if (req.user?.role !== UserRole.MANAGER) {
    return res.status(403).json({ message: "Forbidden: only admin can create employees" });
  }

  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ message: "Name, email, password and role are required" });
    }

    const targetRole = String(role).toLowerCase() as UserRole;
    if (!Object.values(UserRole).includes(targetRole)) {
      return res.status(400).json({
        message: `Invalid role. Allowed roles: ${Object.values(UserRole).join(", ")}`,
      });
    }

    const normalizedEmail = String(email).toLowerCase();
    const existingUser = await userModel.findOne({ email: normalizedEmail });

    if (existingUser) {
      existingUser.name = name;
      existingUser.password = password;
      existingUser.role = targetRole;
      existingUser.refreshToken = undefined;
      await existingUser.save();

      return res.status(200).json({
        message: "Employee updated successfully",
        user: {
          id: existingUser._id,
          name: existingUser.name,
          email: existingUser.email,
          role: existingUser.role,
        },
      });
    }

    const employee = await userModel.create({
      name,
      email: normalizedEmail,
      password,
      role: targetRole,
    });

    return res.status(201).json({
      message: "Employee created successfully",
      user: {
        id: employee._id,
        name: employee.name,
        email: employee.email,
        role: employee.role,
      },
    });
  } catch (error: any) {
    return handleAccountError(error, res);
  }
};

