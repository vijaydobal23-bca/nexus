import { Router } from "express";
import {
  createEmployee,
  disableEmployee,
  listEmployees,
  listUsers,
} from "../controllers/admin.controller.js";
import { identifyAdmin } from "../middlewares/auth.middleware.js";

const adminRouter = Router();

adminRouter.use(identifyAdmin);

adminRouter.post("/create-employee", createEmployee);
adminRouter.post("/employees", createEmployee);
adminRouter.get("/employees", listEmployees);
adminRouter.get("/users", listUsers);
adminRouter.delete("/employees/:id", disableEmployee);

export default adminRouter;
