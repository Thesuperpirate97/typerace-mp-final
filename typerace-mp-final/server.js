const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`🚀 Type Race server running at http://localhost:${PORT}`);
});

// ===== Game State (single lobby) =====
const WORDS = [
  "extraordinary","magnificent","unbelievable","astonishing","encyclopedia",
  "overwhelming","perpendicular","hallucination","transcendental","inconceivable",
  "characterization","personification","unscrupulously","circumnavigate",
  "indistinguishable","misinterpretation","disproportionate","incompatibility","photosynthesis",
  "characteristically","interdisciplinary","electromagnetic","bioluminescence","infrastructural"
];

function twoWordPhrase(){
  const a = WORDS[Math.floor(Math.random()*WORDS.length)];
  const b = WORDS[Math.floor(Math.random()*WORDS.length)];
  return a + " " + b;
}

let players = {}; // socketId -> {id,name,progress,finished,place}
let started = false;
let phrase = "";
let finishedOrder = [];
let botIds = [];

// Create / refresh bots
function ensureBots(count=2){
  // keep only bots that still exist
  botIds = botIds.filter(id => players[id]);
  while (botIds.length < count) {
    const id = "bot" + Math.floor(Math.random()*1000000);
    players[id] = { id, name: "Player"+(botIds.length+2), progress: 0, finished: false, place: null, isBot: true };
    botIds.push(id);
  }
}

function resetRace(){
  started = false;
  phrase = "";
  finishedOrder = [];
  for (const id in players){
    players[id].progress = 0;
    players[id].finished = false;
    players[id].place = null;
  }
}

function startRace(){
  if (started) return;
  ensureBots(3); // a few bots
  resetRace();
  started = true;
  phrase = twoWordPhrase();
  io.emit("race_start", { phrase });
}

function broadcastPlayers(){
  const summary = {};
  for (const id in players){
    summary[id] = {
      id,
      name: players[id].name,
      progress: players[id].progress,
      finished: players[id].finished,
      place: players[id].place,
      isBot: !!players[id].isBot
    };
  }
  io.emit("players_update", summary);
}

io.on("connection", (socket) => {
  players[socket.id] = { id: socket.id, name: "Player", progress: 0, finished: false, place: null, isBot: false };
  broadcastPlayers();

  socket.on("set_name", (name) => {
    if (players[socket.id]) players[socket.id].name = (""+name).slice(0,20);
    broadcastPlayers();
  });

  socket.on("request_start", () => {
    if (!started) startRace();
  });

  socket.on("progress", (val) => {
    if (!started) return;
    if (!players[socket.id]) return;
    const v = Math.max(0, Math.min(1, Number(val)||0));
    players[socket.id].progress = v;
    broadcastPlayers();
  });

  socket.on("finished", () => {
    if (!started) return;
    const p = players[socket.id];
    if (!p || p.finished) return;
    p.finished = true;
    finishedOrder.push(socket.id);
    p.place = finishedOrder.length;

    // race over once first finisher recorded
    const winnerId = finishedOrder[0];
    if (winnerId) {
      const placements = finishedOrder.map((id, i) => ({
        id, name: (players[id] && players[id].name) || "Player", place: i+1
      }));
      io.emit("race_over", { winnerId, placements, phrase });
      resetRace();
    }
  });

  socket.on("disconnect", () => {
    delete players[socket.id];
    broadcastPlayers();
  });
});

// Bot tick — deliberately slow
setInterval(() => {
  if (!started) return;
  for (const id of botIds){
    const p = players[id];
    if (!p || p.finished) continue;
    if (Math.random() < 0.22) {
      p.progress = Math.min(1, p.progress + Math.random()*0.05);
      if (p.progress >= 1 && !p.finished){
        p.finished = true;
        finishedOrder.push(id);
        p.place = finishedOrder.length;
      }
    }
  }
  broadcastPlayers();
}, 850);
