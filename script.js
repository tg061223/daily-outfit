// All data is kept in the browser with localStorage.
const COLORS = {
  charcoal: "#3a3f44", black: "#222222", white: "#ffffff", gray: "#9a9a9a", navy: "#1f2a44", beige: "#d8c3a5",
  brown: "#7a5230", khaki: "#8a8a5c", blue: "#3b6fb6", "sky blue": "#9fd0ee", red: "#c0392b",
  pink: "#f2a7bd", yellow: "#f2d15c", green: "#2e8b57", purple: "#7d5ba6", orange: "#e67e22"
};
const NEUTRALS = ["charcoal", "black", "white", "gray", "navy", "beige"];
// Non-neutral pairs that still look good together.
const GOOD_PAIRS = ["blue|brown", "blue|khaki", "brown|green", "brown|khaki", "blue|sky blue",
  "pink|sky blue", "blue|yellow", "brown|orange", "green|khaki", "pink|purple"];

const $ = (id) => document.getElementById(id);

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { $("message").textContent = "Your browser blocked saving. Data will be lost on reload."; }
}

let closet = load("closet", []);
let history = load("history", {}); // { "2026-12-17": [item ids] }

// Local date (toISOString would give the UTC date, which is wrong in Korea before 9 a.m.).
function dateKey(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Builds a card with DOM methods so user text is never treated as HTML.
function itemCard(item) {
  const card = document.createElement("div");
  card.className = "item";
  const swatch = document.createElement("div");
  swatch.className = "swatch";
  swatch.style.background = COLORS[item.color];
  const name = document.createElement("strong");
  name.textContent = item.name;
  const info = document.createElement("small");
  info.textContent = `${item.color} · ${item.type} · ${item.season === "all" ? "all seasons" : item.season}`;
  card.append(swatch, name, info);
  return card;
}

// ---------- My Closet page ----------
function renderCloset() {
  const filter = $("filter").value;
  const list = closet.filter((i) => filter === "all" || i.type === filter);
  $("items").replaceChildren(...list.map((item) => {
    const card = itemCard(item);
    const del = document.createElement("button");
    del.className = "delete";
    del.textContent = "Delete";
    del.onclick = () => {
      closet = closet.filter((i) => i.id !== item.id);
      save("closet", closet);
      renderCloset();
    };
    card.append(del);
    return card;
  }));
  $("message").textContent = list.length ? "" : "No clothes here yet.";
}

function newItem(name, type, color, season = "all") {
  return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name, type, color, season };
}

function initCloset() {
  for (const color of Object.keys(COLORS)) $("color").add(new Option(color, color));

  $("add-form").onsubmit = (event) => {
    event.preventDefault();
    const name = $("name").value.trim();
    if (!name) { $("message").textContent = "Please enter a name."; return; }
    closet.push(newItem(name, $("type").value, $("color").value, $("season").value));
    save("closet", closet);
    $("name").value = "";
    $("filter").value = "all";
    renderCloset();
  };
  $("filter").onchange = renderCloset;
  $("sample").onclick = () => {
    const samples = [
      ["White T-shirt", "top", "white", "summer"], ["Navy sweatshirt", "top", "navy", "winter"],
      ["Gray knit", "top", "gray", "winter"], ["Sky blue shirt", "top", "sky blue"],
      ["Blue jeans", "bottom", "blue"], ["Beige chinos", "bottom", "beige"],
      ["Black slacks", "bottom", "black"], ["Khaki shorts", "bottom", "khaki", "summer"],
      ["Black padded jacket", "outer", "black", "winter"], ["Brown jacket", "outer", "brown"],
      ["White sneakers", "shoes", "white"], ["Brown loafers", "shoes", "brown"]
    ];
    // Skip samples that are already saved, so clicking twice adds no duplicates.
    for (const s of samples) {
      if (!closet.some((i) => i.name === s[0])) closet.push(newItem(...s));
    }
    save("closet", closet);
    renderCloset();
  };
  renderCloset();
}

// ---------- Today page ----------
function pairScore(a, b) {
  if (NEUTRALS.includes(a) || NEUTRALS.includes(b)) return 2;
  if (a === b) return 1;
  return GOOD_PAIRS.includes([a, b].sort().join("|")) ? 1 : -3;
}

function recentlyWorn() {
  const ids = [];
  for (let daysAgo = 1; daysAgo <= 2; daysAgo++) {
    const day = new Date();
    day.setDate(day.getDate() - daysAgo);
    ids.push(...(history[dateKey(day)] ?? []));
  }
  return ids;
}

function scoreOutfit(outfit, worn) {
  let total = 0, pairs = 0;
  for (let i = 0; i < outfit.length; i++) {
    for (let j = i + 1; j < outfit.length; j++) {
      total += pairScore(outfit[i].color, outfit[j].color);
      pairs++;
    }
  }
  const penalty = outfit.filter((item) => worn.includes(item.id)).length;
  return total / pairs - penalty + Math.random() * 0.5; // small randomness for variety
}

// Returns every possible outfit for the weather, best first.
function rankOutfits(weather) {
  const skip = { hot: "winter", cold: "summer" }[weather];
  const usable = closet.filter((i) => i.season !== skip);
  const of = (type) => usable.filter((i) => i.type === type);

  let outers = [null];
  if (weather === "cold" && of("outer").length) outers = of("outer");
  if (weather === "mild") outers = [null, ...of("outer").filter((i) => i.season !== "winter")];
  const shoes = of("shoes").length ? of("shoes") : [null];

  const worn = recentlyWorn();
  const results = [];
  for (const top of of("top"))
    for (const bottom of of("bottom"))
      for (const outer of outers)
        for (const shoe of shoes) {
          const items = [outer, top, bottom, shoe].filter(Boolean);
          results.push({ items, score: scoreOutfit(items, worn) });
        }
  return results.sort((a, b) => b.score - a.score).map((r) => r.items);
}

let ranked = [], position = 0, current = [];

function showOutfit(items) {
  current = items;
  $("outfit").replaceChildren(...items.map(itemCard));
  $("wear").disabled = !items.length;
  $("another").disabled = ranked.length < 2;
  const needsOuter = $("weather").value === "cold" && !items.some((i) => i.type === "outer");
  $("message").textContent = !items.length
    ? "Add at least one top and one bottom for this weather in My Closet."
    : needsOuter ? "It's cold, but you have no suitable outerwear saved." : "";
}

// The same outfit stays for the whole day unless the weather or closet makes it invalid.
function recommend() {
  const weather = $("weather").value;
  ranked = rankOutfits(weather);
  position = 0;
  const saved = load("today", null);
  let items = ranked[0] ?? [];
  if (saved && saved.date === dateKey() && saved.weather === weather) {
    const match = ranked.findIndex((o) => o.map((i) => i.id).join() === saved.ids.join());
    if (match >= 0) { position = match; items = ranked[match]; }
  }
  remember(items);
  showOutfit(items);
}

function remember(items) {
  if (items.length) save("today", { date: dateKey(), weather: $("weather").value, ids: items.map((i) => i.id) });
}

function renderHistory() {
  const days = Object.keys(history).sort().reverse().slice(0, 5);
  $("history").replaceChildren(...days.map((day) => {
    const names = history[day].map((id) => closet.find((i) => i.id === id)?.name ?? "(deleted item)");
    const li = document.createElement("li");
    li.textContent = `${day}: ${names.join(", ")}`;
    return li;
  }));
  if (!days.length) $("history").textContent = "Nothing yet.";
}

function initToday() {
  $("date").textContent = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  $("weather").value = load("today", null)?.weather ?? "mild";
  $("weather").onchange = recommend;
  $("another").onclick = () => {
    position = (position + 1) % ranked.length;
    remember(ranked[position]);
    showOutfit(ranked[position]);
  };
  $("wear").onclick = () => {
    history[dateKey()] = current.map((i) => i.id);
    save("history", history);
    renderHistory();
    $("message").textContent = "Saved to your history.";
  };
  recommend();
  renderHistory();
}

if (document.body.dataset.page === "closet") initCloset();
if (document.body.dataset.page === "today") initToday();
