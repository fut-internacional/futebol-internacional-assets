(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var PERIODO_LABELS = {
    manha: "Manhã",
    tarde: "Tarde",
    noite: "Noite",
    madrugada: "Madrugada",
    atual: "Atualizado",
  };

  function formatPeriodo(raw) {
    if (!raw || typeof raw !== "string") return "";
    var key = raw.trim().toLowerCase();
    return PERIODO_LABELS[key] || raw.trim();
  }

  function initGiro(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-giro");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;

    function renderSkeleton() {
      slot.innerHTML =
        '<article class="fi-card fi-giro-card" aria-label="Giro em 1 Minuto">' +
        '<div class="fi-giro-head">' +
        '<div class="fi-giro-head__left">' +
        '<span class="fi-giro-head__icon">' + FI.icon("giro") + "</span>" +
        '<h2 class="fi-title-module">Giro em 1 Minuto</h2>' +
        "</div>" +
        "</div>" +
        '<div style="display:flex;flex-direction:column;gap:10px;padding-top:4px;">' +
        '<div class="fi-skeleton" style="height:36px;"></div>' +
        '<div class="fi-skeleton" style="height:36px;"></div>' +
        '<div class="fi-skeleton" style="height:36px;"></div>' +
        "</div>" +
        "</article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-card fi-giro-card" aria-label="Giro em 1 Minuto">' +
        '<div class="fi-giro-head">' +
        '<div class="fi-giro-head__left">' +
        '<span class="fi-giro-head__icon">' + FI.icon("giro") + "</span>" +
        '<h2 class="fi-title-module">Giro em 1 Minuto</h2>' +
        "</div>" +
        "</div>" +
        '<div class="fi-giro-state">' +
        '<p class="fi-text-ui fi-text-muted">Não foi possível carregar o Giro agora.</p>' +
        '<button type="button" class="fi-inset fi-inset--interactive fi-giro-retry" data-fi-giro-retry="true">Tentar novamente</button>' +
        "</div>" +
        "</article>";

      var btn = slot.querySelector("[data-fi-giro-retry]");
      if (btn) {
        btn.addEventListener("click", function () {
          load(true);
        });
      }
    }

    function renderData(data, stale) {
      var rawItems = data && Array.isArray(data.items) ? data.items : [];
      var items = rawItems.slice(0, 5);
      var periodoText = formatPeriodo(data && data.periodo);
      var hhmm = data && data.updated_at ? FI.utils.formatTimeBR(data.updated_at) : "";

      var tagsHtml = "";
      if (periodoText && periodoText !== "Atualizado") {
        tagsHtml += '<span class="fi-giro-meta-tag fi-giro-meta-tag--periodo">' + esc(periodoText) + "</span>";
      }
      if (hhmm && hhmm !== "--:--") {
        tagsHtml +=
          '<span class="fi-giro-meta-tag" title="' +
          esc(stale ? "Exibindo versão em cache local" : "Horário de Brasília") +
          '">' +
          esc(hhmm) +
          (stale ? " *" : "") +
          "</span>";
      }

      if (!items.length) {
        slot.innerHTML =
          '<article class="fi-card fi-giro-card" aria-label="Giro em 1 Minuto">' +
          '<div class="fi-giro-head">' +
          '<div class="fi-giro-head__left">' +
          '<span class="fi-giro-head__icon">' + FI.icon("giro") + "</span>" +
          '<h2 class="fi-title-module">Giro em 1 Minuto</h2>' +
          "</div>" +
          '<div class="fi-giro-head__right">' + tagsHtml + "</div>" +
          "</div>" +
          '<div class="fi-giro-state">' +
          '<p class="fi-text-ui fi-text-muted">Os principais fatos do dia aparecerão aqui assim que o resumo for publicado.</p>' +
          "</div>" +
          "</article>";
        return;
      }

      var listHtml = items
        .map(function (it, idx) {
          var ordem = Number.isFinite(Number(it.ordem)) ? Number(it.ordem) : idx + 1;
          var numStr = String(ordem).padStart(2, "0");
          var titulo = it.titulo ? String(it.titulo).trim() : "";
          if (!titulo) return "";
          var resumo = it.resumo ? String(it.resumo).trim() : "";
          var liga = it.liga ? String(it.liga).trim() : "";
          var href = it.link ? FI.utils.safeUrl(it.link) : null;

          var bodyHtml =
            '<span class="fi-giro-num">' + esc(numStr) + "</span>" +
            '<div class="fi-giro-content">' +
            '<p class="fi-giro-title">' + esc(titulo) + "</p>" +
            (resumo ? '<p class="fi-giro-summary">' + esc(resumo) + "</p>" : "") +
            (liga ? '<span class="fi-giro-liga">' + esc(liga) + "</span>" : "") +
            "</div>";

          if (href) {
            return (
              '<li class="fi-giro-item">' +
              '<a class="fi-giro-row fi-giro-row--link" href="' +
              esc(href) +
              '" target="_blank" rel="noopener noreferrer">' +
              bodyHtml +
              FI.icon("arrow-up-right", "fi-giro-arrow") +
              "</a></li>"
            );
          }

          return (
            '<li class="fi-giro-item">' +
            '<div class="fi-giro-row fi-giro-row--static">' +
            bodyHtml +
            "</div></li>"
          );
        })
        .join("");

      slot.innerHTML =
        '<article class="fi-card fi-giro-card" aria-label="Giro em 1 Minuto">' +
        '<div class="fi-giro-head">' +
        '<div class="fi-giro-head__left">' +
        '<span class="fi-giro-head__icon">' + FI.icon("giro") + "</span>" +
        '<h2 class="fi-title-module">Giro em 1 Minuto</h2>' +
        "</div>" +
        '<div class="fi-giro-head__right">' + tagsHtml + "</div>" +
        "</div>" +
        '<ol class="fi-giro-list">' + listHtml + "</ol>" +
        "</article>";
    }

    function load(force) {
      if (force) renderSkeleton();
      return FI.getBlock("giro", { force: force === true }).then(function (res) {
        if (res && res.data) {
          FI.viewTransition(function () {
            renderData(res.data, res.stale === true);
          });
        } else {
          renderError();
        }
      });
    }

    renderSkeleton();
    return load(false);
  }

  global.FI.register("giro", initGiro);
})(window);
