// Runs first, before the app: paints the right background (light or dark),
// and if Asterisk can't start, shows the reason instead of an empty window.
// (A separate file, because the app's security rules don't allow scripts written inside the page.)
(function () {
  try {
    var dark = matchMedia("(prefers-color-scheme: dark)").matches;
    // a fresh start after locking keeps the colour the window had, so it doesn't flash
    var kept = null;
    try { kept = sessionStorage.getItem("asterisk-fresh-bg"); } catch (e) {}
    var look = null, vars = null;
    try { look = sessionStorage.getItem("asterisk-fresh-look"); vars = sessionStorage.getItem("asterisk-fresh-vars"); } catch (e) {}
    if (kept && look) {
      // ...and its whole look (light or dark, theme, colours), so nothing changes on the way
      document.documentElement.className = look;
      if (vars) document.documentElement.style.cssText = vars;
      document.documentElement.style.background = kept;
    } else {
      document.documentElement.style.background = kept || (dark ? "#07070a" : "#f3f1f6");
      document.documentElement.className = dark ? "dark" : "light";
    }
    // a special theme: the picture of its background, shown until the real one is painted
    var shot = null;
    try { shot = sessionStorage.getItem("asterisk-fresh-shot"); } catch (e) {}
    if (kept && look && shot && shot.indexOf("data:image/") === 0) {
      document.documentElement.style.setProperty("--shot", 'url("' + shot + '")');
      document.documentElement.classList.add("shot");
    }
    // The moving glows take their place from the clock, not from when the page started, so
    // they carry on where they were when the window starts afresh. (319176 s is a whole
    // number of rounds for each of the four glows.)
    document.documentElement.style.setProperty("--glow-t", "-" + ((Date.now() / 1000) % 319176).toFixed(2) + "s");
  } catch (e) {}

  window.addEventListener("error", function (e) {
    var root = document.getElementById("root");
    if (root && !root.children.length) {
      var box = document.createElement("div");
      box.style.cssText = "font:14px -apple-system,Segoe UI,sans-serif;padding:60px 40px;color:#444";
      box.innerHTML = "<b>Asterisk couldn't start.</b><br><br>Please send this to beepinhobusiness@hotmail.com:<br><br>";
      var code = document.createElement("code");
      code.textContent = (e.message || "") + " (" + (e.filename || "").split("/").pop() + ":" + e.lineno + ")";
      box.appendChild(code);
      root.appendChild(box);
    }
  });
})();
