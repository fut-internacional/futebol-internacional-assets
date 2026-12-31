(function (global) {
  "use strict";

  if (!global.FI || typeof global.FI.register !== "function") return;

  var DEFAULT_ENDPOINT = "https://formspree.io/f/xjgpjlrj";
  var DEFAULT_NEXT_URL = "https://futebol-internacional-noticias.blogspot.com";
  var DEFAULT_TITLE = "Contato e Suporte";
  var DEFAULT_INTRO = "Dúvidas, sugestões ou problemas técnicos? Envie uma mensagem direta.";
  var DEFAULT_BADGE = "Redação";
  var MAX_MESSAGE_LENGTH = 2000;
  var MIN_MESSAGE_LENGTH = 10;
  var MIN_NAME_LENGTH = 2;

  var SUBJECT_OPTIONS = [
    { value: "sugestao", label: "Sugestão de pauta" },
    { value: "correcao", label: "Correção ou erro no site" },
    { value: "parceria", label: "Parceria / Publicidade" },
    { value: "direitos", label: "Créditos / Direitos autorais" },
    { value: "outro", label: "Outro assunto" },
  ];

  var EMAIL_RE =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

  var MAIL_ICON_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="2" y="4" width="20" height="16" rx="2"></rect>' +
    '<path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"></path>' +
    "</svg>";

  var SEND_ICON_SVG =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="m22 2-7 20-4-9-9-4Z"></path>' +
    '<path d="M22 2 11 13"></path>' +
    "</svg>";

  var COPY_ICON_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"></rect>' +
    '<path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"></path>' +
    "</svg>";

  var CHECK_ICON_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="20 6 9 17 4 12"></polyline>' +
    "</svg>";

  function isValidEmail(raw) {
    var val = String(raw || "").trim();
    return val.length > 5 && val.length <= 254 && EMAIL_RE.test(val);
  }

  function safeEndpointUrl(raw, FI) {
    var val = String(raw || "").trim();
    if (!val) return "";
    if (/^mailto:/i.test(val)) return "";
    var safe = FI.utils.safeUrl(val);
    if (!safe) return "";
    if (/^mailto:/i.test(safe)) return "";
    return safe;
  }

  function copyToClipboard(text, FI, successMsg) {
    if (!text) return Promise.resolve(false);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(
        function () {
          if (successMsg) FI.toast(successMsg, "success", 2200);
          return true;
        },
        function () {
          return fallbackCopy(text, FI, successMsg);
        }
      );
    }
    return Promise.resolve(fallbackCopy(text, FI, successMsg));
  }

  function fallbackCopy(text, FI, successMsg) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "readonly");
      ta.style.cssText = "position:fixed;opacity:0;pointer-events:none;";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok && successMsg) {
        FI.toast(successMsg, "success", 2200);
      } else if (!ok) {
        FI.toast("Não foi possível copiar.", "error", 2800);
      }
      return Boolean(ok);
    } catch (_) {
      FI.toast("Não foi possível copiar.", "error", 2800);
      return false;
    }
  }

  function readSeedContactData(container, FI) {
    var data = { email: "", links: [] };
    var anchors = container.querySelectorAll("a[href]");
    var seen = new Set();

    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var href = String(a.getAttribute("href") || "").trim();
      if (!href) continue;

      if (/^mailto:/i.test(href)) {
        var extracted = href.replace(/^mailto:/i, "").split("?")[0].trim();
        if (!data.email && isValidEmail(extracted)) {
          data.email = extracted;
        }
        continue;
      }

      var safe = FI.utils.safeUrl(href);
      if (!safe || seen.has(safe)) continue;
      seen.add(safe);

      var label = String(a.getAttribute("data-fi-contact-link") || a.textContent || "").trim();
      if (!label) continue;
      data.links.push({ label: label, url: safe });
    }

    return data;
  }

  function getSubjectLabel(value) {
    for (var i = 0; i < SUBJECT_OPTIONS.length; i++) {
      if (SUBJECT_OPTIONS[i].value === value) return SUBJECT_OPTIONS[i].label;
    }
    return SUBJECT_OPTIONS[0].label;
  }

  function initContact(ctx) {
    var FI = ctx.FI;
    var slot = ctx.slot || document.getElementById("fi-slot-contact");
    if (!slot) return;

    var esc = FI.utils.escapeHtml;
    var cfg = ctx.config || {};
    var seed = readSeedContactData(slot, FI);
    var isEmbedded = Boolean(slot.closest && slot.closest(".fi-page-card"));

    var explicitTitle = String(slot.getAttribute("data-fi-contact-title") || "").trim();
    var explicitIntro = String(slot.getAttribute("data-fi-contact-intro") || "").trim();

    var cardTitle = explicitTitle || DEFAULT_TITLE;
    var introText = explicitIntro || (isEmbedded ? "" : DEFAULT_INTRO);
    var badgeText = String(slot.getAttribute("data-fi-contact-badge") || "").trim() || DEFAULT_BADGE;
    var responseTime = String(slot.getAttribute("data-fi-contact-response") || "").trim();
    var locationText = String(slot.getAttribute("data-fi-contact-location") || "").trim();

    var rawEmail =
      String(slot.getAttribute("data-fi-contact-email") || "").trim() ||
      String(cfg.contactEmail || "").trim() ||
      seed.email;
    var contactEmail = isValidEmail(rawEmail) ? rawEmail : "";

    var endpoint = safeEndpointUrl(
      slot.getAttribute("data-fi-contact-endpoint") || cfg.contactEndpoint || DEFAULT_ENDPOINT,
      FI
    );
    var nextUrl =
      safeEndpointUrl(
        slot.getAttribute("data-fi-contact-next") || cfg.blogUrl || DEFAULT_NEXT_URL,
        FI
      ) || DEFAULT_NEXT_URL;

    var links = seed.links.slice();
    var showHead = !isEmbedded || Boolean(explicitTitle);
    var hasInfoCol = Boolean(introText || contactEmail || responseTime || locationText || links.length);

    var isSubmitting = false;
    var lastFormattedText = "";

    function buildFormattedMessage(values) {
      var subjectLabel = getSubjectLabel(values.assunto);
      return [
        "Assunto: " + subjectLabel,
        "Nome: " + values.nome,
        "E-mail: " + (values.email || "Não informado"),
        "",
        values.mensagem,
      ].join("\n");
    }

    function buildMailtoHref(values) {
      if (!contactEmail) return "";
      var subject = "[" + cardTitle + "] " + getSubjectLabel(values.assunto);
      var body = buildFormattedMessage(values);
      return (
        "mailto:" +
        contactEmail +
        "?subject=" +
        encodeURIComponent(subject) +
        "&body=" +
        encodeURIComponent(body)
      );
    }

    function buildInfoHtml() {
      var channelsHtml = "";

      if (contactEmail) {
        channelsHtml +=
          '<div class="fi-contact-channel">' +
          '<div class="fi-contact-channel__main">' +
          '<span class="fi-contact-channel__label">E-mail direto</span>' +
          '<a class="fi-contact-channel__value" href="mailto:' + esc(contactEmail) + '">' +
          esc(contactEmail) +
          "</a>" +
          "</div>" +
          '<button type="button" class="fi-contact-copy-btn" data-fi-contact-copy-email="true" aria-label="Copiar e-mail">' +
          COPY_ICON_SVG +
          "<span>Copiar</span>" +
          "</button>" +
          "</div>";
      }

      if (responseTime) {
        channelsHtml +=
          '<div class="fi-contact-channel">' +
          '<div class="fi-contact-channel__main">' +
          '<span class="fi-contact-channel__label">Prazo médio</span>' +
          '<span class="fi-contact-channel__value">' + esc(responseTime) + "</span>" +
          "</div>" +
          "</div>";
      }

      if (locationText) {
        channelsHtml +=
          '<div class="fi-contact-channel">' +
          '<div class="fi-contact-channel__main">' +
          '<span class="fi-contact-channel__label">Localização</span>' +
          '<span class="fi-contact-channel__value">' + esc(locationText) + "</span>" +
          "</div>" +
          "</div>";
      }

      var linksHtml = links.length
        ? '<div class="fi-contact-links">' +
          links
            .map(function (item) {
              return (
                '<a class="fi-contact-link-chip" href="' + esc(item.url) +
                '" target="_blank" rel="noopener noreferrer">' +
                esc(item.label) +
                FI.icon("arrow-up-right", "fi-icon--badge") +
                "</a>"
              );
            })
            .join("") +
          "</div>"
        : "";

      var modeNote = endpoint
        ? "As mensagens enviadas pelo formulário são encaminhadas diretamente para nossa caixa de entrada."
        : contactEmail
        ? "Ao enviar, seu aplicativo de e-mail será aberto com a mensagem pronta — ou você pode copiá-la com um clique."
        : "Preencha os campos abaixo para montar e copiar sua mensagem formatada.";

      return (
        '<div class="fi-contact-info">' +
        (introText ? '<p class="fi-contact-intro">' + esc(introText) + "</p>" : "") +
        (channelsHtml ? '<div class="fi-contact-channels">' + channelsHtml + "</div>" : "") +
        linksHtml +
        '<p class="fi-contact-note">' + esc(modeNote) + "</p>" +
        "</div>"
      );
    }

    function buildFormHtml() {
      var optsHtml = SUBJECT_OPTIONS.map(function (opt) {
        return '<option value="' + esc(opt.value) + '">' + esc(opt.label) + "</option>";
      }).join("");

      var submitLabel = endpoint ? "Enviar Mensagem" : contactEmail ? "Abrir no e-mail" : "Preparar mensagem";
      var formAttrs = endpoint ? ' action="' + esc(endpoint) + '" method="POST"' : "";
      var nextInput = endpoint ? '<input type="hidden" name="_next" value="' + esc(nextUrl) + '" />' : "";

      return (
        '<form class="fi-contact-form" data-fi-contact-form="true"' + formAttrs + " novalidate>" +
        nextInput +
        '<div class="fi-contact-hp" aria-hidden="true">' +
        '<label for="fi-contact-website">Não preencha este campo</label>' +
        '<input type="text" id="fi-contact-website" name="website" tabindex="-1" autocomplete="off" />' +
        "</div>" +
        '<div class="fi-contact-row">' +
        '<div class="fi-contact-field">' +
        '<label class="fi-contact-label" for="fi-contact-nome">Nome ou Pseudônimo<span class="fi-contact-req" aria-hidden="true">*</span></label>' +
        '<input type="text" id="fi-contact-nome" name="nome" class="fi-contact-input" placeholder="Seu nome ou pseudônimo" autocomplete="name" maxlength="120" required />' +
        '<span class="fi-contact-field-error" data-fi-err="nome" hidden></span>' +
        "</div>" +
        '<div class="fi-contact-field">' +
        '<label class="fi-contact-label" for="fi-contact-email">E-mail (opcional, se quiser resposta)</label>' +
        '<input type="email" id="fi-contact-email" name="email" class="fi-contact-input" placeholder="voce@exemplo.com" autocomplete="email" maxlength="254" />' +
        '<span class="fi-contact-field-error" data-fi-err="email" hidden></span>' +
        "</div>" +
        "</div>" +
        '<div class="fi-contact-field">' +
        '<label class="fi-contact-label" for="fi-contact-assunto">Assunto</label>' +
        '<select id="fi-contact-assunto" name="assunto" class="fi-contact-select">' +
        optsHtml +
        "</select>" +
        "</div>" +
        '<div class="fi-contact-field">' +
        '<div class="fi-contact-label-row">' +
        '<label class="fi-contact-label" for="fi-contact-mensagem">Mensagem<span class="fi-contact-req" aria-hidden="true">*</span></label>' +
        '<span class="fi-contact-counter" data-fi-contact-counter="true">0 / ' + MAX_MESSAGE_LENGTH + "</span>" +
        "</div>" +
        '<textarea id="fi-contact-mensagem" name="mensagem" class="fi-contact-textarea" placeholder="Escreva os detalhes da sua mensagem..." maxlength="' + MAX_MESSAGE_LENGTH + '" required></textarea>' +
        '<span class="fi-contact-field-error" data-fi-err="mensagem" hidden></span>' +
        "</div>" +
        '<div class="fi-contact-alert" data-fi-contact-alert="true" role="status" aria-live="polite" hidden></div>' +
        '<div class="fi-contact-actions">' +
        '<span class="fi-contact-hint">Campos com * são obrigatórios.</span>' +
        '<div class="fi-contact-btns">' +
        '<button type="button" class="fi-contact-sec-btn" data-fi-contact-reset="true">Limpar</button>' +
        '<button type="submit" class="fi-contact-submit" data-fi-contact-submit="true">' +
        SEND_ICON_SVG +
        "<span>" + esc(submitLabel) + "</span>" +
        "</button>" +
        "</div>" +
        "</div>" +
        "</form>"
      );
    }

    function render() {
      var cardClass = "fi-card fi-contact-card" + (isEmbedded ? " fi-contact-card--embedded" : "");
      var layoutClass = "fi-contact-layout" + (hasInfoCol ? " fi-contact-layout--split" : "");
      var headHtml = showHead
        ? '<div class="fi-contact-head">' +
          '<div class="fi-contact-head__left">' +
          '<span class="fi-contact-head__icon">' + MAIL_ICON_SVG + "</span>" +
          '<h2 class="fi-title-module">' + esc(cardTitle) + "</h2>" +
          "</div>" +
          (badgeText ? '<span class="fi-contact-badge">' + esc(badgeText) + "</span>" : "") +
          "</div>"
        : "";

      slot.innerHTML =
        '<article class="' + cardClass + '" aria-label="' + esc(cardTitle) + '">' +
        headHtml +
        '<div class="fi-contact-body">' +
        '<div class="' + layoutClass + '">' +
        (hasInfoCol ? buildInfoHtml() : "") +
        buildFormHtml() +
        "</div>" +
        "</div>" +
        "</article>";

      bindEvents();
    }

    function setFieldError(form, name, msg) {
      var input = form.querySelector('[name="' + name + '"]');
      var errEl = form.querySelector('[data-fi-err="' + name + '"]');
      if (input) {
        input.classList.toggle("is-invalid", Boolean(msg));
        if (msg) {
          input.setAttribute("aria-invalid", "true");
        } else {
          input.removeAttribute("aria-invalid");
        }
      }
      if (errEl) {
        errEl.textContent = msg || "";
        errEl.hidden = !msg;
      }
    }

    function clearAlert(form) {
      var alertEl = form.querySelector("[data-fi-contact-alert]");
      if (!alertEl) return;
      alertEl.hidden = true;
      alertEl.className = "fi-contact-alert";
      alertEl.innerHTML = "";
    }

    function showAlert(form, type, message, actionsHtml) {
      var alertEl = form.querySelector("[data-fi-contact-alert]");
      if (!alertEl) return;
      alertEl.className = "fi-contact-alert fi-contact-alert--" + type;
      alertEl.innerHTML =
        '<p class="fi-contact-alert__text">' + esc(message) + "</p>" +
        (actionsHtml ? '<div class="fi-contact-alert__actions">' + actionsHtml + "</div>" : "");
      alertEl.hidden = false;

      var copyMsgBtn = alertEl.querySelector("[data-fi-contact-copy-msg]");
      if (copyMsgBtn) {
        copyMsgBtn.addEventListener("click", function () {
          copyToClipboard(lastFormattedText, FI, "Mensagem copiada!");
        });
      }
    }

    function setSubmitting(form, loading) {
      isSubmitting = loading;
      var btn = form.querySelector("[data-fi-contact-submit]");
      if (!btn) return;
      btn.disabled = loading;
      btn.setAttribute("aria-busy", loading ? "true" : "false");
      if (loading) {
        btn.innerHTML = '<span class="fi-contact-spinner" aria-hidden="true"></span><span>Enviando...</span>';
      } else {
        var label = endpoint ? "Enviar Mensagem" : contactEmail ? "Abrir no e-mail" : "Preparar mensagem";
        btn.innerHTML = SEND_ICON_SVG + "<span>" + esc(label) + "</span>";
      }
    }

    function validateForm(form) {
      var nome = String(form.elements.nome.value || "").trim();
      var email = String(form.elements.email.value || "").trim();
      var assunto = String(form.elements.assunto.value || "sugestao");
      var mensagem = String(form.elements.mensagem.value || "").trim();
      var hp = String(form.elements.website.value || "").trim();

      var firstInvalid = null;

      if (nome.length < MIN_NAME_LENGTH) {
        setFieldError(form, "nome", "Informe seu nome (mínimo de " + MIN_NAME_LENGTH + " caracteres).");
        firstInvalid = firstInvalid || form.elements.nome;
      } else {
        setFieldError(form, "nome", "");
      }

      if (email && !isValidEmail(email)) {
        setFieldError(form, "email", "Informe um endereço de e-mail válido ou deixe em branco.");
        firstInvalid = firstInvalid || form.elements.email;
      } else {
        setFieldError(form, "email", "");
      }

      if (mensagem.length < MIN_MESSAGE_LENGTH) {
        setFieldError(
          form,
          "mensagem",
          "Escreva pelo menos " + MIN_MESSAGE_LENGTH + " caracteres na mensagem."
        );
        firstInvalid = firstInvalid || form.elements.mensagem;
      } else if (mensagem.length > MAX_MESSAGE_LENGTH) {
        setFieldError(form, "mensagem", "Limite máximo de " + MAX_MESSAGE_LENGTH + " caracteres.");
        firstInvalid = firstInvalid || form.elements.mensagem;
      } else {
        setFieldError(form, "mensagem", "");
      }

      return {
        valid: !firstInvalid,
        firstInvalid: firstInvalid,
        values: {
          nome: nome,
          email: email,
          assunto: assunto,
          assunto_label: getSubjectLabel(assunto),
          mensagem: mensagem,
          pagina: global.location.href,
          honeypot: hp,
        },
      };
    }

    function updateCounter(form) {
      var counterEl = form.querySelector("[data-fi-contact-counter]");
      var textarea = form.elements.mensagem;
      if (!counterEl || !textarea) return;
      var len = (textarea.value || "").length;
      counterEl.textContent = len + " / " + MAX_MESSAGE_LENGTH;
      counterEl.classList.toggle("is-limit", len >= MAX_MESSAGE_LENGTH);
    }

    function handleReset(form) {
      form.reset();
      setFieldError(form, "nome", "");
      setFieldError(form, "email", "");
      setFieldError(form, "mensagem", "");
      clearAlert(form);
      updateCounter(form);
      lastFormattedText = "";
    }

    function bindEvents() {
      var copyEmailBtn = slot.querySelector("[data-fi-contact-copy-email]");
      if (copyEmailBtn && contactEmail) {
        copyEmailBtn.addEventListener("click", function () {
          var self = this;
          copyToClipboard(contactEmail, FI, "E-mail copiado!").then(function (ok) {
            if (!ok) return;
            self.classList.add("is-copied");
            self.innerHTML = CHECK_ICON_SVG + "<span>Copiado</span>";
            setTimeout(function () {
              self.classList.remove("is-copied");
              self.innerHTML = COPY_ICON_SVG + "<span>Copiar</span>";
            }, 2200);
          });
        });
      }

      var form = slot.querySelector("[data-fi-contact-form]");
      if (!form) return;

      var watchedFields = ["nome", "email", "mensagem"];
      for (var i = 0; i < watchedFields.length; i++) {
        (function (fieldName) {
          var el = form.elements[fieldName];
          if (!el) return;
          el.addEventListener("input", function () {
            if (el.classList.contains("is-invalid")) {
              setFieldError(form, fieldName, "");
            }
            if (fieldName === "mensagem") updateCounter(form);
          });
        })(watchedFields[i]);
      }

      var resetBtn = form.querySelector("[data-fi-contact-reset]");
      if (resetBtn) {
        resetBtn.addEventListener("click", function () {
          handleReset(form);
        });
      }

      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        if (isSubmitting) return;
        clearAlert(form);

        var check = validateForm(form);
        if (!check.valid) {
          if (check.firstInvalid && typeof check.firstInvalid.focus === "function") {
            check.firstInvalid.focus();
          }
          showAlert(form, "error", "Revise os campos destacados antes de enviar.", "");
          return;
        }

        if (check.values.honeypot) {
          handleReset(form);
          showAlert(form, "success", "Mensagem recebida com sucesso.", "");
          return;
        }

        lastFormattedText = buildFormattedMessage(check.values);

        if (endpoint) {
          var payload = {
            nome: check.values.nome,
            assunto: check.values.assunto,
            assunto_label: check.values.assunto_label,
            mensagem: check.values.mensagem,
            pagina: check.values.pagina,
            sent_at: new Date().toISOString(),
          };
          if (check.values.email) {
            payload.email = check.values.email;
            payload._replyto = check.values.email;
          }

          setSubmitting(form, true);
          fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify(payload),
          })
            .then(function (res) {
              if (!res.ok) throw new Error("HTTP " + res.status);
              handleReset(form);
              showAlert(
                form,
                "success",
                "Mensagem enviada com sucesso. Obrigado pelo contato!",
                ""
              );
              FI.toast("Mensagem enviada!", "success", 2600);
            })
            .catch(function () {
              var fallbackActions =
                '<button type="button" class="fi-contact-copy-btn" data-fi-contact-copy-msg="true">' +
                COPY_ICON_SVG + "<span>Copiar mensagem</span></button>";
              if (contactEmail) {
                fallbackActions +=
                  '<a class="fi-contact-copy-btn" href="' + esc(buildMailtoHref(check.values)) + '">' +
                  MAIL_ICON_SVG + "<span>Abrir e-mail</span></a>";
              }
              showAlert(
                form,
                "error",
                "Não foi possível enviar agora. Você pode copiar a mensagem ou tentar novamente.",
                fallbackActions
              );
              FI.toast("Falha ao enviar a mensagem.", "error", 3000);
            })
            .then(function () {
              setSubmitting(form, false);
            });
          return;
        }

        if (contactEmail) {
          var mailtoHref = buildMailtoHref(check.values);
          var infoActions =
            '<button type="button" class="fi-contact-copy-btn" data-fi-contact-copy-msg="true">' +
            COPY_ICON_SVG + "<span>Copiar mensagem</span></button>" +
            '<a class="fi-contact-copy-btn" href="' + esc(mailtoHref) + '">' +
            MAIL_ICON_SVG + "<span>Abrir novamente</span></a>";
          showAlert(
            form,
            "info",
            "Abrindo seu aplicativo de e-mail com a mensagem pronta. Caso não abra automaticamente, copie o texto abaixo.",
            infoActions
          );
          FI.toast("Abrindo aplicativo de e-mail...", "info", 2400);
          global.location.href = mailtoHref;
          return;
        }

        var copyOnlyActions =
          '<button type="button" class="fi-contact-copy-btn" data-fi-contact-copy-msg="true">' +
          COPY_ICON_SVG + "<span>Copiar mensagem</span></button>";
        showAlert(
          form,
          "info",
          "Mensagem validada e pronta. Clique abaixo para copiar o texto formatado.",
          copyOnlyActions
        );
        copyToClipboard(lastFormattedText, FI, "Mensagem copiada!");
      });
    }

    render();
  }

  global.FI.register("contact", initContact);
})(window);
