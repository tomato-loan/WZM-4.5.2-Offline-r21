  var GFX_SUBTABS = [
    { id: "display", label: "Display", sections: ["DISPLAY"] },
    { id: "quality", label: "Quality", sections: ["ANTI-ALIASING & SHARPNESS", "TEXTURES & DETAIL"] },
    { id: "effects", label: "Effects", sections: ["LIGHTING & EFFECTS", "ACCESSIBILITY"] },
    { id: "advanced", label: "Advanced", sections: ["ADVANCED (UNLABELLED GAME SETTINGS \u2014 MAY CRASH)"] }
  ];
  function gfxRows() {
    const rows = [{ key: "on", sub: "display", label: "Graphics Override", toggle: true, live: true }];
    for (const s of GFX_SPEC) {
      const sub = GFX_SUBTABS.find((t) => t.sections.includes(s.section));
      rows.push({ key: s.key, sub: sub ? sub.id : "advanced", label: s.label, toggle: !!s.toggle, options: s.options, live: s.live, note: s.note, spec: s });
    }
    return rows;
  }
  function optionRows() {
    const rows = [
      { key: "map", page: "match", label: "Map", options: MAPS.map((m) => m.label), get: () => state.mapIndex, set: (i) => state.mapIndex = i },
      { key: "mode", page: "match", label: "Mode", options: MODES.map((m) => m.label), get: () => state.modeIndex, set: (i) => state.modeIndex = i },
      { key: "diff", page: "match", label: "Difficulty", options: DIFFICULTIES.slice(), get: () => state.difficultyIndex, set: (i) => state.difficultyIndex = i },
      { key: "class", page: "match", label: "Class", options: ["1", "2", "3", "4", "5"], get: () => state.classIndex, set: (i) => state.classIndex = i },
      { key: "camera", page: "match", label: "Camera", options: ["First person", "Third person"], get: () => state.thirdPerson ? 1 : 0, set: (i) => {
        state.thirdPerson = i === 1;
        camera.set(state.thirdPerson);
      } },
      { key: "enemies", page: "match", label: "Enemies", stepper: true, min: 0, max: 6, get: () => state.enemies, set: (v) => {
        if (v + state.friends <= 8) state.enemies = v;
      } },
      { key: "allies", page: "match", label: "Allies", stepper: true, min: 0, max: 6, get: () => state.friends, set: (v) => {
        if (state.enemies + v <= 8) state.friends = v;
      } },
      { key: "fpsview", page: "tools", label: "FPS counter", options: ["Off", "On"], get: () => state.fpsOverlay ? 1 : 0, set: (i) => setFpsOverlay(i === 1) },
      { key: "refresh", page: "tools", label: "High refresh rate", options: ["Off", "On"], get: () => state.highRefresh ? 1 : 0, set: (i) => {
        state.highRefresh = i === 1;
        if (state.activity !== null) applyRefreshRate(state.activity);
      } },
      { key: "ballmode", page: "tools", label: "Floating ball", options: ["Show", "Hide in match", "Always hide"], get: () => state.ballMode, set: (i) => {
        state.ballMode = i;
        onUi(applyBallLook);
      } },
      { key: "ballalpha", page: "tools", label: "Ball opacity", stepper: true, min: 2, max: 10, fmt: (v) => v * 10 + "%", get: () => state.ballAlpha, set: (v) => {
        state.ballAlpha = v;
        onUi(applyBallLook);
      } },
      { key: "padmode", page: "tools", label: "Controller input", options: ["Game handles it", "Script handles it"], get: () => state.padMode, set: (i) => {
        state.padMode = i;
        padInput.apply();
      } }
    ];
    if (TEST) rows.push({ key: "testdelay", page: "tools", label: "Test: startup hooks", options: ["Normal", "Delay 90 s"], get: () => state.testDelay, set: (i) => {
      state.testDelay = i;
      toast(tr("Takes effect next launch"));
    } });
    for (const r of gfxRows()) {
      rows.push({
        key: "g." + r.key,
        page: "gfx",
        sub: r.sub,
        label: r.label,
        gfx: r,
        risky: !!r.note && /Experimental|crash|flicker/i.test(r.note) || r.sub === "advanced",
        options: r.toggle ? ["Off", "On"] : r.options,
        get: () => r.toggle ? state.gfx[r.key] ? 1 : 0 : Math.max(0, r.options.indexOf(state.gfx[r.key])),
        set: (i) => {
          state.gfx[r.key] = r.toggle ? i === 1 : r.options[i];
          gfxChanged();
        }
      });
    }
    return rows;
  }
  var OPTION_ROWS = null;
  function rowsFor(page) {
    if (OPTION_ROWS === null) OPTION_ROWS = optionRows();
    return OPTION_ROWS.filter((r) => r.page === page);
  }
  function findRow(key) {
    if (OPTION_ROWS === null) OPTION_ROWS = optionRows();
    return OPTION_ROWS.find((r) => r.key === key);
  }
  var DESC = {
    map: "Nuketown and Crash are the most stable. Verdansk is huge and loads slowly.",
    mode: "Team Deathmatch is the most tested. Other modes may misbehave.",
    diff: "How well the bots aim and move.",
    class: "Which Gear Up loadout you spawn with.",
    random: "Spawn with one of your five loadouts, picked at random each match.",
    camera: "Switches right away, even in the middle of a match.",
    enemies: "0 to 6. Enemies and allies add up to 8 at most.",
    allies: "Bots on your side. Set both to 0 to walk the map alone.",
    fpsview: "Shows the frame rate in the top left corner.",
    refresh: "Switches the screen to its highest refresh rate. Use with Uncapped in Graphics.",
    ballmode: "Hidden, it stays where it was. Tap that spot twice to open the panel.",
    ballalpha: "Lower is more see-through. 20% at the lowest.",
    padmode: "Game handles it passes the controller straight to the game. Try Script handles it only if the controller acts up.",
    rejoin: "After a freeze or crash, the game goes back to your last match.",
    on: "Off leaves the game's own graphics settings alone.",
    res: "Lower runs smoother, higher looks sharper.",
    dynamic: "The game lowers resolution when it gets busy, which looks blurry.",
    preset: "Overall render quality.",
    fps: "Uncapped lets the game run as fast as the screen allows.",
    aa: "Smooths jagged edges.",
    upscaler: "CAS sharpens the image. FSR 1 upscales it.",
    tex: "Higher levels use more memory.",
    filter: "Keeps ground textures sharp at an angle.",
    blur: "Blur when turning quickly."
  };
  function labelBlock(label, desc) {
    const J2 = frida_java_bridge_default;
    const box = vbox();
    const lab = plain(label, 14, C.text);
    lab.setSingleLine(true);
    lab.setEllipsize(J2.use("android.text.TextUtils$TruncateAt").END.value);
    box.addView(lab, LP(MATCH_W, WRAP));
    if (desc) {
      const d = plain(desc, 12, C.muted);
      d.setMaxLines(3);
      d.setLineSpacing(dp(2), 1);
      box.addView(d, margins(LP(MATCH_W, WRAP), 0, 5, 0, 0));
    }
    return box;
  }
  function settingRow(parent, r) {
    const J2 = frida_java_bridge_default;
    const row = hbox();
    row.setMinimumHeight(dp(56));
    row.setPadding(0, dp(8), 0, dp(8));
    const labBox = labelBlock(r.label, DESC[r.key] || r.note || "");
    row.addView(labBox, margins(LP(dp(250), WRAP), 0, 0, 16, 0));
    const entry = { row: J2.retain(row), shown: -1, chips: [] };
    if (r.stepper) {
      const minus = pill("\u2212", "step:" + r.key + ":-1", C.chip, C.text, 16);
      const plus = pill("+", "step:" + r.key + ":1", C.chip, C.text, 16);
      const val = plain("", 15, C.text, "sans-serif-medium", 0);
      val.setGravity(17);
      row.addView(minus, LP(dp(40), dp(32)));
      row.addView(val, LP(dp(r.fmt ? 56 : 44), WRAP));
      row.addView(plus, LP(dp(40), dp(32)));
      entry.val = J2.retain(val);
    } else {
      const scroll = J2.use("android.widget.HorizontalScrollView").$new(state.activity);
      scroll.setHorizontalScrollBarEnabled(false);
      scroll.setOverScrollMode(2);
      const strip = hbox();
      r.options.forEach((o, i) => {
        const c = pillParts(o, "opt:" + r.key + ":" + i, C.chip, C.sub, 13);
        strip.addView(c.box, margins(LP(WRAP, dp(32)), 0, 0, 6, 0));
        entry.chips.push(J2.retain(c.tv));
      });
      scroll.addView(strip);
      row.addView(scroll, LP(0, WRAP, 1));
    }
    parent.addView(row, margins(LP(MATCH_W, WRAP), 0, 0, 0, 0));
    return entry;
  }
  function paintRow(r, entry, force) {
    const v = r.get();
    if (r.stepper) {
      if (entry.shown !== v || force) entry.val.setText(frida_java_bridge_default.use("java.lang.String").$new(r.fmt ? r.fmt(v) : String(v)));
      entry.shown = v;
      return;
    }
    if (entry.shown === v && !force) return;
    const animate = !force && entry.shown !== -1;
    const TD = frida_java_bridge_default.use("android.graphics.drawable.TransitionDrawable");
    entry.chips.forEach((c, i) => {
      const on = i === v;
      if (animate && i !== v && i !== entry.shown) return;
      if (animate) {
        // Fade the fill between off and on, and give the new pick a small pop.
        const td = TD.$new([rounded(on ? C.chip : C.chipOn, 8), rounded(on ? C.chipOn : C.chip, 8)]);
        td.setCrossFadeEnabled(true);
        c.setBackground(ripple(td));
        td.startTransition(160);
        if (on) {
          c.setScaleX(0.92);
          c.setScaleY(0.92);
          c.animate().scaleX(1).scaleY(1).setDuration(220).setInterpolator(interp(0.3, 1.5, 0.6, 1)).start();
        }
      } else c.setBackground(ripple(rounded(on ? C.chipOn : C.chip, 8)));
      c.setTextColor(color(on ? C.onAccent : C.sub));
    });
    entry.shown = v;
  }
  function sectionTitle(parent, label, first) {
    const t = plain(label, 12, C.muted, "sans-serif-medium", 0);
    parent.addView(t, margins(LP(WRAP, WRAP), 0, first ? 6 : 22, 0, 8));
  }
  function card(parent) {
    const c = vbox();
    parent.addView(c, LP(MATCH_W, WRAP));
    return c;
  }
  function divider(parent) {
    const v = frida_java_bridge_default.use("android.view.View").$new(state.activity);
    v.setBackgroundColor(color(C.line));
    parent.addView(v, LP(MATCH_W, 1));
  }
  function rowsInCard(p, title, first, rows, ui) {
    if (!rows.length) return;
    sectionTitle(p.body, title, first);
    const c = card(p.body);
    rows.forEach((r) => {
      divider(c);
      ui.opts[r.key] = settingRow(c, r);
    });
  }
  function page() {
    const J2 = frida_java_bridge_default;
    const scroll = J2.use("android.widget.ScrollView").$new(state.activity);
    scroll.setVerticalScrollBarEnabled(false);
    scroll.setOverScrollMode(2);
    const body = vbox();
    body.setPadding(dp(22), dp(10), dp(22), dp(18));
    scroll.addView(body);
    return { scroll, body };
  }
  function buildMatchPage(ui) {
    const p = page();
    for (const r of rowsFor("match")) ui.opts[r.key] = settingRow(p.body, r);
    return p.scroll;
  }
  function buildGfxPage(ui) {
    const p = page();
    const rows = rowsFor("gfx");
    GFX_SUBTABS.forEach((s, i) => {
      const list = rows.filter((r) => r.sub === s.id);
      if (!list.length) return;
      sectionTitle(p.body, s.label, i === 0);
      for (const r of list) ui.opts[r.key] = settingRow(p.body, r);
    });
    return p.scroll;
  }
  function actionRow(parent, label, buttons, desc) {
    const row = hbox();
    row.setMinimumHeight(dp(56));
    row.setPadding(0, dp(8), 0, dp(8));
    row.addView(labelBlock(label, desc || ""), margins(LP(dp(250), WRAP), 0, 0, 16, 0));
    const out = {};
    for (const [text2, tag] of buttons) {
      const b = pill(text2, tag, C.chip, C.text, 13);
      row.addView(b, margins(LP(WRAP, dp(32)), 0, 0, 8, 0));
      out[tag] = frida_java_bridge_default.retain(b);
    }
    parent.addView(row, LP(MATCH_W, WRAP));
    return { row, out };
  }
  function buildToolsPage(ui) {
    const p = page();
    for (const r of rowsFor("tools")) ui.opts[r.key] = settingRow(p.body, r);
    actionRow(p.body, "Logs", [["Upload", "btn:upload"], ["Export", "btn:export"]], "Upload sends this session's log to the developer. Export saves a copy you can forward.");
    if (detectShell() === "launcher") actionRow(p.body, "Data pack", [["Check pack", "btn:pack"]], "Restarts the game into the launcher, where you can import the zip again.");
    const a = actionRow(p.body, "Script", [["Check", "btn:check"]], "New versions download in the background and apply on the next launch.");
    const hv = plain("", 13, C.sub);
    a.row.addView(hv, margins(LP(WRAP, WRAP), 4, 0, 0, 0));
    ui.hotText = frida_java_bridge_default.retain(hv);
    return p.scroll;
  }
  function remoteImage(name, url, round) {
    const J2 = frida_java_bridge_default;
    const iv = J2.use("android.widget.ImageView").$new(state.activity);
    if (round) {
      const bg = J2.use("android.graphics.drawable.GradientDrawable").$new();
      bg.setShape(1);
      bg.setColor(color(C.chip));
      iv.setBackground(bg);
      iv.setClipToOutline(true);
      iv.setScaleType(J2.use("android.widget.ImageView$ScaleType").CENTER_CROP.value);
    } else iv.setScaleType(J2.use("android.widget.ImageView$ScaleType").FIT_CENTER.value);
    const keep = J2.retain(iv);
    const path = FILES_DIR + "/wzm_cache/" + name + ".png";
    const BF = J2.use("android.graphics.BitmapFactory");
    const show = () => {
      try {
        const bmp = BF.decodeFile(path);
        if (bmp !== null) keep.setImageBitmap(bmp);
      } catch (e) {
        log("image " + name + ": " + e);
      }
    };
    if (J2.use("java.io.File").$new(path).exists()) show();
    else onJavaThread(() => {
      try {
        const r = http("GET", url, null, {}, 2097152);
        if (r.code !== 200 || r.data === null) return;
        J2.use("java.io.File").$new(FILES_DIR + "/wzm_cache").mkdirs();
        const os = J2.use("java.io.FileOutputStream").$new(path);
        os.write(r.data);
        os.close();
        onUi(show);
      } catch (e) {
        log("image download " + name + ": " + e);
      }
    });
    return iv;
  }
  function socialButton(icon, label, tag) {
    const inner = hbox();
    inner.setGravity(17);
    inner.setPadding(dp(12), 0, dp(14), 0);
    inner.setBackground(ripple(rounded(C.chip, 8)));
    inner.addView(remoteImage("icon_" + icon, SITE + "/about/icons/" + icon + ".png", false), LP(dp(16), dp(16)));
    inner.addView(plain(label, 13, C.text, "sans-serif-medium", 0), margins(LP(WRAP, WRAP), 8, 0, 0, 0));
    return tappable(inner, tag);
  }
  function personCard(parent, p, first) {
    const card = vbox();
    card.setPadding(dp(16), dp(16), dp(16), dp(14));
    card.setBackground(rounded(C.card, 12));
    const head = hbox();
    head.addView(remoteImage(p.id, p.photo, true), LP(dp(52), dp(52)));
    const names = vbox();
    names.addView(plain(p.name, 16, C.text, "sans-serif-medium", 0), LP(WRAP, WRAP));
    names.addView(plain(p.role, 12, C.muted), margins(LP(WRAP, WRAP), 0, 5, 0, 0));
    head.addView(names, margins(LP(0, WRAP, 1), 14, 0, 0, 0));
    card.addView(head, LP(MATCH_W, WRAP));
    const bio = plain(p.bio, 13, C.sub);
    bio.setLineSpacing(dp(3), 1);
    card.addView(bio, margins(LP(MATCH_W, WRAP), 0, 12, 0, 0));
    const scroll = frida_java_bridge_default.use("android.widget.HorizontalScrollView").$new(state.activity);
    scroll.setHorizontalScrollBarEnabled(false);
    scroll.setOverScrollMode(2);
    const links = hbox();
    for (const [icon, text2, tag] of p.links) links.addView(socialButton(icon, text2, tag), margins(LP(WRAP, dp(34)), 0, 0, 8, 0));
    scroll.addView(links);
    card.addView(scroll, margins(LP(MATCH_W, WRAP), 0, 14, 0, 0));
    parent.addView(card, margins(LP(0, WRAP, 1), first ? 0 : 6, 0, first ? 6 : 0, 0));
  }
  var PEOPLE = [
    { id: "author", name: "Pixel Gamer 4k", role: "Original author", photo: SITE + "/about/author.png", bio: "Original author of the WZM offline build. The reverse engineering, offline launch, local hosting and more all come from his work.", links: [["x", "@4k_isn", "link:x"]] },
    { id: "tomato", name: "\u756a\u8304\u9171\u8bf6", role: "Chinese edition", photo: SITE + "/about/tomato_192.png", bio: "Looks after this edition: hot updates, experimental features, crash recovery and the translation.", links: [["qq", "3758208070", "copy:qq"], ["bilibili", "Bilibili", "link:bili"]] }
  ];
  var LINKS = { x: "https://x.com/4k_isn", bili: "https://b23.tv/s2fNWzc" };
  var TIPS = [
    "Pick a map, mode and bots in Match, then tap Play. The first load takes about 30 seconds.",
    "Change loadouts in the game's Gear Up. After a match, Play turns into Exit game. Reopen the game to play again.",
    "If the game freezes or closes, logs upload on the next launch. You can also send them from Tools.",
    "New versions show at the top of this panel and apply after you restart the game."
  ];
  function buildAboutPage(ui) {
    const p = page();
    p.body.addView(plain("WZM Offline", 20, C.text, "sans-serif-medium", 0), margins(LP(WRAP, WRAP), 0, 6, 0, 0));
    const intro = plain("Since the official servers closed, this build keeps Call of Duty: Warzone Mobile playable offline. Local matches, custom graphics, and every operator skin and weapon camo unlocked.", 13, C.sub);
    intro.setLineSpacing(dp(3), 1);
    p.body.addView(intro, margins(LP(MATCH_W, WRAP), 0, 8, 0, 0));
    const ver = plain("", 12, C.muted);
    p.body.addView(ver, margins(LP(WRAP, WRAP), 0, 8, 0, 0));
    ui.aboutVer = frida_java_bridge_default.retain(ver);
    sectionTitle(p.body, "Authors", false);
    const pair = hbox();
    pair.setGravity(48);
    PEOPLE.forEach((x, i) => personCard(pair, x, i === 0));
    p.body.addView(pair, LP(MATCH_W, WRAP));
    sectionTitle(p.body, "Tips", false);
    TIPS.forEach((t, i) => {
      const row = hbox();
      row.setGravity(48);
      row.addView(plain(String(i + 1), 13, C.accent, "sans-serif-medium", 0), LP(dp(22), WRAP));
      const tv = plain(t, 13, C.sub);
      tv.setLineSpacing(dp(3), 1);
      row.addView(tv, LP(0, WRAP, 1));
      p.body.addView(row, margins(LP(MATCH_W, WRAP), 0, i ? 10 : 0, 0, 0));
    });
    sectionTitle(p.body, "Notice", false);
    const note = plain("Free to share, not for sale. Call of Duty belongs to Activision. This project has no connection to Activision and is shared for learning only.", 12, C.muted);
    note.setLineSpacing(dp(3), 1);
    p.body.addView(note, LP(MATCH_W, WRAP));
    return p.scroll;
  }
  try {
    const n = applyTexts(storage.read("wzm_texts.txt"));
    if (n) log("texts.txt: " + n + " lines applied");
  } catch (e) {
    log("texts.txt apply: " + e);
  }
  var PAGES = [["match", "Match"], ["gfx", "Graphics"], ["tools", "Tools"], ["about", "About"]];
  function buildUi(activity) {
    const J2 = frida_java_bridge_default;
    state.activity = activity;
    OPTION_ROWS = null;
    const FLP = J2.use("android.widget.FrameLayout$LayoutParams");
    const View = J2.use("android.view.View");
    const metrics = activity.getResources().getDisplayMetrics();
    const screenW = Number(metrics.widthPixels.value), screenH = Number(metrics.heightPixels.value);
    const ui = { opts: {}, nav: {}, pages: {} };
    const panel = vbox();
    panel.setBackground(rounded(C.panel, 14, C.line, 1));
    panel.setElevation(dp(18));
    panel.setClickable(true);
    panel.setVisibility(View.GONE.value);
    const head = hbox();
    head.setPadding(dp(22), 0, dp(6), 0);
    head.setTag(J2.use("java.lang.String").$new("drag"));
    head.setOnTouchListener(state.uiClasses.drag.$new());
    head.addView(plain("WZM", 17, C.text, "sans-serif-medium", 0), LP(WRAP, WRAP));
    head.addView(plain(APK, 12, C.muted, "sans-serif-medium", 0), margins(LP(WRAP, WRAP), 8, 3, 0, 0));
    const dot = View.$new(activity);
    head.addView(dot, margins(LP(dp(7), dp(7)), 14, 0, 7, 0));
    ui.phase = plain("", 12, C.sub);
    head.addView(ui.phase, LP(WRAP, WRAP));
    head.addView(J2.use("android.widget.Space").$new(activity), LP(0, 1, 1));
    const lang = plain(zhOn() ? "EN" : "\u4e2d", 13, C.sub, "sans-serif-medium", 0);
    lang.setGravity(17);
    head.addView(tappable(lang, "lang"), LP(dp(44), dp(44)));
    const close = plain("\u2715", 15, C.sub);
    close.setGravity(17);
    head.addView(tappable(close, "close"), LP(dp(44), dp(44)));
    panel.addView(head, LP(MATCH_W, dp(54)));
    panel.addView(hairline(), LP(MATCH_W, 1));
    const banner = hbox();
    banner.setPadding(dp(22), dp(10), dp(22), dp(10));
    banner.setBackgroundColor(color(C.card));
    ui.bannerText = plain("", 13, C.text);
    banner.addView(ui.bannerText, LP(0, WRAP, 1));
    const track = J2.use("android.widget.FrameLayout").$new(activity);
    track.setBackground(rounded(C.chip, 3));
    ui.bannerFill = View.$new(activity);
    ui.bannerFill.setBackground(rounded(C.accent, 3));
    track.addView(ui.bannerFill, FLP.$new(0, dp(6)));
    banner.addView(track, margins(LP(dp(200), dp(6)), 16, 0, 0, 0));
    banner.setVisibility(View.GONE.value);
    panel.addView(banner, LP(MATCH_W, WRAP));
    ui.banner = banner;
    const body = hbox();
    body.setGravity(48);
    const nav = vbox();
    nav.setPadding(dp(10), dp(12), dp(10), dp(12));
    // One highlight that slides between tabs instead of each tab repainting its own fill.
    const navFrame = J2.use("android.widget.FrameLayout").$new(activity);
    const navInk = View.$new(activity);
    navInk.setBackground(rounded(C.chip, 8));
    const inkLp = FLP.$new(MATCH_W, dp(40));
    inkLp.setMargins(dp(10), dp(12), dp(10), 0);
    navFrame.addView(navInk, inkLp);
    ui.navInk = J2.retain(navInk);
    ui.navOrder = PAGES.map((x) => x[0]);
    for (const [id, label] of PAGES) {
      const item = plain(label, 14, C.sub);
      item.setGravity(16);
      item.setPadding(dp(14), 0, dp(10), 0);
      nav.addView(tappable(item, "nav:" + id), margins(LP(MATCH_W, dp(40)), 0, 0, 0, 4));
      ui.nav[id] = J2.retain(item);
    }
    navFrame.addView(nav, FLP.$new(MATCH_W, WRAP));
    // The nav scrolls when the update banner leaves too little height for all tabs.
    const navScroll = J2.use("android.widget.ScrollView").$new(activity);
    navScroll.setVerticalScrollBarEnabled(false);
    navScroll.setOverScrollMode(2);
    navScroll.setFillViewport(true);
    navScroll.addView(navFrame, FLP.$new(MATCH_W, WRAP));
    body.addView(navScroll, LP(dp(124), MATCH_W));
    body.addView(hairline(true), LP(1, MATCH_W));
    const holder = J2.use("android.widget.FrameLayout").$new(activity);
    const builders = { match: buildMatchPage, gfx: buildGfxPage, tools: buildToolsPage, about: buildAboutPage };
    for (const [id] of PAGES) {
      const pv = builders[id](ui);
      pv.setVisibility(View.GONE.value);
      holder.addView(pv, FLP.$new(MATCH_W, MATCH_W));
      ui.pages[id] = J2.retain(pv);
    }
    body.addView(holder, LP(0, MATCH_W, 1));
    panel.addView(body, LP(MATCH_W, 0, 1));
    panel.addView(hairline(), LP(MATCH_W, 1));
    const foot = hbox();
    foot.setPadding(dp(22), 0, dp(14), 0);
    foot.addView(J2.use("android.widget.Space").$new(activity), LP(0, 1, 1));
    ui.play = plain("Play", 15, "#16181B", "sans-serif-medium", 0);
    ui.play.setGravity(17);
    ui.play.setBackground(ripple(rounded(C.chipOn, 10)));
    ui.playBox = tappable(ui.play, "play");
    foot.addView(ui.playBox, margins(LP(dp(164), dp(42)), 12, 0, 0, 0));
    panel.addView(foot, LP(MATCH_W, dp(62)));
    const pw = Math.min(screenW - dp(40), dp(1020)), ph = screenH - dp(28);
    const panelLayout = FLP.$new(pw, ph);
    panelLayout.gravity.value = 17;
    const decor = J2.cast(activity.getWindow().getDecorView(), J2.use("android.view.ViewGroup"));
    const ball = ballView(activity);
    ball.setElevation(dp(20));
    ball.setAlpha(ballConcealed() ? 0 : ballIdle());
    ball.setOnTouchListener(state.uiClasses.ballDrag.$new());
    const size = dp(46);
    const ballLayout = FLP.$new(size, size);
    ballLayout.gravity.value = 48 | 8388611;
    ballLayout.leftMargin.value = dp(10);
    ballLayout.topMargin.value = Math.round(screenH * 0.42);
    ball.setFocusable(false);
    decor.addView(ball, ballLayout);
    // Touch-only overlay: none of it may take key focus, or a gamepad's buttons and sticks
    // go to the panel instead of the game's surface.
    panel.setFocusable(false);
    panel.setDescendantFocusability(393216);
    decor.addView(panel, panelLayout);
    attachFpsView(activity, decor);
    setTimeout(() => onUi(() => restoreGameFocus("attach")), 1500);
    applyRefreshRate(activity);
    setTimeout(() => onUi(() => {
      if (state.activity !== null) installPresentCounter(state.activity);
    }), 3e3);
    state.panel = J2.retain(panel);
    state.ball = J2.retain(ball);
    state.panelShown = false;
    state.ballHidden = ballConcealed();
    scheduleBallHide();
    if (!state.ballWatch) {
      // Apply "hide in match" on match enter and exit
      let lastMatch = session.matchActive;
      state.ballWatch = setInterval(() => {
        if (session.matchActive === lastMatch) return;
        lastMatch = session.matchActive;
        if (state.ballMode === 1) onUi(() => {
          if (!lastMatch) state.ballHidden = false;
          applyBallLook();
          if (!lastMatch && !state.panelShown) scheduleBallHide();
        });
      }, 1e3);
    }
    ui.dot = J2.retain(dot);
    for (const k of ["phase", "play", "playBox", "banner", "bannerText", "bannerFill"]) ui[k] = J2.retain(ui[k]);
    state.ui = ui;
    state.paintedPage = null;
    try {
      refreshUi(true);
    } catch (e) {
      log("first paint: " + e + " " + (e.stack || ""));
    }
    log("UI attached (" + screenW + "x" + screenH + ") ball=" + (state.ball !== null));
  }
  var BALL_JPG = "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";
  // The floating button is the user's picture, cropped to a circle with a thin light rim.
  function ballView(activity) {
    try {
      return ballImageView(activity);
    } catch (e) {
      log("ball image view failed, using text ball: " + e);
      const J2 = frida_java_bridge_default;
      const t = plain("WZ", 12, "#FFFFFF", "sans-serif-medium", 1);
      t.setGravity(17);
      const bg = J2.use("android.graphics.drawable.GradientDrawable").$new();
      bg.setShape(1);
      bg.setColor(color("#EB141619"));
      bg.setStroke(dp(1), color("#40FFFFFF"));
      t.setBackground(bg);
      return t;
    }
  }
  function ballImageView(activity) {
    const J2 = frida_java_bridge_default;
    const iv = J2.use("android.widget.ImageView").$new(activity);
    try {
      if (!state.ballBitmap) {
        try {
          const f = J2.use("java.io.File").$new(BALL_ICON_FILE);
          if (f.exists()) {
            const bmp = J2.use("android.graphics.BitmapFactory").decodeFile(BALL_ICON_FILE);
            if (bmp !== null) state.ballBitmap = J2.retain(bmp);
          }
        } catch (e) {
          log("ball icon file: " + e);
        }
      }
      if (!state.ballBitmap) {
        const bytes = J2.use("android.util.Base64").decode.overload("java.lang.String", "int").call(J2.use("android.util.Base64"), BALL_JPG, 0);
        const bmp = J2.use("android.graphics.BitmapFactory").decodeByteArray(bytes, 0, bytes.length);
        if (bmp === null) throw new Error("bitmap decode returned null");
        state.ballBitmap = J2.retain(bmp);
      }
      iv.setImageBitmap(state.ballBitmap);
      state.ballImage = J2.retain(iv);
    } catch (e) {
      log("ball image: " + e);
    }
    iv.setScaleType(J2.use("android.widget.ImageView$ScaleType").CENTER_CROP.value);
    const bg = J2.use("android.graphics.drawable.GradientDrawable").$new();
    bg.setShape(1);
    bg.setColor(color("#FF1E2226"));
    iv.setBackground(bg);
    try {
      iv.setClipToOutline(true);
      const rim = J2.use("android.graphics.drawable.GradientDrawable").$new();
      rim.setShape(1);
      rim.setColor(0);
      rim.setStroke(dp(1.5), color("#B3FFFFFF"));
      iv.setForeground(rim);
    } catch (e) {
      log("ball rim: " + e);
    }
    // ImageView declares its own setAlpha(int), which hides View.setAlpha(float) from the bridge;
    // the rest of the code treats the ball as a plain View.
    return J2.cast(iv, J2.use("android.view.View"));
  }
  function detachUi() {
    detachFpsView();
    for (const v of [state.ball, state.panel]) {
      if (v === null) continue;
      try {
        const parent = v.getParent();
        if (parent !== null) frida_java_bridge_default.cast(parent, frida_java_bridge_default.use("android.view.ViewGroup")).removeView(v);
      } catch (e) {
        log("detach: " + e);
      }
    }
    state.ball = null;
    state.ballImage = null;
    state.panel = null;
    state.ui = {};
    state.activity = null;
    state.drag = null;
    state.ballDrag = null;
  }
  function phaseLook() {
    const p = session.phase;
    if (p === "FAILED") return ["Error", C.red];
    if (session.matchActive) return ["In match", C.accent];
    if (p === "MENU") return [session.snapshot().busy === "unlock" ? "Unlocking" : "Ready", C.green];
    return ["Starting", C.amber];
  }
  function paintBanner(ui) {
    const h = fx.hot, View = frida_java_bridge_default.use("android.view.View");
    const show = h.state === "downloading" || h.state === "ready";
    ui.banner.setVisibility(show ? View.VISIBLE.value : View.GONE.value);
    if (!show) return;
    let pct = 100;
    if (h.state === "downloading") pct = h.size > 0 ? Math.min(99, Math.floor((h.got || 0) * 100 / h.size)) : 0;
    const btxt = h.state === "ready" ? "Script " + h.build + " downloaded. Restart the game to use it." : "New script " + h.build + ", downloading " + pct + "%";
    if (ui.bannerShown !== btxt) {
      ui.bannerShown = btxt;
      ui.bannerText.setText(jtext(btxt));
    }
    const lp = ui.bannerFill.getLayoutParams();
    lp.width.value = Math.round(dp(200) * pct / 100);
    ui.bannerFill.setLayoutParams(lp);
    const fill = h.state === "ready" ? C.green : C.accent;
    if (ui.bannerFillHex !== fill) {
      ui.bannerFillHex = fill;
      ui.bannerFill.setBackground(rounded(fill, 3));
    }
  }
  function hotLabel() {
    const h = fx.hot;
    if (h.state === "checking") return "Checking\u2026";
    if (h.state === "downloading") return "Downloading script " + h.build + "\u2026";
    if (h.state === "ready") return "Script " + h.build + " ready, restart to apply";
    if (h.state === "failed") return "Check failed";
    if (h.state === "latest") return tr("Up to date") + "  " + APK + "  " + tr("Script") + " " + BUILD;
    return APK + "  " + tr("Script") + " " + BUILD;
  }
  function refreshUi(force) {
    const ui = state.ui;
    if (!ui || !ui.opts) return;
    // Hidden panel: nothing to paint. Opening it repaints whatever changed meanwhile.
    if (!state.panelShown && !force) return;
    const View = frida_java_bridge_default.use("android.view.View");
    const pageChanged = state.paintedPage !== state.tab;
    if (pageChanged || force) {
      for (const [id] of PAGES) {
        const on = id === state.tab;
        ui.pages[id].setVisibility(on ? View.VISIBLE.value : View.GONE.value);
        ui.nav[id].setTextColor(color(on ? C.text : C.sub));
        face(ui.nav[id], on ? "sans-serif-medium" : "sans-serif", 0);
        if (on && ui.title) {
          const lab = (PAGES.find((x) => x[0] === id) || [id, id])[1];
          ui.title.setText(frida_java_bridge_default.use("java.lang.String").$new(zhOn() ? tr(lab) : String(lab).toUpperCase()));
        }
        if (on && ui.navInk) {
          const y = ui.navOrder.indexOf(id) * dp(44);
          if (state.paintedPage === null || state.paintedPage === void 0 || force) ui.navInk.setTranslationY(y);
          else ui.navInk.animate().translationY(y).setDuration(240).setInterpolator(interp(0.2, 0.9, 0.25, 1.05)).start();
        }
        if (on && pageChanged && state.paintedPage !== null && state.paintedPage !== void 0 && !force) {
          const pv = ui.pages[id];
          pv.setAlpha(0);
          pv.setTranslationY(dp(14));
          pv.animate().alpha(1).translationY(0).setDuration(220).setInterpolator(interp(0.05, 0.7, 0.1, 1)).withLayer().start();
        }
      }
      state.paintedPage = state.tab;
    }
    for (const key of Object.keys(ui.opts)) {
      const r = findRow(key);
      if (!r) continue;
      if (r.page !== state.tab && !force) continue;
      paintRow(r, ui.opts[key], force || pageChanged);
      if (r.gfx) ui.opts[key].row.setAlpha(state.gfx.on || r.gfx.key === "on" ? 1 : 0.4);
    }
    if (ui.hotText) ui.hotText.setText(jtext(hotLabel()));
    if (ui.banner) paintBanner(ui);
    if (ui.aboutVer) ui.aboutVer.setText(jtext(tr("Version") + " " + APK + "    " + tr("Script") + " " + BUILD + (BOOT_INFO.from === "hot" ? "" : "  " + tr("Built-in"))));
    const [label, hex] = phaseLook();
    if (ui.paintedLabel !== label) {
      ui.paintedLabel = label;
      ui.phase.setText(jtext(label));
    }
    if (ui.paintedPhase !== hex) {
      ui.paintedPhase = hex;
      const dotBg = frida_java_bridge_default.use("android.graphics.drawable.GradientDrawable").$new();
      dotBg.setShape(1);
      dotBg.setColor(color(hex));
      ui.dot.setBackground(dotBg);
    }
    ui.playBox.setVisibility(View.VISIBLE.value);
    {
      const restart = !!session.nextPlayRestarts;
      const pl = session.matchActive ? "In match" : restart ? "Exit game" : "Play";
      if (ui.playLabel !== pl) {
        ui.playLabel = pl;
        ui.play.setText(jtext(pl));
      }
      const playFill = restart && !session.matchActive ? C.red : C.chipOn;
      if (ui.playFill !== playFill) {
        ui.playFill = playFill;
        ui.play.setBackground(ripple(rounded(playFill, 10)));
        ui.play.setTextColor(color(playFill === C.red ? "#FFFFFF" : "#16181B"));
      }
      ui.play.setAlpha(session.phase === "MENU" ? 1 : 0.4);
    }
  }
  function onUi(fn) {
    setImmediate(() => {
      if (state.disposing || !frida_java_bridge_default.available) return;
      try {
        frida_java_bridge_default.perform(() => frida_java_bridge_default.scheduleOnMainThread(() => {
          try {
            fn();
          } catch (e) {
            log("ui: " + e);
          }
        }));
      } catch (e) {
        log("ui dispatch: " + e);
      }
    });
  }
  function setStatus(value) {
    const t = String(value).slice(0, 200);
    if (t === state.statusText) return;
    state.statusText = t;
    log("status: " + t);
    toast(t);
  }
  // Progress messages appear as toasts. One Toast at a time: a newer message replaces the
  // one on screen instead of queueing behind it, and repeats within 1.5 s are dropped.
  function toast(msg) {
    const text = tr(String(msg));
    const now = Date.now();
    if (state.toastText === text && now - (state.toastAt || 0) < 1500) return;
    state.toastText = text;
    state.toastAt = now;
    onUi(() => {
      const J2 = frida_java_bridge_default;
      const ctx = state.activity !== null ? state.activity : state.app;
      if (ctx === null || ctx === void 0) return;
      try {
        if (state.toastObj) state.toastObj.cancel();
      } catch (_) {
      }
      const t = J2.use("android.widget.Toast").makeText(ctx, J2.use("java.lang.String").$new(text), 0);
      t.show();
      state.toastObj = J2.retain(t);
    });
  }
  // Coalesces bursts (download progress, phase changes) into one repaint per 60 ms.
  function requestRefresh() {
    if (state.refreshQueued) return;
    state.refreshQueued = true;
    setTimeout(() => {
      state.refreshQueued = false;
      onUi(() => refreshUi(false));
    }, 60);
  }
  var BALL_HIDE_MS = 1e4;
  var ballTimer = null;
  // Ball alpha: idle uses the setting, faded is about 45% of it, hidden is 0 but still tappable
  function ballConcealed() {
    return state.ballMode === 2 || state.ballMode === 1 && session.matchActive;
  }
  function ballIdle() {
    return state.ballAlpha / 10;
  }
  function ballFaint() {
    return ballConcealed() ? 0 : ballIdle() * 0.45;
  }
  function applyBallLook() {
    const ball = state.ball;
    if (ball === null || state.panelShown || state.ballDrag !== null) return;
    if (ballConcealed()) {
      if (ballTimer !== null) clearTimeout(ballTimer);
      ballTimer = null;
      state.ballHidden = true;
      ball.animate().alpha(0).setDuration(300).start();
    } else ball.animate().alpha(state.ballHidden ? ballFaint() : ballIdle()).setDuration(200).start();
  }
  function interp(x1, y1, x2, y2) {
    return frida_java_bridge_default.use("android.view.animation.PathInterpolator").$new(x1, y1, x2, y2);
  }
  function scheduleBallHide() {
    if (ballTimer !== null) clearTimeout(ballTimer);
    ballTimer = setTimeout(() => {
      ballTimer = null;
      onUi(() => {
        if (state.ball === null || state.panelShown || state.ballDrag !== null) return;
        state.ballHidden = true;
        state.ball.animate().alpha(ballFaint()).setDuration(400).setInterpolator(interp(0.4, 0, 0.2, 1)).start();
      });
    }, ballConcealed() ? 3e3 : BALL_HIDE_MS);
  }
  function showBall() {
    if (state.ball === null) return;
    state.ballHidden = false;
    state.ball.animate().alpha(state.panelShown ? 0.9 : ballIdle()).scaleX(1).scaleY(1).setDuration(200).setInterpolator(interp(0.2, 0, 0, 1)).start();
    if (!state.panelShown) scheduleBallHide();
  }
  function diagPanel() {
    if (state.diagDone) return;
    state.diagDone = true;
    try {
      const VG = frida_java_bridge_default.use("android.view.ViewGroup");
      const decor = frida_java_bridge_default.cast(state.activity.getWindow().getDecorView(), VG);
      const n = decor.getChildCount();
      const rows = [];
      for (let i = 0; i < n; i++) {
        const c = decor.getChildAt(i);
        rows.push(i + ":" + c.getClass().getName() + " vis=" + c.getVisibility() + " z=" + c.getZ() + " a=" + c.getAlpha() + " " + c.getWidth() + "x" + c.getHeight() + " click=" + c.isClickable());
      }
      log("decor children: " + rows.join(" | "));
      log("panel: enabled=" + state.panel.isEnabled() + " alpha=" + state.panel.getAlpha() + " build=" + BUILD);
    } catch (e) {
      log("diag: " + e);
    }
    if (storage.read("wzm_diag_build") !== String(BUILD)) {
      storage.write("wzm_diag_build", String(BUILD));
      setTimeout(() => uploadLogs("diag", "", true, true), 9e4);
    }
  }
  function setPanelVisible(show) {
    if (state.panel === null) return;
    const View = frida_java_bridge_default.use("android.view.View");
    const panel = state.panel;
    state.panelAnim = (state.panelAnim || 0) + 1;
    const token = state.panelAnim;
    panel.animate().cancel();
    if (show) {
      state.panelShown = true;
      if (ballTimer !== null) {
        clearTimeout(ballTimer);
        ballTimer = null;
      }
      refreshUi(!state.panelPainted);
      state.panelPainted = true;
      panel.setVisibility(View.VISIBLE.value);
      panel.setAlpha(0);
      panel.setScaleX(0.96);
      panel.setScaleY(0.96);
      panel.setTranslationY(dp(10));
      panel.animate().alpha(1).scaleX(1).scaleY(1).translationY(0).setDuration(260).setInterpolator(interp(0.05, 0.7, 0.1, 1)).withLayer().start();
      if (fx.hot.state === "ready") toast("Script " + fx.hot.build + " is ready. Restart the game to use it.");
      else maybeCheckHot("panel");
      panel.bringToFront();
      if (state.ball !== null) state.ball.bringToFront();
      diagPanel();
      if (state.ball !== null) state.ball.animate().alpha(0.9).setDuration(150).start();
      state.ballHidden = false;
    } else {
      if (!state.panelShown) return;
      state.panelShown = false;
      panel.animate().alpha(0).scaleX(0.97).scaleY(0.97).translationY(dp(6)).setDuration(160).setInterpolator(interp(0.3, 0, 0.8, 0.15)).withLayer().start();
      setTimeout(() => onUi(() => {
        if (state.panelAnim === token && !state.panelShown && state.panel !== null) state.panel.setVisibility(View.GONE.value);
        restoreGameFocus("close");
      }), 160);
      if (ballConcealed()) {
        state.ballHidden = true;
        if (state.ball !== null) state.ball.animate().alpha(0).setDuration(200).start();
      } else showBall();
    }
  }
  // Gives key focus back to the game's own view so gamepad input reaches it.
  function restoreGameFocus(why) {
    try {
      const J2 = frida_java_bridge_default;
      if (state.activity === null) return;
      const VG = J2.use("android.view.ViewGroup");
      const decor = J2.cast(state.activity.getWindow().getDecorView(), VG);
      const own = [state.panel, state.ball].filter((v) => v !== null).map((v) => v.hashCode());
      let target = null, fallback = null;
      const walk = (v, depth) => {
        if (target !== null || depth > 8) return;
        if (own.indexOf(v.hashCode()) >= 0) return;
        const cls = v.getClass().getName();
        if (/SurfaceView|TextureView/.test(cls) && v.isFocusable()) {
          target = v;
          return;
        }
        if (fallback === null && depth > 0 && v.isFocusable()) fallback = v;
        if (VG.class.isInstance(v)) {
          const g = J2.cast(v, VG);
          for (let i = 0; i < g.getChildCount(); i++) walk(g.getChildAt(i), depth + 1);
        }
      };
      walk(decor, 0);
      let t = target || fallback;
      const cur = state.activity.getCurrentFocus();
      if (t === null) {
        const tree = [];
        let sv = null;
        const dump = (v, depth) => {
          if (depth > 6 || tree.length > 30) return;
          const cls = v.getClass().getName();
          tree.push(depth + ":" + cls.split(".").pop() + (v.isFocusable() ? "*" : ""));
          if (sv === null && /SurfaceView/.test(cls)) sv = v;
          if (VG.class.isInstance(v)) {
            const g = J2.cast(v, VG);
            for (let i = 0; i < g.getChildCount(); i++) dump(g.getChildAt(i), depth + 1);
          }
        };
        dump(decor, 0);
        log("game focus (" + why + "): tree " + tree.join(" "));
        if (sv === null) return;
        sv.setFocusable(true);
        sv.setFocusableInTouchMode(true);
        t = sv;
      }
      const ok = t.requestFocus();
      log("game focus (" + why + "): " + t.getClass().getName() + " " + ok + ", was " + (cur === null ? "none" : cur.getClass().getName()));
    } catch (e) {
      log("game focus: " + e);
    }
  }
  function panelOpen() {
    return state.panel !== null && !!state.panelShown;
  }
  function gfxChanged() {
    savePrefs();
    const eff = effectiveGfx(state.lastMap);
    setImmediate(() => {
      try {
        gfxLive.update(eff);
      } catch (e) {
        log("gfx update: " + e);
      }
      onUi(() => refreshUi(true));
    });
  }
  function openUrl(url) {
    onUi(() => {
      const J2 = frida_java_bridge_default;
      const i = J2.use("android.content.Intent").$new("android.intent.action.VIEW", J2.use("android.net.Uri").parse(url));
      i.addFlags(268435456);
      (state.activity || J2.use("android.app.ActivityThread").currentApplication()).startActivity(i);
    });
  }
  function copyText(label, value) {
    onUi(() => {
      const J2 = frida_java_bridge_default;
      const app = J2.use("android.app.ActivityThread").currentApplication();
      const cm = J2.cast(app.getSystemService("clipboard"), J2.use("android.content.ClipboardManager"));
      cm.setPrimaryClip(J2.use("android.content.ClipData").newPlainText(J2.use("java.lang.String").$new(label), J2.use("java.lang.String").$new(value)));
    });
  }
  function relang() {
    state.lang = zhOn() ? "en" : "zh";
    savePrefs();
    const a = state.activity, wasOpen = panelOpen();
    if (a === null) return;
    const tab = state.tab;
    detachUi();
    buildUi(a);
    state.tab = tab;
    if (wasOpen) setPanelVisible(true);
  }

  function onAction(action) {
    if (state.disposing) return;
    const parts = String(action).split(":");
    const kind = parts[0];
    switch (kind) {
      case "toggle":
        setPanelVisible(!panelOpen());
        return;
      case "close":
        setPanelVisible(false);
        return;
      case "nav":
        state.tab = parts[1];
        refreshUi(false);
        return;
      case "lang":
        relang();
        return;
      case "opt": {
        const r = findRow(parts[1]);
        if (!r) return;
        r.set(Number(parts[2]));
        if (!r.gfx) savePrefs();
        refreshUi(false);
        return;
      }
      case "step": {
        const r = findRow(parts[1]);
        if (!r) return;
        if (r.stepper) {
          const v = r.get() + Number(parts[2]);
          if (v >= r.min && v <= r.max) r.set(v);
        } else {
          const n = r.options.length;
          r.set(((r.get() + Number(parts[2])) % n + n) % n);
        }
        if (!r.gfx) savePrefs();
        refreshUi(false);
        return;
      }
      case "btn":
        if (parts[1] === "upload") uploadLogs("manual", null, true, false);
        else if (parts[1] === "export") {
          setStatus("Collecting logs\u2026");
          setTimeout(exportLogs, 0);
        } else if (parts[1] === "check") checkHotUpdate(true);
        else if (parts[1] === "pack") openLauncher();
        return;
      case "link":
        if (LINKS[parts[1]]) openUrl(LINKS[parts[1]]);
        return;
      case "copy":
        copyText("QQ", "3758208070");
        setStatus("QQ number copied");
        return;
      case "play": {
        if (session.phase !== "MENU") {
          toast(session.matchActive ? "A match is already running." : state.statusText);
          return;
        }
        const map = MAPS[state.mapIndex], mode = MODES[state.modeIndex];
        const req = {
          map: map.native,
          mapLabel: map.label,
          gametype: mode.native,
          modeLabel: mode.label,
          enemies: state.enemies,
          friends: state.friends,
          difficulty: state.difficultyIndex,
          classIndex: state.classIndex,
          randomLoadout: false,
          seed: Math.floor(Math.random() * 2147483647)
        };
        state.lastReq = req;
        state.markerWritten = true;
        crashGuard.matchStarted(req);
        savePrefs();
        setPanelVisible(false);
        setTimeout(() => session.play(req).then(setStatus, (e) => setStatus("Start failed: " + e)), 0);
        return;
      }
      default:
        return;
    }
  }
  function registerUiClasses() {
    if (state.uiClassReady) return;
    const OnClickListener = frida_java_bridge_default.use("android.view.View$OnClickListener");
    const OnTouchListener = frida_java_bridge_default.use("android.view.View$OnTouchListener");
    const callbacks = frida_java_bridge_default.use("android.app.Application$ActivityLifecycleCallbacks");
    const click = frida_java_bridge_default.registerClass({
      name: "com.wzm.offline.internal.R7Click",
      implements: [OnClickListener],
      methods: { onClick(view) {
        let tag = "";
        try {
          tag = String(view.getTag());
          if ((state.tapLogN = (state.tapLogN || 0) + 1) <= 200) log("tap: " + tag);
          onAction(tag);
        } catch (e) {
          log("tap " + tag + ": " + e + " " + (e.stack || ""));
          toast(("Error (" + tag + "): " + e).slice(0, 200));
          try {
            refreshUi(false);
          } catch (_) {
          }
        }
      } }
    });
    const drag = frida_java_bridge_default.registerClass({
      name: "com.wzm.offline.internal.R7PanelDrag",
      implements: [OnTouchListener],
      methods: { onTouch(_v, ev) {
        if (state.panel === null) return false;
        try {
          const a = ev.getActionMasked();
          if (a === 0) {
            state.drag = {
              x: ev.getRawX(),
              y: ev.getRawY(),
              tx: state.panel.getTranslationX(),
              ty: state.panel.getTranslationY()
            };
            return true;
          }
          if (a === 2 && state.drag !== null) {
            state.panel.setTranslationX(state.drag.tx + ev.getRawX() - state.drag.x);
            state.panel.setTranslationY(state.drag.ty + ev.getRawY() - state.drag.y);
            return true;
          }
          if (a === 1 || a === 3) {
            state.drag = null;
            return true;
          }
        } catch (e) {
          log("drag: " + e);
        }
        return false;
      } }
    });
    const ballDrag = frida_java_bridge_default.registerClass({
      name: "com.wzm.offline.internal.R7BallDrag",
      implements: [OnTouchListener],
      methods: { onTouch(_v, ev) {
        const ball = state.ball;
        if (ball === null || state.activity === null) return false;
        try {
          const a = ev.getActionMasked();
          if (a === 0) {
            state.ballDrag = {
              x: ev.getRawX(),
              y: ev.getRawY(),
              tx: ball.getTranslationX(),
              ty: ball.getTranslationY(),
              moved: false,
              wasHidden: !!state.ballHidden
            };
            if (ballTimer !== null) {
              clearTimeout(ballTimer);
              ballTimer = null;
            }
            if (!state.ballHidden) {
              ball.setScaleX(0.9);
              ball.setScaleY(0.9);
            }
            return true;
          }
          if (a === 2 && state.ballDrag !== null) {
            const dx = ev.getRawX() - state.ballDrag.x, dy = ev.getRawY() - state.ballDrag.y;
            if (Math.abs(dx) + Math.abs(dy) > dp(8)) {
              if (!state.ballDrag.moved && state.ballHidden) {
                state.ballHidden = false;
                ball.setAlpha(ballIdle());
              }
              state.ballDrag.moved = true;
            }
            if (!state.ballDrag.moved) return true;
            const decor = state.activity.getWindow().getDecorView();
            const x = Math.max(-ball.getLeft(), Math.min(decor.getWidth() - ball.getLeft() - ball.getWidth(), state.ballDrag.tx + dx));
            const y = Math.max(-ball.getTop(), Math.min(decor.getHeight() - ball.getTop() - ball.getHeight(), state.ballDrag.ty + dy));
            ball.setTranslationX(x);
            ball.setTranslationY(y);
            return true;
          }
          if (a === 1 || a === 3) {
            ball.setScaleX(1);
            ball.setScaleY(1);
            const moved = state.ballDrag !== null && state.ballDrag.moved;
            const wasHidden = state.ballDrag !== null && state.ballDrag.wasHidden;
            state.ballDrag = null;
            if (!moved && a === 1 && !wasHidden) {
              ball.setScaleX(0.86);
              ball.setScaleY(0.86);
              ball.animate().scaleX(1).scaleY(1).setDuration(280).setInterpolator(interp(0.3, 1.6, 0.5, 1)).start();
            }
            if (moved) {
              const decor = state.activity.getWindow().getDecorView();
              const center = ball.getLeft() + ball.getTranslationX() + ball.getWidth() / 2;
              const target = center < decor.getWidth() / 2 ? -ball.getLeft() + dp(6) : decor.getWidth() - ball.getLeft() - ball.getWidth() - dp(6);
              ball.animate().translationX(target).setDuration(220).setInterpolator(interp(0.32, 1.2, 0.6, 1)).start();
              if (!state.panelShown) scheduleBallHide();
            } else if (a === 1) {
              if (wasHidden) showBall();
              else onAction("toggle");
            } else if (!state.panelShown) scheduleBallHide();
            return true;
          }
        } catch (e) {
          log("ball: " + e);
        }
        return false;
      } }
    });
    const methods = {
      onActivityPreCreated() {
      },
      onActivityPostCreated() {
      },
      onActivityPreStarted() {
      },
      onActivityPostStarted() {
      },
      onActivityPreResumed() {
      },
      onActivityPostResumed() {
      },
      onActivityPrePaused() {
      },
      onActivityPostPaused() {
      },
      onActivityPreStopped() {
      },
      onActivityPostStopped() {
      },
      onActivityPreSaveInstanceState() {
      },
      onActivityPostSaveInstanceState() {
      },
      onActivityPreDestroyed() {
      },
      onActivityPostDestroyed() {
      },
      onActivityCreated() {
      },
      onActivityStarted() {
      },
      onActivityStopped() {
      },
      onActivitySaveInstanceState() {
      },
      onActivityResumed(activity) {
        scheduleActivity(activity);
      },
      onActivityPaused(activity) {
        forgetActivity(activity);
      },
      onActivityDestroyed(activity) {
        forgetActivity(activity);
      }
    };
    const reflected = callbacks.class.getMethods();
    for (let i = 0; i < reflected.length; i++) {
      const name = String(reflected[i].getName());
      if (name.startsWith("onActivity") && !Object.prototype.hasOwnProperty.call(methods, name))
        methods[name] = function() {
        };
    }
    const lifecycle = frida_java_bridge_default.registerClass({
      name: "com.wzm.offline.internal.R7Lifecycle",
      implements: [callbacks],
      methods
    });
    const tap = frida_java_bridge_default.registerClass({
      name: "com.wzm.offline.internal.R7Tap",
      implements: [OnTouchListener],
      methods: { onTouch(v, ev) {
        try {
          const a = ev.getActionMasked();
          if (a === 0) {
            if ((state.tapLogN = (state.tapLogN || 0) + 1) <= 40) log("tap down: " + String(v.getTag()));
            state.tapDown = { x: ev.getRawX(), y: ev.getRawY(), moved: false };
            v.setPressed(true);
            return true;
          }
          if (a === 2) {
            const t = state.tapDown;
            if (t && Math.abs(ev.getRawX() - t.x) + Math.abs(ev.getRawY() - t.y) > dp(14)) {
              t.moved = true;
              v.setPressed(false);
            }
            return true;
          }
          if (a === 1) {
            const t = state.tapDown;
            state.tapDown = null;
            v.setPressed(false);
            if (t && !t.moved) {
              let tag = String(v.getTag());
              if (tag.startsWith("sel:")) {
                const w = v.getWidth(), x = ev.getX();
                const right = w - dp(4);
                if (x > right - dp(70) && x <= right + dp(4)) tag = (x < right - dp(30) ? "dec:" : "inc:") + tag.slice(4);
              }
              log("tap: " + tag);
              try {
                onAction(tag);
              } catch (e) {
                log("tap " + tag + ": " + e + " " + (e.stack || ""));
                toast(("Error (" + tag + "): " + e).slice(0, 200));
                try {
                  refreshUi();
                } catch (_) {
                }
              }
            }
            return true;
          }
          if (a === 3) {
            state.tapDown = null;
            v.setPressed(false);
            return true;
          }
        } catch (e) {
          log("tap: " + e);
        }
        return false;
      } }
    });
    state.uiClasses = { click, tap, drag, ballDrag, lifecycle };
    state.uiClassReady = true;
  }
  function uiAllowed() {
    return state.nativeReady || state.menuContinuity || state.everReady;
  }
  function showForActivity(activity) {
    if (state.disposing) return;
    try {
      if (!state.uiClassReady) {
        state.pendingActivity = frida_java_bridge_default.retain(activity);
        return;
      }
      if (String(activity.getClass().getName()) !== GAME_ACTIVITY || activity.isFinishing()) return;
      if (!uiAllowed()) {
        state.pendingActivity = frida_java_bridge_default.retain(activity);
        return;
      }
      if (state.ball !== null && state.activity !== null && state.activity.equals(activity)) return;
      detachUi();
      state.pendingActivity = null;
      buildUi(frida_java_bridge_default.retain(activity));
    } catch (e) {
      log("UI attach failed: " + e + " " + (e.stack || ""));
      detachUi();
      reportNoUi("attach");
    }
  }
  // The panel failed to appear: send the log once per script version so the cause can be read.
  function reportNoUi(why) {
    const key = "wzm_noui_build";
    if (storage.read(key) === String(BUILD)) return;
    storage.write(key, String(BUILD));
    log("no floating ball (" + why + "), uploading log");
    toast("Panel failed to load, log sent automatically");
    setTimeout(() => uploadLogs("noui", "", true, true), 3e3);
  }
  function scheduleActivity(activity) {
    const retained = frida_java_bridge_default.retain(activity);
    frida_java_bridge_default.scheduleOnMainThread(() => showForActivity(retained));
  }
  function forgetActivity(activity) {
    const past = frida_java_bridge_default.retain(activity);
    frida_java_bridge_default.scheduleOnMainThread(() => {
      if (state.pendingActivity !== null && state.pendingActivity.equals(past)) state.pendingActivity = null;
      if (state.activity !== null && state.activity.equals(past)) detachUi();
    });
  }
  function findExistingActivity() {
    try {
      frida_java_bridge_default.choose(GAME_ACTIVITY, {
        onMatch(a) {
          if (!a.isFinishing()) scheduleActivity(a);
        },
        onComplete() {
        }
      });
    } catch (e) {
      log("activity lookup: " + e);
    }
  }
