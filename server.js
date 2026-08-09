const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const os = require("os");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  // Render supports both long-polling and WebSockets. Keeping polling enabled
  // also makes room creation/reconnection work on networks that block WebSockets.
  transports: ["polling", "websocket"],
  pingTimeout: 20000,
  pingInterval: 25000,
});
app.use(express.static(path.join(__dirname, "public")));

// Explicit root route: prevents a hosting/proxy configuration from returning
// 404 even when the static middleware is otherwise healthy.
app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Simple health endpoint for Render (and other hosts/load balancers).
app.get("/health", (_req, res) => res.status(200).json({ ok: true, service: "hall-bingo" }));

const rooms = {};
const MIN_BOARD_SIZE = 5;
const MAX_BOARD_SIZE = 10;

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do { code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join(""); }
  while (rooms[code]);
  return code;
}

function makeCard(size) {
  const deck = Array.from({ length: size * size }, (_, i) => i + 1);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return Array.from({ length: size }, (_, r) => deck.slice(r * size, r * size + size));
}

function validCard(card, size) {
  return Array.isArray(card) && card.length === size &&
    card.every(row => Array.isArray(row) && row.length === size) &&
    [...card.flat()].sort((a,b) => a-b).every((n, i) => n === i + 1);
}

function getCompletedLines(card, marked) {
  const size = card.length;
  const done = [];
  const isMarked = (r,c) => marked.has(card[r][c]);
  for (let r=0;r<size;r++) if (card[r].every((_value, c) => isMarked(r,c))) done.push(`r${r}`);
  for (let c=0;c<size;c++) if (Array.from({ length: size }, (_, r) => r).every(r=>isMarked(r,c))) done.push(`c${c}`);
  if (Array.from({ length: size }, (_, i) => i).every(i=>isMarked(i,i))) done.push("d1");
  if (Array.from({ length: size }, (_, i) => i).every(i=>isMarked(i,size - 1 - i))) done.push("d2");
  return done;
}

function activeOrder(room) {
  return room.order.filter(id => room.players[id] && !room.players[id].wonRound && !room.players[id].lostRound);
}

function currentTurnId(room) {
  const active = activeOrder(room);
  if (!active.length) return null;
  return active[room.turnIndex % active.length];
}

function allReady(room) {
  return room.order.length > 0 && room.order.every(id => room.players[id] && room.players[id].ready);
}

function startRoundIfReady(room, code) {
  if (room.roundStarted || !allReady(room)) return false;
  room.roundStarted = true;
  room.roundActive = true;
  room.called = [];
  room.turnIndex = room.startingTurnIndex % Math.max(room.order.length, 1);
  io.to(code).emit("game_started");
  return true;
}

function roomSummary(code) {
  const room = rooms[code];
  if (!room) return null;
  return {
    code,
    boardSize: room.boardSize,
    called: room.called,
    scoringMode: room.scoringMode,
    roundActive: room.roundActive,
    roundStarted: room.roundStarted,
    hostId: room.hostId,
    turnId: currentTurnId(room),
    players: room.order.filter(id => room.players[id]).map(id => {
      const p = room.players[id];
      return {
        id, name: p.name, wins: p.wins, losses: p.losses, marks: p.marked.size,
        wonRound: p.wonRound, lostRound: p.lostRound, ready: p.ready,
        completedLines: Array.from(p.completedLines),
      };
    }),
  };
}

function makePlayer(name, boardSize) {
  return {
    name: name || "Player",
    card: makeCard(boardSize),
    marked: new Set(),
    completedLines: new Set(),
    wins: 0,
    losses: 0,
    wonRound: false,
    lostRound: false,
    ready: false,
  };
}

io.on("connection", (socket) => {
  socket.on("create_room", ({ hostName, boardSize }, cb) => {
    boardSize = Number(boardSize);
    if (boardSize < MIN_BOARD_SIZE || boardSize > MAX_BOARD_SIZE) boardSize = MIN_BOARD_SIZE;
    const code = makeCode();
    const player = makePlayer(hostName || "Host", boardSize);
    rooms[code] = {
      boardSize,
      hostId: socket.id, order: [socket.id], turnIndex: 0, startingTurnIndex: 0,
      scoringMode: "auto", roundActive: false, roundStarted: false, called: [],
      players: { [socket.id]: player },
    };
    socket.join(code);
    cb({ ok: true, code, card: player.card, boardSize, ready: false, roundStarted: false, joinUrl: getJoinUrl(code, socket.handshake.headers) });
    io.to(code).emit("room_update", roomSummary(code));
  });

  socket.on("join_room", ({ code, name }, cb) => {
    code = (code || "").toUpperCase();
    const room = rooms[code];
    if (!room) return cb({ ok: false, error: "No room with that code." });
    if (room.order.length >= 4) return cb({ ok: false, error: "This room is full. Maximum 4 players allowed." });
    if (room.roundStarted) return cb({ ok: false, error: "This round has already started. Join after the host starts a new round." });

    const player = makePlayer(name || "Player", room.boardSize);
    room.players[socket.id] = player;
    room.order.push(socket.id);
    socket.join(code);
    cb({
      ok: true, code, card: player.card, called: room.called, isHost: room.hostId === socket.id,
      scoringMode: room.scoringMode, ready: false, roundStarted: room.roundStarted,
      boardSize: room.boardSize,
      joinUrl: getJoinUrl(code, socket.handshake.headers),
    });
    io.to(code).emit("room_update", roomSummary(code));
  });

  socket.on("set_card", ({ code, card }) => {
    const room = rooms[code];
    const player = room && room.players[socket.id];
    if (!room || !player || room.roundStarted || room.called.length) return;
    if (!validCard(card, room.boardSize)) return;
    player.card = card.map(row => row.slice());
    player.ready = true;
    io.to(code).emit("room_update", roomSummary(code));
    if (allReady(room)) {
      startRoundIfReady(room, code);
      io.to(code).emit("room_update", roomSummary(code));
    }
  });

  socket.on("select_number", ({ code, number }) => {
    const room = rooms[code];
    if (!room || !room.roundActive || !room.roundStarted || room.called.length === 0 && !allReady(room)) return;
    const player = room.players[socket.id];
    if (!player || socket.id !== currentTurnId(room)) return;
    if (number < 1 || number > room.boardSize * room.boardSize || room.called.includes(number)) return;

    room.called.push(number);
    const justWon = [];

    Object.entries(room.players).forEach(([id, p]) => {
      if (p.wonRound || p.lostRound) return;
      if (p.card.flat().includes(number)) {
        p.marked.add(number);
        getCompletedLines(p.card, p.marked).forEach(line => p.completedLines.add(line));
        if (p.completedLines.size >= 5) {
          p.wonRound = true;
          p.wins += 1;
          justWon.push({ id, name: p.name });
        }
      }
    });

    if (justWon.length) {
      if (room.scoringMode === "auto") {
        room.roundActive = false;
        Object.values(room.players).forEach(p => {
          if (!p.wonRound) { p.losses += 1; p.lostRound = true; }
        });
        io.to(code).emit("bingo", justWon[0]);
        io.to(code).emit("round_over", { winners: justWon });
      } else {
        justWon.forEach(w => io.to(code).emit("bingo", w));
        const active = activeOrder(room);
        if (!active.length) {
          room.roundActive = false;
          io.to(code).emit("round_over", { winners: justWon });
        } else {
          room.turnIndex = room.turnIndex % active.length;
        }
      }
    } else {
      const active = activeOrder(room);
      if (!active.length) {
        room.roundActive = false;
        io.to(code).emit("round_over", { winners: [] });
      } else {
        room.turnIndex = (room.turnIndex + 1) % active.length;
      }
    }

    io.to(code).emit("number_called", { number, called: room.called, selectedBy: player.name });
    io.to(code).emit("room_update", roomSummary(code));
  });

  socket.on("concede", ({ code }) => {
    const room = rooms[code], player = room && room.players[socket.id];
    if (!room || !player || room.scoringMode !== "free" || !room.roundStarted || player.wonRound || player.lostRound) return;
    player.lostRound = true; player.losses += 1;
    const active = activeOrder(room);
    if (!active.length) {
      room.roundActive = false;
      io.to(code).emit("round_over", { winners: [] });
    } else room.turnIndex = room.turnIndex % active.length;
    io.to(code).emit("room_update", roomSummary(code));
  });

  socket.on("set_scoring_mode", ({ code, mode }) => {
    const room = rooms[code];
    if (!room || socket.id !== room.hostId || room.roundStarted) return;
    if (mode !== "auto" && mode !== "free") return;
    room.scoringMode = mode;
    io.to(code).emit("room_update", roomSummary(code));
  });

  socket.on("new_round", ({ code }) => {
    const room = rooms[code];
    if (!room || socket.id !== room.hostId) return;
    room.called = [];
    room.roundActive = false;
    room.roundStarted = false;
    // Rotate the starting player each new round so everyone gets the first pick.
    room.startingTurnIndex = (room.startingTurnIndex + 1) % Math.max(room.order.length, 1);
    room.turnIndex = room.startingTurnIndex;
    Object.values(room.players).forEach(p => {
      p.card = makeCard(room.boardSize); p.marked = new Set(); p.completedLines = new Set();
      p.wonRound = false; p.lostRound = false; p.ready = false;
    });
    Object.entries(room.players).forEach(([id, p]) => {
      io.to(id).emit("setup_started", { card: p.card });
    });
    io.to(code).emit("game_reset");
    io.to(code).emit("room_update", roomSummary(code));
  });

  socket.on("disconnect", () => {
    for (const code of Object.keys(rooms)) {
      const room = rooms[code];
      if (!room.players[socket.id]) continue;
      delete room.players[socket.id];
      room.order = room.order.filter(id => id !== socket.id);
      if (socket.id === room.hostId) {
        delete rooms[code];
        io.to(code).emit("host_left");
      } else {
        if (room.roundStarted && !room.roundActive) {}
        io.to(code).emit("room_update", roomSummary(code));
      }
    }
  });
});

function localIPs() {
  const nets = os.networkInterfaces(), ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

function getJoinUrl(code, headers = {}) {
  // Render exposes a stable public URL. Use it when deployed so QR codes work
  // from any phone with internet access. Locally, fall back to the LAN address.
  const publicUrl = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL;
  if (publicUrl) return `${publicUrl.replace(/\/$/, "")}/?room=${encodeURIComponent(code)}`;

  const forwardedProto = String(headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const host = headers.host;
  if (host && forwardedProto && forwardedProto !== "http") {
    return `${forwardedProto}://${host}/?room=${encodeURIComponent(code)}`;
  }

  const port = process.env.PORT || 3000;
  const ips = localIPs();
  const privateIp = ips.find(ip => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(ip));
  const ip = privateIp || ips[0];
  return ip ? `http://${ip}:${port}/?room=${encodeURIComponent(code)}` : `/?room=${encodeURIComponent(code)}`;
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`\nHall Bingo is running.`);
  console.log(`  On this machine:  http://localhost:${PORT}`);
  localIPs().forEach(ip => console.log(`  On your network:  http://${ip}:${PORT}`));
  console.log("");
});
