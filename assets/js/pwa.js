(() => {
  const base = "/riehle/";

  // Keep offline/PWA caching enabled without displaying install links.
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register(base + "sw.js", { scope: base })
        .catch(error => console.warn("Riehle offline support could not be enabled:", error));
    });
  }
})();