// Client-side logic
const $ = (id)=>document.getElementById(id);
const socket = io();

// Cars (Gold slowest → Crystal fastest). Flame and Lava separate. Admin car gated by name.
const CARS = [
  {id:"gold",    label:"Gold",    cost:100, speed:0.8},
  {id:"emerald", label:"Emerald", cost:300, speed:1.0},
  {id:"diamond", label:"Diamond", cost:500, speed:1.2},
  {id:"flame",   label:"Flame",   cost:700, speed:1.4},
  {id:"crystal", label:"Crystal", cost:900, speed:1.6},
  {id:"lava",    label:"Lava",    cost:1200, speed:1.5},
  {id:"admin",   label:"Admin Supercar", cost:0, speed:2.0} // special
];

const TITLES = [
  {id:"true_collector", label:"True Collector", desc:"Unlock all cars"},
  {id:"supadupa_pirate", label:"SupaDupa Pirate", desc:"Beat ownedkid or SupaRed"},
  {id:"speed_demon", label:"Speed Demon", desc:"Win 5 races in a row"},
  {id:"late_bloomer", label:"Late Bloomer", desc:"Win after being last halfway"},
  {id:"flawless_victory", label:"Flawless Victory", desc:"Win without mistakes"},
  {id:"coin_hoarder", label:"Coin Hoarder", desc:"Reach 1000 coins"},
  {id:"marathon_racer", label:"Marathon Racer", desc:"Play 50 races"},
  {id:"get_ownedkid", label:"Get OwnedKid", desc:"Beat Admin Supercar with a normal car"}
];

let state = {
  name: "Player",
  coins: 0,
  wins: 0,
  winsStreak: 0,
  totalRaces: 0,
  unlocked: ["gold"],
  selectedCar: "gold",
  titles: [],
  selectedTitle: "",
  stats: { mistakes: 0, wasLastHalfway: false }
};

let players = {}; // from server
let started = false, finished = false, localProgress = 0;
let currentPhrase = "";
const FINISH_X = 720;

// ===== persistence =====
function save(){ localStorage.setItem("typerace_mp_final", JSON.stringify(state)); }
function load(){
  const s = localStorage.getItem("typerace_mp_final");
  if (s) state = JSON.parse(s);
  $("coins").textContent = "Coins: " + state.coins;
  $("profileName").textContent = state.name;
  $("profileCar").textContent = state.selectedCar;
  $("profileTitle").textContent = (TITLES.find(t=>t.id===state.selectedTitle)?.label) || "None";
  $("adminPanel").style.display = (state.name==="SupaRed")?"block":"none";
}

// ===== nav =====
function show(id){
  document.querySelectorAll("#views > section").forEach(s => s.classList.remove("active"));
  $(id).classList.add("active");
}
document.addEventListener("click",(e)=>{
  if (e.target.classList.contains("backBtn")) show("menu");
});

// ===== UI buttons =====
$("saveNameBtn").onclick = ()=>{
  const n = $("nameInput").value.trim();
  if (n) state.name = n;
  if (state.selectedCar==="admin" && state.name!=="ownedkid") state.selectedCar="gold"; // lock admin if name changed
  save(); load();
  socket.emit("set_name", state.name);
  alert("Name saved!");
};
$("garageBtn").onclick = showGarage;
$("shopBtn").onclick = showShop;
$("profileBtn").onclick = showProfile;
$("startBtn").onclick = ()=> socket.emit("request_start");
$("typeInput").addEventListener("input", handleTyping);

// ===== garage/shop/profile =====
function carCard(car, owned, selectable, onBuyOrEquip){
  const div = document.createElement("div");
  div.className = "card carCard";
  const img = document.createElement("img");
  img.src = `assets/cars/${car.id}.png`;
  div.appendChild(img);
  const name = document.createElement("div");
  name.className="name"; name.textContent = car.label;
  div.appendChild(name);
  const meta = document.createElement("div");
  meta.textContent = owned ? "Owned" : `${car.cost} coins`;
  div.appendChild(meta);
  const btn = document.createElement("button");
  if (car.id==="admin" && state.name!=="ownedkid"){
    btn.textContent = "Locked";
    btn.disabled = true;
  }else if (owned){
    btn.textContent = (state.selectedCar===car.id) ? "Equipped" : "Equip";
    btn.disabled = (state.selectedCar===car.id);
    btn.onclick = ()=> onBuyOrEquip("equip");
  }else{
    btn.textContent = "Buy";
    btn.onclick = ()=> onBuyOrEquip("buy");
  }
  div.appendChild(btn);
  return div;
}

function showGarage(){
  show("garage");
  const wrap = $("carOptions"); wrap.innerHTML="";
  CARS.forEach(car=>{
    const owned = state.unlocked.includes(car.id);
    const card = carCard(car, owned, true, (act)=>{
      if (act==="equip"){
        state.selectedCar = car.id; save(); load(); showGarage();
      }
    });
    wrap.appendChild(card);
  });
}

function showShop(){
  show("shop");
  const wrap = $("shopOptions"); wrap.innerHTML="";
  CARS.forEach(car=>{
    if (car.id==="admin") return; // not purchasable
    const owned = state.unlocked.includes(car.id);
    if (!owned){
      const card = carCard(car, false, false, (act)=>{
        if (state.coins >= car.cost){
          state.coins -= car.cost;
          state.unlocked.push(car.id);
          save(); load(); showShop(); checkTitles();
        } else alert("Not enough coins.");
      });
      wrap.appendChild(card);
    }
  });
}

function showProfile(){
  show("profile");
  $("profileName").textContent = state.name;
  $("profileCar").textContent = state.selectedCar;
  $("profileTitle").textContent = (TITLES.find(t=>t.id===state.selectedTitle)?.label) || "None";
  const tdiv = $("titles"); tdiv.innerHTML="";
  state.titles.forEach(id=>{
    const t = TITLES.find(x=>x.id===id);
    if (!t) return;
    const sp = document.createElement("span");
    sp.className = "badge" + (id===state.selectedTitle ? " sel" : "");
    sp.textContent = t.label;
    sp.title = t.desc;
    sp.onclick = ()=>{ state.selectedTitle=id; save(); showProfile(); };
    tdiv.appendChild(sp);
  });
}

// ===== admin panel (client-side perks for SupaRed only) =====
$("adminWin").onclick   = ()=>{ if(state.name==="SupaRed"){ $("typeInput").value=currentPhrase; handleTyping(); } };
$("adminUnlock").onclick= ()=>{ if(state.name==="SupaRed"){ CARS.forEach(c=>{ if(c.id!=="admin" && !state.unlocked.includes(c.id)) state.unlocked.push(c.id);}); save(); load(); checkTitles(); alert("All cars unlocked!"); } };
$("adminCoins").onclick = ()=>{ if(state.name==="SupaRed"){ state.coins=999999; save(); load(); alert("Infinite coins!"); } };
$("adminFlame").onclick = ()=>{ if(state.name==="SupaRed"){ if(!state.unlocked.includes("flame")) state.unlocked.push("flame"); save(); alert("Flame unlocked"); } };
$("adminLava").onclick  = ()=>{ if(state.name==="SupaRed"){ if(!state.unlocked.includes("lava")) state.unlocked.push("lava"); save(); alert("Lava unlocked"); } };

// ===== typing / race =====
function handleTyping(){
  if (!started || finished) return;
  const car = CARS.find(c=>c.id===state.selectedCar) || CARS[0];
  const typed = $("typeInput").value;
  // mistake tracking
  const correctPrefix = currentPhrase.slice(0, typed.length);
  if (typed && typed !== correctPrefix){
    state.stats.mistakes += 1;
  }
  const raw = Math.min(typed.length / currentPhrase.length, 1);
  const boosted = raw * car.speed;
  localProgress = Math.min(boosted, 1);
  socket.emit("progress", localProgress);
  draw();
  if (typed === currentPhrase && !finished){
    finished = true; socket.emit("finished");
  }
}

// ===== canvas drawing =====
const ctx = (()=>{
  const c = $("gameCanvas");
  const ratio = window.devicePixelRatio || 1;
  const w=800,h=400;
  c.width=w*ratio; c.height=h*ratio; c.style.width=w+"px"; c.style.height=h+"px";
  const _=c.getContext("2d"); _.setTransform(ratio,0,0,ratio,0,0);
  return _;
})();

const trackImg = new Image(); trackImg.src = "assets/track.png";
const carImages = {};
["gold","emerald","diamond","flame","crystal","lava","admin"].forEach(id=>{
  const img = new Image(); img.src = `assets/cars/${id}.png`; carImages[id]=img;
});

function draw(){
  ctx.clearRect(0,0,800,400);
  // track is handled via CSS background, but also draw lane lines/guides
  const list = Object.values(players);
  const laneH = 35;
  list.forEach((p,i)=>{
    const prog = Math.max(0, Math.min(p.progress||0, 1));
    const x = Math.min(prog*720, 720-60);
    const y = 70 + i*laneH;
    // pick image (for others default to gold)
    let carId = "gold";
    if (p.id===socket.id) carId = state.selectedCar;
    const img = carImages[carId];
    if (img && img.complete) ctx.drawImage(img, x, y, 60, 25);
    else { ctx.fillStyle="#888"; ctx.fillRect(x,y,60,25); }
    ctx.fillStyle="#fff"; ctx.font="12px Arial"; ctx.fillText(p.name, x, y-6);
  });
}

// halfway checker
setInterval(()=>{
  if (!started || finished) return;
  const my = players[socket.id];
  if (!my) return;
  const all = Object.values(players);
  const myRank = all.sort((a,b)=>(b.progress||0)-(a.progress||0)).findIndex(p=>p.id===socket.id)+1;
  if (myRank === all.length) state.stats.wasLastHalfway = true;
}, 1000);

// ===== sockets =====
socket.on("connect", ()=>{
  socket.emit("set_name", state.name);
});

socket.on("players_update", (summary)=>{
  players = summary;
  draw();
});

socket.on("race_start", ({phrase})=>{
  currentPhrase = phrase;
  $("phrase").textContent = phrase;
  show("race");
  $("typeInput").value="";
  $("typeInput").focus();
  $("raceInfo").textContent="GO!";
  started=true; finished=false; localProgress=0;
  state.stats.mistakes = 0; state.stats.wasLastHalfway = false;
  draw();
});

socket.on("race_over", ({winnerId, placements, phrase})=>{
  started=false; finished=true;
  const iWon = (winnerId === socket.id);
  state.totalRaces += 1;
  if (iWon){
    state.coins += 50; state.wins += 1; state.winsStreak += 1;
    $("raceInfo").textContent = "You Win! 🎉 +50 coins";
  }else{
    state.coins += 10; state.winsStreak = 0;
    $("raceInfo").textContent = `You lost. Winner: ${placements[0]?.name||"??"} (+50 coins)`;
  }
  // Titles
  checkTitles({ iWon, placements });
  save(); load();
});

// ===== titles & achievements =====
function checkTitles({ iWon=false, placements=[] }={}){
  // True Collector
  const nonAdminIds = CARS.filter(c=>c.id!=="admin").map(c=>c.id);
  const ownsAll = nonAdminIds.every(id => state.unlocked.includes(id));
  if (ownsAll) addTitle("true_collector");

  // SupaDupa Pirate — beat admin name
  const others = Object.values(players).filter(p=>p.id!==socket.id).map(p=>p.name.toLowerCase());
  if (iWon && (others.includes("ownedkid") || others.includes("supared"))) addTitle("supadupa_pirate");

  // Speed Demon — 5 wins in a row
  if (state.winsStreak >= 5) addTitle("speed_demon");

  // Late Bloomer — was last halfway & still won
  if (iWon && state.stats.wasLastHalfway) addTitle("late_bloomer");

  // Flawless Victory — no mistakes & win
  if (iWon && state.stats.mistakes === 0) addTitle("flawless_victory");

  // Coin Hoarder — reach 1000 coins
  if (state.coins >= 1000) addTitle("coin_hoarder");

  // Marathon Racer — 50 races
  if (state.totalRaces >= 50) addTitle("marathon_racer");

  // Get OwnedKid — beat Admin Supercar with normal car (client heuristic)
  // If I won and my car is not admin, and any opponent name looks admin-like.
  const usedAdmin = (state.selectedCar === "admin");
  if (iWon && !usedAdmin && (others.includes("ownedkid") || others.includes("supared"))) addTitle("get_ownedkid");
}

function addTitle(id){
  if (!state.titles.includes(id)){
    state.titles.push(id);
    const t = TITLES.find(x=>x.id===id);
    if (t) alert(`🏆 Title unlocked: ${t.label}!`);
  }
}

// init
load();
show("menu");
draw();
