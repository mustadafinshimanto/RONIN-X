import net from "node:net";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const server = net.createServer((socket) => {
  console.log("Client connected from:", socket.remoteAddress);

  // Spawn the new RONIN-X with tsx/esm import
  const ronin = spawn("node", ["--import", "tsx/esm", path.join(__dirname, "index.tsx")], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, FORCE_COLOR: "1", TERM: "xterm-256color" },
  });

  socket.pipe(ronin.stdin);
  ronin.stdout.pipe(socket);
  ronin.stderr.pipe(socket);

  ronin.on("close", () => {
    console.log("RONIN process closed");
    socket.end();
  });

  socket.on("error", (err) => {
    console.error("Socket error:", err);
    ronin.kill();
  });

  socket.on("close", () => {
    console.log("Socket connection closed");
    ronin.kill();
  });
});

const PORT = 2222;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`RONIN-X Remote Listener active on port ${PORT}...`);
});
