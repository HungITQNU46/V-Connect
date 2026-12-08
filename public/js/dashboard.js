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

  const avatarFile = document.getElementById("org-avatar-file");
  const avatarPreview = document.getElementById("org-avatar-preview");
  const avatarFallback = document.getElementById("org-avatar-fallback");
  const avatarValue = document.getElementById("org-avatar-value");
  const avatarRemove = document.getElementById("org-avatar-remove");
  const avatarHint = document.getElementById("org-avatar-hint");
  const settingsForm = avatarFile?.closest("form");
  const submitButton = settingsForm?.querySelector('button[type="submit"]');
  const defaultHint = "Hỗ trợ ảnh PNG, JPG, WEBP, GIF — ảnh lớn sẽ tự động thu gọn.";

  function resizeImageToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 320;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(objectUrl);
            reject(new Error("Canvas unavailable"));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const outputType = file.type === "image/png" ? "image/png" : "image/jpeg";
          let dataUrl = canvas.toDataURL(outputType, 0.85);
          if (dataUrl.length > 700000) {
            dataUrl = canvas.toDataURL("image/jpeg", 0.78);
          }
          URL.revokeObjectURL(objectUrl);
          resolve(dataUrl);
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Invalid image"));
      };
      img.src = objectUrl;
    });
  }

  avatarFile?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      if (avatarHint) {
        avatarHint.textContent = "Vui lòng chọn tệp ảnh hợp lệ (PNG, JPG, WEBP, GIF).";
        avatarHint.classList.add("is-error");
      }
      event.target.value = "";
      return;
    }

    if (submitButton) submitButton.disabled = true;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      if (!dataUrl || !avatarPreview || !avatarFallback || !avatarValue) return;
      avatarPreview.src = dataUrl;
      avatarPreview.hidden = false;
      avatarFallback.hidden = true;
      avatarValue.value = dataUrl;
      if (avatarRemove) avatarRemove.hidden = false;
      if (avatarHint) {
        avatarHint.textContent = "Ảnh mới đã sẵn sàng. Nhấn \"Lưu thông tin\" để cập nhật.";
        avatarHint.classList.remove("is-error");
      }
    } catch {
      if (avatarHint) {
        avatarHint.textContent = "Không thể xử lý tệp ảnh đã chọn. Hãy thử ảnh khác.";
        avatarHint.classList.add("is-error");
      }
      event.target.value = "";
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  avatarRemove?.addEventListener("click", () => {
    if (avatarPreview) {
      avatarPreview.removeAttribute("src");
      avatarPreview.hidden = true;
    }
    if (avatarFallback) avatarFallback.hidden = false;
    if (avatarValue) avatarValue.value = "";
    if (avatarFile) avatarFile.value = "";
    avatarRemove.hidden = true;
    if (avatarHint) {
      avatarHint.textContent = defaultHint;
      avatarHint.classList.remove("is-error");
    }
  });

  document.querySelectorAll("[data-toggle-password]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.togglePassword);
      if (!input) return;
      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      button.textContent = isHidden ? "Ẩn" : "Hiện";
      button.setAttribute("aria-label", isHidden ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    });
  });

  const passwordForm = document.getElementById("org-password-form");
  if (passwordForm) {
    const newPassword = document.getElementById("newPassword");
    const confirmPassword = document.getElementById("confirmPassword");
    const validateMatch = () => {
      if (!newPassword || !confirmPassword) return;
      confirmPassword.setCustomValidity(
        confirmPassword.value && confirmPassword.value !== newPassword.value
          ? "Mật khẩu nhập lại chưa khớp."
          : ""
      );
    };
    newPassword?.addEventListener("input", validateMatch);
    confirmPassword?.addEventListener("input", validateMatch);
    passwordForm.addEventListener("submit", validateMatch);
  }

  if (window.lucide) {
    window.lucide.createIcons();
  }
})();
