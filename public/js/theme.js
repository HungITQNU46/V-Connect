(() => {
  const themeKey = "vconnect-theme";
  const root = document.documentElement;
  const toggle = document.getElementById("theme-toggle");

  if (!toggle) {
    return;
  }

  const applyTheme = (theme) => {
    const isDark = theme === "dark";
    root.dataset.theme = isDark ? "dark" : "light";
    toggle.setAttribute("aria-pressed", String(isDark));

    const label = isDark ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối";
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("title", label);
    localStorage.setItem(themeKey, root.dataset.theme);
  };

  applyTheme(root.dataset.theme);
  toggle.addEventListener("click", () => {
    applyTheme(root.dataset.theme === "dark" ? "light" : "dark");
  });
})();
