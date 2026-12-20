// ============================================================================
// PASSWORD SHOW / HIDE
// Adds an eye button to every <input type="password"> on the page so the user
// can check what they typed. Shared by the popup, admin panel and setup page.
// Icons are inline SVG so it works on pages that don't load Font Awesome.
// Fields go back to hidden whenever their form is submitted, and other scripts
// can call PasswordToggle.hideAll() (e.g. when a dialog is reopened).
// ============================================================================
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const ICONS = {
    // Eye: "show password"
    show: [
      "M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z",
      "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    ],
    // Eye with a slash: "hide password"
    hide: [
      "M17.94 17.94A10.07 10.07 0 0 1 12 19c-7 0-11-7-11-7a18.45 18.45 0 0 1 5.06-5.94",
      "M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19",
      "M14.12 14.12a3 3 0 1 1-4.24-4.24",
      "M1 1l22 22",
    ],
  };

  function buildIcon(kind) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    ICONS[kind].forEach((d) => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  function setVisible(input, button, visible) {
    input.type = visible ? "text" : "password";
    button.textContent = "";
    button.appendChild(buildIcon(visible ? "hide" : "show"));
    const label = visible ? "Hide password" : "Show password";
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", visible ? "true" : "false");
    button.title = label;
  }

  let uid = 0;

  function enhance(input) {
    if (input.dataset.pwToggle === "1") return;
    input.dataset.pwToggle = "1";
    input.classList.add("pw-field");
    if (!input.id) input.id = `pw-field-${++uid}`;

    // Wrap the input so the button can sit inside its right edge. The wrapper
    // takes over the input's outer spacing (margins, and flex sizing when the
    // field sits in a flex row) so the layout does not shift.
    const cs = window.getComputedStyle(input);
    const wrap = document.createElement("span");
    wrap.className = "pw-wrap";
    wrap.style.marginTop = cs.marginTop;
    wrap.style.marginBottom = cs.marginBottom;
    const parentDisplay = input.parentElement
      ? window.getComputedStyle(input.parentElement).display
      : "";
    if (/flex|grid/.test(parentDisplay)) {
      wrap.style.flex = cs.flex;
      wrap.style.minWidth = cs.minWidth;
    }
    input.style.marginTop = "0";
    input.style.marginBottom = "0";

    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "pw-toggle";
    button.setAttribute("aria-controls", input.id);
    setVisible(input, button, false);
    button.addEventListener("click", (e) => {
      e.preventDefault();
      const caret = [input.selectionStart, input.selectionEnd];
      setVisible(input, button, input.type === "password");
      input.focus();
      try { input.setSelectionRange(caret[0], caret[1]); } catch (_) { /* ignore */ }
    });
    // Don't steal focus from the field on mouse down.
    button.addEventListener("mousedown", (e) => e.preventDefault());
    wrap.appendChild(button);

    // Re-hide when the surrounding form is submitted.
    const form = input.form;
    if (form && form.dataset.pwToggleHide !== "1") {
      form.dataset.pwToggleHide = "1";
      form.addEventListener("submit", () => hideAll(form));
    }
  }

  function hideAll(root) {
    (root || document).querySelectorAll(".pw-wrap").forEach((wrap) => {
      const input = wrap.querySelector("input.pw-field");
      const button = wrap.querySelector(".pw-toggle");
      if (input && button && input.type !== "password") setVisible(input, button, false);
    });
  }

  function init(root) {
    (root || document).querySelectorAll('input[type="password"]').forEach(enhance);
  }

  window.PasswordToggle = { init, hideAll };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => init());
  } else {
    init();
  }
})();
