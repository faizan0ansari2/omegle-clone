import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";

const app = express();
app.use(cors());
app.get("/", (_req, res) => res.send("Signaling server running"));

const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: "*" } });

const queue = [];
const pairs = new Map();

function tryMatch() {
  while (queue.length >= 2) {
    const a = queue.shift();
    const b = queue.shift();
    pairs.set(a, b);
    pairs.set(b, a);
    io.to(a).emit("matched", { partnerId: b });
    io.to(b).emit("matched", { partnerId: a });
  }
}

io.on("connection", (socket) => {
  console.log("connected:", socket.id);

  socket.on("findPartner", () => {
    if (queue.includes(socket.id) || pairs.has(socket.id)) return;
    queue.push(socket.id);
    tryMatch();
  });

  socket.on("signal", ({ to, data }) => {
    io.to(to).emit("signal", { from: socket.id, data });
  });

  socket.on("next", () => {
    const partner = pairs.get(socket.id);
    if (partner) {
      io.to(partner).emit("partnerLeft");
      pairs.delete(partner);
      pairs.delete(socket.id);
    }
    if (!queue.includes(socket.id)) queue.push(socket.id);
    tryMatch();
  });

  socket.on("disconnect", () => {
    const idx = queue.indexOf(socket.id);
    if (idx !== -1) queue.splice(idx, 1);
    const partner = pairs.get(socket.id);
    if (partner) {
      io.to(partner).emit("partnerLeft");
      pairs.delete(partner);
      pairs.delete(socket.id);
    }
    console.log("disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => console.log("Listening on", PORT));
