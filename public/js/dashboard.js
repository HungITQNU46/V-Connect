(() => {
  const sidebar = document.getElementById("dashboard-sidebar");
  const menuButton = document.querySelector(".mobile-menu");
  const overlay = document.querySelector("[data-sidebar-overlay]");
  if (!sidebar || !menuButton || !overlay) return;

  const closeMenu = () => {
    sidebar.classList.remove("is-open");
    overlay.classList.remove("is-visible");
    menuButton.setAttribute("aria-expanded", "false");
  };
  const toggleMenu = () => {
    const isOpen = sidebar.classList.toggle("is-open");
    overlay.classList.toggle("is-visible", isOpen);
    menuButton.setAttribute("aria-expanded", String(isOpen));
  };

  menuButton.addEventListener("click", toggleMenu);
  overlay.addEventListener("click", closeMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  if (window.lucide) window.lucide.createIcons();
})();
