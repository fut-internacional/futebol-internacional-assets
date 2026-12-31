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

  function normalizePath(urlStr) {
    try {
      var u = new URL(urlStr, global.location.href);
      return u.pathname.replace(/\/+$/, "").toLowerCase();
    } catch (_) {
      return "";
    }
  }

  function extractFeedItems(json, currentPath, FI) {
    var entries = json && json.feed && Array.isArray(json.feed.entry) ? json.feed.entry : [];
    var out = [];
    var seen = new Set();
    seen.add(currentPath);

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
      var path = normalizePath(altUrl);
      if (!path || seen.has(path)) continue;
      seen.add(path);

      var title = e.title && e.title.$t ? stripHtml(e.title.$t) : "";
      if (!title) continue;

      var labels = Array.isArray(e.category)
        ? e.category
            .map(function (c) {
              return c && c.term ? String(c.term).trim() : "";
            })
            .filter(Boolean)
        : [];

      out.push({
        url: altUrl,
        title: title,
        label: labels.length ? labels[0] : "",
        published: (e.published && e.published.$t) || (e.updated && e.updated.$t) || null,
      });
    }

    return out;
  }

  function initPostExtras(ctx) {
    if (ctx.pageType !== "post") return;

    var FI = ctx.FI;
    var esc = FI.utils.escapeHtml;
    var articleEl = document.getElementById("fi-article");
    var bodyEl = document.getElementById("fi-article-body");
    var breadcrumbSlot = document.getElementById("fi-slot-post-breadcrumb");
    var relatedSlot = ctx.slot || document.getElementById("fi-slot-post-related");
    var readtimeEl = document.getElementById("fi-post-readtime");
    var shareSlot = document.getElementById("fi-post-share-slot");

    var firstLabelEl = articleEl ? articleEl.querySelector(".fi-article__label") : null;
    var primaryLabel = firstLabelEl
      ? String(firstLabelEl.getAttribute("data-fi-label") || firstLabelEl.textContent || "").trim()
      : "";
    var primaryLabelUrl = firstLabelEl
      ? FI.utils.safeUrl(firstLabelEl.getAttribute("href"))
      : null;

    var titleEl = articleEl ? articleEl.querySelector(".fi-article__title") : null;
    var postTitle = titleEl ? (titleEl.textContent || "").trim() : document.title;
    var canonicalUrl =
      (articleEl && FI.utils.safeUrl(articleEl.getAttribute("data-fi-post-url"))) ||
      global.location.href.split("?")[0];
    var currentPath = normalizePath(canonicalUrl);

    /* 1) Barra discreta de progresso de leitura */
    if (bodyEl && !document.getElementById("fi-reading-bar")) {
      var bar = document.createElement("div");
      bar.id = "fi-reading-bar";
      bar.className = "fi-reading-bar";
      bar.setAttribute("aria-hidden", "true");
      bar.innerHTML = '<span class="fi-reading-bar__fill"></span>';
      document.body.appendChild(bar);
      var fill = bar.firstElementChild;

      var ticking = false;
      function updateBar() {
        ticking = false;
        var rect = bodyEl.getBoundingClientRect();
        var viewH = global.innerHeight || document.documentElement.clientHeight || 1;
        var totalScrollable = rect.height - viewH * 0.45;
        var progressed = -rect.top + viewH * 0.25;
        var ratio = totalScrollable > 0 ? Math.max(0, Math.min(1, progressed / totalScrollable)) : 0;
        fill.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
      }

      global.addEventListener(
        "scroll",
        function () {
          if (!ticking) {
            ticking = true;
            global.requestAnimationFrame(updateBar);
          }
        },
        { passive: true }
      );
      global.addEventListener("resize", updateBar, { passive: true });
      updateBar();
    }

    /* 2) Breadcrumb visual */
    if (breadcrumbSlot) {
      var labelCrumb = primaryLabel && primaryLabelUrl
        ? '<li class="fi-breadcrumb__item">' +
          '<span class="fi-breadcrumb__sep" aria-hidden="true">/</span>' +
          '<a class="fi-breadcrumb__link" href="' + esc(primaryLabelUrl) + '">' + esc(primaryLabel) + "</a>" +
          "</li>"
        : "";

      breadcrumbSlot.innerHTML =
        '<nav class="fi-breadcrumb" aria-label="Caminho da página">' +
        '<ol class="fi-breadcrumb__list">' +
        '<li class="fi-breadcrumb__item">' +
        '<a class="fi-breadcrumb__link" href="' + esc(ctx.config.blogUrl + "/") + '">Início</a>' +
        "</li>" +
        labelCrumb +
        '<li class="fi-breadcrumb__item">' +
        '<span class="fi-breadcrumb__sep" aria-hidden="true">/</span>' +
        '<span class="fi-breadcrumb__current" aria-current="page">' + esc(postTitle) + "</span>" +
        "</li></ol></nav>";
    }

    /* 3) Tempo real de leitura */
    if (readtimeEl && bodyEl) {
      var text = (bodyEl.textContent || "").trim();
      var words = text ? text.split(/\s+/).length : 0;
      if (words > 20) {
        var mins = Math.max(1, Math.round(words / 220));
        readtimeEl.textContent = mins + " min de leitura";
      }
    }

    /* 4) Botao copiar link */
    if (shareSlot) {
      shareSlot.innerHTML =
        '<button type="button" class="fi-post-copy-btn" data-fi-copy-post="true">' +
        FI.icon("link", "fi-icon--badge") +
        "Copiar link</button>";
      var btn = shareSlot.querySelector("[data-fi-copy-post]");
      if (btn) {
        btn.addEventListener("click", function () {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(canonicalUrl).then(
              function () {
                FI.toast("Link da matéria copiado!", "success", 2400);
              },
              function () {
                FI.toast("Não foi possível copiar o link.", "error", 3000);
              }
            );
          } else {
            try {
              var ta = document.createElement("textarea");
              ta.value = canonicalUrl;
              ta.style.cssText = "position:fixed;opacity:0;";
              document.body.appendChild(ta);
              ta.select();
              document.execCommand("copy");
              document.body.removeChild(ta);
              FI.toast("Link da matéria copiado!", "success", 2400);
            } catch (_) {
              FI.toast("Não foi possível copiar o link.", "error", 3000);
            }
          }
        });
      }
    }

    /* 5) 2-3 materias relacionadas pela primeira label (com fallback) */
    if (!relatedSlot) return;

    function fetchJson(url) {
      return fetch(url, {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      }).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      });
    }

    function renderRelated(items, heading) {
      if (!items.length) {
        relatedSlot.hidden = true;
        relatedSlot.innerHTML = "";
        return;
      }

      relatedSlot.hidden = false;
      relatedSlot.innerHTML =
        '<section class="fi-related-wrap" aria-label="' + esc(heading) + '">' +
        '<div class="fi-related-head">' +
        '<h2 class="fi-related-title">' + esc(heading) + "</h2>" +
        (primaryLabel && primaryLabelUrl
          ? '<a class="fi-posts-header__link fi-related-more-link" href="' + esc(primaryLabelUrl) + '">Ver mais ' +
            FI.icon("arrow-right", "fi-icon--badge") + "</a>"
          : "") +
        "</div>" +
        '<div class="fi-related-body">' +
        '<div class="fi-related-grid">' +
        items
          .map(function (it) {
            var pubRaw = it.published || "";
            var dt = pubRaw ? FI.utils.formatDateTimeBR(pubRaw) : "";
            return (
              '<a class="fi-related-card" href="' + esc(it.url) + '">' +
              (it.label ? '<span class="fi-badge">' + esc(it.label) + "</span>" : "") +
              '<p class="fi-related-card__title">' + esc(it.title) + "</p>" +
              '<div class="fi-related-card__foot">' +
              (dt
                ? '<time class="fi-mono fi-related-card__date" datetime="' + esc(pubRaw) + '">' + esc(dt) + "</time>"
                : "<span></span>") +
              FI.icon("arrow-right", "fi-icon--badge fi-related-card__arrow") +
              "</div></a>"
            );
          })
          .join("") +
        "</div></div></section>";
    }

    var primaryPromise = primaryLabel
      ? fetchJson(
          "/feeds/posts/summary/-/" +
            encodeURIComponent(primaryLabel) +
            "?alt=json&max-results=8"
        )
          .then(function (json) {
            return extractFeedItems(json, currentPath, FI);
          })
          .catch(function () {
            return [];
          })
      : Promise.resolve([]);

    return primaryPromise.then(function (related) {
      if (related.length >= 2) {
        renderRelated(related.slice(0, 3), "Matérias relacionadas");
        return;
      }

      return fetchJson("/feeds/posts/summary?alt=json&max-results=6")
        .then(function (json) {
          var fallback = extractFeedItems(json, currentPath, FI);
          var merged = related.slice();
          var used = new Set(
            merged.map(function (m) {
              return normalizePath(m.url);
            })
          );
          for (var i = 0; i < fallback.length && merged.length < 3; i++) {
            var p = normalizePath(fallback[i].url);
            if (!used.has(p)) {
              used.add(p);
              merged.push(fallback[i]);
            }
          }
          renderRelated(
            merged.slice(0, 3),
            related.length ? "Matérias relacionadas" : "Mais da Redação"
          );
        })
        .catch(function () {
          renderRelated(related.slice(0, 3), "Matérias relacionadas");
        });
    });
  }

  global.FI.register("post_extras", initPostExtras);
})(window);
