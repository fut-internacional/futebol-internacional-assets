(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var NAV_ITEMS = [
    { id: "hero", label: "Início", short: "Início", icon: "home", target: "#fi-slot-hero" },
    { id: "giro", label: "Giro em 1 Minuto", short: "Giro", icon: "giro", target: "#fi-slot-giro" },
    { id: "mercado", label: "Termômetro do Mercado", short: "Mercado", icon: "mercado", target: "#fi-slot-mercado" },
    { id: "boletim", label: "Boletim Médico", short: "Boletim", icon: "boletim", target: "#fi-slot-boletim", mobile: false },
    { id: "timeline", label: "Linha do Tempo", short: "Tempo", icon: "timeline", target: "#fi-slot-timeline" },
    { id: "radar", label: "Radar em Alta", short: "Radar", icon: "radar", target: "#fi-slot-radar" },
  ];

  function isApplePlatform() {
    try {
      var p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
      return /mac|iphone|ipad|ipod/i.test(p);
    } catch (_) {
      return false;
    }
  }

  function resolveHref(item, isHome, blogUrl) {
    if (isHome) return item.target;
    if (item.id === "hero") return blogUrl + "/";
    return blogUrl + "/" + item.target;
  }

  function initNav(ctx) {
    var FI = ctx.FI;
    var isHome = ctx.pageType === "home";
    var blogUrl = ctx.config.blogUrl;
    var esc = FI.utils.escapeHtml;
    var shortcutLabel = isApplePlatform() ? "⌘K" : "Ctrl K";

    var railEl = document.getElementById("fi-nav-rail");
    var topbarEl = document.getElementById("fi-topbar");
    var mobileEl = document.getElementById("fi-nav-mobile");

    /* 1) Rail vertical fino (desktop) */
    if (railEl) {
      var railLinksHtml = NAV_ITEMS.map(function (item, idx) {
        var active = isHome && idx === 0;
        return (
          '<a class="fi-rail__btn' +
          (active ? " is-active" : "") +
          '" href="' +
          esc(resolveHref(item, isHome, blogUrl)) +
          '" data-fi-nav="' +
          esc(item.id) +
          '" data-tooltip="' +
          esc(item.label) +
          '" aria-label="' +
          esc(item.label) +
          '"' +
          (active ? ' aria-current="true"' : "") +
          ">" +
          FI.icon(item.icon, "fi-icon--nav") +
          "</a>"
        );
      }).join("");

      railEl.innerHTML =
        '<a class="fi-rail__brand" href="' +
        esc(isHome ? "#fi-slot-hero" : blogUrl + "/") +
        '" aria-label="Futebol Internacional — Início">FI</a>' +
        '<nav class="fi-rail__list" aria-label="Seções principais">' +
        railLinksHtml +
        "</nav>" +
        '<div class="fi-rail__footer">' +
        '<button type="button" class="fi-rail__btn" data-fi-open-search="true" data-tooltip="Buscar (' +
        esc(shortcutLabel) +
        ')" aria-label="Abrir busca (' +
        esc(shortcutLabel) +
        ')">' +
        FI.icon("search", "fi-icon--nav") +
        "</button></div>";
    }

    /* 2) Topbar flutuante */
    if (topbarEl) {
      topbarEl.classList.add("fi-overlay-surface");
      var countInitial = FI.state.activityCount;
      var pillText = formatActivityText(countInitial);

      topbarEl.innerHTML =
        '<a class="fi-topbar__brand" href="' +
        esc(blogUrl + "/") +
        '" aria-label="Futebol Internacional — Página inicial">' +
        '<span class="fi-live-dot" aria-hidden="true"></span>' +
        '<span class="fi-topbar__title">Futebol Internacional</span>' +
        "</a>" +
        '<div class="fi-topbar__actions">' +
        '<span id="fi-activity-pill" class="fi-activity-pill' +
        (Number.isFinite(countInitial) && countInitial > 0 ? " is-live" : "") +
        '" title="Atividade das ferramentas vivas">' +
        pillText +
        "</span>" +
        '<button id="fi-search-trigger" type="button" class="fi-search-trigger" aria-label="Buscar notícias, clubes e atletas (' +
        esc(shortcutLabel) +
        ')" aria-haspopup="dialog" aria-controls="fi-search-modal">' +
        FI.icon("search") +
        '<span class="fi-search-trigger__label">Buscar</span>' +
        '<span class="fi-kbd">' +
        esc(shortcutLabel) +
        "</span></button></div>";
    }

    /* 3) Barra inferior fixa (mobile — 5 itens) */
    if (mobileEl) {
      var mobItems = NAV_ITEMS.filter(function (item) {
        return item.mobile !== false;
      });
      mobileEl.innerHTML = mobItems
        .map(function (item, idx) {
          var active = isHome && idx === 0;
          return (
            '<a class="fi-mob-nav__btn' +
            (active ? " is-active" : "") +
            '" href="' +
            esc(resolveHref(item, isHome, blogUrl)) +
            '" data-fi-nav="' +
            esc(item.id) +
            '" aria-label="' +
            esc(item.label) +
            '"' +
            (active ? ' aria-current="true"' : "") +
            ">" +
            FI.icon(item.icon, "fi-icon--nav") +
            "<span>" +
            esc(item.short) +
            "</span></a>"
          );
        })
        .join("");
    }

    /* ---------------- Helpers de estado ---------------- */

    function formatActivityText(count) {
      if (Number.isFinite(count) && count > 0) {
        return (
          "<span>" +
          count +
          '</span><span class="fi-activity-pill__text-full">&nbsp;hoje</span>'
        );
      }
      return "<span>Ao vivo</span>";
    }

    function updateActivityPill(payload) {
      var pill = document.getElementById("fi-activity-pill");
      if (!pill || !payload) return;
      var count = Number(payload.count);
      pill.innerHTML = formatActivityText(count);
      if (Number.isFinite(count) && count > 0) {
        pill.classList.add("is-live");
      } else {
        pill.classList.remove("is-live");
      }
      if (payload.updatedAt) {
        var hhmm = FI.utils.formatTimeBR(payload.updatedAt);
        pill.setAttribute("title", "Última atualização às " + hhmm + " (Brasília)");
      }
    }

    function setActiveNav(id) {
      var links = document.querySelectorAll("[data-fi-nav]");
      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        var match = link.getAttribute("data-fi-nav") === id;
        if (match) {
          link.classList.add("is-active");
          link.setAttribute("aria-current", "true");
        } else {
          link.classList.remove("is-active");
          link.removeAttribute("aria-current");
        }
      }
    }

    /* ---------------- Eventos de busca e rolagem ---------------- */

    var triggerBtns = document.querySelectorAll("#fi-search-trigger, [data-fi-open-search]");
    for (var t = 0; t < triggerBtns.length; t++) {
      triggerBtns[t].addEventListener("click", function () {
        FI.events.emit("fi:search:open", {});
      });
      triggerBtns[t].addEventListener(
        "mouseenter",
        function () {
          FI.events.emit("fi:search:prefetch", {});
        },
        { once: true }
      );
      triggerBtns[t].addEventListener(
        "focus",
        function () {
          FI.events.emit("fi:search:prefetch", {});
        },
        { once: true }
      );
    }

    var lockSpyUntil = 0;
    if (isHome) {
      var navLinks = document.querySelectorAll("[data-fi-nav]");
      var reduceMotion = false;
      try {
        reduceMotion = global.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (_) {
        reduceMotion = false;
      }

      for (var n = 0; n < navLinks.length; n++) {
        navLinks[n].addEventListener("click", function (ev) {
          var id = this.getAttribute("data-fi-nav");
          var targetSel = this.getAttribute("href");
          if (!targetSel || targetSel.charAt(0) !== "#") return;
          var targetEl = document.querySelector(targetSel);
          if (!targetEl) return;
          ev.preventDefault();
          lockSpyUntil = Date.now() + 900;
          setActiveNav(id);
          targetEl.scrollIntoView({
            behavior: reduceMotion ? "auto" : "smooth",
            block: "start",
          });
          if (global.history && typeof global.history.replaceState === "function") {
            global.history.replaceState(null, "", targetSel);
          }
        });
      }

      // Scroll-spy leve via IntersectionObserver
      if (typeof IntersectionObserver === "function") {
        var visibleMap = {};
        var io = new IntersectionObserver(
          function (entries) {
            for (var i = 0; i < entries.length; i++) {
              var e = entries[i];
              var id = e.target.getAttribute("data-fi-spy");
              if (e.isIntersecting) {
                visibleMap[id] = e.intersectionRatio;
              } else {
                delete visibleMap[id];
              }
            }
            if (Date.now() < lockSpyUntil) return;
            for (var j = 0; j < NAV_ITEMS.length; j++) {
              var itemId = NAV_ITEMS[j].id;
              if (visibleMap[itemId]) {
                setActiveNav(itemId);
                break;
              }
            }
          },
          { rootMargin: "-20% 0px -55% 0px", threshold: [0.05, 0.25] }
        );

        for (var k = 0; k < NAV_ITEMS.length; k++) {
          var sectionEl = document.querySelector(NAV_ITEMS[k].target);
          if (sectionEl) {
            sectionEl.setAttribute("data-fi-spy", NAV_ITEMS[k].id);
            io.observe(sectionEl);
          }
        }
      }
    }

    FI.events.on("fi:activity:update", updateActivityPill);
  }

  global.FI.register("nav", initNav);
})(window);
