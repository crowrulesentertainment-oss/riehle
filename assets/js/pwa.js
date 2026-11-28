(() => {
  const base = "/riehle/";
  let installPrompt = null;
  const bar = document.createElement("div");
  bar.className = "pwa-install-links";
  bar.setAttribute("aria-label", "Install Riehle Family app");

  const android = document.createElement("button");
  android.type = "button";
  android.className = "pwa-install-button";
  android.innerHTML = '<span aria-hidden="true">🤖</span> Android Download';
  android.setAttribute("aria-label", "Install Riehle Family on Android");

  const iphone = document.createElement("button");
  iphone.type = "button";
  iphone.className = "pwa-install-button pwa-iphone-button";
  iphone.innerHTML = '<span aria-hidden="true"></span> iPhone Install';
  iphone.setAttribute("aria-label", "Install Riehle Family on iPhone");

  bar.append(android, iphone);
  document.body.appendChild(bar);

  const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isInstalled()) bar.hidden = true;

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
    bar.hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    bar.hidden = true;
  });

  android.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
    } else {
      alert("Install Riehle Family on Android:\n1. Open this page in Chrome.\n2. Tap the browser menu (⋮).\n3. Choose Install app or Add to Home screen.\n\nThis installs the app on your home screen; it is not a Play Store download.");
    }
  });

  iphone.addEventListener("click", () => {
    alert("Install Riehle Family on iPhone or iPad:\n1. Open this page in Safari.\n2. Tap the Share button.\n3. Choose Add to Home Screen.\n4. Tap Add.\n\nThe app will appear on your home screen; it is not an App Store download.");
  });

  if (isIOS()) {
    iphone.classList.add("pwa-platform-highlight");
  }

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => navigator.serviceWorker.register(base + "sw.js", {scope: base}).catch(error => console.warn("Riehle offline support could not be enabled:", error)));
  }
})();