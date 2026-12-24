import { randomBytes } from "node:crypto";
import { createLab } from "./server.mjs";

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid PORT");
const password = randomBytes(18).toString("base64url");
const server = await createLab({ password });
server.listen(port, "127.0.0.1", () => {
  console.log("Local lab: http://127.0.0.1:" + server.address().port);
  console.log("Username: student");
  console.log("Temporary password: " + password);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.close(() => process.exit(0)));
