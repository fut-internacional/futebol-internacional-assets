(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var HERO_OFFSET = 6;
  var MAX_ULTIMAS = 9;
  var FEED_MAX_RESULTS = 50;

  var DEFAULT_EDITORIA = {
    key: "ligas",
    label: "Ligas",
    kickerClass: "fi-kicker--ligas",
    badgeClass: "fi-badge--ligas",
    boxClass: "fi-box-solid--ligas",
    topAccentClass: "fi-accent-top--ligas",
  };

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

  function normalizeFallbackFeed(json, FI) {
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

      var rawSummary = (e.summary && e.summary.$t) || (e.content && e.content.$t) || "";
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
        summary: truncate(stripHtml(rawSummary), 210),
        labels: labels,
        primaryLabel: labels.length ? labels[0] : "",
        editoria: editoria,
        author: "Redação",
        published: published,
      });
    }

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

  function fetchFeed(FI, force) {
    if (typeof FI._fetchHomePosts === "function") {
      return FI._fetchHomePosts(force);
    }
    if (!force && FI.__homeFeedPromise) return FI.__homeFeedPromise;
    var p = fetch("/feeds/posts/summary?alt=json&max-results=" + FEED_MAX_RESULTS, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (json) {
        return normalizeFallbackFeed(json, FI);
      })
      .catch(function (err) {
        FI.__homeFeedPromise = null;
        throw err;
      });
    FI.__homeFeedPromise = p;
    return p;
  }

  function hideSlot(el) {
    if (!el) return;
    el.hidden = true;
    el.style.display = "none";
    el.innerHTML = "";
  }

  function showSlot(el) {
    if (!el) return;
    el.hidden = false;
    el.style.display = "";
  }

  function initPosts(ctx) {
    var FI = ctx.FI;
    var destaquesSlot = document.getElementById("fi-slot-destaques");
    var ultimasSlot = ctx.slot || document.getElementById("fi-slot-ultimas");
    if (!destaquesSlot && !ultimasSlot) return;

    var esc = FI.utils.escapeHtml;

    function getEditoria(post) {
      if (post && post.editoria && post.editoria.key) return post.editoria;
      return resolveEditoria(post && post.labels, post && post.title, FI);
    }

    function buildCardHtml(post, indexNum, isDestaque) {
      var ed = getEditoria(post);
      var dateStr = FI.utils.formatDateTimeBR(post.published);
      var relStr = FI.utils.relativeTimeBR(post.published);
      var summary = truncate(post.summary || "", isDestaque ? 150 : 128);
      var labelText = post.primaryLabel || ed.label;
      var badgeHtml = isDestaque
        ? '<span class="fi-badge ' + esc(ed.badgeClass) + '">' + esc(labelText) + "</span>"
        : '<span class="fi-kicker ' + esc(ed.kickerClass) + '">' + esc(labelText) + "</span>";

      var topRight = isDestaque
        ? '<span class="fi-post-card__rank">' + String(indexNum).padStart(2, "0") + "</span>"
        : relStr
        ? '<time class="fi-post-card__time" datetime="' + esc(post.published || "") + '">' + esc(relStr) + "</time>"
        : "";

      var metaHtml =
        '<span class="fi-post-card__author">Por ' +
        esc(post.author || "Redação") +
        "</span>" +
        (dateStr
          ? '<span class="fi-post-card__sep" aria-hidden="true">·</span>' +
            '<time class="fi-mono" datetime="' +
            esc(post.published || "") +
            '">' +
            esc(dateStr) +
            "</time>"
          : "");

      return (
        '<a class="fi-post-card fi-post-accent--' +
        esc(ed.key) +
        (isDestaque ? " fi-post-card--destaque" : "") +
        '" href="' +
        esc(post.url) +
        '">' +
        '<div class="fi-post-card__top">' +
        badgeHtml +
        topRight +
        "</div>" +
        '<div class="fi-post-card__body">' +
        '<h3 class="fi-post-card__title">' +
        esc(post.title) +
        "</h3>" +
        (summary ? '<p class="fi-post-card__summary">' + esc(summary) + "</p>" : "") +
        "</div>" +
        '<div class="fi-post-card__foot">' +
        '<div class="fi-post-card__meta">' +
        metaHtml +
        "</div>" +
        FI.icon("arrow-right", "fi-post-card__arrow") +
        "</div></a>"
      );
    }

    function renderSkeletons() {
      hideSlot(destaquesSlot);
      if (ultimasSlot) {
        showSlot(ultimasSlot);
        ultimasSlot.innerHTML =
          '<section class="fi-posts-section" aria-label="Mais da Redação">' +
          '<div class="fi-posts-header"><h2 class="fi-posts-header__title">Mais da Redação</h2></div>' +
          '<div class="fi-posts-grid">' +
          '<div class="fi-skeleton fi-posts-skeleton-card"></div>' +
          '<div class="fi-skeleton fi-posts-skeleton-card"></div>' +
          '<div class="fi-skeleton fi-posts-skeleton-card"></div>' +
          "</div></section>";
      }
    }

    function renderPostsData(data) {
      var posts = data && Array.isArray(data.posts) ? data.posts : [];
      var total = Number(data && data.total) || posts.length;

      hideSlot(destaquesSlot);

      var ultimas = posts.slice(HERO_OFFSET, HERO_OFFSET + MAX_ULTIMAS);

      if (ultimasSlot) {
        var verArquivoHtml =
          total > HERO_OFFSET + ultimas.length
            ? '<a class="fi-posts-header__link" href="' +
              esc(ctx.config.blogUrl + "/search") +
              '">Ver arquivo ' +
              FI.icon("arrow-right", "fi-icon--badge") +
              "</a>"
            : "";

        if (ultimas.length) {
          showSlot(ultimasSlot);
          ultimasSlot.innerHTML =
            '<section class="fi-posts-section" aria-label="Mais da Redação">' +
            '<div class="fi-posts-header">' +
            '<h2 class="fi-posts-header__title">Mais da Redação</h2>' +
            verArquivoHtml +
            "</div>" +
            '<div class="fi-posts-grid">' +
            ultimas
              .map(function (p, i) {
                return buildCardHtml(p, HERO_OFFSET + i + 1, false);
              })
              .join("") +
            "</div></section>";
        } else if (posts.length === 0) {
          showSlot(ultimasSlot);
          ultimasSlot.innerHTML =
            '<section class="fi-posts-section" aria-label="Mais da Redação">' +
            '<div class="fi-posts-header"><h2 class="fi-posts-header__title">Mais da Redação</h2></div>' +
            '<div class="fi-posts-empty">As matérias publicadas pela redação aparecerão nesta grade conforme você aprovar e publicar as pautas no Blogger.</div>' +
            "</section>";
        } else {
          hideSlot(ultimasSlot);
        }
      }
    }

    function renderError() {
      hideSlot(destaquesSlot);
      if (ultimasSlot) {
        showSlot(ultimasSlot);
        ultimasSlot.innerHTML =
          '<section class="fi-posts-section" aria-label="Mais da Redação">' +
          '<div class="fi-posts-header"><h2 class="fi-posts-header__title">Mais da Redação</h2></div>' +
          '<div class="fi-posts-empty fi-posts-empty--error">' +
          "<span>Não foi possível carregar as matérias recentes agora.</span>" +
          '<button type="button" class="fi-posts-retry" data-fi-posts-retry="true">Tentar novamente</button>' +
          "</div></section>";

        var retry = ultimasSlot.querySelector("[data-fi-posts-retry]");
        if (retry) {
          retry.addEventListener("click", function () {
            load(true);
          });
        }
      }
    }

    function load(force) {
      if (force) renderSkeletons();
      return fetchFeed(FI, force === true)
        .then(function (data) {
          FI.viewTransition(function () {
            renderPostsData(data);
          });
        })
        .catch(function () {
          renderError();
        });
    }

    renderSkeletons();
    return load(false);
  }

  global.FI.register("posts", initPosts);
})(window);
