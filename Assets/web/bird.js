/* Bird species extension for CatRig / CatClips / CatAudio
 * Adds: cockatiel (玄鳳鸚鵡), bluebird (藍知更鳥), sparrow (肥麻雀)
 * Limbs mapping:
 *   legFL / legFR = Left / Right WINGS (kept y >= 14 so foot-pinning never pins them)
 *   legBL / legBR = Slender avian legs & perched feet
 *   earL  / earR  = Crown crest feathers
 */
(() => {
  "use strict";

  const Rig = window.CatRig;
  const Clips = window.CatClips;
  const Pose = window.CatPose;
  if (!Rig || !Clips || !Pose) {
    throw new Error("bird.js requires engine.js (CatPose, CatRig, CatClips) to be loaded first.");
  }

  const { sin, cos, abs, min, max, sqrt, hypot, PI } = Math;
  const DEG = Pose.DEG;
  const TAU = PI * 2;
  const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const frac = (x) => x - Math.floor(x);
  const sinT = (t) => sin(t * TAU);
  const cosT = (t) => cos(t * TAU);
  const bump = (t, c, w) => {
    const d = (t - c) / w;
    return abs(d) < 1 ? (1 + cos(d * PI)) * 0.5 : 0;
  };
  const win = (t, a, b, f = 0.08) => ss(a, a + f, t) * (1 - ss(b - f, b, t));

  // Extra sticker speech-bubble letters for "CHIRP!"
  const BIRD_LETTERS = {
    C: [8.4, [[8.0, 1.5], [5.8, 0.0], [2.6, 0.6], [0.4, 3.3], [0.4, 6.8], [2.6, 9.6], [5.8, 10.1], [8.2, 8.6]]],
    H: [8.4, [[0.6, 0.0], [0.6, 10.2]], [[7.8, 0.0], [7.8, 10.2]], [[0.6, 5.1], [7.8, 5.1]]],
    I: [3.2, [[1.6, 0.0], [1.6, 10.2]], [[0.0, 0.0], [3.2, 0.0]], [[0.0, 10.2], [3.2, 10.2]]],
    R: [8.4, [[0.6, 10.2], [0.6, 0.0], [5.2, 0.0], [7.4, 1.2], [7.6, 3.2], [5.8, 5.0], [0.6, 5.1]], [[4.4, 5.1], [8.0, 10.2]]],
    P: [8.0, [[0.6, 10.2], [0.6, 0.0], [5.2, 0.0], [7.3, 1.4], [7.3, 3.8], [5.2, 5.4], [0.6, 5.4]]],
    T: [8.0, [[0.0, 0.2], [8.0, 0.2]], [[4.0, 0.2], [4.0, 10.2]]],
  };

  // Skull geometry dimensions for our cute plump round songbird head
  const SKULL = [20.8, 19.6, 20.6];
  const HEAD_SCALE = 0.88;

  // Build projected ellipse contour around a 3D point inside head space
  function headEllipse(rig, g, cx, cy, cz, rx, ry, rz, steps = 28) {
    const ax = rig.headAxes;
    const p0 = g.project(g.hp(rig, cx, cy, cz));
    const px = g.project(ax.x);
    const py = g.project(ax.y);
    const pz = g.project(ax.z);
    // Offset projected axes (origin already subtracted by project? project(dir) works since linear!)
    const vx = { x: px.x, y: px.y };
    const vy = { x: py.x, y: py.y };
    const vz = { x: pz.x, y: pz.y };
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * TAU;
      const ca = cos(a);
      const sa = sin(a);
      const tx = (vx.x * ca + vx.y * sa) * rx;
      const ty = (vy.x * ca + vy.y * sa) * ry;
      const tz = (vz.x * ca + vz.y * sa) * rz;
      const len = hypot(tx, ty, tz) || 1;
      pts.push([
        p0.x + (vx.x * rx * tx + vy.x * ry * ty + vz.x * rz * tz) / len,
        p0.y + (vx.y * rx * tx + vy.y * ry * ty + vz.y * rz * tz) / len,
      ]);
    }
    return pts;
  }

  function traceSmoothPoly(ctx, pts) {
    const n = pts.length;
    if (n < 3) return;
    ctx.moveTo((pts[n - 1][0] + pts[0][0]) * 0.5, (pts[n - 1][1] + pts[0][1]) * 0.5);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5);
    }
    ctx.closePath();
  }

  function drawCapsule(ctx, p0, r0, p1, r1) {
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const d = hypot(dx, dy);
    if (d < 0.01) {
      ctx.arc(p0.x, p0.y, max(r0, r1), 0, TAU);
      return;
    }
    const ang = Math.atan2(dy, dx);
    const s = clamp((r0 - r1) / d, -0.98, 0.98);
    const spread = Math.acos(s);
    ctx.arc(p0.x, p0.y, r0, ang + spread, ang - spread + TAU);
    ctx.arc(p1.x, p1.y, r1, ang - spread, ang + spread);
    ctx.closePath();
  }

  // Return beak ellipsoid lumps so the outer white sticker silhouette hugs the beak!
  function birdSkull(pose) {
    const coat = Rig.COATS[Rig.coat] || {};
    const open = clamp(pose.mouth && pose.mouth.open || 0, 0, 1.1);
    const isCockatiel = coat.crestStyle === "cockatiel";
    const upperZ = isCockatiel ? 22.8 : 22.4;
    const upperLen = isCockatiel ? 6.2 : 5.4;
    const upperH = isCockatiel ? 4.4 : 3.5;
    const upperW = isCockatiel ? 5.2 : 4.4;
    const lowerDrop = open * 3.6;

    const lumps = [
      [
        { x: 0, y: -1.8 + open * 1.1, z: upperZ, r: [upperW, upperH, upperLen] },
        { x: 0, y: -3.0 + open * 1.3, z: upperZ + upperLen * 0.72, r: [upperW * 0.56, upperH * 0.62, upperLen * 0.52] },
      ],
    ];
    if (open > 0.08) {
      lumps.push([
        { x: 0, y: -4.2 - lowerDrop, z: upperZ - 0.6, r: [upperW * 0.74, 2.3, upperLen * 0.72] },
      ]);
    }
    return lumps;
  }

  // Crown crest feathers mapped onto earL / earR
  function birdEars(side, earPose, hi) {
    const coat = Rig.COATS[Rig.coat] || {};
    const style = coat.crestStyle || "round";
    const pitch = earPose && earPose.pitch || 0;
    const splay = earPose && earPose.splay || 0;
    const n = hi ? 10 : 6;
    const pts = [];

    if (style === "cockatiel") {
      // Sweeping yellow spiky crest curving gracefully up & back from the crown
      const baseX = side * 1.4;
      const len = side > 0 ? 23.0 : 17.0;
      const leanBack = side > 0 ? 0.48 : 0.85;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const curve = t * t;
        const x = baseX + side * (splay * 6.5 * t + t * (side > 0 ? 1.4 : -0.8));
        const y = 17.8 + len * t * (0.98 - 0.22 * curve) - pitch * 5.0 * t;
        const z = 5.2 - len * t * (leanBack + 0.42 * curve) - pitch * 4.5 * t;
        const w = mix(3.4, 0.85, Math.pow(t, 0.78));
        const h = mix(2.2, 0.85, t);
        pts.push({
          x, y, z,
          hw: w,
          hh: h,
          th: mix(2.4, 0.8, t),
          a: -0.32 - pitch * 0.45,
          b: side * (0.08 + splay * 0.15),
        });
      }
      return pts;
    }

    if (style === "tuft") {
      // Tiny cute crown tuft for bluebird
      const len = side > 0 ? 7.2 : 5.2;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        pts.push({
          x: side * (1.8 + t * 1.0 + splay * 2.5 * t),
          y: 17.8 + len * t * 0.82 - pitch * 2.5 * t,
          z: 0.5 - len * t * 0.85 - pitch * 2.0 * t,
          hw: mix(3.4, 1.3, t),
          hh: mix(2.2, 1.1, t),
          th: mix(2.4, 1.2, t),
          a: -0.5,
          b: 0,
        });
      }
      return pts;
    }

    // Plump round sparrow crown feathers nestled smoothly on skull
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      pts.push({
        x: side * (2.6 + t * 1.5),
        y: 16.5 + 3.2 * (1 - t) - pitch * 1.5 * t,
        z: 1.5 - 6.0 * t,
        hw: mix(3.8, 1.9, t),
        hh: mix(2.4, 1.4, t),
        th: mix(2.6, 1.5, t),
        a: -0.4,
        b: 0,
      });
    }
    return pts;
  }

  // Extra feather lumps: wing flight feathers + fanned tail tips
  function birdLumps(rig, pose, g) {
    const out = [];
    const backDir = g.nrm(g.sub(rig.pelvis, rig.chest), g.V(0, 0, -1));
    const tailTip = rig.tail[rig.tail.length - 1];
    const tailPrev = rig.tail[max(0, rig.tail.length - 2)];
    const tailDir = g.nrm(g.sub(tailTip, tailPrev), backDir);
    const tailSide = g.nrm(g.cross(g.V(0, 1, 0), tailDir), g.V(1, 0, 0));

    // Three fanned tail feather lobes for an unmistakably avian silhouette
    const fanMid = g.add(tailTip, tailDir, 2.0);
    out.push([
      { p: g.add(fanMid, tailSide, -4.6), r: 3.7, free: true },
      { p: g.add(fanMid, tailDir, 2.6), r: 3.8, free: true },
      { p: g.add(fanMid, tailSide, 4.6), r: 3.7, free: true },
    ]);

    // Feathered wing tips along legFL / legFR
    for (const key of ["legFL", "legFR"]) {
      const w = rig[key];
      const wingDir = g.nrm(g.sub(w.paw, w.knee), g.V(w._side, 0, -0.5));
      const featherTail = g.add(w.paw, wingDir, 5.2);
      const secondary = g.lerpV(w.knee, w.paw, 0.72);
      out.push([
        { p: secondary, r: 5.8, free: true },
        { p: g.lerpV(w.paw, featherTail, 0.5), r: 4.5, free: true },
        { p: featherTail, r: 3.2, free: true },
      ]);
    }
    return out;
  }

  // Paint plumage markings (clipped to outer sticker silhouette)
  function birdPaint(ctx, rig, pose, g, { coat }) {
    const camDir = g.V(0, g.SE, g.CE);
    const bodyUp = g.nrm(g.sub(rig.chest, rig.pelvis), g.V(0, 1, 0));
    const torsoCenter = g.lerpV(rig.pelvis, rig.chest, 0.52);
    const chestDir = g.nrm(g.add(bodyUp, g.V(0, -0.15, 0.9), 0.75), g.V(0, 0, 1));
    const bellyDot = g.dot(chestDir, camDir);

    // 1. Soft colored belly / breast patch (drawn first on torso)
    if (coat.belly) {
      const bp = g.project(g.add(torsoCenter, chestDir, 8.8));
      const bSide = g.nrm(g.cross(g.V(0, 1, 0), chestDir), g.V(1, 0, 0));
      const pSide = g.project(bSide);
      const rx = 15.2;
      const ry = 16.4;
      const ang = Math.atan2(pSide.y, pSide.x);
      ctx.save();
      ctx.translate(bp.x, bp.y);
      ctx.rotate(ang);
      ctx.fillStyle = coat.belly;
      ctx.globalAlpha = clamp(ss(-0.35, 0.32, bellyDot) * 0.98 + 0.16, 0, 1);
      ctx.beginPath();
      ctx.ellipse(0, 1.0, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 2. Tail feather tip band
    const tail = rig.tail;
    const tn = tail.length;
    if (tn >= 3 && coat.wingTip) {
      const t0 = g.project(tail[max(0, tn - 4)]);
      const t1 = g.project(tail[tn - 1]);
      ctx.fillStyle = coat.wingTip;
      ctx.beginPath();
      drawCapsule(ctx, t0, 4.6, t1, 5.4);
      ctx.fill();
    }

    // 3. Slender bird legs & coral/tan feet
    if (coat.feet) {
      ctx.fillStyle = coat.feet;
      for (const key of ["legBL", "legBR"]) {
        const leg = rig[key];
        const pKnee = g.project(g.lerpV(leg.hip, leg.paw, 0.35));
        const pPaw = g.project(leg.paw);
        const pFoot = g.project(leg.foot);
        const pToe = g.project(leg.toe);
        ctx.beginPath();
        drawCapsule(ctx, pKnee, 2.3, pPaw, 2.0);
        ctx.fill();
        ctx.beginPath();
        drawCapsule(ctx, pPaw, 2.2, pFoot, 2.2);
        ctx.fill();
        ctx.beginPath();
        drawCapsule(ctx, pFoot, 2.1, pToe, 1.5);
        ctx.fill();
      }
    }

    // 4. Layered wings (drawn over torso flanks so folded & flapping wings read clearly!)
    const wingCol = coat.wingTip || coat.rim;
    const headDepth = g.project(rig.head).depth;
    const bodyDepth = g.project(torsoCenter).depth;
    for (const key of ["legFL", "legFR"]) {
      const w = rig[key];
      const pHip = g.project(g.lerpV(w.hip, rig.chest, 0.18));
      const pKnee = g.project(w.knee);
      const pPaw = g.project(w.paw);
      const wingDir = g.nrm(g.sub(w.paw, w.knee), g.V(w._side * 0.4, 0, -1));
      const pTip = g.project(g.add(w.paw, wingDir, 7.0));
      if (pKnee.depth >= bodyDepth - 14 || pTip.depth >= headDepth - 10) {
        // Wing base matches main body plumage
        ctx.fillStyle = coat.fur;
        ctx.beginPath();
        drawCapsule(ctx, pHip, 8.2, pKnee, 7.2);
        ctx.fill();
        // Secondary wing bar for layered feather contrast
        if (coat.wingBar) {
          ctx.fillStyle = coat.wingBar;
          ctx.beginPath();
          drawCapsule(ctx, g.project(g.lerpV(w.hip, w.knee, 0.42)), 5.0, g.project(g.lerpV(w.knee, w.paw, 0.3)), 4.2);
          ctx.fill();
        }
        // Darker primary flight feathers tapering to wingtip
        ctx.fillStyle = wingCol;
        ctx.beginPath();
        drawCapsule(ctx, g.project(g.lerpV(w.knee, w.paw, 0.2)), 6.2, pTip, 2.6);
        ctx.fill();
      }
    }

    // 5. Cockatiel yellow head hood & crest feathers
    if (coat.headFur) {
      const hp = g.project(rig.head);
      ctx.save();
      ctx.fillStyle = coat.headFur;
      ctx.beginPath();
      g.lump(ctx, rig, 0, 0, 0, SKULL[0] * 1.07, SKULL[1] * 1.06, SKULL[2] * 1.08);
      ctx.fill();
      ctx.restore();
      if (coat.crest) {
        ctx.fillStyle = coat.crest;
        for (const side of [1, -1]) {
          const ep = side > 0 ? pose.earL : pose.earR;
          const crestPts = birdEars(side, ep, false);
          for (let i = 0; i < crestPts.length - 1; i++) {
            const a = g.project(g.hp(rig, crestPts[i].x, crestPts[i].y, crestPts[i].z));
            const b = g.project(g.hp(rig, crestPts[i + 1].x, crestPts[i + 1].y, crestPts[i + 1].z));
            ctx.beginPath();
            drawCapsule(ctx, a, crestPts[i].hw * HEAD_SCALE * 1.1, b, crestPts[i + 1].hw * HEAD_SCALE * 1.1);
            ctx.fill();
          }
        }
      }
      // Re-emphasize rim shadow under chin slightly so head separates cleanly from belly
      if (hp.depth < bodyDepth - 10) {
        ctx.save();
        ctx.fillStyle = coat.fur;
        ctx.globalAlpha = 0.16;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, SKULL[0] * HEAD_SCALE, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    // 6. Sparrow chin bib
    if (coat.bib) {
      const d = g.decal(rig, 0, -0.58, 0.55);
      const vis = ss(0.05, 0.25, d(0, 0).f);
      if (vis > 0) {
        ctx.save();
        ctx.globalAlpha = vis;
        ctx.fillStyle = coat.bib;
        const pts = [];
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * TAU;
          const pt = d(cos(a) * 6.8, sin(a) * 5.2 - 1.0);
          if (pt.ok) pts.push([pt.u, pt.v]);
        }
        if (pts.length > 3) {
          ctx.beginPath();
          traceSmoothPoly(ctx, pts);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  // Paint cheeks under eyes (soft cockatiel orange spots / sparrow cheeks)
  function birdFaceUnder(ctx, rig, pose, g, { coat }) {
    if (!coat.cheek) return;
    const isSparrow = coat.crestStyle === "round";
    for (const side of [1, -1]) {
      const d = g.decal(rig, side * (isSparrow ? 0.88 : 0.72), isSparrow ? -0.06 : -0.14, 0.45);
      const vis = ss(0.05, 0.24, d(0, 0).f);
      if (vis <= 0) continue;
      const r = isSparrow ? 4.4 : 6.1;
      const pts = [];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        const pt = d(cos(a) * r, sin(a) * (isSparrow ? 3.5 : 5.4));
        if (pt.ok) pts.push([pt.u, pt.v]);
      }
      if (pts.length < 3) continue;
      ctx.save();
      ctx.globalAlpha = vis * (isSparrow ? 0.92 : 0.95);
      ctx.fillStyle = coat.cheek;
      ctx.beginPath();
      traceSmoothPoly(ctx, pts);
      ctx.fill();
      ctx.restore();
    }
  }

  // Paint crisp 3D-projected beak + animated jaw opening & tongue
  function birdFace(ctx, rig, pose, g, { coat }) {
    const camDir = g.V(0, g.SE, g.CE);
    const faceDot = g.dot(rig.headAxes.z, camDir) / HEAD_SCALE;
    if (faceDot < -0.18) return;

    const open = clamp(pose.mouth && pose.mouth.open || 0, 0, 1.1);
    const isCockatiel = coat.crestStyle === "cockatiel";
    const vis = ss(-0.14, 0.14, faceDot);
    const hp = (x, y, z) => g.project(g.hp(rig, x, y, z));

    ctx.save();
    ctx.globalAlpha *= vis;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    const bw = isCockatiel ? 5.6 : 4.7;
    const baseZ = 18.8;
    const tipZ = isCockatiel ? 30.8 : 29.2;
    const baseY = -1.2;
    const tipY = isCockatiel ? -6.2 : -3.4;

    // Mouth cavity & cute pink tongue when open/chirping
    if (open > 0.05) {
      const mL = hp(bw * 0.68, baseY - 2.2, baseZ + 0.6);
      const mR = hp(-bw * 0.68, baseY - 2.2, baseZ + 0.6);
      const mTop = hp(0, baseY + 0.5 + open * 2.2, tipZ - 3.2);
      const mBot = hp(0, baseY - 3.4 - open * 6.4, tipZ - 3.8);
      ctx.fillStyle = coat.mouth || "#7A1F2B";
      ctx.beginPath();
      ctx.moveTo(mL.x, mL.y);
      ctx.lineTo(mTop.x, mTop.y);
      ctx.lineTo(mR.x, mR.y);
      ctx.lineTo(mBot.x, mBot.y);
      ctx.closePath();
      ctx.fill();

      if (open > 0.18) {
        const tTip = hp(0, baseY - 2.6 - open * 3.8, tipZ - 4.8);
        ctx.fillStyle = "#F08C91";
        ctx.beginPath();
        ctx.arc((mL.x + mR.x + tTip.x) / 3, (mL.y + mR.y + tTip.y) / 3 + 0.6, max(1.8, 2.5 * open), 0, TAU);
        ctx.fill();
      }
    }

    // Lower mandible (pivots down when chirping)
    const lTip = hp(0, baseY - 4.6 - open * 7.2, tipZ - (isCockatiel ? 4.2 : 1.5));
    const lL = hp(bw * 0.8, baseY - 2.0, baseZ + 0.2);
    const lR = hp(-bw * 0.8, baseY - 2.0, baseZ + 0.2);
    const lMid = hp(0, baseY - 4.8 - open * 1.4, baseZ + 1.0);
    ctx.fillStyle = coat.beakDark || coat.beak || "#B5822C";
    ctx.beginPath();
    ctx.moveTo(lL.x, lL.y);
    ctx.quadraticCurveTo(lMid.x, lMid.y, lR.x, lR.y);
    ctx.lineTo(lTip.x, lTip.y);
    ctx.closePath();
    ctx.fill();

    // Upper mandible (curved for cockatiel, pointed cone for bluebird/sparrow)
    const uTip = hp(0, tipY + open * 3.0, tipZ);
    const uTop = hp(0, baseY + (isCockatiel ? 3.8 : 2.6) + open * 1.2, baseZ + (isCockatiel ? 3.2 : 1.4));
    const uL = hp(bw, baseY - 1.3 + open * 0.6, baseZ);
    const uR = hp(-bw, baseY - 1.3 + open * 0.6, baseZ);
    ctx.fillStyle = coat.beak || "#D9A441";
    ctx.beginPath();
    ctx.moveTo(uL.x, uL.y);
    ctx.quadraticCurveTo(uTop.x, uTop.y, uR.x, uR.y);
    ctx.lineTo(uTip.x, uTip.y);
    ctx.closePath();
    ctx.fill();

    // Subtle crisp outline on beak so it reads vividly on yellow/cream faces
    ctx.strokeStyle = coat.beakRim || "#5A3F1A";
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // Cute beak highlight
    const hl = hp(bw * 0.22, baseY + 1.1 + open * 0.9, baseZ + 4.4);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.arc(hl.x, hl.y, isCockatiel ? 1.3 : 1.0, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  // Ensure wing height never drops to ground (keeps CatController from pinning wings)
  function birdPoseAdjust(pose, g) {
    for (const k in BIRD_LETTERS) {
      if (!g.LETTERS[k]) g.LETTERS[k] = BIRD_LETTERS[k];
    }
    const p = Pose.merge(Pose.rest(), pose);
    // Deep copy nested objects so we never mutate shared refs
    const out = {};
    for (const key in p) out[key] = Object.assign({}, p[key]);
    // Keep wings elevated so CatController's foot-pinning (y <= 0.9) ignores them
    if (abs(out.root.roll) < 0.35 && abs(out.root.pitch) < 0.35) {
      if (out.legFL.y < 12) out.legFL.y = 14;
      if (out.legFR.y < 12) out.legFR.y = 14;
    }
    // Keep cute rounded eyes & crisp pupils
    return out;
  }

  // Register the new "bird" species and 3 coats
  Rig.addAnimal("bird", {
    coats: {
      cockatiel: {
        label: "Cockatiel",
        labelZh: "玄鳳鸚鵡",
        fur: "#B8BDC4",
        rim: "#7E858E",
        belly: "#F2EFE6",
        headFur: "#F7E58B",
        crest: "#F5D24C",
        cheek: "#EE6B3B",
        wingTip: "#7C828C",
        wingBar: "#F6F5F0",
        beak: "#D9A441",
        beakDark: "#B8852A",
        beakRim: "#6B4E1B",
        feet: "#E39B84",
        eye: "#FFF8EB",
        lid: "#3B3526",
        pupil: "#141414",
        mouth: "#8C2A3B",
        spin: [[255, 255, 255], [238, 178, 60]],
        crestStyle: "cockatiel",
      },
      bluebird: {
        label: "Bluebird",
        labelZh: "藍知更鳥",
        fur: "#3E84D6",
        rim: "#235394",
        belly: "#E8844A",
        wingTip: "#234E8C",
        wingBar: "#6CA6E8",
        beak: "#3B4048",
        beakDark: "#24282E",
        beakRim: "#191C20",
        feet: "#735F56",
        eye: "#FFFFFF",
        lid: "#1B3459",
        pupil: "#101620",
        mouth: "#8A2635",
        spin: [[255, 255, 255], [62, 132, 214]],
        crestStyle: "tuft",
      },
      sparrow: {
        label: "Sparrow",
        labelZh: "肥麻雀",
        fur: "#9E6E46",
        rim: "#5E3D22",
        belly: "#F3E8D4",
        cheek: "#3B281B",
        bib: "#3B281B",
        wingTip: "#5C3A20",
        wingBar: "#D8BA92",
        beak: "#4E3E31",
        beakDark: "#362B22",
        beakRim: "#261D17",
        feet: "#D48C62",
        eye: "#FFF9EE",
        lid: "#362111",
        pupil: "#120D09",
        mouth: "#7A1F2B",
        spin: [[255, 255, 255], [158, 110, 70]],
        crestStyle: "round",
      },
    },
    dim: {
      skull: SKULL,
      thigh: 10.5,
      shin: 10.0,
      upper: 13.5,
      fore: 12.5,
      tailN: 10,
      tailLen: 26,
      tailR0: 5.2,
      tailR1: 3.4,
      eyeAz: 0.56,
      eyeEl: 0.14,
      eyeR: 4.9,
      eyeW: 1.5,
      spinEl: 1.0,
      spinR: 6.4,
      spokeL: 4.6,
      spokeW: 3.0,
    },
    head: HEAD_SCALE,
    headPull: 0.96,
    scale: 0.96,
    badge: [24, 52, 0.65],
    body: {
      pelvis: [16.5, 17.5],
      mid: [18.5, 18.0],
      chest: [16.2, 15.6],
      neck: [12.5, 13.0],
      front: [8.4, 6.8],
      back: [[3.2, 3.4], [2.2, 2.3]],
      paw: 2.0,
      foot: [2.0, 4.9, 2.3],
    },
    earMelt: 2.6,
    earLoose: true,
    word: "CHIRP",
    eyes: true,
    mouth: false,
    skull: birdSkull,
    ears: birdEars,
    lumps: birdLumps,
    pose: birdPoseAdjust,
    paint: birdPaint,
    faceUnder: birdFaceUnder,
    face: birdFace,
  });

  // Base perched bird pose (used to build all 16 clips cleanly)
  function baseBird(over) {
    const p = Pose.make({
      root: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, pivotY: 0, squash: 1 },
      pelvis: { x: 0, y: 23, z: -10, roll: 0 },
      chest: { x: 0, y: 29, z: 8, roll: 0 },
      head: { x: 0, y: 50, z: 16, yaw: 0, pitch: 0, roll: 0 },
      earL: { pitch: 0.05, splay: 0 },
      earR: { pitch: 0.08, splay: 0 },
      // Folded wings tucked nicely back along flanks (y >= 18 so never ground-pinned!)
      legFL: { x: 13.5, y: 21, z: -13, curl: 0.2 },
      legFR: { x: -13.5, y: 21, z: -13, curl: 0.2 },
      // Slender perched legs
      legBL: { x: 7.5, y: 0, z: -2, curl: 0 },
      legBR: { x: -7.5, y: 0, z: -2, curl: 0 },
      tail: { lift: 10 * DEG, side: 0, curlUp: 8 * DEG, curlSide: 0, wave: 0, phase: 0, ground: 0 },
      eyes: { open: 1, lookX: 0, lookY: 0, happy: 0, dizzy: 0, phase: 0 },
      mouth: { open: 0 },
      spinner: { alpha: 0, phase: 0 },
      shadow: { alpha: 1, scale: 0.92 },
      fx: { zzz: 0, hearts: 0, stars: 0, impactL: 0, impactR: 0, purr: 0, meow: 0, loud: 1, boil: 0, phase: 0 },
    });
    return over ? Pose.merge(p, over) : p;
  }

  // Spread & flap helper (spread: 0 folded .. 1 wide out, flap: -1 down .. +1 up)
  function applyWings(p, spread, flap, sweepZ = 0) {
    const x = mix(13.5, 37.0, spread);
    const y = mix(21, 29, spread) + flap * (16 * spread + 2.5);
    const z = mix(-13, -4, spread) + sweepZ;
    p.legFL.x = x;
    p.legFL.y = max(13, y);
    p.legFL.z = z;
    p.legFR.x = -x;
    p.legFR.y = max(13, y);
    p.legFR.z = z;
  }

  // All 16 custom bird animations
  const own = {};

  // 1. Idle: cute perched bob + curious head tilt + occasional tail flick
  own.idle = (t) => {
    const breath = 0.5 - 0.5 * cosT(t);
    const tilt = bump(t, 0.28, 0.14) - bump(t, 0.72, 0.14);
    const flick = bump(t, 0.55, 0.05) + 0.6 * bump(t, 0.62, 0.04);
    const blink = bump(t, 0.48, 0.032) + bump(t, 0.92, 0.028);
    const p = baseBird({
      chest: { y: 29 + breath * 1.4 },
      head: {
        y: 50 + breath * 1.6 + abs(tilt) * 0.8,
        yaw: tilt * 22 * DEG,
        roll: tilt * 14 * DEG,
        pitch: -breath * 4 * DEG,
      },
      earL: { pitch: 0.05 - flick * 0.22 },
      earR: { pitch: 0.08 - flick * 0.22 },
      tail: { lift: (10 + flick * 22) * DEG, side: sinT(t * 2) * 4 * DEG },
      eyes: { open: clamp(1 - blink * 1.2, 0, 1) },
    });
    applyWings(p, 0.04 + flick * 0.08, flick * 0.25);
    return p;
  };

  // 2. Walk: bouncy two-footed sparrow hop!
  own.walk = (t) => {
    const hop = abs(sinT(t * 1)); // 2 crisp hops per cycle
    const hopArc = Math.pow(hop, 0.78);
    const sway = sinT(t) * 6 * DEG;
    const p = baseBird({
      root: { y: hopArc * 12.5, pitch: (hopArc - 0.35) * 14 * DEG, roll: sway * 0.6, squash: mix(0.88, 1.07, hopArc) },
      pelvis: { y: 22.5, z: -9 },
      chest: { y: 28, z: 9.5 },
      head: { y: 49 + hopArc * 2, z: 18, pitch: (0.25 - hopArc) * 12 * DEG, roll: sway },
      legBL: { x: 7.2, y: hopArc * 4.5, z: -2 + sinT(t * 2) * 4, curl: hopArc * 0.45 },
      legBR: { x: -7.2, y: hopArc * 4.5, z: -2 + sinT(t * 2) * 4, curl: hopArc * 0.45 },
      tail: { lift: (14 + hopArc * 16) * DEG },
      earL: { pitch: 0.14 - hopArc * 0.24 },
      earR: { pitch: 0.14 - hopArc * 0.24 },
      shadow: { scale: mix(0.95, 0.7, hopArc), alpha: mix(1, 0.68, hopArc) },
    });
    applyWings(p, 0.2 + hopArc * 0.32, (hopArc - 0.3) * 0.75);
    return p;
  };

  // 3. Run: FULL FLIGHT with wide flapping wings and tucked feet!
  own.run = (t) => {
    const flap = sinT(t * 2); // energetic double wingbeat per cycle
    const bob = -cosT(t * 2);
    const p = baseBird({
      root: { y: 22 + bob * 5.5, pitch: 8 * DEG - flap * 5 * DEG, squash: 1 + flap * 0.04 },
      pelvis: { x: 0, y: 25, z: -15 },
      chest: { x: 0, y: 26.5, z: 12.5 },
      head: { x: 0, y: 41.5, z: 25.5, pitch: -16 * DEG + flap * 4 * DEG },
      // Feet neatly tucked up underneath belly in flight
      legBL: { x: 6.5, y: 12.5, z: -15, curl: 0.9 },
      legBR: { x: -6.5, y: 12.5, z: -15, curl: 0.9 },
      tail: { lift: -4 * DEG + flap * 8 * DEG, curlUp: -4 * DEG, wave: 0.1, phase: t * TAU * 2 },
      earL: { pitch: 0.42 + flap * 0.15 },
      earR: { pitch: 0.45 + flap * 0.15 },
      shadow: { scale: 0.68 - bob * 0.08, alpha: 0.56 - bob * 0.08 },
    });
    applyWings(p, 0.96, flap * 1.15, 4);
    return p;
  };

  // 4. Sit: plump perched squat, curious head cock
  own.sit = (t) => {
    const breath = 0.5 - 0.5 * cosT(t);
    const look = sinT(t);
    const p = baseBird({
      root: { squash: 1.03 + breath * 0.025 },
      pelvis: { y: 16.5, z: -8 },
      chest: { y: 24 + breath * 1.2, z: 8 },
      head: {
        y: 45 + breath * 1.4,
        z: 14,
        yaw: look * 26 * DEG,
        roll: look * 12 * DEG,
        pitch: 4 * DEG,
      },
      legBL: { x: 7.5, y: 0, z: -1, curl: 0.35 },
      legBR: { x: -7.5, y: 0, z: -1, curl: 0.35 },
      tail: { lift: 2 * DEG },
      shadow: { scale: 1.02 },
    });
    applyWings(p, 0.02, 0, -2);
    return p;
  };

  // 5. Loading: perched looking up with gentle wing flutter
  own.loading = (t) => {
    const bob = sinT(t * 2);
    const p = baseBird({
      pelvis: { y: 18, z: -8 },
      chest: { y: 26, z: 8 },
      head: { y: 47, z: 13, pitch: -22 * DEG + bob * 3 * DEG, roll: sinT(t) * 6 * DEG },
      legBL: { x: 7.5, y: 0, z: -1, curl: 0.25 },
      legBR: { x: -7.5, y: 0, z: -1, curl: 0.25 },
      tail: { lift: 14 * DEG + bob * 8 * DEG },
      earL: { pitch: -0.1 },
      earR: { pitch: -0.1 },
    });
    applyWings(p, 0.14 + abs(bob) * 0.12, bob * 0.35);
    return p;
  };

  // 6. Lie down: settles softly into a round borb
  own.lieDown = (t) => {
    const k = ss(0.08, 0.78, t);
    const settle = bump(t, 0.85, 0.15);
    const p = Pose.lerp(own.sit(0), own.sleep(0), k);
    p.root.squash += settle * 0.04;
    p.fx.zzz = k * 0.6;
    p.fx.phase = t;
    return p;
  };

  // 7. Sleep: puffed-up round "BORB" (毛球鳥) with head tucked sideways
  own.sleep = (t) => {
    const breath = 0.5 - 0.5 * cosT(t);
    const twitch = bump(t, 0.74, 0.04);
    const p = baseBird({
      root: { squash: 0.9 + breath * 0.045 },
      pelvis: { y: 13.5, z: -6 },
      chest: { y: 19.5 + breath * 1.6, z: 6.5 },
      head: {
        x: 2.5,
        y: 35.5 + breath * 1.5,
        z: 10,
        yaw: 44 * DEG,
        pitch: 14 * DEG,
        roll: 12 * DEG,
      },
      legBL: { x: 6.8, y: 0, z: -2, curl: 0.6 },
      legBR: { x: -6.8, y: 0, z: -2, curl: 0.6 },
      earL: { pitch: 0.38 - twitch * 0.25 },
      earR: { pitch: 0.42 - twitch * 0.2 },
      tail: { lift: -12 * DEG, side: 12 * DEG },
      eyes: { open: 0 },
      shadow: { scale: 1.08 },
      fx: { zzz: 1, phase: t },
    });
    applyWings(p, 0, -0.1, -4);
    return p;
  };

  // 8. Wake up: feather fluff + wing shake + perk up
  own.wake = (t) => {
    const up = ss(0.05, 0.38, t);
    const shake = win(t, 0.35, 0.72, 0.1) * sinT(t * 9);
    const p = Pose.lerp(own.sleep(0), own.idle(0), up);
    p.fx.zzz = 1 - ss(0, 0.22, t);
    p.root.roll += shake * 12 * DEG;
    p.head.roll -= shake * 14 * DEG;
    applyWings(p, 0.38 * win(t, 0.3, 0.78, 0.1), shake * 0.9);
    return p;
  };

  // 9/10. Peck + wing flare on left/right click!
  function peckClip(side) {
    return (t) => {
      const strike = bump(t, 0.28, 0.16);
      const flare = bump(t, 0.32, 0.22);
      const impact = bump(t, 0.28, 0.12);
      const p = baseBird({
        root: { y: flare * 3.5, pitch: strike * 8 * DEG },
        chest: { y: 28 - strike * 1.5, z: 10 + strike * 4.5 },
        head: {
          x: side * strike * 3.5,
          y: 48 - strike * 5.0,
          z: 18 + strike * 13,
          yaw: side * strike * 12 * DEG,
          pitch: strike * 16 * DEG,
        },
        mouth: { open: strike * 0.9 },
        tail: { lift: (12 + strike * 20) * DEG },
        fx: {
          impactL: side > 0 ? impact : 0,
          impactR: side < 0 ? impact : 0,
          phase: t,
        },
      });
      if (side > 0) {
        p.legFL.x = mix(13.5, 33, flare);
        p.legFL.y = mix(21, 34, flare);
        p.legFL.z = mix(-13, -1, flare);
        p.legFR.x = -14.0;
        p.legFR.y = 21 + flare * 3;
      } else {
        p.legFR.x = mix(-13.5, -33, flare);
        p.legFR.y = mix(21, 34, flare);
        p.legFR.z = mix(-13, -1, flare);
        p.legFL.x = 14.0;
        p.legFL.y = 21 + flare * 3;
      }
      return p;
    };
  }
  own.pawLeft = peckClip(1);
  own.pawRight = peckClip(-1);

  // 11. Both paws: happy double-wing hop-flap!
  own.pawBoth = (t) => {
    const flap = sinT(t * 2) * win(t, 0.05, 0.9, 0.12);
    const hop = bump(t, 0.42, 0.34);
    const p = baseBird({
      root: { y: hop * 14, squash: mix(0.92, 1.08, hop) },
      head: { y: 50 + hop * 2, pitch: -10 * DEG * hop },
      mouth: { open: hop * 0.65 },
      tail: { lift: (16 + hop * 20) * DEG },
      eyes: { happy: hop },
      fx: { impactL: bump(t, 0.3, 0.14), impactR: bump(t, 0.3, 0.14), phase: t },
    });
    applyWings(p, 0.85 * win(t, 0.04, 0.92, 0.1), flap * 1.1, 4);
    return p;
  };

  // 12. Spin and fall: dizzy tumbling bird with frantic fluttering wings
  own.spinFall = (t) => {
    const spin = ss(0, 0.52, t) * TAU * 2.2;
    const air = win(t, 0.02, 0.62, 0.1);
    const dizzy = win(t, 0.25, 0.98, 0.12);
    const flap = sinT(t * 7);
    const p = baseBird({
      root: {
        y: air * 18,
        yaw: spin,
        roll: air * sinT(t * 3) * 38 * DEG,
        pitch: air * cosT(t * 2.5) * 28 * DEG,
        pivotY: 22,
      },
      head: { roll: sinT(t * 5) * 18 * DEG },
      legBL: { x: 8, y: air * 10, z: -8, curl: air * 0.7 },
      legBR: { x: -8, y: air * 10, z: -8, curl: air * 0.7 },
      eyes: { dizzy, phase: t * TAU * 2 },
      mouth: { open: air * 0.55 },
      fx: { stars: dizzy, phase: t },
      shadow: { alpha: mix(1, 0.55, air), scale: mix(0.95, 0.65, air) },
    });
    applyWings(p, 0.85, flap * 1.1, 2);
    return p;
  };

  // 13. Purr and turn: happy chirpy 360° flutter dance!
  own.purr360 = (t) => {
    const yaw = ss(0.08, 0.82, t) * TAU;
    const happy = win(t, 0.06, 0.94, 0.12);
    const hop = abs(sinT(t * 3)) * happy;
    const p = baseBird({
      root: { y: hop * 7.5, yaw, pitch: -4 * DEG * happy },
      head: { roll: sinT(t * 3) * 12 * DEG, pitch: -8 * DEG * happy },
      mouth: { open: 0.3 + 0.3 * abs(sinT(t * 5)) * happy },
      eyes: { happy },
      fx: { hearts: happy, purr: happy, phase: t },
    });
    applyWings(p, 0.55 * happy, sinT(t * 6) * 0.75);
    return p;
  };

  // 14. Stretch: graceful avian wing-and-leg stretch
  own.stretch = (t) => {
    const s = win(t, 0.08, 0.92, 0.18);
    const p = baseBird({
      root: { pitch: 12 * DEG * s },
      chest: { y: 26 - s * 4, z: 11 + s * 4 },
      head: { y: 46 - s * 3, z: 19 + s * 4, pitch: -16 * DEG * s },
      legBL: { x: 8, y: 0, z: -2 },
      legBR: { x: -11 - s * 4, y: s * 5, z: -12 - s * 14, curl: 0.2 },
      tail: { lift: (16 + s * 28) * DEG, side: -22 * DEG * s },
    });
    // Extend right wing gracefully downward & back while keeping left folded
    p.legFL.x = 14.5;
    p.legFL.y = 22;
    p.legFL.z = -7;
    p.legFR.x = mix(-14.5, -34, s);
    p.legFR.y = mix(22, 16, s);
    p.legFR.z = mix(-7, -18, s);
    return p;
  };

  // 15. Meow -> CHIRP! Tilts head up, opens beak wide, flaps joyfully
  own.meow = (t) => {
    const sing = win(t, 0.08, 0.88, 0.12);
    const warble = abs(sinT(t * 3));
    const p = baseBird({
      root: { y: sing * 5.5 + warble * 2.5 },
      chest: { y: 30 + sing * 2.5, z: 9 },
      head: { y: 51 + sing * 2.5, z: 16, pitch: -13 * DEG * sing, roll: sinT(t * 2) * 8 * DEG },
      mouth: { open: sing * (0.65 + 0.4 * warble) },
      eyes: { happy: sing * 0.9 },
      tail: { lift: (14 + sing * 24) * DEG },
      earL: { pitch: -0.25 * sing },
      earR: { pitch: -0.2 * sing },
      fx: { meow: sing, loud: 1, phase: t },
    });
    applyWings(p, 0.48 * sing, sinT(t * 4) * 0.7 * sing);
    return p;
  };

  // 16. Roll: fluttering barrel roll
  own.roll = (t) => {
    const p = baseBird({
      root: { y: 12, roll: t * TAU, pivotY: 22 },
      legBL: { x: 7, y: 10, z: -10, curl: 0.7 },
      legBR: { x: -7, y: 10, z: -10, curl: 0.7 },
      eyes: { open: 0.6 },
      shadow: { alpha: 0.65, scale: 0.8 },
    });
    applyWings(p, 0.75, sinT(t * 2) * 0.8);
    return p;
  };

  Clips.own.bird = own;

  // Procedural Web Audio birdsong synthesizer (no external files required!)
  window.BirdAudio = (() => {
    function makeNoiseBuffer(ctx, duration = 0.25) {
      const len = Math.floor(ctx.sampleRate * duration);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      return buf;
    }

    function tone(ctx, dest, t0, f0, f1, dur, vol, type = "sine") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(max(80, f1), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + min(0.014, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    function chirp(ctx, dest, coat, loud = 1) {
      if (!ctx || !dest) return;
      const now = ctx.currentTime + 0.01;
      const v = clamp(0.11 * (0.45 + 0.55 * loud), 0.02, 0.2);

      if (coat === "cockatiel") {
        // Cheerful melodic cockatiel wolf-whistle / twin trill
        tone(ctx, dest, now, 1850, 3250, 0.14, v, "sine");
        tone(ctx, dest, now + 0.17, 2500, 3850, 0.13, v * 0.95, "triangle");
        tone(ctx, dest, now + 0.34, 3300, 4150, 0.19, v * 0.85, "sine");
      } else if (coat === "bluebird") {
        // Sweet pure double-tweet
        tone(ctx, dest, now, 2400, 3600, 0.11, v, "sine");
        tone(ctx, dest, now + 0.09, 3600, 2900, 0.07, v * 0.7, "sine");
        tone(ctx, dest, now + 0.2, 2700, 4200, 0.14, v, "sine");
      } else {
        // Crisp perky sparrow "chirp-chirp!"
        tone(ctx, dest, now, 3100, 4500, 0.065, v, "triangle");
        tone(ctx, dest, now + 0.065, 4500, 2600, 0.055, v * 0.8, "sine");
        tone(ctx, dest, now + 0.16, 3350, 4700, 0.07, v * 0.95, "triangle");
        tone(ctx, dest, now + 0.23, 4700, 2800, 0.06, v * 0.75, "sine");
      }
    }

    function flap(ctx, dest, both = false) {
      if (!ctx || !dest) return;
      const now = ctx.currentTime + 0.005;
      const src = ctx.createBufferSource();
      src.buffer = makeNoiseBuffer(ctx, both ? 0.22 : 0.11);
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(both ? 720 : 980, now);
      filter.Q.setValueAtTime(1.4, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(both ? 0.11 : 0.07, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (both ? 0.2 : 0.09));
      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(now);
      src.stop(now + (both ? 0.24 : 0.12));
      // Soft little peck click
      if (!both) tone(ctx, dest, now, 1100, 420, 0.028, 0.05, "triangle");
    }

    function trill(ctx, dest, coat) {
      if (!ctx || !dest) return;
      const now = ctx.currentTime + 0.01;
      const base = coat === "cockatiel" ? 2100 : coat === "bluebird" ? 2500 : 3000;
      for (let i = 0; i < 6; i++) {
        tone(ctx, dest, now + i * 0.085, base + i * 160, base + 950 + i * 120, 0.065, 0.065, "sine");
      }
    }

    function sleepPeep(ctx, dest) {
      if (!ctx || !dest) return;
      const now = ctx.currentTime + 0.02;
      tone(ctx, dest, now, 2200, 1700, 0.09, 0.04, "sine");
    }

    return { chirp, flap, trill, sleepPeep };
  })();
})();
