(() => {
  const base = "/riehle/";
  let installPrompt = null;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pwa-install-button";
  button.id = "installRiehleApp";
  button.innerHTML = '<span aria-hidden="true">⬇</span> Install Family App';
  button.setAttribute("aria-label", "Install Riehle Family app");
  document.body.appendChild(button);

  const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isInstalled()) button.hidden = true;

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    button.hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    button.hidden = true;
  });

  button.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      return;
    }
    if (isIOS()) {
      alert("To install Riehle Family on your iPhone or iPad:\n1. Open this site in Safari.\n2. Tap the Share button.\n3. Choose Add to Home Screen.\n4. Tap Add.");
    } else {
      alert("To install Riehle Family:\n1. Open this site in Chrome.\n2. Tap the browser menu (⋮).\n3. Choose Install app or Add to Home screen.");
    }
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => navigator.serviceWorker.register(base + "sw.js", {scope: base}).catch(error => console.warn("Riehle offline support could not be enabled:", error)));
  }
})();