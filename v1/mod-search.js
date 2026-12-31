(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var TABS = [
    { key: "tudo", label: "Tudo" },
    { key: "mercado", label: "Mercado" },
    { key: "lesao", label: "Boletim" },
    { key: "champions", label: "Champions" },
    { key: "pos-jogo", label: "Pós-jogo" },
    { key: "bastidores", label: "Bastidores" },
  ];

  var MAX_RESULTS = 24;

  function initSearch(ctx) {
    var FI = ctx.FI;
    var esc = FI.utils.escapeHtml;
    var norm = FI.utils.normalizeText;

    var modal = document.getElementById("fi-search-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "fi-search-modal";
      modal.setAttribute("data-open", "false");
      modal.setAttribute("aria-hidden", "true");
      document.body.appendChild(modal);
    }

    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Busca de notícias, clubes e atletas");
    modal.innerHTML =
      '<div class="fi-search-dialog fi-overlay-surface" role="document">' +
      '<div class="fi-search-head">' +
      FI.icon("search") +
      '<input id="fi-search-input" class="fi-search-input" type="search" autocomplete="off" spellcheck="false" placeholder="Buscar clube, atleta, liga ou notícia..." aria-label="Buscar clube, atleta, liga ou notícia" />' +
      '<button id="fi-search-clear" type="button" class="fi-search-clear" hidden aria-label="Limpar busca">' +
      FI.icon("close") +
      "</button>" +
      '<button id="fi-search-close" type="button" class="fi-search-close" aria-label="Fechar busca">' +
      FI.icon("close") +
      "</button></div>" +
      '<div class="fi-search-tabs" role="tablist" aria-label="Filtrar por editoria">' +
      TABS.map(function (tab, i) {
        return (
          '<button type="button" role="tab" class="fi-search-tab' +
          (i === 0 ? " is-active" : "") +
          '" data-fi-tab="' +
          esc(tab.key) +
          '" aria-selected="' +
          (i === 0 ? "true" : "false") +
          '">' +
          esc(tab.label) +
          "</button>"
        );
      }).join("") +
      "</div>" +
      '<div id="fi-search-body" class="fi-search-body"></div>' +
      '<div class="fi-search-foot">' +
      '<div class="fi-search-foot__hints">' +
      '<span><kbd class="fi-kbd">↑↓</kbd> navegar</span>' +
      '<span><kbd class="fi-kbd">↵</kbd> abrir</span>' +
      '<span><kbd class="fi-kbd">esc</kbd> fechar</span>' +
      '</div><span id="fi-search-status" class="fi-mono"></span>' +
      "</div></div>";

    var dialog = modal.querySelector(".fi-search-dialog");
    var input = document.getElementById("fi-search-input");
    var clearBtn = document.getElementById("fi-search-clear");
    var closeBtn = document.getElementById("fi-search-close");
    var bodyEl = document.getElementById("fi-search-body");
    var statusEl = document.getElementById("fi-search-status");
    var tabBtns = modal.querySelectorAll("[data-fi-tab]");

    var isOpen = false;
    var activeTab = "tudo";
    var selectedIndex = -1;
    var currentResults = [];
    var indexItems = [];
    var indexLoaded = false;
    var indexLoading = false;
    var indexError = null;
    var indexStale = false;
    var prevOverflow = "";
    var lastFocused = null;

    /* ---------------- Dados & Indice Normalizado ---------------- */

    function prepareEntry(raw, isInternal) {
      if (!raw || !raw.t) return null;
      var url = FI.utils.safeUrl(raw.u);
      if (!url) return null;
      var clubes = Array.isArray(raw.c) ? raw.c : [];
      var atletas = Array.isArray(raw.a) ? raw.a : [];
      var liga = raw.l ? String(raw.l) : "";
      var fonte = raw.f ? String(raw.f) : isInternal ? "Redação" : "";
      var resumo = raw.r ? String(raw.r) : "";
      var titulo = String(raw.t);

      return {
        id: raw.id || url,
        t: titulo,
        r: resumo,
        f: fonte,
        u: url,
        l: liga,
        c: clubes,
        a: atletas,
        tp: raw.tp || "outro",
        dt: raw.dt || null,
        internal: Boolean(isInternal || raw.internal),
        _t: norm(titulo),
        _r: norm(resumo),
        _f: norm(fonte),
        _l: norm(liga),
        _entities: norm(clubes.concat(atletas).join(" ")),
      };
    }

    function matchesTab(entry, tabKey) {
      if (tabKey === "tudo") return true;
      if (entry.tp === tabKey) return true;
      if (tabKey === "champions") {
        return (
          entry._l.indexOf("champions") !== -1 ||
          entry._l.indexOf("ucl") !== -1 ||
          entry._t.indexOf("champions") !== -1
        );
      }
      if (tabKey === "bastidores" && entry.tp === "opiniao") return true;
      return false;
    }

    function getAllEntries() {
      var merged = [];
      var seenUrls = new Set();
      var posts = Array.isArray(FI.state.posts) ? FI.state.posts : [];

      for (var i = 0; i < posts.length; i++) {
        var pe = prepareEntry(posts[i], true);
        if (pe && !seenUrls.has(pe.u)) {
          seenUrls.add(pe.u);
          merged.push(pe);
        }
      }

      for (var j = 0; j < indexItems.length; j++) {
        var ie = indexItems[j];
        if (ie && !seenUrls.has(ie.u)) {
          seenUrls.add(ie.u);
          merged.push(ie);
        }
      }
      return merged;
    }

    function loadIndex(force) {
      if (indexLoading) return Promise.resolve();
      if (indexLoaded && !force && !indexError) return Promise.resolve();
      indexLoading = true;
      if (isOpen) render();

      return FI.getBlock("search_index", { force: force === true })
        .then(function (res) {
          if (res.data && Array.isArray(res.data.items)) {
            indexItems = res.data.items
              .map(function (it) {
                return prepareEntry(it, false);
              })
              .filter(Boolean);
            indexError = null;
            indexStale = res.stale === true;
            indexLoaded = true;
          } else if (res.error) {
            indexError = res.error;
          } else {
            indexItems = [];
            indexError = null;
            indexLoaded = true;
          }
        })
        .catch(function () {
          indexError = "Erro ao carregar índice";
        })
        .finally(function () {
          indexLoading = false;
          if (isOpen) render();
        });
    }

    function buildTopTerms(entries) {
      var map = new Map();
      function bump(raw) {
        if (!raw) return;
        var label = String(raw).trim();
        if (label.length < 2) return;
        var k = norm(label);
        if (!k) return;
        var cur = map.get(k);
        if (cur) {
          cur.count++;
        } else {
          map.set(k, { label: label, count: 1 });
        }
      }

      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        for (var c = 0; c < e.c.length; c++) bump(e.c[c]);
        for (var a = 0; a < e.a.length; a++) bump(e.a[a]);
        if (e.l) bump(e.l);
      }

      return Array.from(map.values())
        .sort(function (x, y) {
          return y.count - x.count || x.label.localeCompare(y.label, "pt-BR");
        })
        .slice(0, 8);
    }

    function scoreEntry(entry, tokens) {
      var total = 0;
      for (var i = 0; i < tokens.length; i++) {
        var tok = tokens[i];
        var matched = false;
        var pts = 0;

        if (entry._entities.indexOf(tok) !== -1) {
          pts += 12;
          matched = true;
        }
        if (entry._t.indexOf(tok) !== -1) {
          pts += entry._t.indexOf(tok) === 0 ? 10 : 8;
          matched = true;
        }
        if (entry._l.indexOf(tok) !== -1) {
          pts += 7;
          matched = true;
        }
        if (entry._r.indexOf(tok) !== -1) {
          pts += 4;
          matched = true;
        }
        if (entry._f.indexOf(tok) !== -1) {
          pts += 2;
          matched = true;
        }

        if (!matched) return 0;
        total += pts;
      }
      if (entry.internal) total += 3;
      return total;
    }

    /* ---------------- Renderizacao ---------------- */

    function renderResultsList(list, labelText) {
      if (!list.length) {
        return "";
      }
      var itemsHtml = list
        .map(function (entry, idx) {
          var meta = FI.utils.getTipoMeta(entry.tp);
          var badgeLabel = entry.internal ? "Matéria" : meta.label;
          var badgeCls = entry.internal
            ? typeof FI.utils.getEditoriaMeta === "function"
              ? FI.utils.getEditoriaMeta(entry.l || entry.tp).badgeClass
              : "fi-badge--ligas"
            : meta.badge;
          var tag = entry.l || (entry.c.length ? entry.c[0] : "");
          var hhmm = entry.dt ? FI.utils.formatTimeBR(entry.dt) : "";
          var targetAttrs = entry.internal
            ? ""
            : ' target="_blank" rel="noopener noreferrer"';

          return (
            '<li><a class="fi-search-item' +
            (idx === selectedIndex ? " is-selected" : "") +
            '" href="' +
            esc(entry.u) +
            '" data-fi-result-idx="' +
            idx +
            '"' +
            targetAttrs +
            ">" +
            '<div class="fi-search-item__main">' +
            '<p class="fi-search-item__title">' +
            esc(entry.t) +
            "</p>" +
            (entry.r ? '<p class="fi-search-item__summary">' + esc(entry.r) + "</p>" : "") +
            '<div class="fi-search-item__meta">' +
            '<span class="fi-badge ' +
            esc(badgeCls) +
            '">' +
            esc(badgeLabel) +
            "</span>" +
            (tag ? "<span>" + esc(tag) + "</span>" : "") +
            (entry.f ? "<span>" + esc(entry.f) + "</span>" : "") +
            (hhmm && hhmm !== "--:--" ? '<span class="fi-mono">' + esc(hhmm) + "</span>" : "") +
            "</div></div>" +
            '<span class="fi-search-item__arrow">' +
            FI.icon(entry.internal ? "arrow-right" : "arrow-up-right") +
            "</span></a></li>"
          );
        })
        .join("");

      return (
        '<p class="fi-search-group-label">' +
        esc(labelText) +
        '</p><ul class="fi-search-list" role="listbox">' +
        itemsHtml +
        "</ul>"
      );
    }

    function render() {
      var rawQuery = input.value.trim();
      clearBtn.hidden = rawQuery.length === 0;
      var qNorm = norm(rawQuery);
      var tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];

      if (indexLoading && !indexLoaded) {
        bodyEl.innerHTML =
          '<div style="padding:12px 16px;display:flex;flex-direction:column;gap:10px;">' +
          '<div class="fi-skeleton" style="height:44px;"></div>' +
          '<div class="fi-skeleton" style="height:44px;"></div>' +
          '<div class="fi-skeleton" style="height:44px;"></div></div>';
        statusEl.textContent = "carregando...";
        return;
      }

      var all = getAllEntries();
      var filteredByTab =
        activeTab === "tudo"
          ? all
          : all.filter(function (e) {
              return matchesTab(e, activeTab);
            });

      if (indexError && !filteredByTab.length) {
        currentResults = [];
        selectedIndex = -1;
        bodyEl.innerHTML =
          '<div class="fi-search-empty">' +
          FI.icon("alert") +
          "<p>Não foi possível carregar o índice de busca agora.</p>" +
          '<button type="button" class="fi-inset fi-inset--interactive" id="fi-search-retry" style="padding:7px 14px;color:var(--fi-text-primary);font-size:0.8125rem;font-family:inherit;cursor:pointer;">Tentar novamente</button></div>';
        var retryBtn = document.getElementById("fi-search-retry");
        if (retryBtn) {
          retryBtn.addEventListener("click", function () {
            loadIndex(true);
          });
        }
        statusEl.textContent = "offline";
        return;
      }

      if (!tokens.length) {
        var topTerms = buildTopTerms(all);
        currentResults = filteredByTab.slice(0, 6);
        selectedIndex = currentResults.length ? 0 : -1;

        var chipsHtml = topTerms.length
          ? '<p class="fi-search-group-label">Em alta no índice</p><div class="fi-search-chips">' +
            topTerms
              .map(function (t) {
                return (
                  '<button type="button" class="fi-search-chip" data-fi-chip="' +
                  esc(t.label) +
                  '">' +
                  esc(t.label) +
                  "</button>"
                );
              })
              .join("") +
            "</div>"
          : "";

        var listHtml = currentResults.length
          ? renderResultsList(currentResults, "Recentes")
          : '<div class="fi-search-empty"><p>Nenhuma notícia indexada ainda.</p><small>As pautas entram aqui automaticamente conforme o fluxo de curadoria atualiza o KV.</small></div>';

        bodyEl.innerHTML = chipsHtml + listHtml;
        statusEl.textContent = all.length + (indexStale ? " itens (cache)" : " itens");
        bindDynamicEvents();
        return;
      }

      var scored = [];
      for (var i = 0; i < filteredByTab.length; i++) {
        var score = scoreEntry(filteredByTab[i], tokens);
        if (score > 0) scored.push({ entry: filteredByTab[i], score: score });
      }

      scored.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        var da = a.entry.dt || "";
        var db = b.entry.dt || "";
        return da < db ? 1 : da > db ? -1 : 0;
      });

      currentResults = scored.slice(0, MAX_RESULTS).map(function (s) {
        return s.entry;
      });
      selectedIndex = currentResults.length ? 0 : -1;

      if (!currentResults.length) {
        bodyEl.innerHTML =
          '<div class="fi-search-empty">' +
          '<p>Nenhum resultado para <strong>"' +
          esc(rawQuery) +
          '"</strong>.</p>' +
          "<small>Tente outro clube, atleta ou mude para a aba Tudo.</small></div>";
        statusEl.textContent = "0 resultados";
        return;
      }

      bodyEl.innerHTML = renderResultsList(
        currentResults,
        currentResults.length + (currentResults.length === 1 ? " resultado" : " resultados")
      );
      statusEl.textContent = currentResults.length + " encontrado(s)";
      bindDynamicEvents();
    }

    function bindDynamicEvents() {
      var chips = bodyEl.querySelectorAll("[data-fi-chip]");
      for (var i = 0; i < chips.length; i++) {
        chips[i].addEventListener("click", function () {
          input.value = this.getAttribute("data-fi-chip") || "";
          render();
          input.focus();
        });
      }

      var links = bodyEl.querySelectorAll("[data-fi-result-idx]");
      for (var j = 0; j < links.length; j++) {
        links[j].addEventListener("mouseenter", function () {
          var idx = parseInt(this.getAttribute("data-fi-result-idx"), 10);
          if (Number.isFinite(idx)) setSelection(idx, false);
        });
      }
    }

    function setSelection(nextIdx, scroll) {
      if (!currentResults.length) return;
      selectedIndex = (nextIdx + currentResults.length) % currentResults.length;
      var links = bodyEl.querySelectorAll("[data-fi-result-idx]");
      for (var i = 0; i < links.length; i++) {
        var active = i === selectedIndex;
        links[i].classList.toggle("is-selected", active);
        if (active && scroll) {
          links[i].scrollIntoView({ block: "nearest" });
        }
      }
    }

    /* ---------------- Abertura / Fechamento ---------------- */

    function open(payload) {
      if (!isOpen) {
        lastFocused = document.activeElement;
        prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        isOpen = true;
        modal.setAttribute("data-open", "true");
        modal.setAttribute("aria-hidden", "false");
      }

      if (payload && typeof payload.query === "string") {
        input.value = payload.query;
      }
      if (payload && typeof payload.tab === "string") {
        setTab(payload.tab, false);
      }

      render();
      loadIndex(false);
      setTimeout(function () {
        input.focus();
        input.select();
      }, 20);
    }

    function close() {
      if (!isOpen) return;
      isOpen = false;
      modal.setAttribute("data-open", "false");
      modal.setAttribute("aria-hidden", "true");
      document.body.style.overflow = prevOverflow || "";
      if (lastFocused && typeof lastFocused.focus === "function") {
        try {
          lastFocused.focus();
        } catch (_) {
          /* noop */
        }
      }
    }

    function setTab(tabKey, rerender) {
      activeTab = tabKey;
      for (var i = 0; i < tabBtns.length; i++) {
        var match = tabBtns[i].getAttribute("data-fi-tab") === tabKey;
        tabBtns[i].classList.toggle("is-active", match);
        tabBtns[i].setAttribute("aria-selected", match ? "true" : "false");
      }
      if (rerender !== false) {
        FI.viewTransition(render);
      }
    }

    /* ---------------- Listeners ---------------- */

    var onInput = FI.utils.debounce(render, 60);
    input.addEventListener("input", onInput);

    clearBtn.addEventListener("click", function () {
      input.value = "";
      render();
      input.focus();
    });

    closeBtn.addEventListener("click", close);

    modal.addEventListener("click", function (ev) {
      if (ev.target === modal) close();
    });

    for (var i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener("click", function () {
        var key = this.getAttribute("data-fi-tab") || "tudo";
        setTab(key, true);
      });
    }

    dialog.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        setSelection(selectedIndex + 1, true);
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        setSelection(selectedIndex - 1, true);
      } else if (ev.key === "Enter" && selectedIndex >= 0 && currentResults[selectedIndex]) {
        if (document.activeElement && document.activeElement.tagName === "BUTTON") return;
        ev.preventDefault();
        var item = currentResults[selectedIndex];
        if (item.internal) {
          global.location.href = item.u;
        } else {
          global.open(item.u, "_blank", "noopener,noreferrer");
        }
      }
    });

    document.addEventListener("keydown", function (ev) {
      var key = ev.key ? ev.key.toLowerCase() : "";
      if ((ev.metaKey || ev.ctrlKey) && key === "k") {
        ev.preventDefault();
        if (isOpen) close();
        else open({});
        return;
      }

      if (key === "escape" && isOpen) {
        ev.preventDefault();
        close();
        return;
      }

      if (!isOpen && key === "/" && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        var tag = document.activeElement ? document.activeElement.tagName : "";
        var isEditable =
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          (document.activeElement && document.activeElement.isContentEditable);
        if (!isEditable) {
          ev.preventDefault();
          open({});
        }
      }
    });

    FI.events.on("fi:search:open", open);
    FI.events.on("fi:search:prefetch", function () {
      loadIndex(false);
    });
    FI.events.on("fi:posts:updated", function () {
      if (isOpen) render();
    });
  }

  global.FI.register("search", initSearch);
})(window);
