(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var HERO_COUNT = 6;
  var FEED_MAX_RESULTS = 50;

  var DEFAULT_EDITORIA = {
    key: "ligas",
    label: "Ligas",
    kickerClass: "fi-kicker--ligas",
    badgeClass: "fi-badge--ligas",
    boxClass: "fi-box-solid--ligas",
    topAccentClass: "fi-accent-top--ligas",
  };

  var FALLBACK_SOLID_PALETTE = [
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

  function getSolidColors(FI, count) {
    var n = Math.max(0, Math.floor(Number(count) || 0));
    if (!n) return [];
    if (FI && FI.utils && typeof FI.utils.pickSolidColors === "function") {
      var picked = FI.utils.pickSolidColors(n, 0);
      if (Array.isArray(picked) && picked.length >= n) return picked;
    }
    var pool = FALLBACK_SOLID_PALETTE.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    var out = [];
    for (var k = 0; k < n; k++) {
      out.push(pool[k % pool.length]);
    }
    return out;
  }

  function buildSolidStyleAttr(solidColor) {
    if (!solidColor) return "";
    var hexRe = /^#[0-9a-f]{3,8}$/i;
    var parts = [];
    if (typeof solidColor.bg === "string" && hexRe.test(solidColor.bg)) {
      parts.push("--fi-box-bg:" + solidColor.bg);
    }
    if (typeof solidColor.hoverBg === "string" && hexRe.test(solidColor.hoverBg)) {
      parts.push("--fi-box-hover-bg:" + solidColor.hoverBg);
    }
    return parts.length ? ' style="' + parts.join(";") + ';"' : "";
  }

  function stripHtml(raw) {
    if (!raw) return "";
    try {
      var doc = new DOMParser().parseFromString(String(raw), "text/html");
      return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
    } catch (_) {
      return String(raw).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    }
  }

  function truncate(text, maxLen) {
    if (!text || text.length <= maxLen) return text || "";
    var cut = text.slice(0, maxLen);
    var lastSpace = cut.lastIndexOf(" ");
    if (lastSpace > maxLen * 0.65) cut = cut.slice(0, lastSpace);
    return cut.replace(/[.,;:\-–—]+$/, "") + "…";
  }

  function resolveEditoria(labels, title, FI) {
    if (typeof FI.utils.getEditoriaMeta !== "function") return DEFAULT_EDITORIA;
    var list = Array.isArray(labels) ? labels : [];
    if (!list.length) return FI.utils.getEditoriaMeta(title || "");
    var first = FI.utils.getEditoriaMeta(list[0]);
    if (first && first.key !== "ligas") return first;
    for (var i = 1; i < list.length; i++) {
      var candidate = FI.utils.getEditoriaMeta(list[i]);
      if (candidate && candidate.key !== "ligas") return candidate;
    }
    return first || DEFAULT_EDITORIA;
  }

  function mapEditoriaToTipo(editoriaKey, labels, FI) {
    if (editoriaKey === "mercado") return "mercado";
    if (editoriaKey === "boletim") return "lesao";
    if (editoriaKey === "champions") return "champions";
    if (editoriaKey === "bastidores") return "bastidores";
    var norm = FI.utils.normalizeText;
    if (Array.isArray(labels)) {
      for (var i = 0; i < labels.length; i++) {
        var n = norm(labels[i]);
        if (n.indexOf("pos-jogo") !== -1 || n.indexOf("pos jogo") !== -1) {
          return "pos-jogo";
        }
      }
    }
    return "outro";
  }

  function normalizeBloggerFeed(json, FI) {
    var entries = json && json.feed && Array.isArray(json.feed.entry) ? json.feed.entry : [];
    var total =
      Number(
        json &&
          json.feed &&
          json.feed.openSearch$totalResults &&
          json.feed.openSearch$totalResults.$t
      ) || entries.length;

    var posts = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!e) continue;
      var links = Array.isArray(e.link) ? e.link : [];
      var altUrl = null;
      for (var j = 0; j < links.length; j++) {
        if (links[j] && links[j].rel === "alternate" && links[j].href) {
          altUrl = FI.utils.safeUrl(links[j].href);
          break;
        }
      }
      if (!altUrl) continue;

      var title = e.title && e.title.$t ? stripHtml(e.title.$t) : "";
      if (!title) continue;

      var rawSummary =
        (e.summary && e.summary.$t) ||
        (e.content && e.content.$t) ||
        "";
      var summary = truncate(stripHtml(rawSummary), 210);

      var labels = Array.isArray(e.category)
        ? e.category
            .map(function (c) {
              return c && c.term ? String(c.term).trim() : "";
            })
            .filter(Boolean)
        : [];

      var published = (e.published && e.published.$t) || (e.updated && e.updated.$t) || null;
      var editoria = resolveEditoria(labels, title, FI);

      posts.push({
        id: (e.id && e.id.$t) || altUrl,
        title: title,
        url: altUrl,
        summary: summary,
        labels: labels,
        primaryLabel: labels.length ? labels[0] : "",
        editoria: editoria,
        author: "Redação",
        published: published,
      });
    }

    // Registra no formato esperado por mod-search.js
    FI.registerPosts(
      posts.map(function (p) {
        return {
          id: p.id,
          t: p.title,
          r: p.summary,
          f: "Redação",
          u: p.url,
          l: p.primaryLabel || p.editoria.label,
          c: p.labels,
          a: [],
          tp: mapEditoriaToTipo(p.editoria.key, p.labels, FI),
          dt: p.published,
          internal: true,
        };
      })
    );

    return { posts: posts, total: total };
  }

  function ensureSharedFeedLoader(FI) {
    if (typeof FI._fetchHomePosts === "function") return FI._fetchHomePosts;

    FI._fetchHomePosts = function (force) {
      if (!force && FI.__homeFeedPromise) return FI.__homeFeedPromise;

      var feedUrl = "/feeds/posts/summary?alt=json&max-results=" + FEED_MAX_RESULTS;
      var p = fetch(feedUrl, {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (json) {
          return normalizeBloggerFeed(json, FI);
        })
        .catch(function (err) {
          FI.__homeFeedPromise = null;
          throw err;
        });

      FI.__homeFeedPromise = p;
      return p;
    };

    return FI._fetchHomePosts;
  }

  function initHero(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-hero");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;
    var fetchHomePosts = ensureSharedFeedLoader(FI);

    function getEditoria(post) {
      if (post && post.editoria && post.editoria.key) return post.editoria;
      return resolveEditoria(post && post.labels, post && post.title, FI);
    }

    function renderMeta(post, includeFullDate) {
      var parts = ['<span class="fi-hero-meta__author">Por Redação</span>'];
      if (post.published) {
        var rel = FI.utils.relativeTimeBR(post.published);
        var formatted = includeFullDate
          ? FI.utils.formatDateTimeBR(post.published)
          : rel;
        if (formatted) {
          parts.push(
            '<time class="fi-mono" datetime="' +
              esc(post.published) +
              '">' +
              esc(formatted) +
              "</time>"
          );
        }
      }
      return (
        '<div class="fi-hero-meta">' +
        parts.join('<span class="fi-hero-meta__sep" aria-hidden="true">·</span>') +
        "</div>"
      );
    }

    function renderBar(metaText) {
      return (
        '<div class="fi-hero-bar">' +
        '<span class="fi-hero-bar__label">' +
        '<span class="fi-live-dot" aria-hidden="true"></span>' +
        "Últimas notícias</span>" +
        (metaText ? '<span class="fi-hero-bar__meta">' + esc(metaText) + "</span>" : "") +
        "</div>"
      );
    }

    function renderSkeleton() {
      slot.innerHTML =
        '<section class="fi-hero-board" aria-label="Últimas notícias">' +
        renderBar("Carregando...") +
        '<div class="fi-hero-top">' +
        '<div class="fi-hero-lead fi-hero-lead--static fi-hero-accent--ligas">' +
        '<div class="fi-skeleton" style="height:20px;width:110px;"></div>' +
        '<div class="fi-hero-lead__body">' +
        '<div class="fi-skeleton" style="height:34px;width:92%;"></div>' +
        '<div class="fi-skeleton" style="height:34px;width:74%;"></div>' +
        '<div class="fi-skeleton" style="height:18px;width:86%;margin-top:6px;"></div>' +
        '<div class="fi-skeleton" style="height:18px;width:68%;"></div>' +
        "</div>" +
        '<div class="fi-skeleton" style="height:30px;width:140px;"></div>' +
        "</div>" +
        '<div class="fi-hero-side fi-hero-side--2">' +
        '<div class="fi-hero-side-item">' +
        '<div class="fi-skeleton" style="height:18px;width:84px;"></div>' +
        '<div class="fi-skeleton" style="height:22px;width:94%;"></div>' +
        '<div class="fi-skeleton" style="height:22px;width:72%;"></div>' +
        '<div class="fi-skeleton" style="height:14px;width:45%;"></div>' +
        "</div>" +
        '<div class="fi-hero-side-item">' +
        '<div class="fi-skeleton" style="height:18px;width:84px;"></div>' +
        '<div class="fi-skeleton" style="height:22px;width:90%;"></div>' +
        '<div class="fi-skeleton" style="height:22px;width:70%;"></div>' +
        '<div class="fi-skeleton" style="height:14px;width:45%;"></div>' +
        "</div></div></div>" +
        '<div class="fi-hero-sub fi-hero-sub--3">' +
        '<div class="fi-hero-sub-item"><div class="fi-skeleton" style="height:16px;width:72px;"></div><div class="fi-skeleton" style="height:20px;width:90%;"></div><div class="fi-skeleton" style="height:14px;width:48%;"></div></div>' +
        '<div class="fi-hero-sub-item"><div class="fi-skeleton" style="height:16px;width:72px;"></div><div class="fi-skeleton" style="height:20px;width:88%;"></div><div class="fi-skeleton" style="height:14px;width:48%;"></div></div>' +
        '<div class="fi-hero-sub-item"><div class="fi-skeleton" style="height:16px;width:72px;"></div><div class="fi-skeleton" style="height:20px;width:84%;"></div><div class="fi-skeleton" style="height:14px;width:48%;"></div></div>' +
        "</div></section>";
    }

    function renderEmpty() {
      slot.innerHTML =
        '<section class="fi-hero-board" aria-label="Futebol Internacional">' +
        renderBar("Portal em PT-BR") +
        '<div class="fi-hero-lead fi-hero-lead--static fi-hero-accent--ligas">' +
        '<div class="fi-hero-lead__head">' +
        '<span class="fi-badge fi-badge--ligas">Redação</span>' +
        "</div>" +
        '<div class="fi-hero-lead__body">' +
        '<h1 class="fi-hero-lead__title">Futebol Internacional</h1>' +
        '<p class="fi-hero-lead__summary">Cobertura diária de mercado da bola, ligas europeias, Champions League, bastidores e boletim médico. As matérias publicadas na redação aparecerão aqui automaticamente.</p>' +
        "</div>" +
        '<div class="fi-hero-lead__footer">' +
        '<div class="fi-hero-meta"><span>Aguardando a primeira publicação editorial</span></div>' +
        "</div></div></section>";
    }

    function renderError() {
      slot.innerHTML =
        '<section class="fi-hero-board" aria-label="Últimas notícias">' +
        renderBar("Indisponível") +
        '<div class="fi-hero-lead fi-hero-lead--static fi-hero-accent--boletim">' +
        '<div class="fi-hero-lead__body">' +
        '<h1 class="fi-hero-lead__title">Futebol Internacional</h1>' +
        '<p class="fi-hero-lead__summary">Não foi possível carregar as notícias recentes agora.</p>' +
        "</div>" +
        '<div class="fi-hero-lead__footer">' +
        '<button type="button" class="fi-hero-retry" data-fi-hero-retry="true">Tentar novamente</button>' +
        "</div></div></section>";

      var retry = slot.querySelector("[data-fi-hero-retry]");
      if (retry) {
        retry.addEventListener("click", function () {
          load(true);
        });
      }
    }

    function renderLeadCard(post) {
      var ed = getEditoria(post);
      var relStr = post.published ? FI.utils.relativeTimeBR(post.published) : "";
      var mainBadge = post.primaryLabel || ed.label;
      var showSecondaryTag =
        post.primaryLabel &&
        FI.utils.normalizeText(post.primaryLabel) !== FI.utils.normalizeText(ed.label);

      return (
        '<a class="fi-hero-lead fi-hero-accent--' +
        esc(ed.key) +
        '" href="' +
        esc(post.url) +
        '">' +
        '<div class="fi-hero-lead__head">' +
        '<div class="fi-hero-lead__badges">' +
        '<span class="fi-badge ' +
        esc(ed.badgeClass) +
        '">' +
        esc(mainBadge) +
        "</span>" +
        (showSecondaryTag
          ? '<span class="fi-hero-tag-inline">' + esc(ed.label) + "</span>"
          : "") +
        "</div>" +
        (relStr
          ? '<time class="fi-hero-lead__time" datetime="' +
            esc(post.published) +
            '">' +
            esc(relStr) +
            "</time>"
          : "") +
        "</div>" +
        '<div class="fi-hero-lead__body">' +
        '<h1 class="fi-hero-lead__title">' +
        esc(post.title) +
        "</h1>" +
        (post.summary
          ? '<p class="fi-hero-lead__summary">' + esc(post.summary) + "</p>"
          : "") +
        "</div>" +
        '<div class="fi-hero-lead__footer">' +
        renderMeta(post, true) +
        '<span class="fi-hero-cta">Ler matéria ' +
        FI.icon("arrow-right", "fi-icon--badge") +
        "</span></div></a>"
      );
    }

    function renderSideCard(post, isSolid, solidColor) {
      var ed = getEditoria(post);
      var badgeText = post.primaryLabel || ed.label;
      var badgeHtml = isSolid
        ? '<span class="fi-hero-badge-solid">' + esc(badgeText) + "</span>"
        : '<span class="fi-kicker ' + esc(ed.kickerClass) + '">' + esc(badgeText) + "</span>";
      var boxClass = (solidColor && solidColor.boxClass) || ed.boxClass;
      var styleAttr = isSolid ? buildSolidStyleAttr(solidColor) : "";
      var cls =
        "fi-hero-side-item fi-hero-accent--" +
        esc(ed.key) +
        (isSolid ? " fi-hero-side-item--solid fi-box-solid " + esc(boxClass) : "");

      return (
        '<a class="' +
        cls +
        '" href="' +
        esc(post.url) +
        '"' +
        styleAttr +
        ">" +
        '<div class="fi-hero-side-item__body">' +
        '<div class="fi-hero-side-item__head">' +
        badgeHtml +
        "</div>" +
        '<h2 class="fi-hero-side-item__title">' +
        esc(post.title) +
        "</h2>" +
        (post.summary
          ? '<p class="fi-hero-side-item__summary">' + esc(post.summary) + "</p>"
          : "") +
        "</div>" +
        renderMeta(post, false) +
        "</a>"
      );
    }

    function renderSubCard(post, solidColor) {
      var ed = getEditoria(post);
      var badgeText = post.primaryLabel || ed.label;
      var isSolid = Boolean(solidColor);
      var boxClass = (solidColor && solidColor.boxClass) || ed.boxClass;
      var styleAttr = isSolid ? buildSolidStyleAttr(solidColor) : "";
      var cls =
        "fi-hero-sub-item fi-hero-accent--" +
        esc(ed.key) +
        (isSolid ? " fi-hero-sub-item--solid fi-box-solid " + esc(boxClass) : "");
      var badgeHtml = isSolid
        ? '<span class="fi-hero-badge-solid">' + esc(badgeText) + "</span>"
        : '<span class="fi-kicker ' + esc(ed.kickerClass) + '">' + esc(badgeText) + "</span>";

      return (
        '<a class="' +
        cls +
        '" href="' +
        esc(post.url) +
        '"' +
        styleAttr +
        ">" +
        '<div class="fi-hero-sub-item__body">' +
        '<div class="fi-hero-sub-item__head">' +
        badgeHtml +
        "</div>" +
        '<h2 class="fi-hero-sub-item__title">' +
        esc(post.title) +
        "</h2>" +
        (post.summary
          ? '<p class="fi-hero-sub-item__summary">' + esc(post.summary) + "</p>"
          : "") +
        "</div>" +
        renderMeta(post, false) +
        "</a>"
      );
    }

    function renderPosts(allPosts) {
      var topPosts = allPosts.slice(0, HERO_COUNT);
      var lead = topPosts[0];
      var side = topPosts.slice(1, 3);
      var sub = topPosts.slice(3, 6);

      var solidCount = (side.length ? 1 : 0) + sub.length;
      var solidColors = getSolidColors(FI, solidCount);
      var sideSolidColor = side.length ? solidColors[0] : null;
      var subStartIdx = side.length ? 1 : 0;

      var barMeta =
        topPosts.length +
        (topPosts.length === 1 ? " notícia recente" : " notícias recentes");
      if (lead && lead.published) {
        var rel = FI.utils.relativeTimeBR(lead.published);
        if (rel) barMeta = "Atualizado " + rel;
      }

      var sideHtml = side.length
        ? '<div class="fi-hero-side fi-hero-side--' +
          side.length +
          '">' +
          side
            .map(function (p, idx) {
              return renderSideCard(p, idx === 0, idx === 0 ? sideSolidColor : null);
            })
            .join("") +
          "</div>"
        : "";

      var subHtml = sub.length
        ? '<div class="fi-hero-sub fi-hero-sub--' +
          sub.length +
          '">' +
          sub
            .map(function (p, idx) {
              return renderSubCard(p, solidColors[subStartIdx + idx]);
            })
            .join("") +
          "</div>"
        : "";

      slot.innerHTML =
        '<section class="fi-hero-board" aria-label="Últimas notícias">' +
        renderBar(barMeta) +
        '<div class="fi-hero-top' +
        (side.length ? "" : " fi-hero-top--single") +
        '">' +
        renderLeadCard(lead) +
        sideHtml +
        "</div>" +
        subHtml +
        "</section>";
    }

    function load(force) {
      if (force) renderSkeleton();
      return fetchHomePosts(force === true)
        .then(function (data) {
          var posts = data && Array.isArray(data.posts) ? data.posts : [];
          FI.viewTransition(function () {
            if (posts.length) renderPosts(posts);
            else renderEmpty();
          });
        })
        .catch(function () {
          renderError();
        });
    }

    renderSkeleton();
    return load(false);
  }

  global.FI.register("hero", initHero);
})(window);
