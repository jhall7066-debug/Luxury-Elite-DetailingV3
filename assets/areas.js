/* LED Detailing: service area lookup (town, neighborhood or zip) + map highlighting. */
(function () {
  "use strict";
  var AREAS = (window.LED_AREA_DATA && window.LED_AREA_DATA.areas) || [];
  var form = document.querySelector(".lookup-form");
  var out = document.querySelector(".lookup-result");
  var PHONE = "5136159437";

  function norm(s) { return String(s).toLowerCase().replace(/\bmount\b/g, "mt").replace(/\bfort\b/g, "ft").replace(/[^a-z0-9]/g, ""); }

  function highlight(slug) {
    document.querySelectorAll(".area-tile").forEach(function (t) { t.classList.toggle("hit", t.getAttribute("data-area") === slug); });
  }
  /* Picking a pin on the map lights up the matching card. */
  document.addEventListener("led:area", function (e) { highlight(e.detail); });

  function find(q) {
    var n = norm(q);
    if (!n) return null;
    var zip = (q.match(/\b\d{5}\b/) || [])[0];
    for (var i = 0; i < AREAS.length; i++) {
      var a = AREAS[i];
      if (zip && a.zips.indexOf(zip) !== -1) return { area: a, word: zip };
      if (!zip) {
        for (var j = 0; j < a.words.length; j++) {
          var w = norm(a.words[j]);
          if (w === n || (n.length >= 4 && w.indexOf(n) === 0) || (n.length >= 5 && n.indexOf(w) !== -1)) return { area: a, word: a.words[j] };
        }
      }
    }
    return null;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function check(q) {
    var hit = find(q);
    if (hit) {
      highlight(hit.area.slug);
      document.dispatchEvent(new CustomEvent("led:lookup", { detail: hit.area.slug }));
      out.innerHTML = '<div class="lr yes"><b>Yes, we come to ' + esc(hit.word) + ".</b>" +
        "<p>That's part of our " + esc(hit.area.name) + " area.</p>" +
        '<div class="row-actions"><a class="btn btn-led" href="' + (document.getElementById('booking-form') ? '#booking-form' : 'index.html#booking-form') + '">Book a detail</a>' +
        '<a class="btn btn-ghost" href="' + hit.area.file + '">About ' + esc(hit.area.name) + "</a></div></div>";
    } else {
      highlight(null);
      out.innerHTML = '<div class="lr"><b>We might still cover ' + esc(q) + ".</b>" +
        "<p>It's not on our list, but we go a bit past it all the time. Text us the address and we'll tell you.</p>" +
        '<div class="row-actions"><a class="btn btn-led" href="sms:' + PHONE + '">Text your address</a></div></div>';
    }
  }

  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = form.querySelector("input").value.trim();
      if (q) check(q);
    });
    document.querySelectorAll("[data-try]").forEach(function (b) {
      b.addEventListener("click", function () {
        form.querySelector("input").value = b.getAttribute("data-try");
        check(b.getAttribute("data-try"));
      });
    });
  }

  /* Cards: "Show on map" buttons select that area on the map. */
  document.querySelectorAll("[data-show-area]").forEach(function (b) {
    b.addEventListener("click", function () {
      document.dispatchEvent(new CustomEvent("led:lookup", { detail: b.getAttribute("data-show-area") }));
      var m = document.querySelector(".led-map");
      if (m) m.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });
  /* Service Areas page: town buttons select that area on the map and stay highlighted. */
  var picks = document.querySelectorAll("[data-pick]");
  picks.forEach(function (b) {
    b.addEventListener("click", function () {
      document.dispatchEvent(new CustomEvent("led:lookup", { detail: b.getAttribute("data-pick") }));
      var m = document.querySelector(".led-map");
      if (m && window.innerWidth < 960) m.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  document.addEventListener("led:area", function (e) {
    picks.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-pick") === e.detail)); });
  });
})();
