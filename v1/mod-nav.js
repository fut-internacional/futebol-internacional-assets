(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var NAV_ITEMS = [
    { id: "hero", label: "Início", short: "Início", icon: "home", target: "#fi-slot-hero", cat: "ligas" },
    { id: "giro", label: "Giro em 1 Minuto", short: "Giro", icon: "giro", target: "#fi-slot-giro", cat: "bastidores" },
    { id: "mercado", label: "Termômetro do Mercado", short: "Mercado", icon: "mercado", target: "#fi-slot-mercado", cat: "mercado" },
    { id: "boletim", label: "Boletim Médico", short: "Boletim", icon: "boletim", target: "#fi-slot-boletim", cat: "boletim" },
    { id: "timeline", label: "Linha do Tempo", short: "Tempo", icon: "timeline", target: "#fi-slot-timeline", cat: "ligas" },
    { id: "radar", label: "Radar em Alta", short: "Radar", icon: "radar", target: "#fi-slot-radar", cat: "champions" },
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

  function findInitialActiveId(isHome) {
    if (!isHome) return "";
    var hash = (global.location && global.location.hash) || "";
    if (hash) {
      for (var i = 0; i < NAV_ITEMS.length; i++) {
        if (NAV_ITEMS[i].target === hash) return NAV_ITEMS[i].id;
      }
    }
    return NAV_ITEMS[0].id;
  }

  function initNav(ctx) {
    var FI = ctx.FI;
    var isHome = ctx.pageType === "home";
    var blogUrl = ctx.config.blogUrl;
    var esc = FI.utils.escapeHtml;
    var shortcutLabel = isApplePlatform() ? "⌘K" : "Ctrl K";
    var initialActiveId = findInitialActiveId(isHome);

    var railEl = document.getElementById("fi-nav-rail");
    var topbarEl = document.getElementById("fi-topbar");
    var mobileEl = document.getElementById("fi-nav-mobile");

    /* Rail lateral removido no layout horizontal claro */
    if (railEl) {
      railEl.innerHTML = "";
    }

    /* 1) Topbar horizontal editorial (desktop e mobile) */
    if (topbarEl) {
      topbarEl.classList.remove("fi-overlay-surface");
      var countInitial = FI.state.activityCount;
      var pillText = formatActivityText(countInitial);

      var desktopLinksHtml = NAV_ITEMS.map(function (item) {
        var active = isHome && item.id === initialActiveId;
        var catClass = "fi-topnav__link--" + esc(item.cat || "ligas");
        return (
          '<a class="fi-topnav__link ' +
          catClass +
          (active ? " is-active" : "") +
          '" href="' +
          esc(resolveHref(item, isHome, blogUrl)) +
          '" data-fi-nav="' +
          esc(item.id) +
          '" data-fi-cat="' +
          esc(item.cat || "ligas") +
          '" title="' +
          esc(item.label) +
          '" aria-label="' +
          esc(item.label) +
          '"' +
          (active ? ' aria-current="true"' : "") +
          ">" +
          esc(item.short) +
          "</a>"
        );
      }).join("");

      topbarEl.innerHTML =
        '<div class="fi-topbar__inner">' +
        '<a class="fi-topbar__brand" href="' +
        esc(blogUrl + "/") +
        '" aria-label="Futebol Internacional — Página inicial">' +
        '<span class="fi-topbar__mark" aria-hidden="true">FI</span>' +
        '<span class="fi-topbar__title">Futebol Internacional</span>' +
        "</a>" +
        '<nav class="fi-topbar__nav" aria-label="Seções principais">' +
        desktopLinksHtml +
        "</nav>" +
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
        "</span></button></div></div>";
    }

    /* 2) Faixa horizontal rolavel de editorias (mobile) */
    if (mobileEl) {
      mobileEl.innerHTML = NAV_ITEMS.map(function (item) {
        var active = isHome && item.id === initialActiveId;
        var catClass = "fi-mob-nav__btn--" + esc(item.cat || "ligas");
        return (
          '<a class="fi-mob-nav__btn ' +
          catClass +
          (active ? " is-active" : "") +
          '" href="' +
          esc(resolveHref(item, isHome, blogUrl)) +
          '" data-fi-nav="' +
          esc(item.id) +
          '" data-fi-cat="' +
          esc(item.cat || "ligas") +
          '" aria-label="' +
          esc(item.label) +
          '"' +
          (active ? ' aria-current="true"' : "") +
          ">" +
          FI.icon(item.icon, "fi-icon--badge") +
          "<span>" +
          esc(item.short) +
          "</span></a>"
        );
      }).join("");
    }

    /* ---------------- Helpers de estado ---------------- */

    function formatActivityText(count) {
      var dot = '<span class="fi-live-dot" aria-hidden="true"></span>';
      if (Number.isFinite(count) && count > 0) {
        return (
          dot +
          "<span>" +
          count +
          '</span><span class="fi-activity-pill__text-full">&nbsp;hoje</span>'
        );
      }
      return dot + "<span>Ao vivo</span>";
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

    function centerMobileItem(link) {
      if (!mobileEl || !link || mobileEl.scrollWidth <= mobileEl.clientWidth) return;
      var targetLeft = link.offsetLeft - (mobileEl.clientWidth - link.offsetWidth) / 2;
      if (targetLeft < 0) targetLeft = 0;
      mobileEl.scrollLeft = targetLeft;
    }

    function setActiveNav(id) {
      var links = document.querySelectorAll("[data-fi-nav]");
      for (var i = 0; i < links.length; i++) {
        var link = links[i];
        var match = link.getAttribute("data-fi-nav") === id;
        if (match) {
          link.classList.add("is-active");
          link.setAttribute("aria-current", "true");
          if (mobileEl && mobileEl.contains(link)) {
            centerMobileItem(link);
          }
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
