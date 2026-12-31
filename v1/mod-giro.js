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

    function renderHead(tagsHtml) {
      return (
        '<div class="fi-giro-head">' +
        '<div class="fi-giro-head__left">' +
        '<span class="fi-giro-head__icon">' + FI.icon("giro") + "</span>" +
        '<h2 class="fi-title-module">Giro em 1 Minuto</h2>' +
        "</div>" +
        (tagsHtml ? '<div class="fi-giro-head__right">' + tagsHtml + "</div>" : "") +
        "</div>"
      );
    }

    function renderSkeleton() {
      var cells = "";
      for (var i = 0; i < 5; i++) {
        cells +=
          '<li class="fi-giro-item' +
          (i >= 3 ? " fi-giro-skeleton-extra" : "") +
          '">' +
          '<div class="fi-giro-skeleton-cell">' +
          '<div class="fi-skeleton" style="height:12px;width:54px;"></div>' +
          '<div class="fi-skeleton" style="height:16px;width:92%;"></div>' +
          '<div class="fi-skeleton" style="height:14px;width:72%;"></div>' +
          "</div></li>";
      }

      slot.innerHTML =
        '<article class="fi-card fi-giro-card" aria-label="Giro em 1 Minuto">' +
        renderHead("") +
        '<div class="fi-giro-body">' +
        '<ul class="fi-giro-list" aria-hidden="true">' + cells + "</ul>" +
        "</div>" +
        "</article>";
    }

    function renderError() {
      slot.innerHTML =
        '<article class="fi-card fi-giro-card" aria-label="Giro em 1 Minuto">' +
        renderHead("") +
        '<div class="fi-giro-state">' +
        '<p class="fi-text-ui fi-text-muted">Não foi possível carregar o Giro agora.</p>' +
        '<button type="button" class="fi-giro-retry" data-fi-giro-retry="true">Tentar novamente</button>' +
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
      var updatedAt = data && data.updated_at ? String(data.updated_at) : "";
      var hhmm = updatedAt ? FI.utils.formatTimeBR(updatedAt) : "";

      var tagsHtml = "";
      if (periodoText && periodoText !== "Atualizado") {
        tagsHtml += '<span class="fi-giro-meta-tag fi-giro-meta-tag--periodo">' + esc(periodoText) + "</span>";
      }
      if (hhmm && hhmm !== "--:--") {
        tagsHtml +=
          '<time class="fi-giro-meta-tag" datetime="' +
          esc(updatedAt) +
          '" title="' +
          esc(stale ? "Exibindo versão em cache local" : "Horário de Brasília") +
          '">' +
          esc(hhmm) +
          (stale ? " *" : "") +
          "</time>";
      }

      if (!items.length) {
        slot.innerHTML =
          '<article class="fi-card fi-giro-card" aria-label="Giro em 1 Minuto">' +
          renderHead(tagsHtml) +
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

          var topHtml =
            '<div class="fi-giro-row__top">' +
            '<div class="fi-giro-row__meta">' +
            '<span class="fi-giro-num">' + esc(numStr) + "</span>" +
            (liga ? '<span class="fi-giro-liga">' + esc(liga) + "</span>" : "") +
            "</div>" +
            (href ? FI.icon("arrow-up-right", "fi-giro-arrow") : "") +
            "</div>";

          var bodyHtml =
            topHtml +
            '<div class="fi-giro-content">' +
            '<p class="fi-giro-title">' + esc(titulo) + "</p>" +
            (resumo ? '<p class="fi-giro-summary">' + esc(resumo) + "</p>" : "") +
            "</div>";

          if (href) {
            return (
              '<li class="fi-giro-item">' +
              '<a class="fi-giro-row fi-giro-row--link" href="' +
              esc(href) +
              '" target="_blank" rel="noopener noreferrer">' +
              bodyHtml +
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
        renderHead(tagsHtml) +
        '<div class="fi-giro-body">' +
        '<ol class="fi-giro-list">' + listHtml + "</ol>" +
        "</div>" +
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
