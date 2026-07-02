import express from "express";
import cors from "cors";
import { readFileSync } from "fs";
import path from "path";
import swaggerUi from "swagger-ui-express";
import { parse as parseYaml } from "yaml";
import { appConfig } from "@/appConfig.js";
import { errorHandler } from "./middleware/error.handler.js";
import apiRouter from "./routes/index.js";
import { createServer } from 'http';
import { wsService } from './services/ws.service.js';

const app = express();
const httpServer = createServer(app);

app.use(
  cors({
    origin: process.env.CLIENT_URL ?? "http://localhost:5173",
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json());

// Интерактивная документация API (Swagger UI) на /api/docs.
// Спека лежит в openapi.yaml в корне сервиса (cwd: server/ в dev, /app в Docker).
try {
  const openApiDocument = parseYaml(
    readFileSync(path.resolve(process.cwd(), "openapi.yaml"), "utf-8"),
  );
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));
  console.log("Swagger UI доступен на /api/docs");
} catch (error) {
  console.warn("Не удалось загрузить openapi.yaml, Swagger UI отключён:", error);
}

app.use('/api', apiRouter);

app.use(errorHandler);

wsService.init(httpServer);

httpServer.listen(appConfig.port, () => {
  console.log(`Server started on port - ${appConfig.port}`);
}).on('error', (error) => {
  console.log(`Failed to start server: ${error}`);
});
