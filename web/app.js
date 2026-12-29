/* Cassette Studio Frontend Controller */

const appState = {
  serverOnline: false,
  tapes: { C46: 23, C60: 30, C90: 45, C100: 50, C110: 55, C120: 60 },
  presets: {},
  safetySec: 20,
  sides: { A: [], B: [] },
  fontWeight: "normal",
  fontStyle: "normal",
  renderTimer: null,
  playerTimer: null,
};

function mmss(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function getTapeCode() {
  const sel = document.getElementById("tapeSelect").value;
  if (sel === "custom") {
    return document.getElementById("customTapeMin").value || "45";
  }
  return sel;
}

function getSideSeconds() {
  const code = getTapeCode();
  const min = appState.tapes[code] ?? parseFloat(code) ?? 45;
  return Math.max(10, min * 60 - appState.safetySec);
}

function calcSideDuration(list) {
  if (!list.length) return 0;
  const cf = parseFloat(document.getElementById("crossfadeInput").value) || 0;
  const gap = cf > 0 ? 0 : (parseFloat(document.getElementById("gapInput").value) || 0);
  const dur = list.reduce((acc, t) => acc + (t.dur || 0), 0);
  return dur + Math.max(0, list.length - 1) * (cf > 0 ? -cf : gap);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Erro HTTP ${res.status}`);
  return data;
}

function renderTracksUI() {
  const sideSec = getSideSeconds();

  for (const side of ["A", "B"]) {
    const listEl = document.getElementById(`list${side}`);
    const tracks = appState.sides[side];
    const total = calcSideDuration(tracks);
    const pct = Math.min(100, (total / sideSec) * 100);
    const over = total > sideSec;

    const metaEl = document.getElementById(`side${side}Meta`);
    const barEl = document.getElementById(`side${side}Bar`);
    const diff = over
      ? `⚠ excede ${mmss(total - sideSec)}`
      : `livre ${mmss(sideSec - total)}`;
    metaEl.textContent = `${tracks.length} faixa${tracks.length === 1 ? "" : "s"} · ${mmss(total)} / ${mmss(sideSec)} (${diff})`;
    barEl.style.width = `${pct.toFixed(1)}%`;
    barEl.classList.toggle("over", over);

    listEl.innerHTML = "";
    tracks.forEach((t, idx) => {
      const row = document.createElement("div");
      row.className = "track-row";
      row.innerHTML = `
        <div class="track-num">${side}${String(idx + 1).padStart(2, "0")}</div>
        <div style="min-width:0;">
          <div class="track-title" title="${t.title}">${t.title}</div>
          <div class="track-stats">${mmss(t.dur)} · ${t.lufs.toFixed(1)} LUFS · Pico ${t.peak.toFixed(1)} dBFS</div>
        </div>
        <div class="track-btns">
          <button class="icon-btn" data-act="play" title="Ouvir excerto">▶</button>
          <button class="icon-btn" data-act="up" title="Subir">▲</button>
          <button class="icon-btn" data-act="down" title="Descer">▼</button>
          <button class="icon-btn" data-act="swap" title="Mudar para o outro lado">⇄</button>
          <button class="icon-btn" data-act="del" title="Remover">✕</button>
        </div>
      `;

      row.querySelector('[data-act="play"]').onclick = async () => {
        if (!appState.serverOnline) return;
        await api("/api/preview-track", {
          method: "POST",
          body: JSON.stringify({ path: t.path, title: t.title }),
        });
      };
      row.querySelector('[data-act="up"]').onclick = () => {
        if (idx > 0) {
          [tracks[idx - 1], tracks[idx]] = [tracks[idx], tracks[idx - 1]];
          updateAll();
        }
      };
      row.querySelector('[data-act="down"]').onclick = () => {
        if (idx < tracks.length - 1) {
          [tracks[idx + 1], tracks[idx]] = [tracks[idx], tracks[idx + 1]];
          updateAll();
        }
      };
      row.querySelector('[data-act="swap"]').onclick = () => {
        const other = side === "A" ? "B" : "A";
        const [item] = tracks.splice(idx, 1);
        appState.sides[other].push(item);
        updateAll();
      };
      row.querySelector('[data-act="del"]').onclick = () => {
        tracks.splice(idx, 1);
        updateAll();
      };

      listEl.appendChild(row);
    });
  }
}

function formatCoverTrack(t, idx, includeDur) {
  const num = `${idx + 1}. `;
  return includeDur ? `${num}${t.title} (${mmss(t.dur)})` : `${num}${t.title}`;
}

function getCoverState() {
  const sync = document.getElementById("syncTracksCheck").checked;
  const showDur = document.getElementById("showDurCheck").checked;

  let tracksA, tracksB;
  if (sync && (appState.sides.A.length || appState.sides.B.length)) {
    tracksA = appState.sides.A.map((t, i) => formatCoverTrack(t, i, showDur));
    tracksB = appState.sides.B.map((t, i) => formatCoverTrack(t, i, showDur));
  } else {
    tracksA = document.getElementById("sideACoverInput").value.split("\n").map((s) => s.trim()).filter(Boolean);
    tracksB = document.getElementById("sideBCoverInput").value.split("\n").map((s) => s.trim()).filter(Boolean);
  }

  return {
    title: document.getElementById("titleInput").value,
    subtitle: document.getElementById("subtitleInput").value,
    cardLayout: document.getElementById("cardLayoutSelect").value,
    includeShellLabel: document.getElementById("shellLabelCheck").checked,
    fontFamily: document.getElementById("fontSelect").value,
    fontWeight: appState.fontWeight,
    fontStyle: appState.fontStyle,
    colorMode: document.getElementById("colorSelect").value,
    uppercase: document.getElementById("uppercaseCheck").checked,
    showRule: document.getElementById("ruleCheck").checked,
    titleSize: parseFloat(document.getElementById("titleSizeRange").value),
    spineSize: parseFloat(document.getElementById("spineSizeRange").value),
    tracking: parseInt(document.getElementById("trackingRange").value, 10),
    titleBottom: parseFloat(document.getElementById("titleBottomRange").value),
    trackSize: parseFloat(document.getElementById("trackSizeRange").value),
    zoom: parseInt(document.getElementById("zoomRange").value, 10),
    offsetY: parseInt(document.getElementById("offsetYRange").value, 10),
    tracksA,
    tracksB,
    notes: [],
  };
}

function updateCoverReadouts() {
  document.getElementById("titleSizeVal").textContent = `${Number(document.getElementById("titleSizeRange").value).toFixed(1)} pt`;
  document.getElementById("spineSizeVal").textContent = `${Number(document.getElementById("spineSizeRange").value).toFixed(1)} pt`;
  document.getElementById("trackingVal").textContent = `${document.getElementById("trackingRange").value} px`;
  document.getElementById("titleBottomVal").textContent = `${Number(document.getElementById("titleBottomRange").value).toFixed(1)} mm`;
  document.getElementById("trackSizeVal").textContent = `${Number(document.getElementById("trackSizeRange").value).toFixed(1)} pt`;
  document.getElementById("zoomVal").textContent = `${document.getElementById("zoomRange").value}%`;
  document.getElementById("offsetYVal").textContent = document.getElementById("offsetYRange").value;
}

function renderCover() {
  updateCoverReadouts();
  const canvas = document.getElementById("previewCanvas");
  JCardStudio.render(canvas, getCoverState());
}

function updateAll() {
  renderTracksUI();
  renderCover();
}

function getMasterConfig() {
  const hfVal = document.getElementById("hfSelect").value;
  return {
    tape: getTapeCode(),
    mol: parseFloat(document.getElementById("molInput").value) || 6.0,
    snr: parseFloat(document.getElementById("snrInput").value) || 56.0,
    norm: document.getElementById("normSelect").value,
    ratio: parseFloat(document.getElementById("ratioInput").value) || 2.5,
    gap: parseFloat(document.getElementById("gapInput").value) || 0.0,
    crossfade: parseFloat(document.getElementById("crossfadeInput").value) || 0.0,
    fade_end: parseFloat(document.getElementById("fadeInput").value) || 0.0,
    hf_protect: hfVal ? parseInt(hfVal, 10) : null,
    lowcut: parseFloat(document.getElementById("lowcutInput").value) || 0.0,
    highcut: parseFloat(document.getElementById("highcutInput").value) || 0.0,
    tone: parseFloat(document.getElementById("toneInput").value) || 400.0,
    compress: document.getElementById("compressCheck").checked,
    mono: document.getElementById("monoCheck").checked,
    trim: document.getElementById("trimCheck").checked,
    pad: document.getElementById("padCheck").checked,
    out: document.getElementById("outDirInput").value || "mixtape",
  };
}

function applyPresetValues(key) {
  const p = appState.presets[key];
  const noteEl = document.getElementById("presetNote");
  if (!p) {
    noteEl.textContent = "";
    return;
  }
  const v = p.valores;
  document.getElementById("molInput").value = v.mol;
  document.getElementById("snrInput").value = v.snr;
  document.getElementById("normSelect").value = v.norm;
  document.getElementById("ratioInput").value = v.ratio;
  document.getElementById("gapInput").value = v.gap;
  document.getElementById("fadeInput").value = v.fade_end;
  document.getElementById("hfSelect").value = v.hf_protect ? String(v.hf_protect) : "";
  document.getElementById("lowcutInput").value = v.lowcut;
  document.getElementById("highcutInput").value = v.highcut;
  document.getElementById("toneInput").value = v.tone;
  document.getElementById("monoCheck").checked = Boolean(v.mono);
  noteEl.textContent = p.nota;
  updateAll();
}

async function pollRender() {
  const st = await api("/api/render/status");
  document.getElementById("renderLog").textContent = st.logs.join("\n");
  if (st.running) {
    appState.renderTimer = setTimeout(pollRender, 600);
  } else {
    document.getElementById("renderBtn").disabled = false;
  }
}

async function pollPlayer() {
  if (!appState.serverOnline) return;
  try {
    const st = await api("/api/player/status");
    document.getElementById("playerLabel").textContent =
      st.state === "idle" ? "Pronto" : `${st.label} (${st.state === "paused" ? "em pausa" : "a tocar"})`;
    document.getElementById("playerTime").textContent = `${mmss(st.elapsed_sec)} / ${mmss(st.total_sec)}`;
    document.getElementById("playerBar").style.width = `${(st.progress * 100).toFixed(1)}%`;
  } catch (_) {}
}

async function init() {
  // Tabs
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab, .tab-panel").forEach((el) => el.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  // Check backend
  try {
    const cfg = await api("/api/config");
    appState.serverOnline = true;
    appState.tapes = cfg.tapes;
    appState.presets = cfg.presets;
    appState.safetySec = cfg.safety_sec;
    document.getElementById("outDirInput").value = cfg.default_out;

    const presetSel = document.getElementById("presetSelect");
    Object.entries(cfg.presets).forEach(([k, obj]) => {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = obj.label || k;
      presetSel.appendChild(opt);
    });
    appState.playerTimer = setInterval(pollPlayer, 500);
  } catch (_) {
    appState.serverOnline = false;
    document.getElementById("offlineBanner").classList.remove("hidden");
    ["addTracksBtn", "autoFitBtn", "renderBtn", "playToneBtn", "playSideABtn", "playSideBBtn", "saveCoverServerBtn"]
      .forEach((id) => (document.getElementById(id).disabled = true));
    // Default to Cover tab if running static on GitHub Pages
    document.querySelector('.tab[data-tab="cover"]').click();
  }

  // Track controls
  document.getElementById("tapeSelect").addEventListener("change", (e) => {
    document.getElementById("customTapeMin").classList.toggle("hidden", e.target.value !== "custom");
    updateAll();
  });
  ["customTapeMin", "gapInput", "crossfadeInput"].forEach((id) => {
    document.getElementById(id).addEventListener("input", updateAll);
  });

  document.getElementById("addTracksBtn").addEventListener("click", async () => {
    const res = await api("/api/pick-files", { method: "POST", body: "{}" });
    if (res.errors?.length) {
      alert("Alguns ficheiros falharam:\n" + res.errors.map((e) => `${e.path}: ${e.error}`).join("\n"));
    }
    if (res.tracks?.length) {
      const all = [...appState.sides.A, ...appState.sides.B, ...res.tracks];
      const fit = await api("/api/auto-fit", {
        method: "POST",
        body: JSON.stringify({
          tracks: all,
          tape: getTapeCode(),
          gap: parseFloat(document.getElementById("gapInput").value) || 0,
          crossfade: parseFloat(document.getElementById("crossfadeInput").value) || 0,
          layout: document.getElementById("layoutSelect").value,
        }),
      });
      appState.sides.A = fit.A;
      appState.sides.B = fit.B;
      updateAll();
    }
  });

  document.getElementById("autoFitBtn").addEventListener("click", async () => {
    const all = [...appState.sides.A, ...appState.sides.B];
    const fit = await api("/api/auto-fit", {
      method: "POST",
      body: JSON.stringify({
        tracks: all,
        tape: getTapeCode(),
        gap: parseFloat(document.getElementById("gapInput").value) || 0,
        crossfade: parseFloat(document.getElementById("crossfadeInput").value) || 0,
        layout: document.getElementById("layoutSelect").value,
      }),
    });
    appState.sides.A = fit.A;
    appState.sides.B = fit.B;
    updateAll();
  });

  document.getElementById("sortLufsBtn").addEventListener("click", () => {
    ["A", "B"].forEach((s) => appState.sides[s].sort((a, b) => a.lufs - b.lufs));
    updateAll();
  });

  document.getElementById("sortTitleBtn").addEventListener("click", () => {
    ["A", "B"].forEach((s) => appState.sides[s].sort((a, b) => a.title.localeCompare(b.title)));
    updateAll();
  });

  // Preset & render
  document.getElementById("presetSelect").addEventListener("change", (e) => applyPresetValues(e.target.value));
  document.getElementById("pickOutBtn").addEventListener("click", async () => {
    const res = await api("/api/pick-folder", {
      method: "POST",
      body: JSON.stringify({ initial_dir: document.getElementById("outDirInput").value }),
    });
    if (res.folder) document.getElementById("outDirInput").value = res.folder;
  });

  document.getElementById("renderBtn").addEventListener("click", async () => {
    if (!appState.sides.A.length && !appState.sides.B.length) {
      alert("Adiciona primeiro músicas no separador 1.");
      return;
    }
    document.getElementById("renderBtn").disabled = true;
    await api("/api/render", {
      method: "POST",
      body: JSON.stringify({ config: getMasterConfig(), sides: appState.sides }),
    });
    pollRender();
  });

  // Player controls
  document.getElementById("playToneBtn").addEventListener("click", async () => {
    await api("/api/play-tone", {
      method: "POST",
      body: JSON.stringify({ freq: parseFloat(document.getElementById("toneInput").value) || 400 }),
    });
  });
  document.getElementById("playSideABtn").addEventListener("click", async () => {
    await api("/api/play-side", {
      method: "POST",
      body: JSON.stringify({ side: "A", out: document.getElementById("outDirInput").value }),
    });
  });
  document.getElementById("playSideBBtn").addEventListener("click", async () => {
    await api("/api/play-side", {
      method: "POST",
      body: JSON.stringify({ side: "B", out: document.getElementById("outDirInput").value }),
    });
  });
  document.getElementById("pauseBtn").addEventListener("click", () => api("/api/player/pause", { method: "POST", body: "{}" }));
  document.getElementById("stopBtn").addEventListener("click", () => api("/api/player/stop", { method: "POST", body: "{}" }));

  // Cover controls
  document.querySelectorAll(".pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      appState.fontWeight = btn.dataset.weight;
      appState.fontStyle = btn.dataset.style;
      renderCover();
    });
  });

  [
    "titleInput", "subtitleInput", "cardLayoutSelect", "syncTracksCheck", "showDurCheck", "shellLabelCheck",
    "zoomRange", "offsetYRange", "fontSelect", "colorSelect", "uppercaseCheck", "ruleCheck",
    "titleSizeRange", "spineSizeRange", "trackingRange", "titleBottomRange",
    "sideACoverInput", "sideBCoverInput", "trackSizeRange",
  ].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener("input", renderCover);
    el.addEventListener("change", renderCover);
  });

  document.getElementById("pickPhotoBtn").addEventListener("click", () => {
    document.getElementById("photoFileInput").click();
  });
  document.getElementById("photoFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => JCardStudio.setPhotoDataUrl(reader.result, renderCover);
    reader.readAsDataURL(file);
  });
  document.getElementById("clearPhotoBtn").addEventListener("click", () => {
    JCardStudio.setPhotoDataUrl("", renderCover);
  });

  document.getElementById("printCoverBtn").addEventListener("click", () => window.print());
  document.getElementById("downloadCoverBtn").addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "capa-cassete-A4-300dpi.png";
    link.href = document.getElementById("previewCanvas").toDataURL("image/png");
    link.click();
  });
  document.getElementById("saveCoverServerBtn").addEventListener("click", async () => {
    const res = await api("/api/save-cover", {
      method: "POST",
      body: JSON.stringify({
        out: document.getElementById("outDirInput").value,
        png_data_url: document.getElementById("previewCanvas").toDataURL("image/png"),
      }),
    });
    alert("Capa guardada em:\n" + res.saved.join("\n"));
  });

  // Save / Load Project JSON
  document.getElementById("saveProjBtn").addEventListener("click", () => {
    const payload = {
      version: 1,
      sides: appState.sides,
      config: getMasterConfig(),
      preset: document.getElementById("presetSelect").value,
      cover: {
        ...getCoverState(),
        syncTracks: document.getElementById("syncTracksCheck").checked,
        showDur: document.getElementById("showDurCheck").checked,
        sideACoverText: document.getElementById("sideACoverInput").value,
        sideBCoverText: document.getElementById("sideBCoverInput").value,
        photoDataUrl: JCardStudio.getPhotoDataUrl(),
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.download = "projeto.mixtape.json";
    link.href = URL.createObjectURL(blob);
    link.click();
  });

  document.getElementById("loadProjBtn").addEventListener("click", () => {
    document.getElementById("projectFileInput").click();
  });
  document.getElementById("projectFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const proj = JSON.parse(reader.result);
      if (proj.sides) appState.sides = proj.sides;
      if (proj.cover) {
        document.getElementById("titleInput").value = proj.cover.title || "Midnight Mixtape";
        document.getElementById("subtitleInput").value = proj.cover.subtitle || "Compact Cassette";
        document.getElementById("cardLayoutSelect").value = proj.cover.cardLayout || "3panel";
        document.getElementById("shellLabelCheck").checked = Boolean(proj.cover.includeShellLabel);
        document.getElementById("syncTracksCheck").checked = proj.cover.syncTracks ?? true;
        document.getElementById("showDurCheck").checked = Boolean(proj.cover.showDur);
        document.getElementById("sideACoverInput").value = proj.cover.sideACoverText || "";
        document.getElementById("sideBCoverInput").value = proj.cover.sideBCoverText || "";
        JCardStudio.setPhotoDataUrl(proj.cover.photoDataUrl || "", updateAll);
      } else {
        updateAll();
      }
    };
    reader.readAsText(file);
  });

  updateAll();
}

init();
