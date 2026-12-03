import express from "express";
import cookieParser from "cookie-parser";
import accountRouter from "./routes/account.routes.js";
import adminRouter from "./routes/admin.routes.js";

const app = express();

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (_req, res) => {
  res.send("Account Service Running");
});

app.use("/api/account/admin", adminRouter);
app.use("/api/account", accountRouter);

export default app;
