import http from "http";
import { createApp } from "./app.js";
import { config, validateProductionConfig } from "./config.js";
import { initSocket } from "./socket.js";
import { prisma } from "./db.js";

validateProductionConfig();
const app = createApp();
const server = http.createServer(app);
initSocket(server);

server.listen(config.port, () => {
  console.log(`Naveen Restaurant API listening on http://localhost:${config.port}`);
});

async function shutdown() {
  await prisma.$disconnect();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
