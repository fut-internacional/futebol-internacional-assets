(function (global) {
  "use strict";

  if (global.FI && global.FI.__initialized) return;

  var DEFAULT_API_BASE = "https://futebol-internacional-api.cpproj99.workers.dev";
  var DEFAULT_ASSETS_BASE = "https://futebol-internacional-assets.cpproj99.workers.dev";
  var CACHE_PREFIX = "fi_c:";
  var REQUEST_TIMEOUT_MS = 8000;
  var MODULE_TIMEOUT_MS = 10000;

  var PUBLIC_BLOCKS = new Set([
    "manifest",
    "giro",
    "radar",
    "mercado",
    "boletim",
    "timeline",
    "search_index",
  ]);

  var BLOCK_TTL_MS = {
    manifest: 5 * 60 * 1000,
    search_index: 5 * 60 * 1000,
    giro: 3 * 60 * 1000,
    radar: 3 * 60 * 1000,
    mercado: 3 * 60 * 1000,
    boletim: 3 * 60 * 1000,
    timeline: 3 * 60 * 1000,
  };

  var DEFAULT_MANIFEST = {
    version: "v1",
    assets_base: DEFAULT_ASSETS_BASE,
    modules: {
      core: { js: "/v1/mod-core.js", css: "/v1/mod-core.css" },
      nav: { js: "/v1/mod-nav.js", css: "/v1/mod-nav.css" },
      search: { js: "/v1/mod-search.js", css: "/v1/mod-search.css" },
      hero: { js: "/v1/mod-hero.js", css: "/v1/mod-hero.css" },
      posts: { js: "/v1/mod-posts.js", css: "/v1/mod-posts.css" },
      tags: { js: "/v1/mod-tags.js", css: "/v1/mod-tags.css" },
      giro: { js: "/v1/mod-giro.js", css: "/v1/mod-giro.css" },
      radar: { js: "/v1/mod-radar.js", css: "/v1/mod-radar.css" },
      mercado: { js: "/v1/mod-mercado.js", css: "/v1/mod-mercado.css" },
      boletim: { js: "/v1/mod-boletim.js", css: "/v1/mod-boletim.css" },
      timeline: { js: "/v1/mod-timeline.js", css: "/v1/mod-timeline.css" },
      post_extras: { js: "/v1/mod-post-extras.js", css: "/v1/mod-post-extras.css" },
      contact: { js: "/v1/mod-contact.js", css: "/v1/mod-contact.css" },
    },
  };

  var MODULE_SLOTS = {
    hero: { id: "fi-slot-hero", label: "Notícias recentes" },
    giro: { id: "fi-slot-giro", label: "Giro em 1 Minuto" },
    radar: { id: "fi-slot-radar", label: "Radar em Alta" },
    mercado: { id: "fi-slot-mercado", label: "Termômetro do Mercado" },
    boletim: { id: "fi-slot-boletim", label: "Boletim Médico" },
    timeline: { id: "fi-slot-timeline", label: "Linha do Tempo" },
    tags: { id: "fi-slot-tags", label: "Seções por Tag" },
    posts: { id: "fi-slot-ultimas", label: "Mais da Redação" },
    post_extras: { id: "fi-slot-post-related", label: "Leia também" },
    contact: { id: "fi-slot-contact", label: "Contato e Suporte" },
  };

  var STATIC_PAGE_WIDTHS = {
    contato: "narrow",
    sobre: "medium",
    termos: "wide",
    privacidade: "wide",
    cookies: "wide",
    institucional: "wide",
  };

  var userCfg = global.FI_CONFIG && typeof global.FI_CONFIG === "object" ? global.FI_CONFIG : {};
  var config = {
    apiBase: String(userCfg.apiBase || DEFAULT_API_BASE).replace(/\/+$/, ""),
    assetsBase: String(userCfg.assetsBase || DEFAULT_ASSETS_BASE).replace(/\/+$/, ""),
    blogUrl: String(userCfg.blogUrl || "https://futebol-internacional-noticias.blogspot.com").replace(/\/+$/, ""),
    pageType: userCfg.pageType || null,
    showErrorToasts: userCfg.showErrorToasts !== false,
  };

  var TRUSTED_ASSET_ORIGIN = (function () {
    try {
      return new URL(config.assetsBase).origin;
    } catch (_) {
      return DEFAULT_ASSETS_BASE;
    }
  })();

  /* ---------------- Utilitarios ---------------- */

  var HTML_ESCAPE_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value).replace(/[&<>"']/g, function (ch) {
      return HTML_ESCAPE_MAP[ch];
    });
  }

  function safeUrl(raw) {
    if (typeof raw !== "string") return null;
    var trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      var parsed = new URL(trimmed, global.location.href);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      return parsed.href;
    } catch (_) {
      return null;
    }
  }

  function normalizeText(value) {
    if (!value) return "";
    var str = String(value).toLowerCase();
    try {
      str = str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch (_) {
      /* fallback sem normalize */
    }
    return str.trim();
  }

  var timeFormatterBR = null;
  var dateFormatterBR = null;
  var dateTimeFormatterBR = null;
  try {
    timeFormatterBR = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    dateFormatterBR = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    dateTimeFormatterBR = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch (_) {
    /* fallback nativo abaixo */
  }

  function formatTimeBR(iso) {
    if (!iso) return "--:--";
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "--:--";
    if (timeFormatterBR) return timeFormatterBR.format(d);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function formatDateBR(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    if (dateFormatterBR) return dateFormatterBR.format(d);
    return (
      String(d.getDate()).padStart(2, "0") +
      "/" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "/" +
      d.getFullYear()
    );
  }

  function formatDateTimeBR(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    if (dateTimeFormatterBR) return dateTimeFormatterBR.format(d).replace(",", "");
    return formatTimeBR(iso);
  }

  function relativeTimeBR(iso) {
    if (!iso) return "";
    var ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "";
    var diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return "agora";
    var diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return "há " + diffMin + " min";
    var diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return "há " + diffH + "h";
    var diffD = Math.floor(diffH / 24);
    return diffD === 1 ? "ontem" : "há " + diffD + "d";
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      var ctx = this;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(ctx, args);
      }, wait);
    };
  }

  var EDITORIA_META = {
    ligas: {
      key: "ligas",
      label: "Ligas",
      color: "#06AA48",
      textColor: "#057A34",
      solidBg: "#15803D",
      kickerClass: "fi-kicker--ligas",
      badgeClass: "fi-badge--ligas",
      boxClass: "fi-box-solid--ligas",
      topAccentClass: "fi-accent-top--ligas",
    },
    mercado: {
      key: "mercado",
      label: "Mercado",
      color: "#0066CC",
      textColor: "#005BB5",
      solidBg: "#1D4ED8",
      kickerClass: "fi-kicker--mercado",
      badgeClass: "fi-badge--mercado",
      boxClass: "fi-box-solid--mercado",
      topAccentClass: "fi-accent-top--mercado",
    },
    champions: {
      key: "champions",
      label: "Champions",
      color: "#6D28D9",
      textColor: "#5B21B6",
      solidBg: "#6D28D9",
      kickerClass: "fi-kicker--champions",
      badgeClass: "fi-badge--champions",
      boxClass: "fi-box-solid--champions",
      topAccentClass: "fi-accent-top--champions",
    },
    bastidores: {
      key: "bastidores",
      label: "Bastidores",
      color: "#D97706",
      textColor: "#B45309",
      solidBg: "#B45309",
      kickerClass: "fi-kicker--bastidores",
      badgeClass: "fi-badge--bastidores",
      boxClass: "fi-box-solid--bastidores",
      topAccentClass: "fi-accent-top--bastidores",
    },
    boletim: {
      key: "boletim",
      label: "Boletim Médico",
      color: "#C4170C",
      textColor: "#A5120A",
      solidBg: "#C4170C",
      kickerClass: "fi-kicker--boletim",
      badgeClass: "fi-badge--boletim",
      boxClass: "fi-box-solid--boletim",
      topAccentClass: "fi-accent-top--boletim",
    },
  };

  function getEditoriaMeta(raw) {
    var key = normalizeText(raw);
    if (!key) return EDITORIA_META.ligas;
    if (
      key.indexOf("mercado") !== -1 ||
      key.indexOf("transfer") !== -1 ||
      key.indexOf("janela") !== -1 ||
      key.indexOf("negocia") !== -1 ||
      key.indexOf("contrata") !== -1 ||
      key.indexOf("proposta") !== -1
    ) {
      return EDITORIA_META.mercado;
    }
    if (
      key.indexOf("champions") !== -1 ||
      key.indexOf("ucl") !== -1 ||
      key.indexOf("europa league") !== -1 ||
      key.indexOf("conference") !== -1 ||
      key.indexOf("uefa") !== -1 ||
      key.indexOf("mata-mata") !== -1 ||
      key.indexOf("especial") !== -1
    ) {
      return EDITORIA_META.champions;
    }
    if (
      key.indexOf("boletim") !== -1 ||
      key.indexOf("lesao") !== -1 ||
      key.indexOf("lesoes") !== -1 ||
      key.indexOf("medico") !== -1 ||
      key.indexOf("desfalque") !== -1 ||
      key.indexOf("urgente") !== -1 ||
      key.indexOf("suspens") !== -1
    ) {
      return EDITORIA_META.boletim;
    }
    if (
      key.indexOf("bastidor") !== -1 ||
      key.indexOf("rumor") !== -1 ||
      key.indexOf("opiniao") !== -1 ||
      key.indexOf("crise") !== -1 ||
      key.indexOf("tecnico") !== -1 ||
      key.indexOf("entrevista") !== -1
    ) {
      return EDITORIA_META.bastidores;
    }
    return EDITORIA_META.ligas;
  }

  /* Paleta viva embaralhada uma vez por recarregamento (contraste AA+ no branco) */
  var SOLID_PALETTE = [
    { key: "ligas", boxClass: "fi-box-solid--ligas", bg: "#15803D", hoverBg: "#057A34" },
    { key: "mercado", boxClass: "fi-box-solid--mercado", bg: "#1D4ED8", hoverBg: "#005BB5" },
    { key: "champions", boxClass: "fi-box-solid--champions", bg: "#6D28D9", hoverBg: "#5B21B6" },
    { key: "bastidores", boxClass: "fi-box-solid--bastidores", bg: "#B45309", hoverBg: "#92400E" },
    { key: "boletim", boxClass: "fi-box-solid--boletim", bg: "#C4170C", hoverBg: "#A5120A" },
    { key: "teal", boxClass: "fi-box-solid--teal", bg: "#0F766E", hoverBg: "#115E59" },
    { key: "laranja", boxClass: "fi-box-solid--laranja", bg: "#C2410C", hoverBg: "#9A3412" },
    { key: "indigo", boxClass: "fi-box-solid--indigo", bg: "#4338CA", hoverBg: "#3730A3" },
    { key: "magenta", boxClass: "fi-box-solid--magenta", bg: "#BE185D", hoverBg: "#9D174D" },
  ];

  var SOLID_LAST_KEY = "fi_solid_last_lead";
  var solidPalettePool = null;
  var solidPaletteCursor = 0;

  function buildSolidPalettePool() {
    var pool = SOLID_PALETTE.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    var lastLead = null;
    try {
      if (global.sessionStorage) {
        lastLead = global.sessionStorage.getItem(SOLID_LAST_KEY);
      }
    } catch (_) {
      lastLead = null;
    }
    if (lastLead && pool.length > 1 && pool[0].key === lastLead) {
      var swapIdx = 1 + Math.floor(Math.random() * (pool.length - 1));
      var first = pool[0];
      pool[0] = pool[swapIdx];
      pool[swapIdx] = first;
    }

    try {
      if (global.sessionStorage) {
        global.sessionStorage.setItem(SOLID_LAST_KEY, pool[0].key);
      }
    } catch (_) {
      /* modo privado ou storage bloqueado: ignora silenciosamente */
    }
    return pool;
  }

  function ensureSolidPalettePool() {
    if (!solidPalettePool) {
      solidPalettePool = buildSolidPalettePool();
      solidPaletteCursor = 0;
    }
    return solidPalettePool;
  }

  function getSolidPalette() {
    return ensureSolidPalettePool().slice();
  }

  function pickSolidColors(count, offset) {
    var pool = ensureSolidPalettePool();
    var n = Math.max(0, Math.floor(Number(count) || 0));
    var start = Math.max(0, Math.floor(Number(offset) || 0));
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push(pool[(start + i) % pool.length]);
    }
    return out;
  }

  function nextSolidColor() {
    var pool = ensureSolidPalettePool();
    var item = pool[solidPaletteCursor % pool.length];
    solidPaletteCursor += 1;
    return item;
  }

  var TIPO_META = {
    mercado: { label: "Mercado", badge: "fi-badge--mercado", icon: "mercado", editoria: "mercado" },
    lesao: { label: "Boletim", badge: "fi-badge--boletim", icon: "boletim", editoria: "boletim" },
    champions: { label: "Champions", badge: "fi-badge--champions", icon: "timeline", editoria: "champions" },
    "pos-jogo": { label: "Pós-jogo", badge: "fi-badge--ligas", icon: "timeline", editoria: "ligas" },
    bastidores: { label: "Bastidores", badge: "fi-badge--bastidores", icon: "giro", editoria: "bastidores" },
    opiniao: { label: "Opinião", badge: "fi-badge--bastidores", icon: "timeline", editoria: "bastidores" },
    outro: { label: "Ligas", badge: "fi-badge--ligas", icon: "timeline", editoria: "ligas" },
  };

  function getTipoMeta(tipo) {
    return TIPO_META[tipo] || TIPO_META.outro;
  }

  function icon(name, extraClass) {
    var safeName = String(name || "").replace(/[^a-z0-9-]/gi, "");
    var cls = "fi-icon" + (extraClass ? " " + extraClass : "");
    return (
      '<svg class="' +
      escapeHtml(cls) +
      '" aria-hidden="true" focusable="false">' +
      '<use href="#fi-icon-' +
      safeName +
      '"></use></svg>'
    );
  }

  /* ---------------- Pub/Sub de Eventos ---------------- */

  var listeners = {};

  var events = {
    on: function (eventName, fn) {
      if (typeof fn !== "function") return function () {};
      if (!listeners[eventName]) listeners[eventName] = [];
      listeners[eventName].push(fn);
      return function () {
        events.off(eventName, fn);
      };
    },
    off: function (eventName, fn) {
      var list = listeners[eventName];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    emit: function (eventName, payload) {
      var list = listeners[eventName];
      if (!list || list.length === 0) return;
      var copy = list.slice();
      for (var i = 0; i < copy.length; i++) {
        try {
          copy[i](payload);
        } catch (err) {
          console.error("[FI] Erro em listener de", eventName, err);
        }
      }
    },
  };

  /* ---------------- View Transitions seguras ---------------- */

  var prefersReducedMotion = false;
  try {
    prefersReducedMotion = global.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (_) {
    prefersReducedMotion = false;
  }

  function viewTransition(fn) {
    if (typeof fn !== "function") return;
    if (
      !prefersReducedMotion &&
      typeof document.startViewTransition === "function"
    ) {
      try {
        document.startViewTransition(fn);
        return;
      } catch (_) {
        /* fallback sincrono */
      }
    }
    fn();
  }

  /* ---------------- Cache Local (localStorage com TTL) ---------------- */

  var cache = {
    _key: function (k) {
      return CACHE_PREFIX + k;
    },
    get: function (key, allowStale) {
      try {
        var raw = global.localStorage.getItem(this._key(key));
        if (!raw) return null;
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        var expired = Number.isFinite(parsed.exp) && Date.now() > parsed.exp;
        if (expired && !allowStale) return null;
        return { value: parsed.val, expired: expired, ts: parsed.ts || 0 };
      } catch (_) {
        return null;
      }
    },
    set: function (key, value, ttlMs) {
      try {
        var payload = {
          ts: Date.now(),
          exp: Date.now() + (Number.isFinite(ttlMs) ? ttlMs : 3 * 60 * 1000),
          val: value,
        };
        global.localStorage.setItem(this._key(key), JSON.stringify(payload));
      } catch (_) {
        /* modo privado ou cota cheia: ignora silenciosamente */
      }
    },
    remove: function (key) {
      try {
        global.localStorage.removeItem(this._key(key));
      } catch (_) {
        /* noop */
      }
    },
    purgeExpired: function () {
      try {
        var toDelete = [];
        var now = Date.now();
        var maxStale = 7 * 24 * 60 * 60 * 1000;
        for (var i = 0; i < global.localStorage.length; i++) {
          var k = global.localStorage.key(i);
          if (!k || k.indexOf(CACHE_PREFIX) !== 0) continue;
          var raw = global.localStorage.getItem(k);
          if (!raw) {
            toDelete.push(k);
            continue;
          }
          try {
            var entry = JSON.parse(raw);
            if (!entry || !entry.ts || now - entry.ts > maxStale) {
              toDelete.push(k);
            }
          } catch (_) {
            toDelete.push(k);
          }
        }
        for (var j = 0; j < toDelete.length; j++) {
          global.localStorage.removeItem(toDelete[j]);
        }
      } catch (_) {
        /* noop */
      }
    },
  };

  /* ---------------- Notificacoes Toast ---------------- */

  var toastRegion = null;
  var moduleErrorToastShown = false;

  function ensureToastRegion() {
    if (toastRegion && document.body.contains(toastRegion)) return toastRegion;
    var existing = document.getElementById("fi-toast-region");
    if (existing) {
      toastRegion = existing;
      return toastRegion;
    }
    var el = document.createElement("div");
    el.id = "fi-toast-region";
    el.className = "fi-toast-region";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-atomic", "false");
    document.body.appendChild(el);
    toastRegion = el;
    return el;
  }

  function toast(message, type, durationMs) {
    if (!message) return;
    var region = ensureToastRegion();
    var kind = type === "info" || type === "rumor" || type === "error" ? type : "success";
    var timeout = Number.isFinite(durationMs) ? durationMs : kind === "error" ? 5000 : 3200;

    while (region.children.length >= 3) {
      region.removeChild(region.firstElementChild);
    }

    var el = document.createElement("div");
    el.className = "fi-toast" + (kind !== "success" ? " fi-toast--" + kind : "");
    var iconName = kind === "error" ? "alert" : kind === "info" ? "clock" : "check";
    el.innerHTML =
      icon(iconName) +
      '<span style="flex:1;min-width:0;">' +
      escapeHtml(message) +
      "</span>";

    var removed = false;
    function dismiss() {
      if (removed) return;
      removed = true;
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "opacity 160ms ease, transform 160ms ease";
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 180);
    }

    el.addEventListener("click", dismiss);
    region.appendChild(el);
    if (timeout > 0) setTimeout(dismiss, timeout);
  }

  /* ---------------- Fetch Seguro & Deduplicado ---------------- */

  var inflight = new Map();

  function fetchWithTimeout(url, timeoutMs, accept) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = null;
    if (ctrl) {
      timer = setTimeout(function () {
        ctrl.abort();
      }, timeoutMs || REQUEST_TIMEOUT_MS);
    }

    return fetch(url, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      headers: accept ? { Accept: accept } : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    }).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function getBlock(bloco, opts) {
    opts = opts || {};
    if (!PUBLIC_BLOCKS.has(bloco)) {
      return Promise.resolve({ data: null, stale: false, fromCache: false, error: "Bloco invalido" });
    }

    var cacheKey = "blk:" + bloco;
    if (!opts.force) {
      var hit = cache.get(cacheKey, false);
      if (hit && hit.value !== undefined && hit.value !== null) {
        return Promise.resolve({ data: hit.value, stale: false, fromCache: true, error: null });
      }
    }

    if (inflight.has(cacheKey)) {
      return inflight.get(cacheKey);
    }

    var url = config.apiBase + "/api/" + encodeURIComponent(bloco);
    var p = fetchWithTimeout(url, REQUEST_TIMEOUT_MS, "application/json")
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        cache.set(cacheKey, data, BLOCK_TTL_MS[bloco] || 3 * 60 * 1000);
        return { data: data, stale: false, fromCache: false, error: null };
      })
      .catch(function (err) {
        var staleHit = cache.get(cacheKey, true);
        if (staleHit && staleHit.value !== undefined && staleHit.value !== null) {
          return {
            data: staleHit.value,
            stale: true,
            fromCache: true,
            error: err && err.message ? err.message : "Erro de rede",
          };
        }
        return {
          data: null,
          stale: false,
          fromCache: false,
          error: err && err.message ? err.message : "Erro de rede",
        };
      })
      .finally(function () {
        inflight.delete(cacheKey);
      });

    inflight.set(cacheKey, p);
    return p;
  }

  function resolveAssetUrl(manifest, relPath) {
    if (typeof relPath !== "string") return null;
    if (relPath.charAt(0) !== "/" || relPath.indexOf("//") === 0 || relPath.indexOf("..") !== -1) {
      return null;
    }
    var base = config.assetsBase;
    if (manifest && typeof manifest.assets_base === "string") {
      try {
        var candidate = new URL(manifest.assets_base);
        if (candidate.origin === TRUSTED_ASSET_ORIGIN) {
          base = candidate.origin + candidate.pathname.replace(/\/+$/, "");
        }
      } catch (_) {
        base = config.assetsBase;
      }
    }
    return base + relPath;
  }

  function fetchAssetText(relPath) {
    var versionTag = (state.manifest && state.manifest.version) || "v1";
    var cacheKey = "asset:" + versionTag + ":" + relPath;
    var hit = cache.get(cacheKey, false);
    if (hit && typeof hit.value === "string") {
      return Promise.resolve(hit.value);
    }

    var url = resolveAssetUrl(state.manifest, relPath);
    if (!url) return Promise.resolve(null);

    return fetchWithTimeout(url, REQUEST_TIMEOUT_MS, "image/svg+xml,text/plain,*/*")
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then(function (text) {
        cache.set(cacheKey, text, 24 * 60 * 60 * 1000);
        return text;
      })
      .catch(function (err) {
        var staleHit = cache.get(cacheKey, true);
        if (staleHit && typeof staleHit.value === "string") return staleHit.value;
        console.warn("[FI] Nao foi possivel carregar asset:", relPath, err && err.message);
        return null;
      });
  }

  function injectSprite() {
    if (document.getElementById("fi-sprite-host")) return Promise.resolve(true);
    var versionTag = (state.manifest && state.manifest.version) || "v1";
    return fetchAssetText("/" + versionTag + "/icons-sprite.svg").then(function (svgText) {
      if (!svgText || svgText.indexOf("<svg") === -1) return false;
      try {
        var parser = new DOMParser();
        var doc = parser.parseFromString(svgText, "image/svg+xml");
        if (doc.querySelector("parsererror")) return false;
        var svgEl = doc.documentElement;
        if (!svgEl || svgEl.tagName.toLowerCase() !== "svg") return false;
        // Remove qualquer tag inesperada de script por seguranca
        var bad = svgEl.querySelectorAll("script,foreignObject");
        for (var i = 0; i < bad.length; i++) {
          bad[i].parentNode.removeChild(bad[i]);
        }
        var host = document.createElement("div");
        host.id = "fi-sprite-host";
        host.setAttribute("aria-hidden", "true");
        host.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;";
        host.appendChild(document.importNode(svgEl, true));
        document.body.insertBefore(host, document.body.firstChild);
        return true;
      } catch (_) {
        return false;
      }
    });
  }

  /* ---------------- Registro & Carregamento Isolado ---------------- */

  var registry = {};
  var loadedCss = new Set();
  var loadedScripts = new Map();

  var state = {
    manifest: DEFAULT_MANIFEST,
    pageType: "home",
    pageKind: null,
    status: {},
    filters: { term: "" },
    posts: [],
    activityCount: null,
    activityUpdatedAt: null,
  };

  function register(name, initFn) {
    if (!name || typeof initFn !== "function") return;
    registry[name] = initFn;
  }

  function loadStylesheet(url, moduleName) {
    if (!url || loadedCss.has(url)) return;
    var selector = 'link[rel="stylesheet"][href^="' + url.split("?")[0] + '"]';
    if (document.querySelector(selector)) {
      loadedCss.add(url);
      return;
    }
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url;
    link.setAttribute("data-fi-module-css", moduleName || "");
    document.head.appendChild(link);
    loadedCss.add(url);
  }

  function loadScriptOnce(url, moduleName, force) {
    if (!url) return Promise.reject(new Error("URL do modulo ausente"));
    if (!force && loadedScripts.has(url)) {
      return loadedScripts.get(url);
    }

    var finalUrl = force ? url + (url.indexOf("?") === -1 ? "?" : "&") + "r=" + Date.now() : url;
    var p = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = finalUrl;
      script.async = true;
      script.setAttribute("data-fi-module", moduleName);

      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        script.onload = null;
        script.onerror = null;
        reject(new Error("Timeout ao carregar " + moduleName));
      }, MODULE_TIMEOUT_MS);

      script.onload = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(true);
      };

      script.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error("Falha de rede ao carregar " + moduleName));
      };

      document.head.appendChild(script);
    });

    if (!force) {
      loadedScripts.set(url, p);
    }
    return p;
  }

  function renderSlotError(moduleName) {
    var meta = MODULE_SLOTS[moduleName];
    if (!meta) return;
    var slot = document.getElementById(meta.id);
    if (!slot) return;
    if (slot.getAttribute("data-fi-loaded") === "true") return;

    slot.innerHTML =
      '<div class="fi-card" style="display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:12px;min-height:140px;">' +
      '<div style="display:flex;align-items:center;gap:8px;color:var(--fi-text-secondary);">' +
      icon("alert") +
      '<span class="fi-title-module">' +
      escapeHtml(meta.label) +
      "</span></div>" +
      '<p class="fi-text-ui fi-text-muted">Este bloco está temporariamente indisponível.</p>' +
      '<button type="button" class="fi-inset fi-inset--interactive" data-fi-retry="' +
      escapeHtml(moduleName) +
      '" style="padding:7px 14px;color:var(--fi-text-primary);font-size:0.8125rem;font-family:inherit;cursor:pointer;">' +
      "Tentar novamente</button></div>";

    var btn = slot.querySelector("[data-fi-retry]");
    if (btn) {
      btn.addEventListener("click", function () {
        loadModule(moduleName, { force: true });
      });
    }
  }

  function loadModule(name, opts) {
    opts = opts || {};
    var modCfg =
      state.manifest &&
      state.manifest.modules &&
      state.manifest.modules[name];

    if (!modCfg || typeof modCfg.js !== "string") {
      state.status[name] = "missing";
      return Promise.resolve({ name: name, ok: false, error: "Nao listado no manifesto" });
    }

    var jsUrl = resolveAssetUrl(state.manifest, modCfg.js);
    var cssUrl = modCfg.css ? resolveAssetUrl(state.manifest, modCfg.css) : null;

    if (cssUrl) loadStylesheet(cssUrl, name);
    state.status[name] = "loading";

    return loadScriptOnce(jsUrl, name, opts.force === true)
      .then(function () {
        var initFn = registry[name];
        if (typeof initFn !== "function") {
          throw new Error("Modulo '" + name + "' nao registrou inicializador");
        }
        return Promise.resolve().then(function () {
          return initFn({
            FI: global.FI,
            config: config,
            manifest: state.manifest,
            pageType: state.pageType,
            slot: MODULE_SLOTS[name] ? document.getElementById(MODULE_SLOTS[name].id) : null,
          });
        });
      })
      .then(function () {
        state.status[name] = "ok";
        if (MODULE_SLOTS[name]) {
          var slotEl = document.getElementById(MODULE_SLOTS[name].id);
          if (slotEl) slotEl.setAttribute("data-fi-loaded", "true");
        }
        events.emit("fi:module:loaded", { name: name });
        return { name: name, ok: true, error: null };
      })
      .catch(function (err) {
        var msg = err && err.message ? err.message : String(err);
        state.status[name] = "error";
        loadedScripts.delete(jsUrl);
        console.error("[FI] Falha isolada no modulo '" + name + "':", msg);
        events.emit("fi:module:error", { name: name, error: msg });
        renderSlotError(name);
        if (config.showErrorToasts && !moduleErrorToastShown) {
          moduleErrorToastShown = true;
          toast("Um bloco não carregou agora. O restante segue ativo.", "rumor", 4500);
        }
        return { name: name, ok: false, error: msg };
      });
  }

  /* ---------------- Deteccao de Pagina & Atividade ---------------- */

  function detectPageType() {
    if (
      config.pageType === "home" ||
      config.pageType === "post" ||
      config.pageType === "label" ||
      config.pageType === "page"
    ) {
      return config.pageType;
    }
    var attr = document.body && document.body.getAttribute("data-fi-page");
    if (attr === "home" || attr === "post" || attr === "label" || attr === "page") return attr;
    if (document.getElementById("fi-bento-grid")) return "home";
    if (document.getElementById("fi-post-shell")) return "post";
    if (document.getElementById("fi-label-shell")) return "label";
    return "page";
  }

  function detectStaticPageKind() {
    var shell = document.getElementById("fi-page-shell");
    if (shell) {
      var explicit = normalizeText(shell.getAttribute("data-fi-page-kind"));
      if (explicit && STATIC_PAGE_WIDTHS[explicit]) return explicit;
    }
    var path = normalizeText((global.location && global.location.pathname) || "");
    if (path.indexOf("contato") !== -1 || path.indexOf("suporte") !== -1) return "contato";
    if (path.indexOf("sobre") !== -1) return "sobre";
    if (path.indexOf("termos") !== -1) return "termos";
    if (path.indexOf("privacidade") !== -1) return "privacidade";
    if (path.indexOf("cookie") !== -1) return "cookies";
    return "institucional";
  }

  function enhanceStaticPage(pageKind) {
    var shell = document.getElementById("fi-page-shell");
    if (!shell) return null;

    var widthKey = STATIC_PAGE_WIDTHS[pageKind] || "wide";
    shell.setAttribute("data-fi-page-kind", pageKind);
    shell.classList.remove("fi-page-shell--narrow", "fi-page-shell--medium", "fi-page-shell--wide");
    shell.classList.add("fi-page-shell--" + widthKey);

    var card = shell.querySelector(".fi-page-card");
    if (card) {
      card.classList.remove("fi-page-card--narrow", "fi-page-card--medium", "fi-page-card--wide");
      card.classList.add("fi-page-card--" + widthKey);
    }

    if (!shell.querySelector(".fi-page-back")) {
      var back = document.createElement("a");
      back.className = "fi-page-back";
      back.href = safeUrl(config.blogUrl + "/") || "/";
      back.textContent = "← Voltar";
      shell.insertBefore(back, shell.firstChild);
    }

    return shell;
  }

  function ensureContactSlot(pageKind) {
    var existing = document.getElementById("fi-slot-contact");
    if (existing) return existing;
    if (pageKind !== "contato") return null;

    var shell = document.getElementById("fi-page-shell");
    if (!shell) return null;
    if (shell.querySelector("form")) return null;

    var host = shell.querySelector(".fi-page-card") || shell;
    var slot = document.createElement("div");
    slot.id = "fi-slot-contact";
    slot.className = "fi-slot fi-page-contact-slot";
    host.appendChild(slot);
    return slot;
  }

  function hydrateActivityIndicator() {
    return getBlock("timeline").then(function (res) {
      if (!res || !res.data) return;
      var count = Number(res.data.hoje_count);
      state.activityCount = Number.isFinite(count) ? count : null;
      state.activityUpdatedAt = res.data.updated_at || null;
      events.emit("fi:activity:update", {
        count: state.activityCount,
        updatedAt: state.activityUpdatedAt,
        stale: res.stale,
      });
    });
  }

  function normalizeManifest(raw) {
    if (!raw || typeof raw !== "object" || !raw.modules || typeof raw.modules !== "object") {
      return DEFAULT_MANIFEST;
    }
    return {
      version: typeof raw.version === "string" && /^v[0-9a-zA-Z._-]+$/.test(raw.version) ? raw.version : "v1",
      assets_base: typeof raw.assets_base === "string" ? raw.assets_base : DEFAULT_ASSETS_BASE,
      updated_at: raw.updated_at || null,
      modules: Object.assign({}, DEFAULT_MANIFEST.modules, raw.modules),
    };
  }

  /* ---------------- Boot Principal ---------------- */

  function boot() {
    if (state.status.core === "ok" || state.status.core === "loading") return;
    state.status.core = "loading";

    if (document.body && !document.body.classList.contains("fi-body")) {
      document.body.classList.add("fi-body");
    }

    ensureToastRegion();
    cache.purgeExpired();
    state.pageType = detectPageType();
    if (document.body && !document.body.getAttribute("data-fi-page")) {
      document.body.setAttribute("data-fi-page", state.pageType);
    }

    getBlock("manifest")
      .then(function (res) {
        state.manifest = normalizeManifest(res && res.data);
        state.status.core = "ok";
        return injectSprite();
      })
      .catch(function () {
        state.manifest = DEFAULT_MANIFEST;
        state.status.core = "ok";
        return injectSprite();
      })
      .then(function () {
        // Carrega chrome global primeiro, isolando falhas entre nav e search
        return Promise.allSettled([
          loadModule("nav"),
          loadModule("search"),
        ]);
      })
      .then(function () {
        hydrateActivityIndicator();

        var targets = [];
        if (state.pageType === "home") {
          targets = ["hero", "posts", "tags", "giro", "radar", "mercado", "boletim", "timeline"];
        } else if (state.pageType === "post") {
          targets = ["post_extras"];
        } else if (state.pageType === "label") {
          targets = ["tags"];
        } else if (state.pageType === "page") {
          var pageKind = detectStaticPageKind();
          state.pageKind = pageKind;
          enhanceStaticPage(pageKind);
          if (ensureContactSlot(pageKind)) {
            targets = ["contact"];
          }
        }

        return Promise.allSettled(
          targets.map(function (modName) {
            return loadModule(modName);
          })
        );
      })
      .then(function () {
        events.emit("fi:boot:complete", {
          version: state.manifest.version,
          pageType: state.pageType,
          status: Object.assign({}, state.status),
        });
      });
  }

  /* ---------------- API Publica window.FI ---------------- */

  global.FI = {
    __initialized: true,
    version: "2.0.0",
    config: config,
    state: state,
    cache: cache,
    events: events,
    toast: toast,
    icon: icon,
    getBlock: getBlock,
    fetchAssetText: fetchAssetText,
    resolveAssetUrl: function (p) {
      return resolveAssetUrl(state.manifest, p);
    },
    register: register,
    loadModule: loadModule,
    viewTransition: viewTransition,
    registerPosts: function (postsArr) {
      if (Array.isArray(postsArr)) {
        state.posts = postsArr;
        events.emit("fi:posts:updated", { count: postsArr.length });
      }
    },
    utils: {
      escapeHtml: escapeHtml,
      safeUrl: safeUrl,
      normalizeText: normalizeText,
      formatTimeBR: formatTimeBR,
      formatDateBR: formatDateBR,
      formatDateTimeBR: formatDateTimeBR,
      relativeTimeBR: relativeTimeBR,
      debounce: debounce,
      getTipoMeta: getTipoMeta,
      getEditoriaMeta: getEditoriaMeta,
      getSolidPalette: getSolidPalette,
      pickSolidColors: pickSolidColors,
      nextSolidColor: nextSolidColor,
    },
    boot: boot,
  };

  if (global.FI_MANUAL_BOOT !== true) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
  }
})(window);
