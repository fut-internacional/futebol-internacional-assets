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
      var author =
        e.author && e.author[0] && e.author[0].name && e.author[0].name.$t
          ? String(e.author[0].name.$t).trim()
          : "Redação";

      posts.push({
        id: (e.id && e.id.$t) || altUrl,
        title: title,
        url: altUrl,
        summary: truncate(stripHtml(rawSummary), 150),
        labels: labels,
        primaryLabel: labels.length ? labels[0] : "",
        author: author,
        published: (e.published && e.published.$t) || (e.updated && e.updated.$t) || null,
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

  function fetchFeed(FI, force) {
    if (typeof FI._fetchHomePosts === "function") {
      return FI._fetchHomePosts(force);
    }
    if (!force && FI.__homeFeedPromise) return FI.__homeFeedPromise;
    var p = fetch("/feeds/posts/summary?alt=json&max-results=10", {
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

  function initPosts(ctx) {
    var FI = ctx.FI;
    var destaquesSlot = document.getElementById("fi-slot-destaques");
    var ultimasSlot = ctx.slot || document.getElementById("fi-slot-ultimas");
    if (!destaquesSlot && !ultimasSlot) return;

    var esc = FI.utils.escapeHtml;

    function buildCardHtml(post, indexNum, isDestaque) {
      var dateStr = FI.utils.formatDateTimeBR(post.published);
      var relStr = FI.utils.relativeTimeBR(post.published);
      var summary = truncate(post.summary || "", isDestaque ? 150 : 128);
      var badge = post.primaryLabel
        ? '<span class="fi-badge' + (isDestaque ? " fi-badge--fechado" : "") + '">' + esc(post.primaryLabel) + "</span>"
        : '<span class="fi-badge">Redação</span>';

      var topRight = isDestaque
        ? '<span class="fi-post-card__rank">' + String(indexNum).padStart(2, "0") + "</span>"
        : relStr
        ? '<span class="fi-mono" style="font-size:0.7rem;color:var(--fi-text-muted);">' + esc(relStr) + "</span>"
        : "";

      return (
        '<a class="fi-post-card' + (isDestaque ? " fi-post-card--destaque" : "") + '" href="' + esc(post.url) + '">' +
        '<div class="fi-post-card__top">' +
        badge +
        topRight +
        "</div>" +
        '<div class="fi-post-card__body">' +
        '<h3 class="fi-post-card__title">' + esc(post.title) + "</h3>" +
        (summary ? '<p class="fi-post-card__summary">' + esc(summary) + "</p>" : "") +
        "</div>" +
        '<div class="fi-post-card__foot">' +
        '<span class="fi-mono">' + esc(dateStr || post.author) + "</span>" +
        FI.icon("arrow-right", "fi-post-card__arrow") +
        "</div></a>"
      );
    }

    function renderSkeletons() {
      if (destaquesSlot) {
        destaquesSlot.hidden = false;
        destaquesSlot.innerHTML =
          '<section class="fi-posts-section" aria-label="Destaques da Redação">' +
          '<div class="fi-posts-header"><h2 class="fi-posts-header__title">Destaques da Redação</h2></div>' +
          '<div class="fi-posts-grid">' +
          '<div class="fi-skeleton" style="height:190px;border-radius:20px;"></div>' +
          '<div class="fi-skeleton" style="height:190px;border-radius:20px;"></div>' +
          '<div class="fi-skeleton" style="height:190px;border-radius:20px;"></div>' +
          "</div></section>";
      }
      if (ultimasSlot) {
        ultimasSlot.hidden = false;
        ultimasSlot.innerHTML =
          '<section class="fi-posts-section" aria-label="Últimas Matérias">' +
          '<div class="fi-posts-header"><h2 class="fi-posts-header__title">Últimas Matérias</h2></div>' +
          '<div class="fi-posts-grid">' +
          '<div class="fi-skeleton" style="height:170px;border-radius:20px;"></div>' +
          '<div class="fi-skeleton" style="height:170px;border-radius:20px;"></div>' +
          '<div class="fi-skeleton" style="height:170px;border-radius:20px;"></div>' +
          "</div></section>";
      }
    }

    function renderPostsData(data) {
      var posts = data && Array.isArray(data.posts) ? data.posts : [];
      var total = Number(data && data.total) || posts.length;

      var destaques = posts.slice(1, 4); // Posts #2, #3 e #4
      var ultimas = posts.slice(4, 10);  // Posts #5 a #10

      if (destaquesSlot) {
        if (destaques.length) {
          destaquesSlot.hidden = false;
          destaquesSlot.innerHTML =
            '<section class="fi-posts-section" aria-label="Destaques da Redação">' +
            '<div class="fi-posts-header">' +
            '<h2 class="fi-posts-header__title">Destaques da Redação</h2>' +
            "</div>" +
            '<div class="fi-posts-grid">' +
            destaques
              .map(function (p, i) {
                return buildCardHtml(p, i + 2, true);
              })
              .join("") +
            "</div></section>";
        } else {
          destaquesSlot.hidden = true;
          destaquesSlot.innerHTML = "";
        }
      }

      if (ultimasSlot) {
        var verArquivoHtml =
          total > 10
            ? '<a class="fi-posts-header__link" href="' +
              esc(ctx.config.blogUrl + "/search") +
              '">Ver arquivo ' +
              FI.icon("arrow-right", "fi-icon--badge") +
              "</a>"
            : "";

        if (ultimas.length) {
          ultimasSlot.hidden = false;
          ultimasSlot.innerHTML =
            '<section class="fi-posts-section" aria-label="Últimas Matérias">' +
            '<div class="fi-posts-header">' +
            '<h2 class="fi-posts-header__title">Últimas Matérias</h2>' +
            verArquivoHtml +
            "</div>" +
            '<div class="fi-posts-grid">' +
            ultimas
              .map(function (p, i) {
                return buildCardHtml(p, i + 5, false);
              })
              .join("") +
            "</div></section>";
        } else if (posts.length === 0) {
          ultimasSlot.hidden = false;
          ultimasSlot.innerHTML =
            '<section class="fi-posts-section" aria-label="Últimas Matérias">' +
            '<div class="fi-posts-header"><h2 class="fi-posts-header__title">Últimas Matérias</h2></div>' +
            '<div class="fi-posts-empty">As matérias publicadas pela redação aparecerão nesta grade conforme você aprovar e publicar as pautas no Blogger.</div>' +
            "</section>";
        } else {
          ultimasSlot.hidden = true;
          ultimasSlot.innerHTML = "";
        }
      }
    }

    function renderError() {
      if (destaquesSlot) {
        destaquesSlot.hidden = true;
        destaquesSlot.innerHTML = "";
      }
      if (ultimasSlot) {
        ultimasSlot.hidden = false;
        ultimasSlot.innerHTML =
          '<section class="fi-posts-section" aria-label="Últimas Matérias">' +
          '<div class="fi-posts-header"><h2 class="fi-posts-header__title">Últimas Matérias</h2></div>' +
          '<div class="fi-posts-empty" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">' +
          "<span>Não foi possível carregar as matérias recentes agora.</span>" +
          '<button type="button" class="fi-inset fi-inset--interactive" data-fi-posts-retry="true" style="padding:7px 14px;color:var(--fi-text-primary);font-size:0.8rem;cursor:pointer;">Tentar novamente</button>' +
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
