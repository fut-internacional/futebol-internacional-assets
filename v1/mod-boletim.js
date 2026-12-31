(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var SEV_META = {
    grave: {
      label: "Grave",
      rank: 3,
      badge: "fi-badge--grave",
      fill: "fi-meter__fill--grave",
      pct: 100,
    },
    moderada: {
      label: "Moderada",
      rank: 2,
      badge: "fi-badge--moderada",
      fill: "fi-meter__fill--moderada",
      pct: 60,
    },
    leve: {
      label: "Leve",
      rank: 1,
      badge: "fi-badge--leve",
      fill: "fi-meter__fill--leve",
      pct: 30,
    },
  };

  var UNKNOWN_SEV = {
    label: "Em avaliação",
    rank: 0,
    badge: "",
    fill: "fi-meter__fill--desconhecida",
    pct: 18,
  };

  var MOBILE_INITIAL_CAP = 5;
  var DESKTOP_INITIAL_CAP = 18;

  function initBoletim(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-boletim");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;

    var allItems = [];
    var counts = { grave: 0, moderada: 0, leve: 0 };
    var updatedAt = null;
    var stale = false;
    var activeSev = "todos";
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
        '<div class="fi-boletim-head">' +
        '<div class="fi-boletim-head__left">' +
        '<span class="fi-boletim-head__icon">' + FI.icon("boletim", "fi-icon--boletim") + "</span>" +
        '<h2 class="fi-title-module">Boletim Médico</h2>' +
        "</div>" +
        (updatedHtml || "") +
        "</div>"
      );
    }

    function renderSkeleton() {
      slot.innerHTML =
        '<article class="fi-card fi-card--boletim fi-boletim-card" aria-label="Boletim Médico">' +
        renderHead("") +
        '<div class="fi-boletim-body">' +
        '<div class="fi-skeleton" style="height:26px;width:65%;"></div>' +
        '<div class="fi-boletim-skeleton-list" aria-hidden="true">' +
        '<div class="fi-skeleton" style="height:78px;"></div>' +
        '<div class="fi-skeleton" style="height:78px;"></div>' +
        '<div class="fi-skeleton" style="height:78px;"></div>' +
        "</div>" +
        "</div>" +
        "</article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-card fi-card--boletim fi-boletim-card" aria-label="Boletim Médico">' +
        renderHead("") +
        '<div class="fi-boletim-body">' +
        '<div class="fi-boletim-state">' +
        '<p class="fi-text-ui fi-text-muted">Não foi possível carregar o boletim médico agora.</p>' +
        '<button type="button" class="fi-boletim-retry" data-fi-boletim-retry="true">Tentar novamente</button>' +
        "</div>" +
        "</div>" +
        "</article>";

      var btn = slot.querySelector("[data-fi-boletim-retry]");
      if (btn) {
        btn.addEventListener("click", function () {
          load(true);
        });
      }
    }

    function sortBySeverityAndDate(list) {
      return list.slice().sort(function (a, b) {
        var ra = (SEV_META[a.gravidade_medica] || UNKNOWN_SEV).rank;
        var rb = (SEV_META[b.gravidade_medica] || UNKNOWN_SEV).rank;
        if (rb !== ra) return rb - ra;
        var da = a.published_at || a.created_at || "";
        var db = b.published_at || b.created_at || "";
        return da < db ? 1 : da > db ? -1 : 0;
      });
    }

    function computeCounts(items) {
      var out = {
        grave: Number(counts.grave) || 0,
        moderada: Number(counts.moderada) || 0,
        leve: Number(counts.leve) || 0,
      };
      if (out.grave === 0 && out.moderada === 0 && out.leve === 0 && items.length) {
        for (var i = 0; i < items.length; i++) {
          var g = items[i].gravidade_medica;
          if (g && Object.prototype.hasOwnProperty.call(out, g)) out[g]++;
        }
      }
      return out;
    }

    function render() {
      var hhmm = updatedAt ? FI.utils.formatTimeBR(updatedAt) : "";
      var updatedHtml = hhmm && hhmm !== "--:--"
        ? '<time class="fi-boletim-updated" datetime="' +
          esc(updatedAt) +
          '" title="' +
          esc(stale ? "Cache local" : "Horário de Brasília") + '">' +
          esc(hhmm) + (stale ? " *" : "") + "</time>"
        : "";

      if (!allItems.length) {
        slot.innerHTML =
          '<article class="fi-card fi-card--boletim fi-boletim-card" aria-label="Boletim Médico">' +
          renderHead(updatedHtml) +
          '<div class="fi-boletim-body">' +
          '<div class="fi-boletim-state">' +
          '<p class="fi-text-ui fi-text-muted">Nenhum desfalque ou lesão registrado no momento. Os alertas médicos aparecerão aqui automaticamente.</p>' +
          "</div>" +
          "</div>" +
          "</article>";
        return;
      }

      var c = computeCounts(allItems);
      var tabs = [
        { key: "todos", label: "Todos", n: allItems.length },
        { key: "grave", label: "Grave", n: c.grave },
        { key: "moderada", label: "Moderada", n: c.moderada },
        { key: "leve", label: "Leve", n: c.leve },
      ];

      var tabsHtml =
        '<div class="fi-boletim-tabs" role="tablist" aria-label="Filtrar desfalques por gravidade">' +
        tabs
          .map(function (t) {
            var active = activeSev === t.key;
            return (
              '<button type="button" role="tab" class="fi-boletim-tab' +
              (active ? " is-active" : "") +
              '" data-fi-sev="' + esc(t.key) +
              '" aria-selected="' + (active ? "true" : "false") + '">' +
              "<span>" + esc(t.label) + "</span>" +
              '<span class="fi-boletim-tab__count">' + t.n + "</span>" +
              "</button>"
            );
          })
          .join("") +
        "</div>";

      var sorted = sortBySeverityAndDate(allItems);
      var filtered = activeSev === "todos"
        ? sorted
        : sorted.filter(function (it) {
            return it.gravidade_medica === activeSev;
          });

      var initialCap = isMobileView() ? MOBILE_INITIAL_CAP : DESKTOP_INITIAL_CAP;
      var cap = expanded ? filtered.length : initialCap;
      var visible = filtered.slice(0, cap);

      var bodyHtml = "";
      if (!filtered.length) {
        bodyHtml =
          '<div class="fi-boletim-state">' +
          '<p class="fi-text-ui fi-text-muted">Nenhum registro para esse nível de gravidade.</p>' +
          '<button type="button" class="fi-boletim-retry" data-fi-boletim-reset="true">Ver todos</button>' +
          "</div>";
      } else {
        var itemsHtml = visible
          .map(function (it) {
            var sevKey = Object.prototype.hasOwnProperty.call(SEV_META, it.gravidade_medica)
              ? it.gravidade_medica
              : "";
            var meta = sevKey ? SEV_META[sevKey] : UNKNOWN_SEV;
            var itemClass = "fi-boletim-item" + (sevKey ? " fi-boletim-item--" + sevKey : "");
            var badgeClass = "fi-badge" + (meta.badge ? " " + esc(meta.badge) : "");

            var atletas = Array.isArray(it.atletas) ? it.atletas : [];
            var clubes = Array.isArray(it.clubes) ? it.clubes : [];
            var entityParts = [];
            if (atletas.length) entityParts.push(atletas[0]);
            if (clubes.length) entityParts.push(clubes[0]);
            var entityLabel = entityParts.length
              ? entityParts.join(" • ")
              : (it.liga || "Desfalque");

            var href = FI.utils.safeUrl(it.link);
            var titleHtml = href
              ? '<a class="fi-boletim-link" href="' + esc(href) +
                '" target="_blank" rel="noopener noreferrer">' +
                '<p class="fi-boletim-title">' + esc(it.titulo_pt || "") + "</p>" +
                FI.icon("arrow-up-right", "fi-boletim-arrow") +
                "</a>"
              : '<p class="fi-boletim-title">' + esc(it.titulo_pt || "") + "</p>";

            var prazo = it.prazo_retorno ? String(it.prazo_retorno).trim() : "";
            var timeRaw = it.published_at || it.created_at || "";
            var timeStr = timeRaw ? FI.utils.formatTimeBR(timeRaw) : "";

            return (
              '<article class="' + itemClass + '">' +
              '<div class="fi-boletim-item__top">' +
              '<span class="fi-boletim-entity">' + esc(entityLabel) + "</span>" +
              '<span class="' + badgeClass + '">' + esc(meta.label) + "</span>" +
              "</div>" +
              titleHtml +
              '<div class="fi-boletim-meter-wrap">' +
              '<div class="fi-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + meta.pct +
              '" aria-label="Gravidade: ' + esc(meta.label) + '">' +
              '<span class="fi-meter__fill ' + esc(meta.fill) + '"></span>' +
              "</div></div>" +
              '<div class="fi-boletim-meta">' +
              '<div class="fi-boletim-meta__left">' +
              (prazo
                ? '<span class="fi-boletim-prazo">' + FI.icon("calendar", "fi-icon--badge") + esc(prazo) + "</span>"
                : "") +
              (it.fonte ? "<span>" + esc(it.fonte) + "</span>" : "") +
              "</div>" +
              (timeStr && timeStr !== "--:--"
                ? '<time class="fi-mono fi-boletim-time" datetime="' + esc(timeRaw) + '">' + esc(timeStr) + "</time>"
                : "") +
              "</div>" +
              "</article>"
            );
          })
          .join("");

        var remaining = filtered.length - visible.length;
        var moreHtml = remaining > 0
          ? '<button type="button" class="fi-boletim-more" data-fi-boletim-more="true">Mostrar mais (' + remaining + ")</button>"
          : expanded && filtered.length > initialCap
          ? '<button type="button" class="fi-boletim-more" data-fi-boletim-more="true">Mostrar menos</button>'
          : "";

        bodyHtml = '<div class="fi-boletim-list">' + itemsHtml + "</div>" + moreHtml;
      }

      slot.innerHTML =
        '<article class="fi-card fi-card--boletim fi-boletim-card" aria-label="Boletim Médico">' +
        renderHead(updatedHtml) +
        '<div class="fi-boletim-body">' +
        tabsHtml +
        bodyHtml +
        "</div>" +
        "</article>";

      bindEvents();
    }

    function bindEvents() {
      var sevBtns = slot.querySelectorAll("[data-fi-sev]");
      for (var i = 0; i < sevBtns.length; i++) {
        sevBtns[i].addEventListener("click", function () {
          activeSev = this.getAttribute("data-fi-sev") || "todos";
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var resetBtn = slot.querySelector("[data-fi-boletim-reset]");
      if (resetBtn) {
        resetBtn.addEventListener("click", function () {
          activeSev = "todos";
          expanded = false;
          FI.viewTransition(render);
        });
      }

      var moreBtn = slot.querySelector("[data-fi-boletim-more]");
      if (moreBtn) {
        moreBtn.addEventListener("click", function () {
          expanded = !expanded;
          FI.viewTransition(render);
        });
      }
    }

    function load(force) {
      if (force) renderSkeleton();
      return FI.getBlock("boletim", { force: force === true }).then(function (res) {
        if (res && res.data) {
          allItems = Array.isArray(res.data.items) ? res.data.items : [];
          counts = res.data.counts && typeof res.data.counts === "object"
            ? res.data.counts
            : { grave: 0, moderada: 0, leve: 0 };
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

  global.FI.register("boletim", initBoletim);
})(window);
