/* LED Detailing: home hero background video.
   The poster photo in the hero shows first. Shortly after the page loads, a muted, looping
   video is added behind the text and fades in only once frames are actually playing, so a
   slow or failed video never leaves a black box: the photo just stays.

   Made to be hard to break:
   - muted + playsinline + autoplay are set before the source, which iPhone Safari needs.
   - phone (tall) and desktop (wide) cuts, swapped if the screen is rotated.
   - if autoplay is blocked (iPhone Low Power Mode, battery saver), it starts on the first tap or scroll.
   - a watchdog restarts the video if it stalls, and retries the download (twice at most) if it errors.
   - resumes after the tab is hidden or the user comes back with the Back button.
   - skipped for people who ask for reduced motion or have Data Saver / 2G.
   Light parallax on scroll and a small drift with the mouse on desktop. */
(function () {
  "use strict";
  var hero = document.querySelector(".hero");
  var layer = hero && hero.querySelector(".hero-bg");
  if (!hero || !layer) return;

  var V = "4";
  var SRC = {
    tall: { video: "assets/hero-tall.mp4?v=" + V, poster: "assets/img/hero-poster-tall.webp?v=" + V },
    wide: { video: "assets/hero-wide.mp4?v=" + V, poster: "assets/img/hero-poster-wide.webp?v=" + V }
  };
  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  var reduce = mq("(prefers-reduced-motion: reduce)");
  var conn = navigator.connection || {};
  var slow = conn.saveData === true || /(^|-)2g$/.test(conn.effectiveType || "");
  var canMp4 = (function () { try { return !!document.createElement("video").canPlayType('video/mp4; codecs="avc1.4D401F"'); } catch (e) { return false; } })();

  var video = null, shape = "", retries = 0, lastT = -1, stuck = 0, onScreen = true, dead = false, watchdog = null;

  function wantShape() { return mq("(max-aspect-ratio: 1/1)") ? "tall" : "wide"; }

  function tryPlay() {
    if (!video || dead || document.hidden || !onScreen) return;
    var p;
    try { p = video.play(); } catch (e) { return; }
    if (p && p.catch) p.catch(function () { /* blocked for now: the photo stays, a tap/scroll will try again */ });
  }

  function shown() { if (!hero.classList.contains("has-video")) hero.classList.add("has-video"); }

  function giveUp() {
    dead = true;
    hero.classList.remove("has-video");
    if (watchdog) clearInterval(watchdog);
    if (video) { try { video.pause(); video.removeAttribute("src"); video.load(); } catch (e) {} video.remove(); video = null; }
  }

  function setSource(bust) {
    shape = wantShape();
    var s = SRC[shape];
    video.poster = s.poster;
    video.src = s.video + (bust ? "&r=" + Date.now() : "");
    lastT = -1; stuck = 0;
    try { video.load(); } catch (e) {}
    tryPlay();
  }

  function retry() {
    if (dead) return;
    if (retries >= 2) { giveUp(); return; }
    retries++;
    setSource(true);
  }

  function addVideo() {
    if (video || dead) return;
    video = document.createElement("video");
    video.className = "hero-video";
    /* These must be set before the source for autoplay to be allowed on iPhone/Android. */
    video.muted = true; video.defaultMuted = true;
    video.setAttribute("muted", ""); video.setAttribute("playsinline", ""); video.setAttribute("webkit-playsinline", "");
    video.setAttribute("autoplay", ""); video.setAttribute("loop", "");
    video.playsInline = true; video.autoplay = true; video.loop = true;
    video.setAttribute("disablepictureinpicture", ""); video.setAttribute("disableremoteplayback", "");
    video.setAttribute("aria-hidden", "true"); video.setAttribute("tabindex", "-1");
    video.preload = "auto";

    /* Fade the video in only when it is really moving (some phones fire "playing" before a frame is drawn). */
    video.addEventListener("timeupdate", function () { if (video && video.currentTime > 0.05) shown(); });
    video.addEventListener("playing", function () { if (video && video.currentTime > 0) shown(); });
    video.addEventListener("error", retry);
    /* Some browsers drop the loop at the end; start it again. */
    video.addEventListener("ended", function () { try { video.currentTime = 0; } catch (e) {} tryPlay(); });

    layer.insertAdjacentElement("afterend", video);
    setSource(false);

    /* Watchdog: if the video should be playing but the time hasn't moved for ~6s, reload it. */
    watchdog = setInterval(function () {
      if (!video || dead || document.hidden || !onScreen) return;
      if (video.paused) { tryPlay(); return; }
      /* Give a first download on a slow phone ~20s; once it has played, ~6s of no movement means it stalled. */
      if (video.currentTime === lastT) { if (++stuck >= (hero.classList.contains("has-video") ? 3 : 10)) retry(); }
      else { stuck = 0; lastT = video.currentTime; }
    }, 2000);

    /* Pause when the hero is off screen; play again when it comes back. */
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) {
        onScreen = en[0].isIntersecting;
        if (onScreen) tryPlay(); else if (video) video.pause();
      }, { threshold: 0.05 }).observe(hero);
    }
    document.addEventListener("visibilitychange", function () { if (document.hidden) { if (video) video.pause(); } else tryPlay(); });
    window.addEventListener("pageshow", tryPlay);

    /* Autoplay blocked (Low Power Mode etc.): start on the first touch, click, key or scroll. */
    var kick = function () { tryPlay(); };
    ["touchstart", "pointerdown", "keydown", "scroll"].forEach(function (t) { window.addEventListener(t, kick, { passive: true }); });

    /* Rotating a phone or resizing across square swaps to the matching cut. */
    var swapTimer;
    window.addEventListener("resize", function () {
      clearTimeout(swapTimer);
      swapTimer = setTimeout(function () { if (video && !dead && wantShape() !== shape) { hero.classList.remove("has-video"); setSource(false); } }, 400);
    });
  }

  if (!reduce && !slow && canMp4) {
    /* Start after the page has loaded, but never wait more than 2.5s for slow images. */
    var started = false;
    var start = function () {
      if (started) return; started = true;
      if ("requestIdleCallback" in window) requestIdleCallback(addVideo, { timeout: 800 }); else setTimeout(addVideo, 100);
    };
    if (document.readyState === "complete") start();
    else { window.addEventListener("load", start, { once: true }); setTimeout(start, 2500); }
  }

  /* ---------- Parallax + mouse drift ---------- */
  if (reduce) return;
  var mx = 0, my = 0, ticking = false;
  function paint() {
    ticking = false;
    var y = Math.min(window.scrollY, hero.offsetHeight);
    var t = "translate3d(" + (mx * -10).toFixed(1) + "px," + (y * 0.28 + my * -8).toFixed(1) + "px,0) scale(1.08)";
    layer.style.transform = t;
    if (video) video.style.transform = t;
  }
  function queue() { if (!ticking) { ticking = true; requestAnimationFrame(paint); } }
  window.addEventListener("scroll", queue, { passive: true });
  if (mq("(hover: hover) and (pointer: fine)")) {
    hero.addEventListener("mousemove", function (e) {
      var r = hero.getBoundingClientRect();
      mx = (e.clientX - r.left) / r.width - 0.5;
      my = (e.clientY - r.top) / r.height - 0.5;
      queue();
    });
    hero.addEventListener("mouseleave", function () { mx = my = 0; queue(); });
  }
  paint();
})();
