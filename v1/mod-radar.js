(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var DEFAULT_LIMIT = 6;
  var CAT_LABELS = {
    todos: "Todos",
    clube: "Clubes",
    atleta: "Atletas",
    liga: "Ligas",
  };

  function initRadar(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-radar");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;
    var norm = FI.utils.normalizeText;

    var allItems = [];
    var windowHours = 48;
    var stale = false;
    var updatedAt = null;
    var activeCategory = "todos";
    var expanded = false;

    function renderSkeleton() {
      slot.innerHTML =
        '<article class="fi-card fi-radar-card" aria-label="Radar em Alta">' +
        '<div class="fi-radar-head">' +
        '<div class="fi-radar-head__left">' +
        '<span class="fi-radar-head__icon">' + FI.icon("radar") + "</span>" +
        '<h2 class="fi-title-module">Radar em Alta</h2>' +
        "</div>" +
        "</div>" +
        '<div style="display:flex;flex-direction:column;gap:8px;padding-top:4px;">' +
        '<div class="fi-skeleton" style="height:34px;"></div>' +
        '<div class="fi-skeleton" style="height:34px;"></div>' +
        '<div class="fi-skeleton" style="height:34px;"></div>' +
        '<div class="fi-skeleton" style="height:34px;"></div>' +
        "</div>" +
        "</article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-card fi-radar-card" aria-label="Radar em Alta">' +
        '<div class="fi-radar-head">' +
        '<div class="fi-radar-head__left">' +
        '<span class="fi-radar-head__icon">' + FI.icon("radar") + "</span>" +
        '<h2 class="fi-title-module">Radar em Alta</h2>' +
        "</div>" +
        "</div>" +
        '<div class="fi-radar-state">' +
        '<p class="fi-text-ui fi-text-muted">Não foi possível carregar o Radar agora.</p>' +
        '<button type="button" class="fi-inset fi-inset--interactive fi-radar-retry" data-fi-radar-retry="true">Tentar novamente</button>' +
        "</div>" +
        "</article>";

      var btn = slot.querySelector("[data-fi-radar-retry]");
      if (btn) {
        btn.addEventListener("click", function () {
          load(true);
        });
      }
    }

    function getActiveTerm() {
      return (FI.state.filters && typeof FI.state.filters.term === "string")
        ? FI.state.filters.term.trim()
        : "";
    }

    function applyFilter(term, categoria) {
      var clean = typeof term === "string" ? term.trim() : "";
      if (!FI.state.filters) FI.state.filters = { term: "" };
      FI.state.filters.term = clean;
      FI.events.emit("fi:filter:term", {
        term: clean,
        categoria: categoria || "",
        source: "radar",
      });
      if (clean) {
        FI.toast('Timeline filtrada por "' + clean + '"', "info", 2400);
      }
      FI.viewTransition(render);
    }

    function scrollToTimeline() {
      var el = document.getElementById("fi-slot-timeline");
      if (!el) return;
      var reduceMotion = false;
      try {
        reduceMotion = global.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (_) {
        reduceMotion = false;
      }
      el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    }

    function buildTabsHtml() {
      var present = { todos: true };
      for (var i = 0; i < allItems.length; i++) {
        if (allItems[i].categoria) present[allItems[i].categoria] = true;
      }
      var keys = ["todos", "clube", "atleta", "liga"].filter(function (k) {
        return present[k];
      });
      if (keys.length <= 2) return "";

      return (
        '<div class="fi-radar-tabs" role="tablist" aria-label="Filtrar Radar por categoria">' +
        keys
          .map(function (key) {
            var active = activeCategory === key;
            return (
              '<button type="button" role="tab" class="fi-radar-tab' +
              (active ? " is-active" : "") +
              '" data-fi-radar-cat="' + esc(key) +
              '" aria-selected="' + (active ? "true" : "false") + '">' +
              esc(CAT_LABELS[key] || key) +
              "</button>"
            );
          })
          .join("") +
        "</div>"
      );
    }

    function render() {
      var windowLabel = windowHours === 48 ? "24h–48h" : windowHours + "h";
      var hhmm = updatedAt ? FI.utils.formatTimeBR(updatedAt) : "";
      var windowTitle = hhmm && hhmm !== "--:--"
        ? "Atualizado às " + hhmm + (stale ? " (cache)" : "")
        : "Janela de menções";

      if (!allItems.length) {
        slot.innerHTML =
          '<article class="fi-card fi-radar-card" aria-label="Radar em Alta">' +
          '<div class="fi-radar-head">' +
          '<div class="fi-radar-head__left">' +
          '<span class="fi-radar-head__icon">' + FI.icon("radar") + "</span>" +
          '<h2 class="fi-title-module">Radar em Alta</h2>' +
          "</div>" +
          '<span class="fi-radar-window" title="' + esc(windowTitle) + '">' + esc(windowLabel) + "</span>" +
          "</div>" +
          '<div class="fi-radar-state">' +
          '<p class="fi-text-ui fi-text-muted">Os clubes, atletas e ligas mais citados entrarão aqui conforme as notícias forem coletadas.</p>' +
          "</div>" +
          "</article>";
        return;
      }

      var filtered = activeCategory === "todos"
        ? allItems
        : allItems.filter(function (it) {
            return it.categoria === activeCategory;
          });

      var visible = expanded ? filtered : filtered.slice(0, DEFAULT_LIMIT);
      var activeTerm = getActiveTerm();
      var activeTermNorm = norm(activeTerm);

      var activeBarHtml = activeTerm
        ? '<div class="fi-radar-active-bar">' +
          '<span>Filtrando: <strong>' + esc(activeTerm) + "</strong></span>" +
          '<div class="fi-radar-active-bar__actions">' +
          '<button type="button" class="fi-radar-mini-btn" data-fi-radar-search-active="true">' +
          FI.icon("search", "fi-icon--badge") + " Busca" +
          "</button>" +
          '<button type="button" class="fi-radar-mini-btn" data-fi-radar-goto-tl="true">Tempo</button>' +
          '<button type="button" class="fi-radar-mini-btn" data-fi-radar-clear="true" aria-label="Limpar filtro">×</button>' +
          "</div></div>"
        : "";

      var listHtml = visible
        .map(function (it) {
          var term = String(it.term || "").trim();
          if (!term) return "";
          var pct = Math.min(100, Math.max(4, Number(it.pct) || 4));
          var sharePct = Number.isFinite(Number(it.share_pct)) ? Number(it.share_pct) : null;
          var count = Number.isFinite(Number(it.count)) ? Number(it.count) : null;
          var metricLabel = sharePct !== null && sharePct > 0
            ? sharePct + "%"
            : count !== null
            ? count + "×"
            : pct + "%";
          var isActive = activeTermNorm && norm(term) === activeTermNorm;
          var catText = it.categoria ? String(it.categoria) : "";

          return (
            '<li class="fi-radar-row">' +
            '<button type="button" class="fi-radar-bar-btn' +
            (isActive ? " is-active" : "") +
            '" data-fi-radar-term="' + esc(term) +
            '" data-fi-radar-cat-item="' + esc(catText) +
            '" aria-pressed="' + (isActive ? "true" : "false") +
            '" title="Filtrar Linha do Tempo por ' + esc(term) + '">' +
            '<span class="fi-radar-bar-top">' +
            '<span class="fi-radar-term-wrap">' +
            '<span class="fi-radar-term">' + esc(term) + "</span>" +
            (catText ? '<span class="fi-radar-cat">' + esc(catText) + "</span>" : "") +
            "</span>" +
            '<span class="fi-radar-metric">' + esc(metricLabel) + "</span>" +
            "</span>" +
            '<span class="fi-radar-meter" aria-hidden="true">' +
            '<span class="fi-radar-meter__fill" style="width:' + pct + '%;"></span>' +
            "</span>" +
            "</button>" +
            '<button type="button" class="fi-radar-search-btn" data-fi-radar-open-search="' + esc(term) +
            '" aria-label="Buscar ' + esc(term) + ' na paleta de busca" title="Buscar ' + esc(term) + '">' +
            FI.icon("search", "fi-icon--badge") +
            "</button>" +
            "</li>"
          );
        })
        .join("");

      var remaining = filtered.length - DEFAULT_LIMIT;
      var toggleHtml = remaining > 0
        ? '<button type="button" class="fi-radar-toggle" data-fi-radar-toggle="true">' +
          (expanded ? "Mostrar menos" : "Ver mais (" + remaining + ")") +
          "</button>"
        : "";

      slot.innerHTML =
        '<article class="fi-card fi-radar-card" aria-label="Radar em Alta">' +
        '<div class="fi-radar-head">' +
        '<div class="fi-radar-head__left">' +
        '<span class="fi-radar-head__icon">' + FI.icon("radar") + "</span>" +
        '<h2 class="fi-title-module">Radar em Alta</h2>' +
        "</div>" +
        '<span class="fi-radar-window" title="' + esc(windowTitle) + '">' +
        esc(windowLabel) + (stale ? " *" : "") +
        "</span>" +
        "</div>" +
        buildTabsHtml() +
        activeBarHtml +
        '<ul class="fi-radar-list">' + listHtml + "</ul>" +
        toggleHtml +
        "</article>";

      bindEvents();
    }

    function bindEvents() {
      var catBtns = slot.querySelectorAll("[data-fi-radar-cat]");
      for (var i = 0; i < catBtns.length; i++) {
        catBtns[i].addEventListener("click", function () {
          activeCategory = this.getAttribute("data-fi-radar-cat") || "todos";
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var termBtns = slot.querySelectorAll("[data-fi-radar-term]");
      for (var j = 0; j < termBtns.length; j++) {
        termBtns[j].addEventListener("click", function () {
          var term = this.getAttribute("data-fi-radar-term") || "";
          var cat = this.getAttribute("data-fi-radar-cat-item") || "";
          var current = getActiveTerm();
          if (current && norm(current) === norm(term)) {
            applyFilter("", "");
          } else {
            applyFilter(term, cat);
          }
        });
      }

      var searchBtns = slot.querySelectorAll("[data-fi-radar-open-search]");
      for (var k = 0; k < searchBtns.length; k++) {
        searchBtns[k].addEventListener("click", function () {
          var q = this.getAttribute("data-fi-radar-open-search") || "";
          FI.events.emit("fi:search:open", { query: q, tab: "tudo" });
        });
      }

      var activeSearchBtn = slot.querySelector("[data-fi-radar-search-active]");
      if (activeSearchBtn) {
        activeSearchBtn.addEventListener("click", function () {
          FI.events.emit("fi:search:open", { query: getActiveTerm(), tab: "tudo" });
        });
      }

      var gotoTlBtn = slot.querySelector("[data-fi-radar-goto-tl]");
      if (gotoTlBtn) {
        gotoTlBtn.addEventListener("click", scrollToTimeline);
      }

      var clearBtn = slot.querySelector("[data-fi-radar-clear]");
      if (clearBtn) {
        clearBtn.addEventListener("click", function () {
          applyFilter("", "");
        });
      }

      var toggleBtn = slot.querySelector("[data-fi-radar-toggle]");
      if (toggleBtn) {
        toggleBtn.addEventListener("click", function () {
          expanded = !expanded;
          FI.viewTransition(render);
        });
      }
    }

    function load(force) {
      if (force) renderSkeleton();
      return FI.getBlock("radar", { force: force === true }).then(function (res) {
        if (res && res.data) {
          allItems = Array.isArray(res.data.items) ? res.data.items : [];
          windowHours = Number(res.data.window_hours) || 48;
          updatedAt = res.data.updated_at || null;
          stale = res.stale === true;
          FI.viewTransition(render);
        } else {
          renderError();
        }
      });
    }

    FI.events.on("fi:filter:term", function (payload) {
      if (payload && payload.source === "radar") return;
      FI.viewTransition(render);
    });

    renderSkeleton();
    return load(false);
  }

  global.FI.register("radar", initRadar);
})(window);
