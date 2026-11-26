/* UMAY TV - masaüstü program mantığı */
const CHANNELS = window.UMAY_CHANNELS || [];
const LS = {
  favs: "umay.favs",
  recent: "umay.recent",
  volume: "umay.volume",
};

const state = {
  filter: "all",
  group: null,
  query: "",
  favs: new Set(load(LS.favs, [])),
  recent: load(LS.recent, []),
  multi: false,
  current: null,
};

const el = (id) => document.getElementById(id);
const grid = el("grid");
const video = el("video");
const spinner = el("spinner");
const playerError = el("playerError");
const player = el("player");
const multiView = el("multi");
const tilesBox = el("tiles");

let hls = null;
let hideBarTimer = null;

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {}
}

function initials(name) {
  const clean = name.replace(/\(.*?\)/g, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/* ---------------- listeleme ---------------- */
function visibleChannels() {
  let list = CHANNELS;
  if (state.filter === "fav") list = list.filter((c) => state.favs.has(c.id));
  if (state.filter === "recent")
    list = state.recent.map((id) => CHANNELS.find((c) => c.id === id)).filter(Boolean);
  if (state.group) list = list.filter((c) => c.group === state.group);
  const q = state.query.trim().toLowerCase();
  if (q) list = list.filter((c) => c.name.toLowerCase().includes(q));
  return list;
}

function renderGrid() {
  const list = visibleChannels();
  const titles = { all: "Tüm Kanallar", fav: "Favoriler", recent: "Son İzlenenler" };
  el("viewTitle").textContent = state.group || titles[state.filter];
  el("viewSub").textContent = list.length + " kanal";

  grid.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent =
      state.filter === "fav"
        ? "Henüz favori kanal yok. Kanal kartındaki yıldıza bas."
        : state.filter === "recent"
        ? "Henüz izlenen kanal yok."
        : "Aramanla eşleşen kanal bulunamadı.";
    grid.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  list.forEach((ch) => {
    const card = document.createElement("div");
    card.className = "card" + (state.current && state.current.id === ch.id ? " playing" : "");
    card.innerHTML = `
      <div class="num">${String(ch.no).padStart(3, "0")}</div>
      <div class="avatar">${initials(ch.name)}</div>
      <div class="name">${escapeHtml(ch.name)}</div>
      <div class="grp">${escapeHtml(ch.group)}</div>
      <button class="fav ${state.favs.has(ch.id) ? "on" : ""}" title="Favorilere ekle">★</button>`;
    card.querySelector(".fav").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFav(ch.id);
    });
    card.addEventListener("click", () => {
      if (state.multi) addToTile(ch);
      else startPlayer(ch);
    });
    frag.appendChild(card);
  });
  grid.appendChild(frag);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderGroups() {
  const counts = {};
  CHANNELS.forEach((c) => (counts[c.group] = (counts[c.group] || 0) + 1));
  const box = el("groups");
  box.innerHTML = "<h3>Kategoriler</h3>";
  Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a])
    .forEach((g) => {
      const b = document.createElement("button");
      b.className = "group" + (state.group === g ? " active" : "");
      b.innerHTML = `${escapeHtml(g)} <span>${counts[g]}</span>`;
      b.addEventListener("click", () => {
        state.group = state.group === g ? null : g;
        state.filter = "all";
        syncFilterButtons();
        renderGroups();
        renderGrid();
      });
      box.appendChild(b);
    });
}

function syncFilterButtons() {
  document.querySelectorAll(".filter").forEach((b) => {
    b.classList.toggle("active", b.dataset.filter === state.filter);
  });
  el("cAll").textContent = CHANNELS.length;
  el("cFav").textContent = state.favs.size;
  el("cRecent").textContent = state.recent.length;
}

function toggleFav(id) {
  if (state.favs.has(id)) state.favs.delete(id);
  else state.favs.add(id);
  save(LS.favs, [...state.favs]);
  syncFilterButtons();
  renderGrid();
}

/* ---------------- oynatıcı ---------------- */
function destroyHls() {
  if (hls) {
    try { hls.destroy(); } catch (e) {}
    hls = null;
  }
}

async function resolveIfNeeded(url) {
  if (!url.startsWith("resolve:")) return url;
  const target = url.slice("resolve:".length);
  const res = await fetch("/api/resolve?u=" + encodeURIComponent(target));
  const data = await res.json();
  if (!res.ok || !data.url) throw new Error(data.error || "Yayın adresi alınamadı.");
  // yayın, CORS engeline takılmaması için yerel sunucudan geçirilir
  return data.play || data.url;
}

function attachStream(videoEl, url, onError) {
  if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
    videoEl.src = url;
    return null;
  }
  if (typeof Hls === "undefined" || !Hls.isSupported()) {
    onError("Tarayıcı HLS oynatmayı desteklemiyor.");
    return null;
  }
  const inst = new Hls({
    lowLatencyMode: true,
    maxBufferLength: 24,
    manifestLoadingTimeOut: 12000,
    fragLoadingTimeOut: 25000,
  });
  inst.loadSource(url);
  inst.attachMedia(videoEl);
  inst.on(Hls.Events.ERROR, (_evt, data) => {
    if (data && data.fatal) {
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        onError("Yayına ulaşılamadı (ağ hatası). Kanal yayını kapatmış olabilir.");
      } else {
        onError("Yayın oynatılamadı.");
      }
    }
  });
  return inst;
}

function startPlayer(ch) {
  state.current = ch;
  state.recent = [ch.id, ...state.recent.filter((x) => x !== ch.id)].slice(0, 24);
  save(LS.recent, state.recent);
  syncFilterButtons();

  multiView.classList.add("hidden");
  player.classList.remove("hidden");
  playerError.classList.add("hidden");
  spinner.classList.remove("hidden");

  el("pName").textContent = ch.name;
  el("pGroup").textContent = ch.group;

  destroyHls();
  video.src = "";
  video.volume = Number(load(LS.volume, 1));
  el("pVolume").value = Math.round(video.volume * 100);

  resolveIfNeeded(ch.url)
    .then((realUrl) => {
      if (!state.current || state.current.id !== ch.id) return;
      hls = attachStream(video, realUrl, (msg) => showPlayerError(msg));
    })
    .catch((err) => showPlayerError(err.message || "Yayın adresi alınamadı."));

  const done = () => spinner.classList.add("hidden");
  video.addEventListener("playing", done, { once: true });
  video.addEventListener("loadeddata", done, { once: true });

  video.play().catch(() => {
    /* ses/otomatik oynatma engeli: kullanıcı play'e basar */
  });

  el("pPlay").textContent = "⏸";
  renderGrid();
  wakeBar();
}

function showPlayerError(msg) {
  spinner.classList.add("hidden");
  playerError.classList.remove("hidden");
  playerError.innerHTML = `<b>${escapeHtml(state.current ? state.current.name : "Kanal")}</b><br>${escapeHtml(
    msg
  )}<br><small>Başka kanal dene veya birkaç saniye sonra tekrar dene.</small>`;
}

function stopPlayer() {
  destroyHls();
  video.pause();
  video.removeAttribute("src");
  video.load();
  player.classList.add("hidden");
  playerError.classList.add("hidden");
  state.current = null;
  renderGrid();
}

function stepChannel(dir) {
  const list = visibleChannels();
  if (!list.length) return;
  const idx = state.current ? list.findIndex((c) => c.id === state.current.id) : -1;
  const next = list[(idx + dir + list.length) % list.length];
  if (next) startPlayer(next);
}

function wakeBar() {
  player.classList.remove("idle");
  clearTimeout(hideBarTimer);
  hideBarTimer = setTimeout(() => {
    if (!video.paused) player.classList.add("idle");
  }, 3200);
}

/* ---------------- çoklu ekran ---------------- */
const TILE_COUNT = 4;
const tileState = Array.from({ length: TILE_COUNT }, () => ({ video: null, hls: null, channel: null }));

function buildTiles() {
  tilesBox.innerHTML = "";
  tileState.forEach((slot, i) => {
    const tile = document.createElement("div");
    tile.className = "tile";
    tile.dataset.index = i;
    tile.innerHTML = `
      <div class="empty-tile">
        <div style="font-size:26px">⊞</div>
        <div>Pencere ${i + 1}</div>
        <div style="font-size:11.5px;color:#4a576e">Soldan kanal seç</div>
      </div>`;
    tile.addEventListener("click", () => {
      if (!slot.channel) return;
      startPlayer(slot.channel);
    });
    tilesBox.appendChild(tile);
  });
}

function addToTile(ch) {
  const slot = tileState.find((s) => !s.channel) || tileState[0];
  const tile = tilesBox.querySelector(`.tile[data-index="${tileState.indexOf(slot)}"]`);
  if (!tile) return;

  if (slot.hls) { try { slot.hls.destroy(); } catch (e) {} slot.hls = null; }
  slot.channel = ch;

  tile.innerHTML = `
    <video playsinline muted></video>
    <div class="tile-bar">
      <strong>${escapeHtml(ch.name)}</strong>
      <span class="spacer"></span>
      <button data-act="mute" title="Sesi aç/kapat">🔇</button>
      <button data-act="full" title="Tek ekran">⛶</button>
      <button data-act="close" title="Kapat">✕</button>
    </div>`;

  const v = tile.querySelector("video");
  slot.video = v;
  v.muted = true;
  v.play().catch(() => {});
  resolveIfNeeded(ch.url)
    .then((realUrl) => {
      if (slot.channel !== ch) return;
      slot.hls = attachStream(v, realUrl, () => {});
    })
    .catch(() => {});

  tile.querySelector('[data-act="mute"]').addEventListener("click", (e) => {
    e.stopPropagation();
    v.muted = !v.muted;
    e.target.textContent = v.muted ? "🔇" : "🔊";
  });
  tile.querySelector('[data-act="full"]').addEventListener("click", (e) => {
    e.stopPropagation();
    startPlayer(ch);
  });
  tile.querySelector('[data-act="close"]').addEventListener("click", (e) => {
    e.stopPropagation();
    if (slot.hls) { try { slot.hls.destroy(); } catch (err) {} }
    slot.hls = null;
    slot.video = null;
    slot.channel = null;
    if (tileState.every((s) => !s.channel)) exitMulti();
    else {
      tile.innerHTML = `<div class="empty-tile"><div style="font-size:26px">⊞</div><div>Pencere ${tileState.indexOf(slot) + 1}</div><div style="font-size:11.5px;color:#4a576e">Soldan kanal seç</div></div>`;
    }
  });
}

function toggleMulti() {
  if (state.multi) exitMulti();
  else enterMulti();
}

function enterMulti() {
  state.multi = true;
  stopPlayer();
  player.classList.add("hidden");
  multiView.classList.remove("hidden");
  el("btnMulti").textContent = "Kanallara dön";
  el("btnMultiSide").textContent = "← Kanallara dön";
  buildTiles();
  el("viewTitle").textContent = "Çoklu Ekran";
  el("viewSub").textContent = "Soldan 4 kanal seç";
}

function exitMulti() {
  state.multi = false;
  tileState.forEach((s) => {
    if (s.hls) { try { s.hls.destroy(); } catch (e) {} }
    s.hls = null;
    s.video = null;
    s.channel = null;
  });
  multiView.classList.add("hidden");
  el("btnMulti").textContent = "⊞ Çoklu Ekran";
  el("btnMultiSide").textContent = "⊞ Çoklu Ekran";
  renderGrid();
}

/* ---------------- olaylar ---------------- */
document.querySelectorAll(".filter").forEach((b) => {
  b.addEventListener("click", () => {
    state.filter = b.dataset.filter;
    state.group = null;
    syncFilterButtons();
    renderGroups();
    renderGrid();
  });
});

el("search").addEventListener("input", (e) => {
  state.query = e.target.value;
  renderGrid();
});

el("btnMulti").addEventListener("click", toggleMulti);
el("btnMultiSide").addEventListener("click", toggleMulti);
el("multiClose").addEventListener("click", exitMulti);

el("pBack").addEventListener("click", stopPlayer);
el("pPrev").addEventListener("click", () => stepChannel(-1));
el("pNext").addEventListener("click", () => stepChannel(1));
el("pPlay").addEventListener("click", () => {
  if (video.paused) {
    video.play().catch(() => {});
    el("pPlay").textContent = "⏸";
  } else {
    video.pause();
    el("pPlay").textContent = "▶";
  }
});

video.addEventListener("pause", () => (el("pPlay").textContent = "▶"));
video.addEventListener("play", () => (el("pPlay").textContent = "⏸"));
video.addEventListener("waiting", () => spinner.classList.remove("hidden"));
video.addEventListener("playing", () => spinner.classList.add("hidden"));
video.addEventListener("stalled", () => spinner.classList.remove("hidden"));

el("pMute").addEventListener("click", () => {
  video.muted = !video.muted;
  el("pMute").textContent = video.muted ? "🔇" : "🔊";
});

el("pVolume").addEventListener("input", (e) => {
  video.volume = Number(e.target.value) / 100;
  video.muted = video.volume === 0;
  el("pMute").textContent = video.muted ? "🔇" : "🔊";
  save(LS.volume, video.volume);
});

el("pPip").addEventListener("click", async () => {
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await video.requestPictureInPicture();
  } catch (e) {}
});

function toggleFullscreen() {
  if (window.umay && window.umay.isDesktop) {
    window.umay.toggleFullscreen();
    return;
  }
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

el("pFull").addEventListener("click", toggleFullscreen);
el("btnFullTop").addEventListener("click", toggleFullscreen);

player.addEventListener("mousemove", wakeBar);
player.addEventListener("click", (e) => {
  if (e.target === video) {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }
  wakeBar();
});

document.addEventListener("keydown", (e) => {
  const typing = document.activeElement && document.activeElement.tagName === "INPUT";
  if (e.key === "/" && !typing) {
    e.preventDefault();
    el("search").focus();
    return;
  }
  if (typing) {
    if (e.key === "Escape") document.activeElement.blur();
    return;
  }
  if (e.key === "Escape") {
    if (!player.classList.contains("hidden")) stopPlayer();
    else if (state.multi) exitMulti();
    return;
  }
  if (e.key === "f" || e.key === "F") toggleFullscreen();
  if (e.key === "m" || e.key === "M") el("pMute").click();
  if (e.code === "Space" && !player.classList.contains("hidden")) {
    e.preventDefault();
    el("pPlay").click();
  }
  if (!player.classList.contains("hidden")) {
    if (e.key === "ArrowRight" || e.key === "PageDown") stepChannel(1);
    if (e.key === "ArrowLeft" || e.key === "PageUp") stepChannel(-1);
  }
});

/* ---------------- başlangıç ---------------- */
renderGroups();
syncFilterButtons();
renderGrid();
