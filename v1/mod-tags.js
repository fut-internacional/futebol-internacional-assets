(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var DEFAULT_LIMIT = 18;
  var DEFAULT_TITLE = "Tags";
  var TAG_ICON_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>' +
    '<line x1="7" y1="7" x2="7.01" y2="7"></line>' +
    "</svg>";

  function getActiveLabelFromPath() {
    try {
      var m = String(global.location.pathname || "").match(/^\/search\/label\/([^/?#]+)/i);
      if (!m || !m[1]) return "";
      return decodeURIComponent(m[1].replace(/\+/g, " ")).trim();
    } catch (_) {
      return "";
    }
  }

  function initTags(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-tags");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;
    var norm = FI.utils.normalizeText;

    var cardTitle = (slot.getAttribute("data-fi-tags-title") || "").trim() || DEFAULT_TITLE;
    var limitAttr = parseInt(slot.getAttribute("data-fi-tags-limit") || "", 10);
    var defaultLimit = Number.isFinite(limitAttr) && limitAttr > 0 ? limitAttr : DEFAULT_LIMIT;
    var sourceMode = (slot.getAttribute("data-fi-tags-source") || "").trim().toLowerCase();

    var baseUrl = ctx.config && ctx.config.blogUrl
      ? String(ctx.config.blogUrl).replace(/\/+$/, "")
      : String(global.location.origin || "").replace(/\/+$/, "");

    var activeLabelNorm = norm(getActiveLabelFromPath());
    var seedTags = readSeedTags(slot);

    var allTags = [];
    var activeSort = "populares";
    var searchQuery = "";
    var expanded = false;
    var stale = false;

    function buildLabelUrl(name) {
      return FI.utils.safeUrl(baseUrl + "/search/label/" + encodeURIComponent(name));
    }

    function readSeedTags(container) {
      var links = container.querySelectorAll("a[href]");
      var map = new Map();
      for (var i = 0; i < links.length; i++) {
        var a = links[i];
        var rawHref = a.getAttribute("href") || "";
        var safe = FI.utils.safeUrl(rawHref);
        if (!safe) continue;
        var labelAttr = (a.getAttribute("data-fi-tag") || "").trim();
        var countSpan = a.querySelector(".fi-tag-chip__count, [dir='ltr']");
        var text = labelAttr;
        if (!text) {
          var clone = a.cloneNode(true);
          var nestedCount = clone.querySelector(".fi-tag-chip__count, [dir='ltr']");
          if (nestedCount && nestedCount.parentNode) {
            nestedCount.parentNode.removeChild(nestedCount);
          }
          text = (clone.textContent || "").trim();
        }
        if (!text) continue;
        var key = norm(text);
        if (!key || map.has(key)) continue;
        var parsedCount = 0;
        if (a.hasAttribute("data-fi-tag-count")) {
          parsedCount = parseInt(a.getAttribute("data-fi-tag-count") || "0", 10) || 0;
        } else if (countSpan) {
          parsedCount = parseInt((countSpan.textContent || "").replace(/[^\d]/g, ""), 10) || 0;
        }
        map.set(key, {
          name: text,
          count: Math.max(0, parsedCount),
          url: safe,
        });
      }
      return Array.from(map.values());
    }

    function parseBloggerFeed(json) {
      var map = new Map();
      var feed = json && json.feed ? json.feed : null;
      if (!feed) return [];

      var entries = Array.isArray(feed.entry) ? feed.entry : [];
      for (var i = 0; i < entries.length; i++) {
        var entry = entries[i];
        if (!entry || !Array.isArray(entry.category)) continue;
        var seenInEntry = new Set();
        for (var j = 0; j < entry.category.length; j++) {
          var term = entry.category[j] && entry.category[j].term
            ? String(entry.category[j].term).trim()
            : "";
          if (!term) continue;
          var k = norm(term);
          if (!k || seenInEntry.has(k)) continue;
          seenInEntry.add(k);
          if (!map.has(k)) {
            var u = buildLabelUrl(term);
            if (!u) continue;
            map.set(k, { name: term, count: 1, url: u });
          } else {
            map.get(k).count += 1;
          }
        }
      }

      var cats = Array.isArray(feed.category) ? feed.category : [];
      for (var c = 0; c < cats.length; c++) {
        var cTerm = cats[c] && cats[c].term ? String(cats[c].term).trim() : "";
        if (!cTerm) continue;
        var ck = norm(cTerm);
        if (!ck || map.has(ck)) continue;
        var cu = buildLabelUrl(cTerm);
        if (!cu) continue;
        map.set(ck, { name: cTerm, count: 0, url: cu });
      }

      return Array.from(map.values());
    }

    function parseBlockItems(items) {
      var map = new Map();
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it) continue;
        var name = String(it.name || it.term || it.label || "").trim();
        if (!name) continue;
        var k = norm(name);
        if (!k || map.has(k)) continue;
        var rawUrl = it.url ? FI.utils.safeUrl(it.url) : buildLabelUrl(name);
        if (!rawUrl) continue;
        var countNum = Number(it.count);
        map.set(k, {
          name: name,
          count: Number.isFinite(countNum) && countNum > 0 ? Math.round(countNum) : 0,
          url: rawUrl,
        });
      }
      return Array.from(map.values());
    }

    function computeTopThreshold(tags) {
      var counts = [];
      for (var i = 0; i < tags.length; i++) {
        if (tags[i].count >= 2) counts.push(tags[i].count);
      }
      if (counts.length < 4) return Infinity;
      counts.sort(function (a, b) {
        return b - a;
      });
      var idx = Math.max(0, Math.min(counts.length - 1, Math.floor(counts.length * 0.25) - 1));
      var threshold = counts[idx];
      return threshold > counts[counts.length - 1] ? threshold : Infinity;
    }

    function getFilteredAndSorted() {
      var qNorm = norm(searchQuery);
      var filtered = qNorm
        ? allTags.filter(function (t) {
            return norm(t.name).indexOf(qNorm) !== -1;
          })
        : allTags.slice();

      filtered.sort(function (a, b) {
        if (activeSort === "populares" && b.count !== a.count) {
          return b.count - a.count;
        }
        return a.name.localeCompare(b.name, "pt-BR");
      });

      return filtered;
    }

    function renderHead(badgeHtml) {
      return (
        '<div class="fi-tags-head">' +
        '<div class="fi-tags-head__left">' +
        '<span class="fi-tags-head__icon">' + TAG_ICON_SVG + "</span>" +
        '<h2 class="fi-title-module">' + esc(cardTitle) + "</h2>" +
        "</div>" +
        (badgeHtml || "") +
        "</div>"
      );
    }

    function renderSkeleton() {
      slot.innerHTML =
        '<article class="fi-card fi-tags-card" aria-label="' + esc(cardTitle) + '">' +
        renderHead("") +
        '<div class="fi-tags-body">' +
        '<div class="fi-skeleton" style="height:34px;"></div>' +
        '<div class="fi-tags-skeleton-list" aria-hidden="true">' +
        '<div class="fi-skeleton" style="height:28px;width:96px;border-radius:999px;"></div>' +
        '<div class="fi-skeleton" style="height:28px;width:124px;border-radius:999px;"></div>' +
        '<div class="fi-skeleton" style="height:28px;width:82px;border-radius:999px;"></div>' +
        '<div class="fi-skeleton" style="height:28px;width:110px;border-radius:999px;"></div>' +
        '<div class="fi-skeleton" style="height:28px;width:76px;border-radius:999px;"></div>' +
        '<div class="fi-skeleton" style="height:28px;width:132px;border-radius:999px;"></div>' +
        "</div>" +
        "</div>" +
        "</article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-card fi-tags-card" aria-label="' + esc(cardTitle) + '">' +
        renderHead("") +
        '<div class="fi-tags-body">' +
        '<div class="fi-tags-state">' +
        '<p class="fi-text-ui fi-text-muted">Não foi possível carregar as tags agora.</p>' +
        '<button type="button" class="fi-tags-retry" data-fi-tags-retry="true">Tentar novamente</button>' +
        "</div>" +
        "</div>" +
        "</article>";

      var btn = slot.querySelector("[data-fi-tags-retry]");
      if (btn) {
        btn.addEventListener("click", function () {
          load(true);
        });
      }
    }

    function buildResultsHtml() {
      var filtered = getFilteredAndSorted();
      var qClean = searchQuery.trim();
      var qNorm = norm(qClean);

      if (!filtered.length) {
        return (
          '<div class="fi-tags-state">' +
          '<p class="fi-text-ui fi-text-muted">Nenhuma tag encontrada para <strong>"' + esc(qClean) + '"</strong>.</p>' +
          '<div class="fi-tags-actions">' +
          '<button type="button" class="fi-tags-toggle" data-fi-tags-clear-empty="true">Limpar busca</button>' +
          '<button type="button" class="fi-tags-palette-btn" data-fi-tags-open-search="' + esc(qClean) + '">' +
          FI.icon("search", "fi-icon--badge") + " Buscar no site" +
          "</button>" +
          "</div>" +
          "</div>"
        );
      }

      var topThreshold = computeTopThreshold(allTags);
      var showAll = expanded || Boolean(qNorm);
      var visible = showAll ? filtered : filtered.slice(0, defaultLimit);
      var isListExpanded = showAll && visible.length > defaultLimit;

      var listHtml = visible
        .map(function (t) {
          var isActive = activeLabelNorm && norm(t.name) === activeLabelNorm;
          var isTop = !isActive && t.count >= topThreshold;
          var chipClass = "fi-tag-chip" + (isActive ? " is-active" : isTop ? " is-top" : "");
          return (
            '<li class="fi-tags-item">' +
            '<a class="' + chipClass + '" href="' + esc(t.url) + '"' +
            (isActive ? ' aria-current="page"' : "") +
            ' title="Ver publicações com ' + esc(t.name) + '">' +
            '<span class="fi-tag-chip__name">' + esc(t.name) + "</span>" +
            (t.count > 0 ? '<span class="fi-tag-chip__count">' + t.count + "</span>" : "") +
            "</a>" +
            "</li>"
          );
        })
        .join("");

      var remaining = filtered.length - visible.length;
      var actionsHtml = "";
      if (!qNorm && (remaining > 0 || (expanded && filtered.length > defaultLimit))) {
        actionsHtml +=
          '<button type="button" class="fi-tags-toggle" data-fi-tags-toggle="true">' +
          (expanded ? "Mostrar menos" : "Ver todas (" + remaining + ")") +
          "</button>";
      }
      if (qClean) {
        actionsHtml +=
          '<button type="button" class="fi-tags-palette-btn" data-fi-tags-open-search="' + esc(qClean) + '">' +
          FI.icon("search", "fi-icon--badge") + " Buscar \"" + esc(qClean) + "\"" +
          "</button>";
      }

      return (
        '<ul class="fi-tags-list' + (isListExpanded ? " is-expanded" : "") + '">' +
        listHtml +
        "</ul>" +
        (actionsHtml ? '<div class="fi-tags-actions">' + actionsHtml + "</div>" : "")
      );
    }

    function updateResults() {
      var resultsEl = slot.querySelector("[data-fi-tags-results]");
      if (!resultsEl) {
        render();
        return;
      }

      resultsEl.innerHTML = buildResultsHtml();

      var countEl = slot.querySelector("[data-fi-tags-count]");
      if (countEl) {
        var filtered = getFilteredAndSorted();
        var total = allTags.length;
        var label = norm(searchQuery)
          ? filtered.length + "/" + total
          : total + (total === 1 ? " tag" : " tags");
        countEl.textContent = label + (stale ? " *" : "");
      }

      var clearBtn = slot.querySelector("[data-fi-tags-clear]");
      if (clearBtn) {
        clearBtn.hidden = !searchQuery;
      }

      var sortBtns = slot.querySelectorAll("[data-fi-tags-sort]");
      for (var i = 0; i < sortBtns.length; i++) {
        var key = sortBtns[i].getAttribute("data-fi-tags-sort");
        var isActive = key === activeSort;
        sortBtns[i].classList.toggle("is-active", isActive);
        sortBtns[i].setAttribute("aria-selected", isActive ? "true" : "false");
      }

      bindResultEvents();
    }

    function bindResultEvents() {
      var toggleBtn = slot.querySelector("[data-fi-tags-toggle]");
      if (toggleBtn) {
        toggleBtn.addEventListener("click", function () {
          expanded = !expanded;
          FI.viewTransition(updateResults);
        });
      }

      var clearEmptyBtn = slot.querySelector("[data-fi-tags-clear-empty]");
      if (clearEmptyBtn) {
        clearEmptyBtn.addEventListener("click", function () {
          searchQuery = "";
          var input = slot.querySelector("[data-fi-tags-input]");
          if (input) {
            input.value = "";
            input.focus();
          }
          updateResults();
        });
      }

      var paletteBtn = slot.querySelector("[data-fi-tags-open-search]");
      if (paletteBtn) {
        paletteBtn.addEventListener("click", function () {
          var q = this.getAttribute("data-fi-tags-open-search") || "";
          FI.events.emit("fi:search:open", { query: q, tab: "tudo" });
        });
      }
    }

    function render() {
      var total = allTags.length;
      var countTitle = stale ? "Dados em cache/fallback" : "Total de tags";
      var countBadgeHtml = total
        ? '<span class="fi-tags-count" data-fi-tags-count="true" title="' + esc(countTitle) + '">' +
          esc(total + (total === 1 ? " tag" : " tags") + (stale ? " *" : "")) +
          "</span>"
        : "";

      if (!total) {
        slot.innerHTML =
          '<article class="fi-card fi-tags-card" aria-label="' + esc(cardTitle) + '">' +
          renderHead("") +
          '<div class="fi-tags-body">' +
          '<div class="fi-tags-state">' +
          '<p class="fi-text-ui fi-text-muted">Nenhuma tag publicada ainda. Os marcadores das matérias aparecerão aqui automaticamente.</p>' +
          "</div>" +
          "</div>" +
          "</article>";
        return;
      }

      var hasCounts = allTags.some(function (t) {
        return t.count > 0;
      });
      if (!hasCounts && activeSort === "populares") {
        activeSort = "az";
      }

      var tabsHtml = hasCounts
        ? '<div class="fi-tags-tabs" role="tablist" aria-label="Ordenar tags">' +
          '<button type="button" role="tab" class="fi-tags-tab' +
          (activeSort === "populares" ? " is-active" : "") +
          '" data-fi-tags-sort="populares" aria-selected="' +
          (activeSort === "populares" ? "true" : "false") + '">Populares</button>' +
          '<button type="button" role="tab" class="fi-tags-tab' +
          (activeSort === "az" ? " is-active" : "") +
          '" data-fi-tags-sort="az" aria-selected="' +
          (activeSort === "az" ? "true" : "false") + '">A–Z</button>' +
          "</div>"
        : "";

      var controlsHtml = total > 6
        ? '<div class="fi-tags-controls">' +
          '<div class="fi-tags-search-wrap">' +
          '<span class="fi-tags-search-icon">' + FI.icon("search", "fi-icon--badge") + "</span>" +
          '<input type="search" class="fi-tags-search" data-fi-tags-input="true" value="' +
          esc(searchQuery) + '" placeholder="Filtrar tags..." aria-label="Filtrar tags" autocomplete="off" />' +
          '<button type="button" class="fi-tags-search-clear" data-fi-tags-clear="true" aria-label="Limpar filtro"' +
          (searchQuery ? "" : " hidden") + ">" +
          FI.icon("close", "fi-icon--badge") +
          "</button>" +
          "</div>" +
          tabsHtml +
          "</div>"
        : "";

      slot.innerHTML =
        '<article class="fi-card fi-tags-card" aria-label="' + esc(cardTitle) + '">' +
        renderHead(countBadgeHtml) +
        '<div class="fi-tags-body">' +
        controlsHtml +
        '<div class="fi-tags-results" data-fi-tags-results="true" aria-live="polite">' +
        buildResultsHtml() +
        "</div>" +
        "</div>" +
        "</article>";

      var input = slot.querySelector("[data-fi-tags-input]");
      if (input) {
        input.addEventListener("input", function () {
          searchQuery = this.value || "";
          updateResults();
        });
      }

      var clearBtn = slot.querySelector("[data-fi-tags-clear]");
      if (clearBtn) {
        clearBtn.addEventListener("click", function () {
          searchQuery = "";
          if (input) {
            input.value = "";
            input.focus();
          }
          updateResults();
        });
      }

      var sortBtns = slot.querySelectorAll("[data-fi-tags-sort]");
      for (var i = 0; i < sortBtns.length; i++) {
        sortBtns[i].addEventListener("click", function () {
          var next = this.getAttribute("data-fi-tags-sort") || "populares";
          if (next === activeSort) return;
          activeSort = next;
          expanded = false;
          FI.viewTransition(updateResults);
        });
      }

      bindResultEvents();
    }

    function load(force) {
      if (force) renderSkeleton();

      if (sourceMode === "block" && typeof FI.getBlock === "function") {
        return FI.getBlock("tags", { force: force === true }).then(function (res) {
          if (res && res.data && Array.isArray(res.data.items)) {
            allTags = parseBlockItems(res.data.items);
            stale = res.stale === true;
            FI.viewTransition(render);
          } else if (seedTags.length) {
            allTags = seedTags.slice();
            stale = true;
            FI.viewTransition(render);
          } else {
            renderError();
          }
        });
      }

      return fetch("/feeds/posts/summary?alt=json&max-results=150", {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (json) {
          var parsed = parseBloggerFeed(json);
          allTags = parsed.length ? parsed : seedTags.slice();
          stale = false;
          FI.viewTransition(render);
        })
        .catch(function () {
          if (seedTags.length) {
            allTags = seedTags.slice();
            stale = true;
            FI.viewTransition(render);
          } else {
            renderError();
          }
        });
    }

    renderSkeleton();
    return load(false);
  }

  global.FI.register("tags", initTags);
})(window);
