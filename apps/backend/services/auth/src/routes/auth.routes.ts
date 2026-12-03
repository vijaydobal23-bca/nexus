import { Router } from "express";
import {
  register,
  login,
  refresh,
  logout,
  me,
  createEmployee,
} from "../controllers/auth.controller.js";
import { authenticate, identifyAdmin } from "../middlewares/auth.middleware.js";

const authRouter = Router();

authRouter.post("/register", register);
authRouter.post("/login", login);
authRouter.post("/refresh", refresh);
authRouter.post("/logout", logout);
authRouter.get("/me", authenticate, me);
authRouter.post("/create-employee", identifyAdmin, createEmployee);
authRouter.get("/user-details",)

export default authRouter;
