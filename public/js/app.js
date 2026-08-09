// ---------- View switching ----------
function showView(id) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}
document.getElementById("door-solo").onclick = () => { showView("view-solo"); if (!soloCard) newSoloCard(); };
document.getElementById("door-multi").onclick = () => showView("view-room-entry");
document.querySelectorAll("[data-back]").forEach((b) => b.onclick = () => showView("view-home"));

// ---------- Shared helpers ----------
const LETTERS = ["B", "I", "N", "G", "O"];
const MIN_BOARD_SIZE = 5;
const MAX_BOARD_SIZE = 10;

function boardCellCount(size) { return size * size; }

function makeCard(size = MIN_BOARD_SIZE) {
  const deck = Array.from({ length: boardCellCount(size) }, (_, i) => i + 1);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return Array.from({ length: size }, (_, r) => deck.slice(r * size, r * size + size));
}

function cloneCard(card) { return card.map((row) => row.slice()); }

function lineIds(card, marked) {
  const size = card.length;
  const ids = [];
  for (let r = 0; r < size; r++) {
    if (card[r].every((value) => marked.has(value))) ids.push(`r${r}`);
  }
  for (let c = 0; c < size; c++) {
    if (Array.from({ length: size }, (_, r) => r).every((r) => marked.has(card[r][c]))) ids.push(`c${c}`);
  }
  if (Array.from({ length: size }, (_, i) => i).every((i) => marked.has(card[i][i]))) ids.push("d1");
  if (Array.from({ length: size }, (_, i) => i).every((i) => marked.has(card[i][size - 1 - i]))) ids.push("d2");
  return ids;
}

function completedLineCount(card, marked, completed = new Set()) {
  return lineIds(card, marked).filter((id) => !completed.has(id)).length;
}

function renderBingoTracker(el, count) {
  if (!el) return;
  el.querySelectorAll("span").forEach((span, i) => span.classList.toggle("lit", i < count));
}

function renderCard(gridEl, card, marked, clickable, onCellClick, setup = false, selectedIndex = null) {
  gridEl.innerHTML = "";
  const size = card.length;
  gridEl.style.setProperty("--grid-size", size);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const index = r * size + c;
      const val = card[r][c];
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.textContent = val;
      if (marked.has(val)) cell.classList.add("marked");
      if (setup) {
        cell.classList.add("setup-cell");
        if (selectedIndex === index) cell.classList.add("selected");
        cell.onclick = () => onCellClick(index);
      } else if (clickable && !marked.has(val)) {
        cell.classList.add("callable");
        cell.onclick = () => onCellClick(val, cell);
      }
      gridEl.appendChild(cell);
    }
  }
}

function renderHistory(el, calledList) {
  el.innerHTML = "";
  calledList.slice().reverse().slice(0, 14).forEach((n) => {
    const chip = document.createElement("div");
    chip.className = "chip";
    chip.textContent = n;
    el.appendChild(chip);
  });
}

// ===================================================================
// SOLO MODE
// ===================================================================
let soloCard = null;
let soloMarked = new Set();
let soloCalled = [];
let soloWins = 0;
let soloLosses = 0;
let soloCompletedLines = new Set();
let soloSetupMode = "random";
let soloManualNext = 1;
let soloStarted = false;
let soloBoardSize = MIN_BOARD_SIZE;

function blankCard(size = soloBoardSize) {
  return Array.from({ length: size }, () => Array(size).fill(null));
}

function isCompleteCard(card) {
  return card && card.length >= MIN_BOARD_SIZE && card.length <= MAX_BOARD_SIZE &&
    card.flat().every((n) => Number.isInteger(n) && n >= 1 && n <= boardCellCount(card.length));
}

function setSetupModeButton(randomId, manualId, mode) {
  document.getElementById(randomId).classList.toggle("active", mode === "random");
  document.getElementById(manualId).classList.toggle("active", mode === "manual");
}

function resetSoloUI() {
  soloStarted = false;
  soloSetupMode = "random";
  soloManualNext = 1;
  soloCompletedLines = new Set();
  document.getElementById("solo-setup").style.display = "block";
  document.getElementById("solo-game").style.display = "none";
  document.getElementById("solo-banner").className = "banner";
  document.getElementById("solo-banner").textContent = "";
  setSetupModeButton("solo-random-mode", "solo-manual-mode", "random");
  document.getElementById("solo-shuffle").style.display = "inline-block";
  document.getElementById("solo-reset-manual").style.display = "none";
  document.getElementById("solo-start").disabled = false;
  document.getElementById("solo-start").textContent = "Ready";
  document.getElementById("solo-selection").textContent = "Random mode: shuffle the card, then press Ready.";
  renderBingoTracker(document.getElementById("solo-bingo-tracker"), 0);
  drawSoloSetup();
}

function newSoloCard() {
  soloCard = makeCard(soloBoardSize);
  soloMarked = new Set();
  soloCalled = [];
  document.getElementById("solo-ball").className = "ball empty";
  document.getElementById("solo-ball").textContent = "—";
  renderHistory(document.getElementById("solo-history"), soloCalled);
  resetSoloUI();
}

function drawSoloSetup() {
  const grid = document.getElementById("solo-setup-grid");
  grid.innerHTML = "";
  grid.style.setProperty("--grid-size", soloBoardSize);
  for (let r = 0; r < soloBoardSize; r++) {
    for (let c = 0; c < soloBoardSize; c++) {
      const index = r * soloBoardSize + c;
      const cell = document.createElement("div");
      const val = soloCard[r][c];
      cell.className = "cell setup-cell";
      cell.textContent = val == null ? "" : val;
      if (soloSetupMode === "manual") {
        cell.classList.add("manual-cell");
        if (val == null && soloManualNext <= boardCellCount(soloBoardSize)) cell.classList.add("next-cell");
        cell.onclick = () => soloManualCellClick(index);
      }
      grid.appendChild(cell);
    }
  }
}

function soloManualCellClick(index) {
  const total = boardCellCount(soloBoardSize);
  if (soloSetupMode !== "manual" || soloManualNext > total) return;
  const r = Math.floor(index / soloBoardSize), c = index % soloBoardSize;
  if (soloCard[r][c] !== null) return;
  soloCard[r][c] = soloManualNext;
  soloManualNext += 1;
  if (soloManualNext > total) {
    document.getElementById("solo-selection").textContent = `All ${total} numbers placed. Press Ready to start.`;
    document.getElementById("solo-start").disabled = false;
  } else {
    document.getElementById("solo-selection").textContent = `Place number ${soloManualNext}: select the next empty box.`;
  }
  drawSoloSetup();
}

function enterSoloManualMode() {
  soloSetupMode = "manual";
  soloCard = blankCard();
  soloManualNext = 1;
  setSetupModeButton("solo-random-mode", "solo-manual-mode", "manual");
  document.getElementById("solo-shuffle").style.display = "none";
  document.getElementById("solo-reset-manual").style.display = "inline-block";
  document.getElementById("solo-start").disabled = true;
  document.getElementById("solo-selection").textContent = "Place number 1: select the first box.";
  drawSoloSetup();
}

function enterSoloRandomMode() {
  soloSetupMode = "random";
  soloCard = makeCard(soloBoardSize);
  soloManualNext = 1;
  setSetupModeButton("solo-random-mode", "solo-manual-mode", "random");
  document.getElementById("solo-shuffle").style.display = "inline-block";
  document.getElementById("solo-reset-manual").style.display = "none";
  document.getElementById("solo-start").disabled = false;
  document.getElementById("solo-selection").textContent = "Random mode: shuffle the card, then press Ready.";
  drawSoloSetup();
}

function startSoloGame() {
  if (!isCompleteCard(soloCard)) return;
  soloStarted = true;
  soloMarked = new Set();
  soloCalled = [];
  soloCompletedLines = new Set();
  document.getElementById("solo-setup").style.display = "none";
  document.getElementById("solo-game").style.display = "block";
  drawSoloGame();
  renderHistory(document.getElementById("solo-history"), soloCalled);
}

function drawSoloGame() {
  renderCard(document.getElementById("solo-grid"), soloCard, soloMarked, true, soloCellClick);
}

function soloCellClick(val) {
  if (!soloStarted || soloCalled.includes(val)) return;
  soloCalled.push(val);
  soloMarked.add(val);

  const ball = document.getElementById("solo-ball");
  ball.className = "ball pop";
  ball.textContent = val;
  renderHistory(document.getElementById("solo-history"), soloCalled);

  const newlyCompleted = lineIds(soloCard, soloMarked).filter((id) => !soloCompletedLines.has(id));
  newlyCompleted.forEach((id) => soloCompletedLines.add(id));
  renderBingoTracker(document.getElementById("solo-bingo-tracker"), Math.min(soloCompletedLines.size, 5));

  if (soloCompletedLines.size >= 5) {
    soloStarted = false;
    soloWins += 1;
    document.getElementById("solo-wins").textContent = soloWins;
    const banner = document.getElementById("solo-banner");
    banner.textContent = "★ BINGO! Five lines completed! ★";
    banner.classList.add("show");
  }
  drawSoloGame();
}

document.getElementById("solo-random-mode").onclick = enterSoloRandomMode;
document.getElementById("solo-manual-mode").onclick = enterSoloManualMode;
document.getElementById("solo-board-size").onchange = (event) => {
  soloBoardSize = Number(event.target.value);
  document.getElementById("solo-setup-hint").textContent = `Choose how to place your numbers. Random Place Numbers fills all ${boardCellCount(soloBoardSize)} positions for you. Manual Place Numbers lets you click each box in order: 1 through ${boardCellCount(soloBoardSize)}.`;
  newSoloCard();
};
document.getElementById("solo-shuffle").onclick = () => {
  if (soloSetupMode !== "random") return;
  soloCard = makeCard(soloBoardSize);
  document.getElementById("solo-selection").textContent = "Random card generated. Press Ready when you're happy with it.";
  drawSoloSetup();
};
document.getElementById("solo-reset-manual").onclick = enterSoloManualMode;
document.getElementById("solo-start").onclick = startSoloGame;
document.getElementById("solo-newcard").onclick = newSoloCard;
document.getElementById("solo-lost").onclick = () => {
  soloLosses += 1;
  document.getElementById("solo-losses").textContent = soloLosses;
  newSoloCard();
};

// ===================================================================
// MULTIPLAYER MODE — Socket.io
// ===================================================================
const socket = io({
  transports: ["polling", "websocket"],
  reconnection: true,
  reconnectionAttempts: Infinity,
  timeout: 10000,
});

// If a player scans the host QR code, open the Join Room screen and pre-fill the code.
(function applyJoinLink() {
  const params = new URLSearchParams(location.search);
  const room = (params.get("room") || "").toUpperCase();
  if (!room) return;
  const input = document.getElementById("join-code");
  const entry = document.getElementById("view-room-entry");
  const home = document.getElementById("view-home");
  if (input) input.value = room;
  if (entry && home) { home.classList.remove("active"); entry.classList.add("active"); }
})();

let myId = null, myCard = null, myMarked = new Set(), myCalled = [];
let roomBoardSize = MIN_BOARD_SIZE;
let currentRoom = null, isHost = false, scoringMode = "auto", myTurn = false;
let myCompletedLines = new Set(), roomReady = false, roomSetupMode = "random", roomManualNext = 1, roundHasStarted = false;

socket.on("connect", () => {
  myId = socket.id;
  const err = document.getElementById("entry-error");
  if (err) err.textContent = "";
});

socket.on("connect_error", (err) => {
  const el = document.getElementById("entry-error");
  if (el) el.textContent = "Cannot connect to the game server. Please refresh and try again.";
  console.error("Hall Bingo connection error:", err);
});

document.getElementById("host-create").onclick = () => {
  const name = document.getElementById("host-name").value.trim() || "Host";
  const boardSize = Number(document.getElementById("host-board-size").value);
  const button = document.getElementById("host-create");
  const error = document.getElementById("entry-error");
  if (!socket.connected) {
    error.textContent = "Connecting to the game server… please wait a moment and try again.";
    socket.connect();
    return;
  }
  button.disabled = true;
  error.textContent = "Creating room…";
  socket.timeout(10000).emit("create_room", { hostName: name, boardSize }, (err, res) => {
    button.disabled = false;
    if (err) {
      error.textContent = "The server did not respond. Please refresh and try again.";
      return;
    }
    if (!res || !res.ok) {
      error.textContent = (res && res.error) || "Unable to create room.";
      return;
    }
    error.textContent = "";
    enterRoom(res.code, res.card, res.boardSize, [], true, "auto", false, false, res.joinUrl);
  });
};

document.getElementById("join-submit").onclick = () => {
  const code = document.getElementById("join-code").value.trim().toUpperCase();
  const name = document.getElementById("join-name").value.trim() || "Player";
  const error = document.getElementById("entry-error");
  if (!code) { error.textContent = "Enter a room code."; return; }
  if (!socket.connected) { error.textContent = "Connecting to the game server… please wait a moment and try again."; socket.connect(); return; }
  socket.timeout(10000).emit("join_room", { code, name }, (err, res) => {
    if (err) { error.textContent = "The server did not respond. Please refresh and try again."; return; }
    if (!res || !res.ok) { error.textContent = (res && res.error) || "Unable to join room."; return; }
    error.textContent = "";
    enterRoom(res.code, res.card, res.boardSize, res.called || [], res.isHost, res.scoringMode, res.ready || false, res.roundStarted || false, res.joinUrl);
  });
};

function setupHostQr(joinUrl) {
  const panel = document.getElementById("host-join-card");
  const box = document.getElementById("host-qr");
  const urlEl = document.getElementById("host-join-url");
  if (!panel || !box || !urlEl) return;
  panel.style.display = isHost ? "flex" : "none";
  if (!isHost) return;
  urlEl.textContent = joinUrl;
  box.innerHTML = "";
  if (window.QRCode) {
    new QRCode(box, { text: joinUrl, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M });
  } else {
    box.innerHTML = '<div class="qr-fallback">QR unavailable<br><strong>Use room code</strong></div>';
  }
}

function enterRoom(code, card, boardSize, called, host, mode, ready, started, joinUrl) {
  currentRoom = code; myCard = card; roomBoardSize = Number(boardSize) || card.length; myMarked = new Set(); myCalled = called.slice();
  isHost = host; scoringMode = mode || "auto"; roomReady = !!ready; roundHasStarted = !!started;
  myCompletedLines = new Set(); roomSetupMode = "random"; roomManualNext = 1;
  document.getElementById("room-code-label").textContent = code;
  document.getElementById("host-controls").style.display = isHost ? "flex" : "none";
  setupHostQr(joinUrl || `${location.origin}/?room=${encodeURIComponent(code)}`);
  document.getElementById("win-banner").className = "banner";
  document.getElementById("win-banner").textContent = "";
  updateRoomBall();
  renderHistory(document.getElementById("room-history"), myCalled);
  updateModeButtons();
  renderRoomState();
  showView("view-room");
}

function updateRoomBall() {
  const ball = document.getElementById("room-ball");
  if (myCalled.length) { ball.className = "ball"; ball.textContent = myCalled[myCalled.length - 1]; }
  else { ball.className = "ball empty"; ball.textContent = "—"; }
}

function renderRoomSetup() {
  const setup = document.getElementById("room-setup");
  setup.style.display = roundHasStarted ? "none" : "block";
  document.getElementById("room-game").style.display = roundHasStarted ? "block" : "none";
  if (!roundHasStarted) {
    const grid = document.getElementById("room-setup-grid");
    grid.innerHTML = "";
    grid.style.setProperty("--grid-size", roomBoardSize);
    for (let r = 0; r < roomBoardSize; r++) {
      for (let c = 0; c < roomBoardSize; c++) {
        const index = r * roomBoardSize + c;
        const cell = document.createElement("div");
        const val = myCard[r][c];
        cell.className = "cell setup-cell";
        cell.textContent = val == null ? "" : val;
        if (roomSetupMode === "manual") {
          cell.classList.add("manual-cell");
          if (val == null && roomManualNext <= boardCellCount(roomBoardSize)) cell.classList.add("next-cell");
          cell.onclick = () => roomManualCellClick(index);
        }
        grid.appendChild(cell);
      }
    }
    setSetupModeButton("room-random-mode", "room-manual-mode", roomSetupMode);
    document.getElementById("room-shuffle").style.display = roomSetupMode === "random" ? "inline-block" : "none";
    document.getElementById("room-reset-manual").style.display = roomSetupMode === "manual" ? "inline-block" : "none";
    document.getElementById("room-ready").textContent = roomReady ? "Ready ✓" : "Ready";
    document.getElementById("room-ready").disabled = !isCompleteCard(myCard);
  }
}

function enterRoomManualMode() {
  if (roundHasStarted) return;
  roomSetupMode = "manual";
  myCard = blankCard(roomBoardSize);
  roomManualNext = 1;
  roomReady = false;
  setSetupModeButton("room-random-mode", "room-manual-mode", "manual");
  document.getElementById("room-selection").textContent = "Place number 1: select the first box.";
  renderRoomSetup();
}

function enterRoomRandomMode() {
  if (roundHasStarted) return;
  roomSetupMode = "random";
  myCard = makeCard(roomBoardSize);
  roomManualNext = 1;
  roomReady = false;
  setSetupModeButton("room-random-mode", "room-manual-mode", "random");
  document.getElementById("room-selection").textContent = "Random mode: card generated. Shuffle if you want another one, then press Ready.";
  renderRoomSetup();
}

function roomManualCellClick(index) {
  const total = boardCellCount(roomBoardSize);
  if (roundHasStarted || roomSetupMode !== "manual" || roomManualNext > total) return;
  const r = Math.floor(index / roomBoardSize), c = index % roomBoardSize;
  if (myCard[r][c] !== null) return;
  myCard[r][c] = roomManualNext;
  roomManualNext += 1;
  roomReady = false;
  document.getElementById("room-selection").textContent = roomManualNext > total
    ? `All ${total} numbers placed. Press Ready.`
    : `Place number ${roomManualNext}: select the next empty box.`;
  renderRoomSetup();
}

function renderRoomState() {
  renderRoomSetup();
  if (!roundHasStarted) return;
  renderBingoTracker(document.getElementById("room-bingo-tracker"), Math.min(myCompletedLines.size, 5));
  renderCard(document.getElementById("room-grid"), myCard, myMarked, myTurn, roomCellClick);
}

document.getElementById("room-random-mode").onclick = enterRoomRandomMode;
document.getElementById("room-manual-mode").onclick = enterRoomManualMode;
document.getElementById("room-shuffle").onclick = () => {
  if (roundHasStarted || roomSetupMode !== "random") return;
  myCard = makeCard(roomBoardSize); roomReady = false;
  document.getElementById("room-selection").textContent = "Random card generated. Press Ready when you're happy with it.";
  renderRoomSetup();
};
document.getElementById("room-reset-manual").onclick = enterRoomManualMode;
document.getElementById("room-ready").onclick = () => {
  if (roundHasStarted || !isCompleteCard(myCard)) return;
  roomReady = true;
  socket.emit("set_card", { code: currentRoom, card: myCard });
  renderRoomSetup();
};
function roomCellClick(val) {
  if (!myTurn || !roundHasStarted) return;
  socket.emit("select_number", { code: currentRoom, number: val });
}

document.getElementById("new-round-btn").onclick = () => socket.emit("new_round", { code: currentRoom });
document.getElementById("mode-auto-btn").onclick = () => socket.emit("set_scoring_mode", { code: currentRoom, mode: "auto" });
document.getElementById("mode-free-btn").onclick = () => socket.emit("set_scoring_mode", { code: currentRoom, mode: "free" });
document.getElementById("concede-btn").onclick = () => socket.emit("concede", { code: currentRoom });
document.querySelector("[data-leave]").onclick = () => { location.reload(); };

function updateModeButtons() {
  document.getElementById("mode-auto-btn").classList.toggle("btn-brass", scoringMode === "auto");
  document.getElementById("mode-free-btn").classList.toggle("btn-brass", scoringMode === "free");
}

socket.on("number_called", ({ number, called }) => {
  myCalled = called;
  if (myCard.flat().includes(number)) myMarked.add(number);
  const newlyCompleted = lineIds(myCard, myMarked).filter((id) => !myCompletedLines.has(id));
  newlyCompleted.forEach((id) => myCompletedLines.add(id));
  updateRoomBall();
  renderHistory(document.getElementById("room-history"), myCalled);
  renderBingoTracker(document.getElementById("room-bingo-tracker"), myCompletedLines.size);
  renderRoomState();
});

socket.on("room_update", (summary) => {
  if (summary.boardSize) roomBoardSize = summary.boardSize;
  scoringMode = summary.scoringMode;
  updateModeButtons();
  const me = summary.players.find((p) => p.id === myId);
  myTurn = summary.turnId === myId && summary.roundActive;
  roundHasStarted = !!summary.roundStarted;
  if (me) {
    roomReady = !!me.ready;
    myCompletedLines = new Set(me.completedLines || []);
  }

  const turnBanner = document.getElementById("turn-banner");
  if (!roundHasStarted) {
    const readyCount = summary.players.filter((p) => p.ready).length;
    turnBanner.textContent = isHost
      ? `Set up your card. ${readyCount}/${summary.players.length} players ready.`
      : `Set up your card. ${readyCount}/${summary.players.length} players ready.`;
  } else if (!summary.roundActive) {
    turnBanner.textContent = "Round over — click New Round to set up again.";
  } else if (myTurn) {
    turnBanner.textContent = "Your turn — tap a square on your card to call it.";
  } else {
    const turnPlayer = summary.players.find((p) => p.id === summary.turnId);
    turnBanner.textContent = turnPlayer ? `Waiting on ${turnPlayer.name}…` : "Waiting for players…";
  }
  turnBanner.classList.toggle("active-turn", myTurn && summary.roundActive);

  const concedeBtn = document.getElementById("concede-btn");
  concedeBtn.style.display = scoringMode === "free" && summary.roundActive && me && !me.wonRound && !me.lostRound ? "inline-block" : "none";

  renderRoomState();

  const roster = document.getElementById("roster");
  roster.innerHTML = "";
  summary.players.forEach((p) => {
    const li = document.createElement("li");
    if (p.wonRound) li.classList.add("won");
    if (p.lostRound) li.classList.add("lost");
    if (p.id === summary.turnId && summary.roundActive) li.classList.add("turn");
    li.innerHTML = `<span>${p.name}${p.id === myId ? " (you)" : ""}</span><span class="marks">Lines ${p.completedLines.length}/5 &middot; W ${p.wins} · L ${p.losses}</span>`;
    roster.appendChild(li);
  });
});

socket.on("bingo", ({ name }) => {
  const banner = document.getElementById("win-banner");
  banner.textContent = `★ BINGO! ${name} completed 5 lines! ★`;
  banner.classList.add("show");
});

socket.on("round_over", ({ winners }) => {
  const banner = document.getElementById("win-banner");
  banner.textContent = winners.length
    ? `★ BINGO! ${winners.map((w) => w.name).join(", ")} completed 5 lines! ★`
    : "Round over.";
  banner.classList.add("show");
});

socket.on("new_card", ({ card }) => {
  myCard = card; roomBoardSize = card.length; myMarked = new Set(); myCompletedLines = new Set();
  myCalled = []; roomReady = false; roomSetupMode = "random"; roomManualNext = 1; roundHasStarted = false;
  updateRoomBall(); renderHistory(document.getElementById("room-history"), myCalled); renderRoomState();
});

socket.on("game_reset", () => {
  myCalled = []; myMarked = new Set(); myCompletedLines = new Set();
  document.getElementById("win-banner").className = "banner";
  document.getElementById("win-banner").textContent = "";
  updateRoomBall(); renderHistory(document.getElementById("room-history"), myCalled);
  renderRoomState();
});

socket.on("setup_started", ({ card }) => {
  if (card) { myCard = card; roomBoardSize = card.length; }
  myMarked = new Set(); myCompletedLines = new Set(); myCalled = [];
  roomReady = false; roomSetupMode = "random"; roomManualNext = 1; roundHasStarted = false;
  updateRoomBall(); renderHistory(document.getElementById("room-history"), myCalled); renderRoomState();
});

socket.on("host_left", () => { alert("The host closed the room."); location.reload(); });
