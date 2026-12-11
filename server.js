require("dotenv").config();

const path = require("path");
const express = require("express");
const connectDatabase = require("./src/config/database");
const routes = require("./src/routes");
const paths = require("./src/utils/routePaths");
const errorMiddleware = require("./src/middleware/errorMiddleware");

const app = express();

app.set("trust proxy", 1);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "src", "views"));

// Cho phép payload lớn hơn (tối đa 25MB) riêng cho endpoint nộp hồ sơ KYC (nhiều ảnh/PDF)
app.use(paths.organizer.verification, express.json({ limit: "25mb" }));
// Cho phép gửi nhiều ảnh minh chứng quyên góp (tối đa 10MB)
app.use("/api/volunteer", express.json({ limit: "10mb" }));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use("/uploads/images", express.static(path.join(__dirname, "uploads", "images")));
app.use(express.static(path.join(__dirname, "public")));
app.get("/favicon.ico", (req, res) => res.redirect(302, "/favicon.svg"));

app.use("/", routes);
app.use(errorMiddleware.notFound);
app.use(errorMiddleware.handleError);

const PORT = Number(process.env.PORT) || 3000;

async function connectWithRetry() {
  try {
    await connectDatabase();
  } catch (error) {
    console.warn(`MongoDB chưa kết nối: ${error.message}`);
    setTimeout(connectWithRetry, 10000).unref();
  }
}

async function startServer() {
  await connectWithRetry();

  app.listen(PORT, () => {
    console.log(`V-Connect đang chạy tại http://localhost:${PORT}`);
  });
}

startServer();
