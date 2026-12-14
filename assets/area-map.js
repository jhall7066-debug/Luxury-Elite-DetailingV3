/* LED Detailing: interactive service-area map.
   Dark street map (OpenFreeMap vector tiles) with shaded terrain (AWS Terrain Tiles),
   the service-area outline, a pin per area, zoom / fullscreen / 2D-3D controls,
   and a "Selected area" panel underneath.
   MapLibre is loaded only when the map scrolls near the screen.
   Markup:  <div class="led-map" data-selected="cincinnati"> ... </div>
   Data:    window.LED_AREA_DATA (assets/areas-data.js) */
(function () {
  "use strict";
  var root = document.querySelector(".led-map");
  var DATA = window.LED_AREA_DATA;
  if (!root || !DATA) return;

  var canvasEl = root.querySelector(".lm-canvas");
  var panel = root.querySelector(".lm-panel");
  var byId = {};
  DATA.areas.forEach(function (a) { byId[a.slug] = a; });
  var current = root.getAttribute("data-selected") || DATA.areas[0].slug;
  var map = null, markers = {}, is3d = false;

  /* ---------- Selected-area panel (works even before the map loads) ---------- */
  function renderPanel(a) {
    if (!panel) return;
    panel.querySelector(".lm-name").textContent = a.name;
    panel.querySelector(".lm-blurb").textContent = a.blurb;
    var q = panel.querySelector(".lm-quote");
    q.querySelector("span").textContent = "Free quote in " + a.short;
    var l = panel.querySelector(".lm-link");
    l.href = a.file;
    l.querySelector("span").textContent = "Detailing in " + a.short;
    l.hidden = location.pathname.replace(/\/$/, "").split("/").pop().replace(".html", "") === a.file.replace(".html", "");
  }

  function select(slug, fly) {
    var a = byId[slug];
    if (!a) return;
    current = slug;
    renderPanel(a);
    Object.keys(markers).forEach(function (k) { markers[k].getElement().classList.toggle("on", k === slug); });
    if (map && fly) map.flyTo({ center: [a.pin[1], a.pin[0]], zoom: Math.max(map.getZoom(), 10.4), speed: 0.8, essential: true });
    document.dispatchEvent(new CustomEvent("led:area", { detail: slug }));
  }
  window.LEDMap = { select: function (slug) { select(slug, true); } };
  renderPanel(byId[current]);

  /* ---------- Map style: dark, street-level, LED colors ---------- */
  var FONT = ["Noto Sans Regular"];
  function style() {
    return {
      version: 8,
      glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
      sources: {
        omt: { type: "vector", url: "https://tiles.openfreemap.org/planet",
               attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' },
        shade: { type: "raster-dem", encoding: "terrarium", tileSize: 256, maxzoom: 12,
                 tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
                 attribution: "Terrain: Mapzen / AWS Terrain Tiles" },
        dem: { type: "raster-dem", encoding: "terrarium", tileSize: 256, maxzoom: 12,
               tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"] },
        zone: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [DATA.zone] } } }
      },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": "#0f1015" } },
        { id: "residential", type: "fill", source: "omt", "source-layer": "landuse", filter: ["==", ["get", "class"], "residential"],
          paint: { "fill-color": "#14151b", "fill-opacity": 0.8 } },
        { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", filter: ["==", ["get", "class"], "wood"],
          paint: { "fill-color": "#11141a", "fill-opacity": 0.9 } },
        { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": "#121619", "fill-opacity": 0.8 } },
        { id: "hillshade", type: "hillshade", source: "shade",
          paint: { "hillshade-exaggeration": 0.55, "hillshade-shadow-color": "#000000", "hillshade-highlight-color": "#4a4b57",
                   "hillshade-accent-color": "#09090c", "hillshade-illumination-direction": 315 } },
        { id: "water", type: "fill", source: "omt", "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"],
          paint: { "fill-color": "#0b1d2a" } },
        { id: "waterway", type: "line", source: "omt", "source-layer": "waterway",
          paint: { "line-color": "#0e2433", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.6, 14, 2.5] } },
        { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 13,
          paint: { "fill-color": "#1b1c23", "fill-outline-color": "#24252e" } },
        { id: "rail", type: "line", source: "omt", "source-layer": "transportation", minzoom: 11, filter: ["==", ["get", "class"], "rail"],
          paint: { "line-color": "#2a2b33", "line-width": 1, "line-dasharray": [3, 3] } },
        { id: "road-minor", type: "line", source: "omt", "source-layer": "transportation", minzoom: 11,
          filter: ["match", ["get", "class"], ["minor", "service"], true, false],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#2b2c35", "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 11, 0.4, 14, 2, 17, 10] } },
        { id: "road-major", type: "line", source: "omt", "source-layer": "transportation", minzoom: 8,
          filter: ["match", ["get", "class"], ["primary", "secondary", "tertiary"], true, false],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#5a5c68", "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 8, 0.4, 12, 1.4, 16, 8] } },
        { id: "road-trunk", type: "line", source: "omt", "source-layer": "transportation",
          filter: ["==", ["get", "class"], "trunk"], layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#80828f", "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 7, 0.6, 12, 2, 16, 10] } },
        { id: "road-motorway", type: "line", source: "omt", "source-layer": "transportation",
          filter: ["==", ["get", "class"], "motorway"], layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#b4b6c2", "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 6, 0.6, 10, 1.6, 13, 3, 16, 12] } },
        { id: "bridge-glow", type: "line", source: "omt", "source-layer": "transportation", minzoom: 10,
          filter: ["all", ["==", ["get", "brunnel"], "bridge"], ["match", ["get", "class"], ["motorway", "trunk", "primary"], true, false]],
          paint: { "line-color": "#d7d9e3", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.4, 15, 6] } },
        { id: "state-line", type: "line", source: "omt", "source-layer": "boundary", filter: ["==", ["get", "admin_level"], 4],
          paint: { "line-color": "#4b4c58", "line-width": 1, "line-dasharray": [4, 3] } },
        { id: "zone-fill", type: "fill", source: "zone", paint: { "fill-color": "#f08ad8", "fill-opacity": 0.045 } },
        { id: "zone-glow-wide", type: "line", source: "zone", layout: { "line-join": "round" },
          paint: { "line-color": "#f08ad8", "line-width": 26, "line-blur": 20, "line-opacity": 0.28 } },
        { id: "zone-glow", type: "line", source: "zone", layout: { "line-join": "round" },
          paint: { "line-color": "#f08ad8", "line-width": 10, "line-blur": 6, "line-opacity": 0.6 } },
        { id: "zone-line", type: "line", source: "zone", layout: { "line-join": "round" },
          paint: { "line-color": "#fbeef7", "line-width": 2.6 } },
        { id: "road-names", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 13,
          layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": FONT, "text-size": 11, "text-letter-spacing": 0.05 },
          paint: { "text-color": "#8b8d99", "text-halo-color": "#0f1015", "text-halo-width": 1.4 } },
        { id: "water-name", type: "symbol", source: "omt", "source-layer": "water_name",
          layout: { "symbol-placement": "line", "text-field": ["upcase", ["get", "name"]], "text-font": FONT, "text-size": 11, "text-letter-spacing": 0.3 },
          paint: { "text-color": "#3f7ea6", "text-halo-color": "#0b1d2a", "text-halo-width": 1 } },
        { id: "places", type: "symbol", source: "omt", "source-layer": "place",
          filter: ["match", ["get", "class"], ["city", "town", "village", "suburb"], true, false],
          layout: { "text-field": ["upcase", ["get", "name"]], "text-font": FONT, "text-letter-spacing": 0.14,
                    "text-size": ["match", ["get", "class"], "city", 13, "town", 11.5, 10.5], "text-max-width": 8 },
          paint: { "text-color": "#8f919d", "text-halo-color": "#0b0b0f", "text-halo-width": 1.6 } },
        { id: "neighbourhoods", type: "symbol", source: "omt", "source-layer": "place", minzoom: 12,
          filter: ["match", ["get", "class"], ["neighbourhood", "quarter", "hamlet"], true, false],
          layout: { "text-field": ["upcase", ["get", "name"]], "text-font": FONT, "text-size": 10, "text-letter-spacing": 0.12 },
          paint: { "text-color": "#6c6e7a", "text-halo-color": "#0b0b0f", "text-halo-width": 1.4 } }
      ]
    };
  }

  /* ---------- Pins ---------- */
  var PIN = '<svg class="pm-pin" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 0C5.4 0 0 5.3 0 11.9 0 20.8 12 32 12 32s12-11.2 12-20.1C24 5.3 18.6 0 12 0z"/><circle cx="12" cy="12" r="4.5"/></svg>';
  function makeMarker(a) {
    var el = document.createElement("button");
    el.type = "button";
    el.className = "pm" + (a.side === "left" ? " pm-left" : "") + (a.slug === current ? " on" : "");
    el.setAttribute("aria-label", a.name);
    el.innerHTML = '<span class="pm-dot"></span>' + PIN + '<span class="pm-label">' + a.short + "</span>";
    el.addEventListener("click", function (e) { e.stopPropagation(); select(a.slug, true); });
    markers[a.slug] = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([a.pin[1], a.pin[0]]).addTo(map);
  }

  /* Keep labels away from the edges and the controls: flip a label to the other side of its dot when it would run off. */
  function flipLabels() {
    var w = canvasEl.clientWidth;
    var ctrl = root.querySelector(".lm-controls"), badge = root.querySelector(".lm-badge");
    var ctrlBottom = ctrl.offsetTop + ctrl.offsetHeight + 10, badgeRight = badge.offsetLeft + badge.offsetWidth + 10, badgeBottom = badge.offsetTop + badge.offsetHeight + 10;
    DATA.areas.forEach(function (a) {
      var m = markers[a.slug]; if (!m) return;
      var el = m.getElement(), lw = el.querySelector(".pm-label").offsetWidth + 30;
      var p = map.project(m.getLngLat());
      var rightBad = p.x + lw > w - 8 || (p.y < ctrlBottom && p.x + lw > ctrl.offsetLeft - 8);
      var leftBad = p.x - lw < 8 || (p.y < badgeBottom && p.x - lw < badgeRight);
      var left = a.side === "left";
      if (left && leftBad && !rightBad) left = false;
      else if (!left && rightBad && !leftBad) left = true;
      el.classList.toggle("pm-left", left);
    });
  }

  /* ---------- Controls ---------- */
  function wireControls() {
    var c = root.querySelector(".lm-controls");
    c.querySelector(".lm-in").addEventListener("click", function () { map.zoomIn(); });
    c.querySelector(".lm-out").addEventListener("click", function () { map.zoomOut(); });
    c.querySelector(".lm-full").addEventListener("click", function () {
      var box = root.querySelector(".lm-frame");
      if (document.fullscreenElement) document.exitFullscreen();
      else if (box.requestFullscreen) box.requestFullscreen();
      else root.classList.toggle("lm-pseudo-full");
      setTimeout(function () { map.resize(); }, 200);
    });
    document.addEventListener("fullscreenchange", function () { setTimeout(function () { map.resize(); }, 100); });
    var b2 = root.querySelector('[data-dim="2d"]'), b3 = root.querySelector('[data-dim="3d"]');
    function setDim(three) {
      is3d = three;
      b2.setAttribute("aria-pressed", String(!three));
      b3.setAttribute("aria-pressed", String(three));
      if (three) {
        map.setTerrain({ source: "dem", exaggeration: 1.6 });
        map.easeTo({ pitch: 58, bearing: -18, duration: 900 });
      } else {
        map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
        setTimeout(function () { if (!is3d) map.setTerrain(null); }, 720);
      }
    }
    b2.addEventListener("click", function () { setDim(false); });
    b3.addEventListener("click", function () { setDim(true); });
  }

  function init() {
    var b = DATA.bounds;
    /* Service Areas page on desktop the selected-area card floats over the right side of the map
       (cardPad), so the service area is centered in the part of the map that's left uncovered. */
    try {
      map = new maplibregl.Map({
        container: canvasEl,
        style: style(),
        bounds: [[b[1], b[0]], [b[3], b[2]]],
        fitBoundsOptions: { padding: innerWidth < 600 ? { top: 60, bottom: 56, left: 16, right: 56 } : { top: 70, bottom: 30, left: 30, right: 30 + cardPad } },
        minZoom: 8, maxZoom: 16, maxPitch: 70,
        attributionControl: false,
        cooperativeGestures: true,
        dragRotate: true
      });
    } catch (err) {
      root.classList.add("lm-failed");
      return;
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    map.on("load", function () {
      root.classList.add("lm-ready");
      var attrib = root.querySelector(".maplibregl-ctrl-attrib");
      if (attrib) { attrib.classList.remove("maplibregl-compact-show"); attrib.removeAttribute("open"); }
      DATA.areas.forEach(makeMarker);
      flipLabels();
      map.on("moveend", flipLabels);
      /* Every page opens over Cincinnati with the whole service area in view;
         on a city page that city's pin is the one highlighted. */
      if (cardPad) map.setPadding({ top: 0, bottom: 0, left: 0, right: cardPad });
      map.jumpTo({ center: CENTER });
      map.once("idle", goLive);
      setTimeout(goLive, 4000);
    });
    map.on("error", function (e) { if (window.console) console.warn("[LED map]", e && e.error ? e.error.message : e); });
    wireControls();
  }

  /* ---------- Instant preview ----------
     Drawn straight away from the area data (outline glow + pins), in the same place the live
     map will show them, so the map area is never empty. The live map fades in over it once
     its first streets have been drawn. */
  var cardPad = root.closest(".sa-stage") && innerWidth >= 960 ? 370 : 0;
  var CENTER = [-84.512, 39.11];
  var preview = null;
  function merc(lng, lat) {
    var s = Math.sin(lat * Math.PI / 180);
    return [(lng + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
  }
  function drawPreview() {
    var frame = root.querySelector(".lm-frame");
    var w = frame.clientWidth, h = frame.clientHeight;
    if (!w || !h) return;
    var b = DATA.bounds, pad = innerWidth < 600 ? { t: 60, b: 56, l: 16, r: 56 } : { t: 70, b: 30, l: 30, r: 30 + cardPad };
    var p0 = merc(b[1], b[2]), p1 = merc(b[3], b[0]);
    var k = Math.min((w - pad.l - pad.r) / (p1[0] - p0[0]), (h - pad.t - pad.b) / (p1[1] - p0[1]));
    var c = merc(CENTER[0], CENTER[1]), cx = (w - cardPad) / 2, cy = h / 2;
    var xy = function (lng, lat) { var m = merc(lng, lat); return [cx + (m[0] - c[0]) * k, cy + (m[1] - c[1]) * k]; };
    var d = DATA.zone.map(function (pt, i) { var q = xy(pt[0], pt[1]); return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join("") + "Z";
    var NS = "http://www.w3.org/2000/svg";
    if (preview) preview.remove();
    preview = document.createElement("div");
    preview.className = "lm-preview";
    preview.setAttribute("aria-hidden", "true");
    preview.innerHTML =
      '<svg xmlns="' + NS + '" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
      '<defs><pattern id="lmGrid" width="46" height="46" patternUnits="userSpaceOnUse"><path d="M46 0H0V46" fill="none" stroke="rgba(255,255,255,0.035)"/></pattern>' +
      '<filter id="lmGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter></defs>' +
      '<rect width="100%" height="100%" fill="url(#lmGrid)"/>' +
      '<path d="' + d + '" fill="#f08ad8" fill-opacity="0.05" stroke="#f08ad8" stroke-width="12" stroke-opacity="0.55" filter="url(#lmGlow)"/>' +
      '<path d="' + d + '" fill="none" stroke="#fbeef7" stroke-width="2.6" stroke-linejoin="round"/></svg>';
    DATA.areas.forEach(function (a) {
      var q = xy(a.pin[1], a.pin[0]);
      var el = document.createElement("button");
      el.type = "button"; el.tabIndex = -1;
      el.className = "pm" + (a.side === "left" ? " pm-left" : "") + (a.slug === current ? " on" : "");
      el.setAttribute("data-slug", a.slug);
      el.style.cssText = "position:absolute;left:" + (q[0] - 9).toFixed(1) + "px;top:" + (q[1] - 9).toFixed(1) + "px";
      el.innerHTML = '<span class="pm-dot"></span>' + PIN + '<span class="pm-label">' + a.short + "</span>";
      el.addEventListener("click", function () { select(a.slug, true); });
      preview.appendChild(el);
    });
    frame.insertBefore(preview, canvasEl);
  }
  drawPreview();
  document.addEventListener("led:area", function (e) {
    if (preview) preview.querySelectorAll(".pm").forEach(function (el) { el.classList.toggle("on", el.getAttribute("data-slug") === e.detail); });
  });
  var rz; window.addEventListener("resize", function () { if (preview && !root.classList.contains("lm-live")) { clearTimeout(rz); rz = setTimeout(drawPreview, 150); } });
  function goLive() {
    if (root.classList.contains("lm-live")) return;
    root.classList.add("lm-live");
    setTimeout(function () { if (preview) { preview.remove(); preview = null; } }, 700);
  }

  /* ---------- Load MapLibre (right away at the top of the Service Areas page, otherwise when it scrolls near) ---------- */
  var started = false;
  function load() {
    if (started) return;
    started = true;
    var css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "assets/vendor/maplibre-gl.css";
    document.head.appendChild(css);
    var s = document.createElement("script");
    s.src = "assets/vendor/maplibre-gl.js";
    s.onload = init;
    s.onerror = function () { root.classList.add("lm-failed"); };
    s.async = true;
    document.head.appendChild(s);
  }
  if (root.closest(".sa-stage")) load();
  else if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { io.disconnect(); load(); } }, { rootMargin: "400px" });
    io.observe(root);
  } else load();

  document.addEventListener("led:lookup", function (e) { select(e.detail, true); });
})();
