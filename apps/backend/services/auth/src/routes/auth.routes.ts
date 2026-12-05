import { Router } from "express";
import { validate } from "@nexus/common";
import {
  register,
  login,
  refresh,
  logout,
  me,
} from "../controllers/auth.controller.js";
import { createEmployee } from "../controllers/admin.controller.js";
import { authenticate, identifyAdmin } from "../middlewares/auth.middleware.js";
import { createEmployeeSchema, loginSchema, registerSchema } from "../validation/auth.schemas.js";

const authRouter = Router();

// Public: credentials or the refresh cookie are the proof of identity.
authRouter.post("/register", validate({ body: registerSchema }), register);
authRouter.post("/login", validate({ body: loginSchema }), login);
authRouter.post("/refresh", refresh);
authRouter.post("/logout", logout);

// Protected.
authRouter.get("/me", authenticate, me);
// Legacy path kept for backward compatibility; same handler as POST /api/auth/admin/create-employee.
authRouter.post("/create-employee", identifyAdmin, validate({ body: createEmployeeSchema }), createEmployee);

export default authRouter;
