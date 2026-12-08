(() => {
  const toolbarToggle = document.querySelector("[data-toggle-toolbar]");
  const toolbarLogo = toolbarToggle?.querySelector(".vol-brand-mark");

  toolbarToggle?.addEventListener("click", () => {
    const isCollapsed = document.body.classList.toggle("vol-toolbar-collapsed");
    toolbarToggle.setAttribute("aria-expanded", String(!isCollapsed));
    toolbarLogo?.classList.remove("is-spinning");
    void toolbarLogo?.offsetWidth;
    toolbarLogo?.classList.add("is-spinning");
  });

  toolbarLogo?.addEventListener("animationend", () => {
    toolbarLogo.classList.remove("is-spinning");
  });

  if (window.lucide) {
    window.lucide.createIcons();
  }
})();
