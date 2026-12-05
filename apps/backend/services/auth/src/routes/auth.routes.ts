import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  me,
} from "../controllers/auth.controller.js";
import { createEmployee } from "../controllers/admin.controller.js";
import { authenticate, identifyAdmin } from "../middlewares/auth.middleware.js";

const authRouter = Router();

authRouter.post("/register", register);
authRouter.post("/login", login);
authRouter.post("/refresh", refresh);
authRouter.post("/logout", logout);
authRouter.get("/me", authenticate, me);
// Legacy path kept for backward compatibility; same handler as POST /api/auth/admin/create-employee.
authRouter.post("/create-employee", identifyAdmin, createEmployee);

export default authRouter;
