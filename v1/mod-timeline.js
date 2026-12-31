(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var MOBILE_INITIAL_CAP = 8;
  var DESKTOP_INITIAL_CAP = 24;

  var STAGE_LABELS = {
    rumor: { label: "Rumor", badge: "fi-badge--rumor", dot: "fi-timeline-dot--rumor" },
    negociacao: { label: "Negociação", badge: "fi-badge--negociacao", dot: "fi-timeline-dot--negociacao" },
    fechado: { label: "Fechado", badge: "fi-badge--fechado", dot: "fi-timeline-dot--fechado" },
  };

  var SEV_LABELS = {
    grave: { label: "Grave", badge: "fi-badge--grave" },
    moderada: { label: "Moderada", badge: "fi-badge--moderada" },
    leve: { label: "Leve", badge: "fi-badge--leve" },
  };

  function initTimeline(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-timeline");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;
    var norm = FI.utils.normalizeText;

    var allItems = [];
    var updatedAt = null;
    var stale = false;
    var expanded = false;
    var selectedItemId = null;
    var prevOverflow = "";
    var lastTriggerEl = null;
    var drawerOpen = false;

    /* ---------------- Garante Drawer e Backdrop no <body> ---------------- */

    var backdrop = document.getElementById("fi-timeline-backdrop");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "fi-timeline-backdrop";
      backdrop.className = "fi-drawer-backdrop";
      backdrop.setAttribute("data-open", "false");
      backdrop.setAttribute("aria-hidden", "true");
      document.body.appendChild(backdrop);
    }

    var drawer = document.getElementById("fi-timeline-drawer");
    if (!drawer) {
      drawer = document.createElement("aside");
      drawer.id = "fi-timeline-drawer";
      drawer.setAttribute("data-open", "false");
      drawer.setAttribute("aria-hidden", "true");
      document.body.appendChild(drawer);
    }
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-modal", "true");
    drawer.setAttribute("aria-label", "Leitura rápida da notícia");

    function isMobileView() {
      try {
        return global.matchMedia("(max-width: 1023px)").matches;
      } catch (_) {
        return false;
      }
    }

    function getActiveTerm() {
      return FI.state.filters && typeof FI.state.filters.term === "string"
        ? FI.state.filters.term.trim()
        : "";
    }

    function setFilterTerm(term) {
      var clean = typeof term === "string" ? term.trim() : "";
      if (!FI.state.filters) FI.state.filters = { term: "" };
      FI.state.filters.term = clean;
      expanded = false;
      FI.events.emit("fi:filter:term", { term: clean, source: "timeline" });
      FI.viewTransition(render);
    }

    function matchesTerm(item, termNorm) {
      if (!termNorm) return true;
      var clubes = Array.isArray(item.clubes) ? item.clubes.join(" ") : "";
      var atletas = Array.isArray(item.atletas) ? item.atletas.join(" ") : "";
      var hay = norm(
        [item.titulo_pt || "", item.resumo || "", item.liga || "", clubes, atletas, item.fonte || ""].join(" ")
      );
      return hay.indexOf(termNorm) !== -1;
    }

    function getDotClass(item) {
      if (item.tipo === "mercado" && item.estagio_mercado && STAGE_LABELS[item.estagio_mercado]) {
        return STAGE_LABELS[item.estagio_mercado].dot;
      }
      if (item.tipo === "mercado") return "fi-timeline-dot--negociacao";
      if (item.tipo === "lesao") return "fi-timeline-dot--lesao";
      if (item.tipo === "pos-jogo") return "fi-timeline-dot--pos-jogo";
      return "";
    }

    /* ---------------- Skeleton & Erro ---------------- */

    function renderSkeleton() {
      slot.innerHTML =
        '<article class="fi-card fi-timeline-card" aria-label="Linha do Tempo">' +
        '<div class="fi-timeline-head">' +
        '<div class="fi-timeline-head__left">' +
        '<span class="fi-timeline-head__icon">' + FI.icon("timeline") + "</span>" +
        '<h2 class="fi-title-module">Linha do Tempo</h2>' +
        "</div>" +
        "</div>" +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
        '<div class="fi-skeleton" style="height:40px;"></div>' +
        '<div class="fi-skeleton" style="height:40px;"></div>' +
        '<div class="fi-skeleton" style="height:40px;"></div>' +
        '<div class="fi-skeleton" style="height:40px;"></div>' +
        "</div>" +
        "</article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-card fi-timeline-card" aria-label="Linha do Tempo">' +
        '<div class="fi-timeline-head">' +
        '<div class="fi-timeline-head__left">' +
        '<span class="fi-timeline-head__icon">' + FI.icon("timeline") + "</span>" +
        '<h2 class="fi-title-module">Linha do Tempo</h2>' +
        "</div>" +
        "</div>" +
        '<div class="fi-timeline-state">' +
        '<p class="fi-text-ui fi-text-muted">Não foi possível carregar a Linha do Tempo agora.</p>' +
        '<button type="button" class="fi-inset fi-inset--interactive fi-timeline-retry" data-fi-tl-retry="true">Tentar novamente</button>' +
        "</div>" +
        "</article>";

      var btn = slot.querySelector("[data-fi-tl-retry]");
      if (btn) {
        btn.addEventListener("click", function () {
          load(true);
        });
      }
    }

    /* ---------------- Renderizacao do Card ---------------- */

    function render() {
      var activeTerm = getActiveTerm();
      var activeTermNorm = norm(activeTerm);
      var hhmm = updatedAt ? FI.utils.formatTimeBR(updatedAt) : "";

      var headRight =
        '<div class="fi-timeline-head__right">' +
        (hhmm && hhmm !== "--:--"
          ? '<span class="fi-mono fi-text-muted" title="' +
            esc(stale ? "Cache local" : "Horário de Brasília") + '">' +
            esc(hhmm) + (stale ? "*" : "") + "</span>"
          : "") +
        '<button type="button" class="fi-timeline-refresh" data-fi-tl-refresh="true" aria-label="Atualizar Linha do Tempo" title="Atualizar">' +
        FI.icon("clock", "fi-icon--badge") +
        "</button></div>";

      var filterBarHtml = activeTerm
        ? '<div class="fi-timeline-filter-bar">' +
          '<span>Filtro: <strong>' + esc(activeTerm) + "</strong></span>" +
          '<button type="button" class="fi-timeline-filter-clear" data-fi-tl-clear="true">Limpar</button>' +
          "</div>"
        : "";

      if (!allItems.length) {
        slot.innerHTML =
          '<article class="fi-card fi-timeline-card" aria-label="Linha do Tempo">' +
          '<div class="fi-timeline-head">' +
          '<div class="fi-timeline-head__left">' +
          '<span class="fi-timeline-head__icon">' + FI.icon("timeline") + "</span>" +
          '<h2 class="fi-title-module">Linha do Tempo</h2>' +
          "</div>" + headRight +
          "</div>" +
          filterBarHtml +
          '<div class="fi-timeline-state">' +
          '<p class="fi-text-ui fi-text-muted">O fluxo contínuo das notícias internacionais aparecerá aqui assim que o operário enviar o primeiro lote.</p>' +
          "</div>" +
          "</article>";
        bindCardEvents();
        return;
      }

      var filtered = allItems.filter(function (it) {
        return matchesTerm(it, activeTermNorm);
      });

      var cap = expanded ? filtered.length : isMobileView() ? MOBILE_INITIAL_CAP : DESKTOP_INITIAL_CAP;
      var visible = filtered.slice(0, cap);

      var bodyHtml = "";
      if (!filtered.length) {
        bodyHtml =
          '<div class="fi-timeline-state">' +
          '<p class="fi-text-ui fi-text-muted">Nenhum item recente corresponde a <strong>"' + esc(activeTerm) + '"</strong>.</p>' +
          '<button type="button" class="fi-inset fi-inset--interactive fi-timeline-retry" data-fi-tl-clear="true">Mostrar todos</button>' +
          "</div>";
      } else {
        var listHtml = visible
          .map(function (it, idx) {
            var timeStr = FI.utils.formatTimeBR(it.published_at || it.created_at);
            var tipoMeta = FI.utils.getTipoMeta(it.tipo);
            var subParts = [];
            if (it.fonte) subParts.push(it.fonte);
            subParts.push(tipoMeta.label);
            var itemKey = String(it.id != null ? it.id : idx);
            var selected = selectedItemId !== null && selectedItemId === itemKey;

            return (
              '<li class="fi-timeline-item">' +
              '<button type="button" class="fi-timeline-btn' +
              (selected ? " is-selected" : "") +
              '" data-fi-tl-open="' + esc(itemKey) + '">' +
              '<span class="fi-timeline-time">' + esc(timeStr) + "</span>" +
              '<span class="fi-timeline-rail" aria-hidden="true">' +
              '<span class="fi-timeline-dot ' + esc(getDotClass(it)) + '"></span>' +
              "</span>" +
              '<span class="fi-timeline-content">' +
              '<span class="fi-timeline-title">' + esc(it.titulo_pt || "") + "</span>" +
              '<span class="fi-timeline-meta">' + esc(subParts.join(" • ")) + "</span>" +
              "</span>" +
              "</button></li>"
            );
          })
          .join("");

        var remaining = filtered.length - visible.length;
        var moreHtml = remaining > 0
          ? '<button type="button" class="fi-timeline-more" data-fi-tl-more="true">Mostrar mais (' + remaining + ")</button>"
          : expanded && filtered.length > MOBILE_INITIAL_CAP && isMobileView()
          ? '<button type="button" class="fi-timeline-more" data-fi-tl-more="true">Mostrar menos</button>'
          : "";

        bodyHtml = '<ul class="fi-timeline-list">' + listHtml + "</ul>" + moreHtml;
      }

      slot.innerHTML =
        '<article class="fi-card fi-timeline-card" aria-label="Linha do Tempo">' +
        '<div class="fi-timeline-head">' +
        '<div class="fi-timeline-head__left">' +
        '<span class="fi-timeline-head__icon">' + FI.icon("timeline") + "</span>" +
        '<h2 class="fi-title-module">Linha do Tempo</h2>' +
        "</div>" + headRight +
        "</div>" +
        filterBarHtml +
        bodyHtml +
        "</article>";

      bindCardEvents();
    }

    function bindCardEvents() {
      var refreshBtn = slot.querySelector("[data-fi-tl-refresh]");
      if (refreshBtn) {
        refreshBtn.addEventListener("click", function () {
          load(true).then(function () {
            FI.toast("Linha do Tempo atualizada.", "success", 2200);
          });
        });
      }

      var clearBtns = slot.querySelectorAll("[data-fi-tl-clear]");
      for (var i = 0; i < clearBtns.length; i++) {
        clearBtns[i].addEventListener("click", function () {
          setFilterTerm("");
        });
      }

      var moreBtn = slot.querySelector("[data-fi-tl-more]");
      if (moreBtn) {
        moreBtn.addEventListener("click", function () {
          expanded = !expanded;
          FI.viewTransition(render);
        });
      }

      var openBtns = slot.querySelectorAll("[data-fi-tl-open]");
      for (var j = 0; j < openBtns.length; j++) {
        openBtns[j].addEventListener("click", function () {
          var key = this.getAttribute("data-fi-tl-open");
          var found = findItemByKey(key);
          if (found) {
            lastTriggerEl = this;
            openDrawer(found, key);
          }
        });
      }
    }

    function findItemByKey(key) {
      for (var i = 0; i < allItems.length; i++) {
        var k = String(allItems[i].id != null ? allItems[i].id : i);
        if (k === key) return allItems[i];
      }
      return null;
    }

    /* ---------------- Painel Lateral (Quick-Read Drawer) ---------------- */

    function copyText(text) {
      if (!text) return;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(
          function () {
            FI.toast("Link da fonte copiado!", "success", 2200);
          },
          function () {
            FI.toast("Não foi possível copiar o link.", "error", 3000);
          }
        );
        return;
      }
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;opacity:0;";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        FI.toast("Link da fonte copiado!", "success", 2200);
      } catch (_) {
        FI.toast("Não foi possível copiar o link.", "error", 3000);
      }
    }

    function openDrawer(item, itemKey) {
      selectedItemId = itemKey;
      var tipoMeta = FI.utils.getTipoMeta(item.tipo);
      var badges = '<span class="fi-badge ' + esc(tipoMeta.badge) + '">' + esc(tipoMeta.label) + "</span>";

      if (item.tipo === "mercado" && item.estagio_mercado && STAGE_LABELS[item.estagio_mercado]) {
        var st = STAGE_LABELS[item.estagio_mercado];
        badges += '<span class="fi-badge ' + esc(st.badge) + '">' + esc(st.label) + "</span>";
      }
      if (item.tipo === "lesao" && item.gravidade_medica && SEV_LABELS[item.gravidade_medica]) {
        var sv = SEV_LABELS[item.gravidade_medica];
        badges += '<span class="fi-badge ' + esc(sv.badge) + '">' + esc(sv.label) + "</span>";
      }
      if (item.liga) {
        badges += '<span class="fi-badge">' + esc(item.liga) + "</span>";
      }

      var refDate = item.published_at || item.created_at;
      var fullDate = FI.utils.formatDateTimeBR(refDate);
      var relDate = FI.utils.relativeTimeBR(refDate);
      var fontesCount = Number(item.fontes_count) || 1;
      var safeHref = FI.utils.safeUrl(item.link);

      var entidades = []
        .concat(Array.isArray(item.clubes) ? item.clubes : [])
        .concat(Array.isArray(item.atletas) ? item.atletas : []);

      var entitiesHtml = entidades.length
        ? '<div class="fi-drawer-entities">' +
          entidades
            .map(function (ent) {
              return (
                '<button type="button" class="fi-drawer-chip" data-fi-drawer-filter="' +
                esc(ent) + '" title="Filtrar Linha do Tempo por ' + esc(ent) + '">' +
                esc(ent) + "</button>"
              );
            })
            .join("") +
          "</div>"
        : "";

      var prazoHtml = item.tipo === "lesao" && item.prazo_retorno
        ? '<div class="fi-drawer-callout">' +
          FI.icon("calendar") +
          '<span>Prazo citado: <strong class="fi-mono">' + esc(item.prazo_retorno) + "</strong></span>" +
          "</div>"
        : "";

      var searchHint = entidades.length ? entidades[0] : (item.liga || "");

      drawer.innerHTML =
        '<div class="fi-drawer-panel">' +
        '<div class="fi-drawer-head">' +
        '<span class="fi-drawer-kicker">' + FI.icon("timeline", "fi-icon--badge") + "Leitura rápida</span>" +
        '<button type="button" class="fi-drawer-close" data-fi-drawer-close="true" aria-label="Fechar painel">' +
        FI.icon("close") +
        "</button></div>" +
        '<div class="fi-drawer-body">' +
        '<div class="fi-drawer-badges">' + badges + "</div>" +
        '<h2 id="fi-drawer-title" class="fi-drawer-title">' + esc(item.titulo_pt || "") + "</h2>" +
        '<div class="fi-drawer-dateline">' +
        (fullDate ? '<span class="fi-mono">' + esc(fullDate) + "</span>" : "") +
        (relDate ? "<span>" + esc(relDate) + "</span>" : "") +
        (fontesCount > 1 ? '<span class="fi-mono">' + fontesCount + " fontes</span>" : "") +
        "</div>" +
        '<p class="fi-drawer-summary">' +
        esc(item.resumo || "Resumo curto não disponível para este registro. Acesse a fonte original para leitura integral.") +
        "</p>" +
        prazoHtml +
        entitiesHtml +
        '<div class="fi-drawer-attribution">' +
        '<p class="fi-drawer-source-line">Fonte original: <strong>' + esc(item.fonte || "Portal internacional") + "</strong></p>" +
        (safeHref
          ? '<a class="fi-drawer-primary-btn" href="' + esc(safeHref) +
            '" target="_blank" rel="noopener noreferrer">' +
            "Ler matéria original " + FI.icon("arrow-up-right") +
            "</a>"
          : "") +
        '<div class="fi-drawer-secondary-row">' +
        '<button type="button" class="fi-drawer-sec-btn" data-fi-drawer-search="' + esc(searchHint) + '">' +
        FI.icon("search", "fi-icon--badge") + " Buscar ⌘K" +
        "</button>" +
        '<button type="button" class="fi-drawer-sec-btn" data-fi-drawer-copy="true"' +
        (safeHref ? "" : " disabled") + ">" +
        FI.icon("link", "fi-icon--badge") + " Copiar link" +
        "</button>" +
        "</div></div>" +
        "</div>" +
        '<div class="fi-drawer-foot">Resumo automático em PT-BR baseado em feed RSS público. O conteúdo completo pertence ao veículo original.</div>' +
        "</div>";

      drawer.setAttribute("aria-labelledby", "fi-drawer-title");

      if (!drawerOpen) {
        prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        drawerOpen = true;
      }

      backdrop.setAttribute("data-open", "true");
      backdrop.setAttribute("aria-hidden", "false");
      drawer.setAttribute("data-open", "true");
      drawer.setAttribute("aria-hidden", "false");

      // Atualiza estado selecionado na lista
      var btns = slot.querySelectorAll("[data-fi-tl-open]");
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle("is-selected", btns[i].getAttribute("data-fi-tl-open") === itemKey);
      }

      var closeBtn = drawer.querySelector("[data-fi-drawer-close]");
      if (closeBtn) {
        closeBtn.addEventListener("click", closeDrawer);
        setTimeout(function () {
          closeBtn.focus();
        }, 20);
      }

      var copyBtn = drawer.querySelector("[data-fi-drawer-copy]");
      if (copyBtn && safeHref) {
        copyBtn.addEventListener("click", function () {
          copyText(safeHref);
        });
      }

      var searchBtn = drawer.querySelector("[data-fi-drawer-search]");
      if (searchBtn) {
        searchBtn.addEventListener("click", function () {
          var q = this.getAttribute("data-fi-drawer-search") || "";
          closeDrawer();
          FI.events.emit("fi:search:open", { query: q, tab: "tudo" });
        });
      }

      var filterChips = drawer.querySelectorAll("[data-fi-drawer-filter]");
      for (var j = 0; j < filterChips.length; j++) {
        filterChips[j].addEventListener("click", function () {
          var ent = this.getAttribute("data-fi-drawer-filter") || "";
          closeDrawer();
          setFilterTerm(ent);
          FI.toast('Linha do Tempo filtrada por "' + ent + '"', "info", 2400);
        });
      }
    }

    function closeDrawer() {
      if (!drawerOpen) return;
      drawerOpen = false;
      selectedItemId = null;
      backdrop.setAttribute("data-open", "false");
      backdrop.setAttribute("aria-hidden", "true");
      drawer.setAttribute("data-open", "false");
      drawer.setAttribute("aria-hidden", "true");
      document.body.style.overflow = prevOverflow || "";

      var btns = slot.querySelectorAll("[data-fi-tl-open].is-selected");
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.remove("is-selected");
      }

      if (lastTriggerEl && typeof lastTriggerEl.focus === "function") {
        try {
          lastTriggerEl.focus();
        } catch (_) {
          /* noop */
        }
      }
    }

    backdrop.addEventListener("click", closeDrawer);

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && drawerOpen) {
        ev.preventDefault();
        closeDrawer();
      }
    });

    /* ---------------- Carregamento & Sincronizacao ---------------- */

    function load(force) {
      if (force) renderSkeleton();
      return FI.getBlock("timeline", { force: force === true }).then(function (res) {
        if (res && res.data) {
          allItems = Array.isArray(res.data.items) ? res.data.items : [];
          updatedAt = res.data.updated_at || null;
          stale = res.stale === true;

          // Mantem indicador da topbar sincronizado
          var count = Number(res.data.hoje_count);
          if (Number.isFinite(count)) {
            FI.state.activityCount = count;
            FI.state.activityUpdatedAt = updatedAt;
            FI.events.emit("fi:activity:update", {
              count: count,
              updatedAt: updatedAt,
              stale: stale,
            });
          }

          FI.viewTransition(render);
        } else {
          renderError();
        }
      });
    }

    FI.events.on("fi:filter:term", function (payload) {
      if (payload && payload.source === "timeline") return;
      expanded = false;
      FI.viewTransition(render);
    });

    renderSkeleton();
    return load(false);
  }

  global.FI.register("timeline", initTimeline);
})(window);
