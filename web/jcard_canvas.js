/* J-Card & Cassette Label 300 DPI Canvas Renderer */

const JCardStudio = (() => {
  const DPI = 300;
  const MM_TO_PX = DPI / 25.4;
  const mm = (v) => Math.round(v * MM_TO_PX);
  const ptToPx = (pt) => (pt * DPI) / 72;

  const A4_W_MM = 210.0;
  const A4_H_MM = 297.0;
  const BACK_W_MM = 25.5;
  const SPINE_W_MM = 12.5;
  const FRONT_W_MM = 65.0;
  const EXTRA_FLAP_MM = 63.0;
  const CARD_H_MM = 101.5;
  const BLEED_MM = 3.0;

  let loadedPhoto = null;
  let photoDataUrl = "";

  function drawDashed(ctx, x1, y1, x2, y2, color, width, dash, gap) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([dash, gap]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function measureTracked(ctx, text, trackingPx) {
    if (!text) return 0;
    const chars = Array.from(text);
    let total = 0;
    for (let i = 0; i < chars.length; i++) {
      total += ctx.measureText(chars[i]).width;
      if (i < chars.length - 1) total += trackingPx;
    }
    return total;
  }

  function fillTrackedCentered(ctx, text, centerX, y, trackingPx) {
    if (trackingPx === 0) {
      ctx.textAlign = "center";
      ctx.fillText(text, centerX, y);
      return;
    }
    const chars = Array.from(text);
    const totalW = measureTracked(ctx, text, trackingPx);
    let x = centerX - totalW / 2;
    ctx.textAlign = "left";
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], x, y);
      x += ctx.measureText(chars[i]).width + trackingPx;
    }
  }

  function getPalette(ctx, mode, topY, bottomY) {
    if (mode === "gold") {
      const g = ctx.createLinearGradient(0, topY, 0, bottomY);
      g.addColorStop(0, "#f8e098");
      g.addColorStop(0.45, "#e2b75b");
      g.addColorStop(1, "#ad7e2c");
      return { fill: g, solid: "#e2b75b", spine: "#f8e098" };
    }
    if (mode === "champagne") {
      const g = ctx.createLinearGradient(0, topY, 0, bottomY);
      g.addColorStop(0, "#fff2cc");
      g.addColorStop(0.5, "#edd18b");
      g.addColorStop(1, "#c79e4b");
      return { fill: g, solid: "#edd18b", spine: "#fff2cc" };
    }
    if (mode === "silver") {
      const g = ctx.createLinearGradient(0, topY, 0, bottomY);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.5, "#d2d6dc");
      g.addColorStop(1, "#8d949e");
      return { fill: g, solid: "#d2d6dc", spine: "#eceff3" };
    }
    if (mode === "crimson") {
      return { fill: "#e63946", solid: "#e63946", spine: "#e63946" };
    }
    return { fill: "#faf5eb", solid: "#faf5eb", spine: "#faf5eb" };
  }

  function drawProceduralCover(ctx, x, y, w, h) {
    const bg = ctx.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, "#231215");
    bg.addColorStop(0.5, "#150e10");
    bg.addColorStop(1, "#2a1a12");
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);

    // Subtle analog reel rings
    ctx.save();
    ctx.strokeStyle = "rgba(226, 183, 91, 0.18)";
    ctx.lineWidth = mm(0.45);
    const cx = x + w / 2;
    const cy = y + h * 0.42;
    for (const r of [12, 18, 24]) {
      ctx.beginPath();
      ctx.arc(cx, cy, mm(r), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(226, 183, 91, 0.12)";
    ctx.beginPath();
    ctx.arc(cx, cy, mm(6), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTrackSection(ctx, label, tracks, x1, x2, startY, rowCount, rowStepMm, trackPt, fontFamily) {
    ctx.fillStyle = "#a5202a";
    ctx.font = `600 ${ptToPx(7.3)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(label, x1, startY);

    for (let row = 0; row < rowCount; row++) {
      const ly = startY + mm(6.0 + row * rowStepMm);
      ctx.strokeStyle = "#cdc3b6";
      ctx.lineWidth = Math.max(1, mm(0.2));
      ctx.beginPath();
      ctx.moveTo(x1, ly);
      ctx.lineTo(x2, ly);
      ctx.stroke();

      if (tracks[row]) {
        ctx.fillStyle = "#1a110e";
        ctx.font = `${ptToPx(trackPt)}px ${fontFamily}`;
        ctx.textBaseline = "bottom";
        ctx.fillText(tracks[row], x1, ly - mm(0.45), x2 - x1);
      }
    }
  }

  function drawShellLabel(ctx, cx, topMm, sideLabel, titleText, subtitle, pal) {
    const labelW = mm(89.0);
    const labelH = mm(42.0);
    const lx = cx - labelW / 2;
    const ly = mm(topMm);

    // Cream label body
    ctx.fillStyle = "#f7f1e5";
    ctx.fillRect(lx, ly, labelW, labelH);

    // Top dark band
    ctx.fillStyle = "#160d0c";
    ctx.fillRect(lx, ly, labelW, mm(11.5));

    ctx.fillStyle = pal.solid;
    ctx.fillRect(lx, ly + mm(11.5), labelW, mm(0.8));

    ctx.fillStyle = pal.spine;
    ctx.font = `${ptToPx(9.5)}px Georgia, serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(titleText, lx + mm(4.0), ly + mm(5.8), labelW - mm(22.0));

    ctx.fillStyle = "#f7f1e5";
    ctx.font = `700 ${ptToPx(10.0)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText(sideLabel, lx + labelW - mm(4.0), ly + mm(5.8));

    // Cutout window guide (where cassette reels appear)
    const winW = mm(42.0);
    const winH = mm(15.0);
    const wx = cx - winW / 2;
    const wy = ly + mm(16.0);
    ctx.save();
    ctx.strokeStyle = "#9c8c80";
    ctx.lineWidth = Math.max(1, mm(0.25));
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(wx, wy, winW, winH);
    ctx.restore();

    ctx.fillStyle = "#6e5c55";
    ctx.font = `${ptToPx(6.5)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(subtitle, cx, ly + labelH - mm(2.2));

    // Outer cut border
    ctx.strokeStyle = "#464646";
    ctx.lineWidth = Math.max(1, mm(0.25));
    ctx.strokeRect(lx, ly, labelW, labelH);
  }

  function render(canvas, state) {
    const ctx = canvas.getContext("2d");
    const a4W = mm(A4_W_MM);
    const a4H = mm(A4_H_MM);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, a4W, a4H);

    const is4Panel = state.cardLayout === "4panel";
    const extraW_MM = is4Panel ? EXTRA_FLAP_MM : 0;
    const totalW_MM = extraW_MM + BACK_W_MM + SPINE_W_MM + FRONT_W_MM;
    const originX_MM = (A4_W_MM - totalW_MM) / 2.0;
    const originY_MM = state.includeShellLabel ? 26.0 : 52.0;

    const ox = mm(originX_MM);
    const oy = mm(originY_MM);
    const bleed = mm(BLEED_MM);
    const extraW = mm(extraW_MM);
    const backW = mm(BACK_W_MM);
    const spineW = mm(SPINE_W_MM);
    const frontW = mm(FRONT_W_MM);
    const totalW = extraW + backW + spineW + frontW;
    const cardH = mm(CARD_H_MM);

    const backX = ox + extraW;
    const spineX = backX + backW;
    const frontX = spineX + spineW;

    const palRef = getPalette(ctx, state.colorMode, 0, 100);

    // 1. Cream Flap(s)
    ctx.fillStyle = "#f7f1e5";
    ctx.fillRect(ox - bleed, oy - bleed, extraW + backW + bleed, cardH + 2 * bleed);

    // 2. Spine
    ctx.fillStyle = "#160d0c";
    ctx.fillRect(spineX, oy - bleed, spineW, cardH + 2 * bleed);

    const accentW = Math.max(2, mm(0.5));
    ctx.fillStyle = palRef.solid;
    ctx.fillRect(spineX - accentW / 2, oy - bleed, accentW, cardH + 2 * bleed);

    // 3. Front Cover Photo
    const photoBoxW = frontW + bleed;
    const photoBoxH = cardH + 2 * bleed;

    ctx.save();
    ctx.beginPath();
    ctx.rect(frontX, oy - bleed, photoBoxW, photoBoxH);
    ctx.clip();

    if (loadedPhoto && loadedPhoto.complete && loadedPhoto.naturalWidth > 0) {
      const zoom = state.zoom / 100;
      const offsetPct = state.offsetY / 100;
      const scaleBase = Math.max(photoBoxW / loadedPhoto.naturalWidth, photoBoxH / loadedPhoto.naturalHeight);
      const scale = scaleBase * zoom;
      const drawW = loadedPhoto.naturalWidth * scale;
      const drawH = loadedPhoto.naturalHeight * scale;
      const dx = frontX + (photoBoxW - drawW) / 2;
      const dy = (oy - bleed) + (photoBoxH - drawH) / 2 + offsetPct * photoBoxH;
      ctx.drawImage(loadedPhoto, dx, dy, drawW, drawH);
    } else {
      drawProceduralCover(ctx, frontX, oy - bleed, photoBoxW, photoBoxH);
    }

    const gradStart = (oy - bleed) + photoBoxH * 0.68;
    const gradEnd = (oy - bleed) + photoBoxH;
    const grad = ctx.createLinearGradient(0, gradStart, 0, gradEnd);
    grad.addColorStop(0, "rgba(16, 10, 8, 0)");
    grad.addColorStop(0.55, "rgba(16, 10, 8, 0.58)");
    grad.addColorStop(1, "rgba(16, 10, 8, 0.96)");
    ctx.fillStyle = grad;
    ctx.fillRect(frontX, gradStart, photoBoxW, gradEnd - gradStart);
    ctx.restore();

    // 4. Front Cover Title
    const rawTitle = (state.title || "Midnight Mixtape").trim();
    const titleText = state.uppercase ? rawTitle.toUpperCase() : rawTitle;
    const trackingPx = state.tracking * 1.5;

    ctx.save();
    ctx.textBaseline = "bottom";
    ctx.font = `${state.fontStyle} ${state.fontWeight} ${ptToPx(state.titleSize)}px ${state.fontFamily}`;
    const titleBaselineY = oy + cardH - mm(state.titleBottom);
    const titleTopY = titleBaselineY - ptToPx(state.titleSize);
    const titlePal = getPalette(ctx, state.colorMode, titleTopY, titleBaselineY);

    ctx.shadowColor = "rgba(10, 6, 5, 0.88)";
    ctx.shadowBlur = 5;
    ctx.shadowOffsetX = 1.5;
    ctx.shadowOffsetY = 1.5;
    ctx.fillStyle = titlePal.fill;
    fillTrackedCentered(ctx, titleText, frontX + frontW / 2, titleBaselineY, trackingPx);
    ctx.restore();

    if (state.showRule) {
      const ruleW = mm(18);
      ctx.fillStyle = titlePal.solid;
      ctx.fillRect(
        frontX + (frontW - ruleW) / 2,
        oy + cardH - mm(Math.max(1.8, state.titleBottom - 2.4)),
        ruleW,
        Math.max(2, mm(0.45))
      );
    }

    // 5. Spine Title
    ctx.save();
    ctx.translate(spineX + spineW / 2, oy + cardH / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = titlePal.spine;
    ctx.font = `${state.fontStyle} ${state.fontWeight} ${ptToPx(state.spineSize)}px ${state.fontFamily}`;
    ctx.textBaseline = "middle";
    fillTrackedCentered(ctx, titleText, 0, 0, trackingPx * 0.65);
    ctx.restore();

    const dotR = mm(0.9);
    ctx.fillStyle = titlePal.solid;
    for (const dyMm of [7.5, CARD_H_MM - 7.5]) {
      ctx.beginPath();
      ctx.arc(spineX + spineW / 2, oy + mm(dyMm), dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Tracklists (3-panel: on back flap; 4-panel: extra flap holds full Side A & B)
    const tracksA = state.tracksA || [];
    const tracksB = state.tracksB || [];

    if (is4Panel) {
      const ex1 = ox + mm(4.0);
      const ex2 = ox + extraW - mm(4.0);
      drawTrackSection(ctx, "LADO A", tracksA, ex1, ex2, oy + mm(8.5), 7, 5.0, state.trackSize, state.fontFamily);
      drawTrackSection(ctx, "LADO B", tracksB, ex1, ex2, oy + mm(52.5), 7, 5.0, state.trackSize, state.fontFamily);

      // Back flap becomes minimal summary / notes
      const bx1 = backX + mm(2.8);
      const bx2 = backX + backW - mm(2.8);
      drawTrackSection(ctx, "NOTAS", state.notes || [], bx1, bx2, oy + mm(9.0), 12, 6.2, state.trackSize, state.fontFamily);
    } else {
      const bx1 = backX + mm(2.8);
      const bx2 = backX + backW - mm(2.8);
      drawTrackSection(ctx, "LADO A", tracksA, bx1, bx2, oy + mm(9.0), 6, 5.2, state.trackSize, state.fontFamily);
      drawTrackSection(ctx, "LADO B", tracksB, bx1, bx2, oy + mm(53.0), 6, 5.2, state.trackSize, state.fontFamily);
    }

    // Back flap subtitle footer
    ctx.fillStyle = "#6e5c55";
    ctx.font = `${ptToPx(7.0)}px Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(state.subtitle || "Compact Cassette", backX + backW / 2, oy + cardH - mm(4.0), backW - mm(3.0));

    // 7. Crop & Fold Marks outside bleed
    const markGap = mm(2.0);
    const markLen = mm(7.0);
    const markW = Math.max(2, mm(0.25));

    ctx.strokeStyle = "#464646";
    ctx.lineWidth = markW;
    for (const xc of [ox, ox + totalW]) {
      ctx.beginPath();
      ctx.moveTo(xc, oy - bleed - markGap - markLen);
      ctx.lineTo(xc, oy - bleed - markGap);
      ctx.moveTo(xc, oy + cardH + bleed + markGap);
      ctx.lineTo(xc, oy + cardH + bleed + markGap + markLen);
      ctx.stroke();
    }
    for (const yc of [oy, oy + cardH]) {
      ctx.beginPath();
      ctx.moveTo(ox - bleed - markGap - markLen, yc);
      ctx.lineTo(ox - bleed - markGap, yc);
      ctx.moveTo(ox + totalW + bleed + markGap, yc);
      ctx.lineTo(ox + totalW + bleed + markGap + markLen, yc);
      ctx.stroke();
    }

    const foldXs = is4Panel ? [backX, spineX, frontX] : [spineX, frontX];
    for (const xf of foldXs) {
      drawDashed(ctx, xf, oy - bleed - markGap - markLen, xf, oy - bleed - markGap, "#ba1c28", markW, 10, 8);
      drawDashed(ctx, xf, oy + cardH + bleed + markGap, xf, oy + cardH + bleed + markGap + markLen, "#ba1c28", markW, 10, 8);
    }

    // 8. Optional Cassette Shell Labels
    if (state.includeShellLabel) {
      const baseShellTop = originY_MM + CARD_H_MM + 16.0;
      drawShellLabel(ctx, a4W / 2, baseShellTop, "LADO A", titleText, state.subtitle || "Compact Cassette", titlePal);
      drawShellLabel(ctx, a4W / 2, baseShellTop + 48.0, "LADO B", titleText, state.subtitle || "Compact Cassette", titlePal);
    }

    // 9. Print Instructions
    const infoY = mm((state.includeShellLabel ? originY_MM + CARD_H_MM + 114.0 : originY_MM + CARD_H_MM + 18.0));
    const infoX = mm(28.0);
    ctx.fillStyle = "#140d0b";
    ctx.font = `700 ${ptToPx(10.5)}px "Segoe UI", sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(`CASSETTE STUDIO — "${rawTitle.toUpperCase()}" (${is4Panel ? "4 PAINÉIS" : "3 PAINÉIS"})`, infoX, infoY);

    const lines = [
      "1. Imprimir em folha A4 a 100% de escala (Tamanho real — não ajustar à página).",
      "2. Papel recomendado: 160 a 220 g/m² para J-Card; papel autocolante para etiquetas.",
      `3. Cortar pelas marcas pretas exteriores (${totalW_MM.toFixed(1)} × ${CARD_H_MM.toFixed(1)} mm) e dobrar nos tracejados vermelhos.`
    ];
    ctx.fillStyle = "#413a37";
    ctx.font = `${ptToPx(8.6)}px "Segoe UI", sans-serif`;
    lines.forEach((line, i) => {
      ctx.fillText(line, infoX, infoY + mm(6.8 + i * 5.2));
    });
  }

  function setPhotoDataUrl(url, onReady) {
    photoDataUrl = url || "";
    if (!photoDataUrl) {
      loadedPhoto = null;
      if (onReady) onReady();
      return;
    }
    const img = new Image();
    img.onload = () => {
      loadedPhoto = img;
      if (onReady) onReady();
    };
    img.src = photoDataUrl;
  }

  function getPhotoDataUrl() {
    return photoDataUrl;
  }

  return { render, setPhotoDataUrl, getPhotoDataUrl };
})();
