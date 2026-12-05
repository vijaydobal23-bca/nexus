import { Router } from "express";
import { validate } from "@nexus/common";
import {
  createEmployee,
  disableEmployee,
  listEmployees,
  listUsers,
} from "../controllers/admin.controller.js";
import { identifyAdmin } from "../middlewares/auth.middleware.js";
import { createEmployeeSchema, listQuery, objectIdParam } from "../validation/auth.schemas.js";

const adminRouter = Router();

// Every admin route: valid access token AND the manager (admin) role.
adminRouter.use(identifyAdmin);

adminRouter.post("/create-employee", validate({ body: createEmployeeSchema }), createEmployee);
adminRouter.post("/employees", validate({ body: createEmployeeSchema }), createEmployee);
adminRouter.get("/employees", validate({ query: listQuery }), listEmployees);
adminRouter.get("/users", validate({ query: listQuery }), listUsers);
adminRouter.delete("/employees/:id", validate({ params: objectIdParam }), disableEmployee);

export default adminRouter;
