import express from "express";
import cookieParser from "cookie-parser";
import adminRouter from "./routes/admin.routes.js";
import employeeRouter from "./routes/employee.routes.js";

const app = express();

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (_req, res) => {
  res.send("Admin & Employee Service Running");
});

app.use("/api/admin/employee", employeeRouter);
app.use("/api/admin", adminRouter);

export default app;
