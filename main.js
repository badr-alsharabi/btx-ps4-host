/*
 * main.js — BTX Host (plain static build, no bundler)
 * Written in ES5 so it also runs on older smart-TV / Android / iOS browsers.
 */
(function () {
  'use strict';

  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION
     ═══════════════════════════════════════════════════════════════ */

  // Must match CACHE_NAME in sw.js
  var CACHE_NAME = 'btx-host-v3';

  // ── ONE INDEPENDENT SCRIPT PATH PER BUTTON ─────────────────────
  // Change any path below (relative to index.html).
  // To add a button: give it data-action="<key>" in index.html and add the key here.
  var BUTTON_SCRIPTS = {
    'firmware-1': './scripts/action1.js', // FW 7.00 — 11.50
    'firmware-2': './scripts/action2.js', // FW 10.50 — 10.71
    'firmware-3': './scripts/action3.js', // FW 12.50 — 12.52
    'firmware-4': './scripts/action4.js', // FW 13.00
    'firmware-5': './scripts/action5.js', // FW 13.52
    'about': './scripts/action6.js'       // "من نحن" button
    // The install-offline button has no script: it runs the Cache API logic.
  };

  var SCRIPT_TIMEOUT_MS = 10000; // give up on a script after 10 s
  var OVERLAY_MS = 1500;         // channel overlay animation length

  var TEXT = {
    installing: '\u062C\u0627\u0631\u064D \u0627\u0644\u062A\u062B\u0628\u064A\u062A\u2026',                         // جارٍ التثبيت…
    installed: 'Installed / Cached',
    failed: '\u0641\u0634\u0644 \u0627\u0644\u062A\u062B\u0628\u064A\u062A \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629', // فشل التثبيت — أعد المحاولة
    unsupported: '\u0627\u0644\u0645\u062A\u0635\u0641\u062D \u0644\u0627 \u064A\u062F\u0639\u0645 \u0627\u0644\u062A\u062B\u0628\u064A\u062A \u0647\u0646\u0627' // المتصفح لا يدعم التثبيت هنا
  };

  /* ═══════════════════════════════════════════════════════════════
     HELPERS
     ═══════════════════════════════════════════════════════════════ */

  function $(id) { return document.getElementById(id); }

  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  // Resolve a relative path to an absolute URL using the page's own base.
  function absUrl(path) {
    var a = document.createElement('a');
    a.href = path;
    return a.href;
  }

  function fire(name, detail) {
    var event;
    try {
      event = new CustomEvent(name, { detail: detail });
    } catch (e) {
      event = document.createEvent('CustomEvent');
      event.initCustomEvent(name, false, false, detail);
    }
    window.dispatchEvent(event);
  }

  /* ═══════════════════════════════════════════════════════════════
     ELEMENTS
     ═══════════════════════════════════════════════════════════════ */

  var logoImage = $('logo-image');
  var logoFallback = $('logo-fallback');
  var modal = $('about-modal');
  var firmwareCards = document.querySelectorAll('.firmware-card');
  var channelOverlay = $('channel-overlay');
  var previewLabel = $('preview-label');
  var installerTrigger = $('installer-trigger');
  var aboutTrigger = $('about-trigger');
  var modalClose = $('modal-close');
  var modalCloseIcon = $('modal-close-icon');
  var overlayCaption = channelOverlay.querySelector('.telemetry-caption');
  var overlayDefaultCaption = overlayCaption.textContent;
  var installerSpans = installerTrigger.getElementsByTagName('span');
  var installerLabel = installerSpans[installerSpans.length - 1];
  var installerIdleText = installerLabel.textContent;

  /* ═══════════════════════════════════════════════════════════════
     LOGO FALLBACK
     ═══════════════════════════════════════════════════════════════ */

  function showLogoFallback() {
    logoImage.classList.add('is-hidden');
    logoFallback.classList.add('is-visible');
  }
  logoImage.addEventListener('error', showLogoFallback);
  if (logoImage.complete && logoImage.naturalWidth === 0) showLogoFallback();

  /* ═══════════════════════════════════════════════════════════════
     DYNAMIC SCRIPT INJECTION (one independent file per button)
     loadButtonScript(actionId, meta, callback({ok, actionId, src, error}))
     ═══════════════════════════════════════════════════════════════ */

  var inFlight = {};

  function loadButtonScript(actionId, meta, callback) {
    var path = BUTTON_SCRIPTS[actionId];
    var done = callback || function () {};

    if (!path) {
      done({ ok: false, actionId: actionId, error: new Error('No script configured for "' + actionId + '"') });
      return;
    }
    if (inFlight[actionId]) { // already loading: join the same request
      inFlight[actionId].push(done);
      return;
    }
    inFlight[actionId] = [done];

    var button = document.querySelector('[data-action="' + actionId + '"]');
    var src = absUrl(path);
    var el = document.createElement('script');
    var execError = null;
    var settled = false;
    var timer;

    // Catches syntax/runtime errors thrown by the injected file itself
    // (e.g. a host that answers a missing script with an HTML page).
    function onWindowError(event) {
      if (event.filename === src) execError = event.error || new Error(event.message);
    }

    function finish(ok, error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener('error', onWindowError);
      el.onload = el.onerror = null;
      if (el.parentNode) el.parentNode.removeChild(el);
      if (button) button.setAttribute('data-script-state', ok ? 'loaded' : 'error');
      var result = { ok: ok, actionId: actionId, src: src, error: error };
      if (!ok && window.console) console.warn('[BTX] script failed: ' + actionId, error);
      fire('btx:script-result', result);
      var callbacks = inFlight[actionId];
      delete inFlight[actionId];
      for (var i = 0; i < callbacks.length; i++) callbacks[i](result);
    }

    timer = setTimeout(function () {
      finish(false, new Error('Timed out loading ' + src));
    }, SCRIPT_TIMEOUT_MS);

    el.src = src;
    el.async = true;
    el.setAttribute('data-action-id', actionId);
    for (var key in meta) {
      if (Object.prototype.hasOwnProperty.call(meta, key) && meta[key] != null) {
        el.setAttribute('data-' + key, meta[key]);
      }
    }
    el.onload = function () { execError ? finish(false, execError) : finish(true); };
    el.onerror = function () { finish(false, new Error('Failed to load ' + src)); };

    window.addEventListener('error', onWindowError);
    if (button) button.setAttribute('data-script-state', 'loading');
    document.head.appendChild(el);
  }

  /* ═══════════════════════════════════════════════════════════════
     FIRMWARE CARDS — existing 1.5 s overlay + their own script
     ═══════════════════════════════════════════════════════════════ */

  var overlayToken = 0;

  function playChannelOverlay(label, run) {
    var token = ++overlayToken;
    var timerDone = false;
    var result = null;

    previewLabel.textContent = label;
    overlayCaption.textContent = 'LOADING MODULE';
    channelOverlay.classList.add('is-visible');
    channelOverlay.setAttribute('aria-hidden', 'false');

    function maybeHide() {
      if (token !== overlayToken || !timerDone || !result) return; // newer click owns the overlay
      channelOverlay.classList.remove('is-visible');
      channelOverlay.setAttribute('aria-hidden', 'true');
      overlayCaption.textContent = overlayDefaultCaption;
    }

    setTimeout(function () { timerDone = true; maybeHide(); }, OVERLAY_MS);
    run(function (res) {
      result = res;
      if (token === overlayToken) overlayCaption.textContent = res.ok ? 'MODULE LOADED' : 'MODULE FAILED';
      maybeHide();
    });
  }

  each(firmwareCards, function (card) {
    card.addEventListener('click', function () {
      var label = card.getAttribute('data-label') || 'BTX CHANNEL';
      each(firmwareCards, function (item) {
        if (item === card) item.classList.add('is-selected');
        else item.classList.remove('is-selected');
      });
      playChannelOverlay(label, function (cb) {
        loadButtonScript(card.getAttribute('data-action'), { label: label, bundle: card.getAttribute('data-bundle') }, cb);
      });
    });
  });

  /* ═══════════════════════════════════════════════════════════════
     ABOUT DIALOG (+ its own script)
     ═══════════════════════════════════════════════════════════════ */

  function toggleModal(open) {
    if (open) modal.classList.add('is-visible');
    else modal.classList.remove('is-visible');
    modal.setAttribute('aria-hidden', String(!open));
    if (open) document.body.classList.add('modal-open');
    else document.body.classList.remove('modal-open');
    if (open && modalClose.focus) modalClose.focus();
  }

  aboutTrigger.addEventListener('click', function () {
    toggleModal(true);
    loadButtonScript('about', { label: 'about' });
  });
  modalClose.addEventListener('click', function () { toggleModal(false); });
  modalCloseIcon.addEventListener('click', function () { toggleModal(false); });
  modal.addEventListener('click', function (event) {
    if (event.target === modal) toggleModal(false);
  });
  document.addEventListener('keydown', function (event) {
    var isEsc = event.key === 'Escape' || event.key === 'Esc' || event.keyCode === 27;
    if (isEsc && modal.classList.contains('is-visible')) toggleModal(false);
  });

  /* ═══════════════════════════════════════════════════════════════
     OFFLINE INSTALL — real Service Worker + Cache API
     ═══════════════════════════════════════════════════════════════ */

  // Service workers need HTTPS or localhost. Over plain http://192.168.x.x
  // (e.g. a phone file server) browsers block them: the site still works,
  // only the offline-install button reports "not supported here".
  var swSupported = 'serviceWorker' in navigator && 'caches' in window && window.isSecureContext !== false;
  var registrationPromise = null;
  var installing = false;

  function setInstallState(state, text) {
    installerTrigger.setAttribute('data-install-state', state);
    installerTrigger.setAttribute('aria-busy', String(state === 'installing'));
    installerLabel.textContent = text;
  }

  function ensureRegistration() {
    if (!swSupported) return null;
    if (!registrationPromise) {
      registrationPromise = navigator.serviceWorker.register('./sw.js').then(null, function (error) {
        if (window.console) console.warn('[BTX] service worker registration failed', error);
        return null;
      });
    }
    return registrationPromise;
  }

  // Ask the worker to download + store everything; resolves only after the
  // worker has finished every cache.put() and replied.
  function askWorkerToCache(worker, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var channel = new MessageChannel();
      var timer = setTimeout(function () { reject(new Error('Caching timed out')); }, timeoutMs);
      channel.port1.onmessage = function (event) {
        clearTimeout(timer);
        if (event.data && event.data.ok) resolve(event.data);
        else reject(new Error((event.data && event.data.error) || 'Caching failed'));
      };
      worker.postMessage({ type: 'CACHE_ALL' }, [channel.port2]);
    });
  }

  installerTrigger.addEventListener('click', function () {
    if (installing) return;
    if (!swSupported) {
      setInstallState('unsupported', TEXT.unsupported);
      return;
    }
    installing = true;
    setInstallState('installing', TEXT.installing);

    ensureRegistration().then(function (registration) {
      if (!registration) throw new Error('Service worker could not be registered');
      return navigator.serviceWorker.ready;
    }).then(function (registration) {
      return askWorkerToCache(registration.active, 120000);
    }).then(function (result) {
      // Reached only after the cache really holds the files.
      if (result.skipped && result.skipped.length && window.console) console.info('[BTX] optional files not cached:', result.skipped);
      setInstallState('installed', TEXT.installed);
    }).then(null, function (error) {
      if (window.console) console.error('[BTX] offline install failed', error);
      setInstallState('error', TEXT.failed);
    }).then(function () {
      installing = false;
    });
  });

  if (swSupported) {
    // Register once the page has loaded so it never competes with first paint.
    if (document.readyState === 'complete') ensureRegistration();
    else window.addEventListener('load', ensureRegistration);

    // On every load, show the REAL cache state (works offline too).
    window.caches.has(CACHE_NAME).then(function (exists) {
      if (!exists) return null;
      return window.caches.open(CACHE_NAME).then(function (cache) {
        return cache.match(absUrl('./index.html'));
      });
    }).then(function (hit) {
      if (hit && !installing) setInstallState('installed', TEXT.installed);
    }).then(null, function () {});
  }

  /* ═══════════════════════════════════════════════════════════════
     ANIMATED PARTICLE BACKGROUND (unchanged visuals)
     ═══════════════════════════════════════════════════════════════ */

  var canvas = $('particle-field');
  var context = canvas.getContext ? canvas.getContext('2d') : null;

  if (context) {
    var raf = window.requestAnimationFrame || window.webkitRequestAnimationFrame || function (fn) { return setTimeout(function () { fn(Date.now()); }, 33); };
    var particles = [];
    var width = 0;
    var height = 0;

    var resizeCanvas = function () {
      width = window.innerWidth;
      height = window.innerHeight;
      var ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    for (var index = 0; index < 42; index += 1) {
      particles.push({ x: Math.random(), y: Math.random(), depth: Math.random(), phase: Math.random() * Math.PI * 2, size: Math.random() * 1.6 + 0.5 });
    }

    var paintParticles = function (time) {
      context.clearRect(0, 0, width, height);
      for (var i = 0; i < particles.length; i++) {
        var particle = particles[i];
        var drift = Math.sin(time * 0.00025 + particle.phase) * 0.012;
        var x = (particle.x + drift) * width;
        var y = (particle.y + Math.cos(time * 0.0002 + particle.phase) * 0.008) * height;
        var opacity = 0.1 + particle.depth * 0.34;
        context.beginPath();
        context.fillStyle = 'rgba(255, 215, 0, ' + opacity + ')';
        context.arc(x, y, particle.size, 0, Math.PI * 2);
        context.fill();
      }
      raf(paintParticles);
    };

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    raf(paintParticles);
  }
})();
