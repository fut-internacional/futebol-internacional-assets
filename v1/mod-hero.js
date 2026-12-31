(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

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
      var summary = truncate(stripHtml(rawSummary), 190);

      var labels = Array.isArray(e.category)
        ? e.category
            .map(function (c) {
              return c && c.term ? String(c.term).trim() : "";
            })
            .filter(Boolean)
        : [];

      var author =
        e.author && e.author[0] && e.author[0].name && e.author[0].name.$t
          ? String(e.author[0].name.$t).trim()
          : "Redação";

      var published = (e.published && e.published.$t) || (e.updated && e.updated.$t) || null;

      posts.push({
        id: (e.id && e.id.$t) || altUrl,
        title: title,
        url: altUrl,
        summary: summary,
        labels: labels,
        primaryLabel: labels.length ? labels[0] : "",
        author: author,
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
          l: p.primaryLabel,
          c: p.labels,
          a: [],
          tp: "outro",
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

      var feedUrl = "/feeds/posts/summary?alt=json&max-results=10";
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
    var version = (ctx.manifest && ctx.manifest.version) || "v1";
    var pitchUrl = FI.resolveAssetUrl("/" + version + "/hero-pitch.svg");
    var fetchHomePosts = ensureSharedFeedLoader(FI);

    function pitchLayerHtml() {
      var img = pitchUrl
        ? '<img class="fi-hero__pitch" src="' + esc(pitchUrl) + '" alt="" aria-hidden="true" loading="eager" decoding="async" />'
        : "";
      return img + '<span class="fi-hero__glow" aria-hidden="true"></span>';
    }

    function renderSkeleton() {
      slot.innerHTML =
        '<article class="fi-hero-card" aria-label="Destaque principal">' +
        pitchLayerHtml() +
        '<div class="fi-hero__inner">' +
        '<div class="fi-hero__skeleton-wrap">' +
        '<div class="fi-skeleton" style="height:24px;width:130px;"></div>' +
        '<div class="fi-skeleton" style="height:40px;width:88%;"></div>' +
        '<div class="fi-skeleton" style="height:40px;width:72%;"></div>' +
        '<div class="fi-skeleton" style="height:18px;width:90%;"></div>' +
        "</div></div></article>";
    }

    function renderEmpty() {
      slot.innerHTML =
        '<article class="fi-hero-card" aria-label="Futebol Internacional">' +
        pitchLayerHtml() +
        '<div class="fi-hero__inner">' +
        '<div class="fi-hero__top">' +
        '<span class="fi-hero__kicker">' + FI.icon("giro", "fi-icon--badge") + "Portal em PT-BR</span>" +
        "</div>" +
        '<div class="fi-hero__body">' +
        '<h1 class="fi-hero__title">Futebol Internacional</h1>' +
        '<p class="fi-hero__summary">Cobertura diária de mercado da bola, ligas europeias, brasileiros no exterior e boletim médico. As matérias publicadas na redação aparecerão aqui automaticamente.</p>' +
        "</div>" +
        '<div class="fi-hero__footer">' +
        '<span class="fi-hero__meta"><span>Aguardando a primeira publicação editorial</span></span>' +
        "</div>" +
        "</div></article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-hero-card" aria-label="Destaque principal">' +
        pitchLayerHtml() +
        '<div class="fi-hero__inner">' +
        '<div class="fi-hero__body">' +
        '<h1 class="fi-hero__title">Futebol Internacional</h1>' +
        '<p class="fi-hero__summary">Não foi possível carregar o destaque principal agora.</p>' +
        "</div>" +
        '<div class="fi-hero__footer">' +
        '<button type="button" class="fi-inset fi-inset--interactive" data-fi-hero-retry="true" style="padding:8px 14px;color:var(--fi-text-primary);font-size:0.82rem;cursor:pointer;">Tentar novamente</button>' +
        "</div></div></article>";

      var retry = slot.querySelector("[data-fi-hero-retry]");
      if (retry) {
        retry.addEventListener("click", function () {
          load(true);
        });
      }
    }

    function renderPost(post) {
      var dateStr = FI.utils.formatDateTimeBR(post.published);
      var relStr = FI.utils.relativeTimeBR(post.published);
      var labelBadge = post.primaryLabel
        ? '<span class="fi-badge">' + esc(post.primaryLabel) + "</span>"
        : "";

      slot.innerHTML =
        '<a class="fi-hero-card fi-hero-card--link" href="' + esc(post.url) + '" aria-label="' + esc(post.title) + '">' +
        pitchLayerHtml() +
        '<div class="fi-hero__inner">' +
        '<div class="fi-hero__top">' +
        '<div class="fi-hero__badges">' +
        '<span class="fi-hero__kicker">Destaque</span>' +
        labelBadge +
        "</div>" +
        (relStr ? '<span class="fi-mono" style="font-size:0.74rem;color:rgba(203,213,225,0.75);">' + esc(relStr) + "</span>" : "") +
        "</div>" +
        '<div class="fi-hero__body">' +
        '<h1 class="fi-hero__title">' + esc(post.title) + "</h1>" +
        (post.summary ? '<p class="fi-hero__summary">' + esc(post.summary) + "</p>" : "") +
        "</div>" +
        '<div class="fi-hero__footer">' +
        '<div class="fi-hero__meta">' +
        '<span>' + esc(post.author) + "</span>" +
        (dateStr ? '<span class="fi-mono">' + esc(dateStr) + "</span>" : "") +
        "</div>" +
        '<span class="fi-hero__cta">Ler matéria ' + FI.icon("arrow-right", "fi-icon--badge") + "</span>" +
        "</div>" +
        "</div></a>";
    }

    function load(force) {
      if (force) renderSkeleton();
      return fetchHomePosts(force === true)
        .then(function (data) {
          var first = data && data.posts && data.posts.length ? data.posts[0] : null;
          FI.viewTransition(function () {
            if (first) renderPost(first);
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
