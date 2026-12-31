(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var STAGE_META = {
    rumor: { label: "Rumor", badge: "fi-badge--rumor" },
    negociacao: { label: "Negociação", badge: "fi-badge--negociacao" },
    fechado: { label: "Fechado", badge: "fi-badge--fechado" },
  };

  var MOBILE_INITIAL_CAP = 6;
  var DESKTOP_INITIAL_CAP = 20;

  function initMercado(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-mercado");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;
    var norm = FI.utils.normalizeText;

    var allItems = [];
    var counts = { rumor: 0, negociacao: 0, fechado: 0 };
    var updatedAt = null;
    var stale = false;

    var activeStage = "todos";
    var activeLiga = "";
    var activeClube = "";
    var expanded = false;

    function isMobileView() {
      try {
        return global.matchMedia("(max-width: 1023px)").matches;
      } catch (_) {
        return false;
      }
    }

    function renderHead(updatedHtml) {
      return (
        '<div class="fi-mercado-head">' +
        '<div class="fi-mercado-head__left">' +
        '<span class="fi-mercado-head__icon">' + FI.icon("mercado") + "</span>" +
        '<h2 class="fi-title-module">Termômetro do Mercado</h2>' +
        "</div>" +
        (updatedHtml || "") +
        "</div>"
      );
    }

    function renderSkeleton() {
      slot.innerHTML =
        '<article class="fi-card fi-mercado-card" aria-label="Termômetro do Mercado">' +
        renderHead("") +
        '<div class="fi-mercado-body">' +
        '<div class="fi-skeleton" style="height:28px;width:72%;"></div>' +
        '<div class="fi-mercado-skeleton-list" aria-hidden="true">' +
        '<div class="fi-skeleton" style="height:82px;"></div>' +
        '<div class="fi-skeleton" style="height:82px;"></div>' +
        '<div class="fi-skeleton" style="height:82px;"></div>' +
        "</div>" +
        "</div>" +
        "</article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-card fi-mercado-card" aria-label="Termômetro do Mercado">' +
        renderHead("") +
        '<div class="fi-mercado-body">' +
        '<div class="fi-mercado-state">' +
        '<p class="fi-text-ui fi-text-muted">Não foi possível carregar as movimentações do mercado agora.</p>' +
        '<button type="button" class="fi-mercado-retry" data-fi-mercado-retry="true">Tentar novamente</button>' +
        "</div>" +
        "</div>" +
        "</article>";

      var btn = slot.querySelector("[data-fi-mercado-retry]");
      if (btn) {
        btn.addEventListener("click", function () {
          load(true);
        });
      }
    }

    function extractUnique(items, getter) {
      var map = new Map();
      for (var i = 0; i < items.length; i++) {
        var vals = getter(items[i]);
        for (var j = 0; j < vals.length; j++) {
          var v = String(vals[j] || "").trim();
          if (!v) continue;
          var k = norm(v);
          if (k && !map.has(k)) map.set(k, v);
        }
      }
      return Array.from(map.values()).sort(function (a, b) {
        return a.localeCompare(b, "pt-BR");
      });
    }

    function computeCounts(items) {
      var out = {
        rumor: Number(counts.rumor) || 0,
        negociacao: Number(counts.negociacao) || 0,
        fechado: Number(counts.fechado) || 0,
      };
      if (out.rumor === 0 && out.negociacao === 0 && out.fechado === 0 && items.length) {
        for (var i = 0; i < items.length; i++) {
          var st = items[i].estagio_mercado;
          if (st && Object.prototype.hasOwnProperty.call(out, st)) out[st]++;
        }
      }
      return out;
    }

    function getFilteredItems() {
      var ligaNorm = norm(activeLiga);
      var clubeNorm = norm(activeClube);

      return allItems.filter(function (it) {
        if (activeStage !== "todos" && it.estagio_mercado !== activeStage) return false;
        if (ligaNorm && norm(it.liga || "") !== ligaNorm) return false;
        if (clubeNorm) {
          var clubes = Array.isArray(it.clubes) ? it.clubes : [];
          var hasClube = clubes.some(function (c) {
            return norm(c) === clubeNorm;
          });
          if (!hasClube) return false;
        }
        return true;
      });
    }

    function hasActiveFilters() {
      return activeStage !== "todos" || activeLiga !== "" || activeClube !== "";
    }

    function render() {
      var hhmm = updatedAt ? FI.utils.formatTimeBR(updatedAt) : "";
      var updatedHtml = hhmm && hhmm !== "--:--"
        ? '<time class="fi-mercado-updated" datetime="' +
          esc(updatedAt) +
          '" title="' +
          esc(stale ? "Cache local" : "Horário de Brasília") + '">' +
          esc(hhmm) + (stale ? " *" : "") + "</time>"
        : "";

      if (!allItems.length) {
        slot.innerHTML =
          '<article class="fi-card fi-mercado-card" aria-label="Termômetro do Mercado">' +
          renderHead(updatedHtml) +
          '<div class="fi-mercado-body">' +
          '<div class="fi-mercado-state">' +
          '<p class="fi-text-ui fi-text-muted">Nenhuma transferência registrada ainda. Rumores, negociações e acertos fechados entrarão aqui automaticamente.</p>' +
          "</div>" +
          "</div>" +
          "</article>";
        return;
      }

      var c = computeCounts(allItems);
      var ligas = extractUnique(allItems, function (it) {
        return it.liga ? [it.liga] : [];
      });
      var clubes = extractUnique(allItems, function (it) {
        return Array.isArray(it.clubes) ? it.clubes : [];
      });

      var tabs = [
        { key: "todos", label: "Todos", n: allItems.length },
        { key: "rumor", label: "Rumor", n: c.rumor },
        { key: "negociacao", label: "Negociação", n: c.negociacao },
        { key: "fechado", label: "Fechado", n: c.fechado },
      ];

      var tabsHtml =
        '<div class="fi-mercado-tabs" role="tablist" aria-label="Filtrar transferências por estágio">' +
        tabs
          .map(function (t) {
            var active = activeStage === t.key;
            return (
              '<button type="button" role="tab" class="fi-mercado-tab' +
              (active ? " is-active" : "") +
              '" data-fi-stage="' + esc(t.key) +
              '" aria-selected="' + (active ? "true" : "false") + '">' +
              "<span>" + esc(t.label) + "</span>" +
              '<span class="fi-mercado-tab__count">' + t.n + "</span>" +
              "</button>"
            );
          })
          .join("") +
        "</div>";

      var filtersHtml = "";
      if (ligas.length || clubes.length || hasActiveFilters()) {
        var ligaOpts =
          '<option value="">Todas as ligas</option>' +
          ligas
            .map(function (lg) {
              return (
                '<option value="' + esc(lg) + '"' +
                (norm(lg) === norm(activeLiga) ? " selected" : "") + ">" +
                esc(lg) + "</option>"
              );
            })
            .join("");

        var clubeOpts =
          '<option value="">Todos os clubes</option>' +
          clubes
            .map(function (cl) {
              return (
                '<option value="' + esc(cl) + '"' +
                (norm(cl) === norm(activeClube) ? " selected" : "") + ">" +
                esc(cl) + "</option>"
              );
            })
            .join("");

        filtersHtml =
          '<div class="fi-mercado-filters">' +
          '<select class="fi-mercado-select" data-fi-mercado-liga="true" aria-label="Filtrar por liga">' +
          ligaOpts + "</select>" +
          '<select class="fi-mercado-select" data-fi-mercado-clube="true" aria-label="Filtrar por clube">' +
          clubeOpts + "</select>" +
          (hasActiveFilters()
            ? '<button type="button" class="fi-mercado-clear" data-fi-mercado-clear="true">Limpar filtros</button>'
            : "") +
          "</div>";
      }

      var filtered = getFilteredItems();
      var initialCap = isMobileView() ? MOBILE_INITIAL_CAP : DESKTOP_INITIAL_CAP;
      var cap = expanded ? filtered.length : initialCap;
      var visible = filtered.slice(0, cap);

      var bodyHtml = "";
      if (!filtered.length) {
        bodyHtml =
          '<div class="fi-mercado-state">' +
          '<p class="fi-text-ui fi-text-muted">Nenhuma movimentação encontrada para os filtros selecionados.</p>' +
          '<button type="button" class="fi-mercado-retry" data-fi-mercado-clear="true">Limpar filtros</button>' +
          "</div>";
      } else {
        var listItemsHtml = visible
          .map(function (it) {
            var stageKey = Object.prototype.hasOwnProperty.call(STAGE_META, it.estagio_mercado)
              ? it.estagio_mercado
              : "";
            var stMeta = stageKey ? STAGE_META[stageKey] : { label: "Mercado", badge: "fi-badge--mercado" };
            var itemClass = "fi-mercado-item" + (stageKey ? " fi-mercado-item--" + stageKey : "");
            var href = FI.utils.safeUrl(it.link);
            var timeRaw = it.published_at || it.created_at || "";
            var timeStr = timeRaw ? FI.utils.formatTimeBR(timeRaw) : "";
            var itemClubes = Array.isArray(it.clubes) ? it.clubes.slice(0, 2) : [];
            var fontesCount = Number(it.fontes_count) || 1;

            var titleHtml = href
              ? '<a class="fi-mercado-item__link" href="' + esc(href) +
                '" target="_blank" rel="noopener noreferrer">' +
                '<p class="fi-mercado-item__title">' + esc(it.titulo_pt || "") + "</p>" +
                FI.icon("arrow-up-right", "fi-mercado-item__arrow") +
                "</a>"
              : '<p class="fi-mercado-item__title">' + esc(it.titulo_pt || "") + "</p>";

            var clubesHtml = itemClubes
              .map(function (cl) {
                var isClubActive = activeClube && norm(activeClube) === norm(cl);
                return (
                  '<button type="button" class="fi-mercado-club-chip' +
                  (isClubActive ? " is-active" : "") +
                  '" data-fi-club-chip="' + esc(cl) +
                  '" aria-pressed="' + (isClubActive ? "true" : "false") +
                  '" title="Filtrar por ' + esc(cl) + '">' +
                  esc(cl) + "</button>"
                );
              })
              .join("");

            return (
              '<article class="' + itemClass + '">' +
              '<div class="fi-mercado-item__top">' +
              '<span class="fi-badge ' + esc(stMeta.badge) + '">' + esc(stMeta.label) + "</span>" +
              (timeStr && timeStr !== "--:--"
                ? '<time class="fi-mono fi-mercado-item__time" datetime="' + esc(timeRaw) + '">' + esc(timeStr) + "</time>"
                : "") +
              "</div>" +
              titleHtml +
              (it.resumo ? '<p class="fi-mercado-item__summary">' + esc(it.resumo) + "</p>" : "") +
              '<div class="fi-mercado-item__meta">' +
              (it.liga ? "<span>" + esc(it.liga) + "</span>" : "") +
              clubesHtml +
              (it.fonte ? "<span>" + esc(it.fonte) + "</span>" : "") +
              (fontesCount > 1 ? '<span class="fi-mono">' + fontesCount + " fontes</span>" : "") +
              "</div>" +
              "</article>"
            );
          })
          .join("");

        var remaining = filtered.length - visible.length;
        var moreHtml = remaining > 0
          ? '<button type="button" class="fi-mercado-more" data-fi-mercado-more="true">Mostrar mais (' + remaining + ")</button>"
          : expanded && filtered.length > initialCap
          ? '<button type="button" class="fi-mercado-more" data-fi-mercado-more="true">Mostrar menos</button>'
          : "";

        bodyHtml = '<div class="fi-mercado-list">' + listItemsHtml + "</div>" + moreHtml;
      }

      slot.innerHTML =
        '<article class="fi-card fi-mercado-card" aria-label="Termômetro do Mercado">' +
        renderHead(updatedHtml) +
        '<div class="fi-mercado-body">' +
        tabsHtml +
        filtersHtml +
        bodyHtml +
        "</div>" +
        "</article>";

      bindEvents();
    }

    function bindEvents() {
      var stageBtns = slot.querySelectorAll("[data-fi-stage]");
      for (var i = 0; i < stageBtns.length; i++) {
        stageBtns[i].addEventListener("click", function () {
          activeStage = this.getAttribute("data-fi-stage") || "todos";
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var ligaSel = slot.querySelector("[data-fi-mercado-liga]");
      if (ligaSel) {
        ligaSel.addEventListener("change", function () {
          activeLiga = this.value || "";
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var clubeSel = slot.querySelector("[data-fi-mercado-clube]");
      if (clubeSel) {
        clubeSel.addEventListener("change", function () {
          activeClube = this.value || "";
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var clubChips = slot.querySelectorAll("[data-fi-club-chip]");
      for (var j = 0; j < clubChips.length; j++) {
        clubChips[j].addEventListener("click", function () {
          var cl = this.getAttribute("data-fi-club-chip") || "";
          activeClube = norm(activeClube) === norm(cl) ? "" : cl;
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var clearBtns = slot.querySelectorAll("[data-fi-mercado-clear]");
      for (var k = 0; k < clearBtns.length; k++) {
        clearBtns[k].addEventListener("click", function () {
          activeStage = "todos";
          activeLiga = "";
          activeClube = "";
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var moreBtn = slot.querySelector("[data-fi-mercado-more]");
      if (moreBtn) {
        moreBtn.addEventListener("click", function () {
          expanded = !expanded;
          FI.viewTransition(render);
        });
      }
    }

    function load(force) {
      if (force) renderSkeleton();
      return FI.getBlock("mercado", { force: force === true }).then(function (res) {
        if (res && res.data) {
          allItems = Array.isArray(res.data.items) ? res.data.items : [];
          counts = res.data.counts && typeof res.data.counts === "object"
            ? res.data.counts
            : { rumor: 0, negociacao: 0, fechado: 0 };
          updatedAt = res.data.updated_at || null;
          stale = res.stale === true;
          FI.viewTransition(render);
        } else {
          renderError();
        }
      });
    }

    renderSkeleton();
    return load(false);
  }

  global.FI.register("mercado", initMercado);
})(window);
