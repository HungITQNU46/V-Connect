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

  function resizeImageToDataUrl(file, maxDim = 320) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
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

  // Avatar upload & compression on organizer settings
  const avatarFile = document.getElementById("org-avatar-file");
  const avatarPreview = document.getElementById("org-avatar-preview");
  const avatarFallback = document.getElementById("org-avatar-fallback");
  const avatarValue = document.getElementById("org-avatar-value");
  const avatarRemove = document.getElementById("org-avatar-remove");
  const avatarHint = document.getElementById("org-avatar-hint");
  const settingsForm = avatarFile?.closest("form");
  const submitButton = settingsForm?.querySelector('button[type="submit"]');
  const defaultHint = "Hỗ trợ ảnh PNG, JPG, WEBP, GIF — ảnh lớn sẽ tự động thu gọn.";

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
      const dataUrl = await resizeImageToDataUrl(file, 320);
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

  // Password show/hide toggles & match validation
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

  // Toggle collapsible panels & inline drawers
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const toggleBtn = target.closest("[data-toggle-panel]");
    if (toggleBtn) {
      const panel = document.getElementById(toggleBtn.dataset.togglePanel);
      if (panel) {
        panel.hidden = !panel.hidden;
        if (!panel.hidden) panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      return;
    }

    if (target.closest("[data-add-task-row]")) {
      const container = document.getElementById("task-rows");
      if (!container) return;
      const row = document.createElement("div");
      row.className = "vol-dynamic-row";
      row.setAttribute("data-task-row", "");
      row.innerHTML =
        '<input type="hidden" name="taskId" value="">' +
        '<input name="taskName" placeholder="Tên đầu việc *" maxlength="140" required>' +
        '<input name="taskNeeded" type="number" min="1" max="5000" placeholder="Số người" value="5" required>' +
        '<input name="taskRequiredSkills" placeholder="Kỹ năng bắt buộc (VD: Hậu cần, Sơ cứu)">' +
        '<input name="taskPreferredSkills" placeholder="Kỹ năng ưu tiên (VD: Truyền thông)">' +
        '<button type="button" class="vol-icon-button" data-remove-row aria-label="Xóa đầu việc"><i data-lucide="trash-2"></i></button>';
      container.appendChild(row);
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    if (target.closest("[data-add-item-row]")) {
      const container = document.getElementById("item-rows");
      if (!container) return;
      const row = document.createElement("div");
      row.className = "vol-dynamic-row vol-item-row";
      row.setAttribute("data-item-row", "");
      row.innerHTML =
        '<input type="hidden" name="itemId" value="">' +
        '<input name="itemName" placeholder="Tên hiện vật (VD: Mì gói, Áo ấm)" maxlength="140">' +
        '<input name="itemTargetQty" type="number" min="1" placeholder="Mục tiêu" value="50">' +
        '<input name="itemUnit" placeholder="Đơn vị (thùng, kg, chiếc)" maxlength="30" value="phần">' +
        '<button type="button" class="vol-icon-button" data-remove-row aria-label="Xóa hiện vật"><i data-lucide="trash-2"></i></button>';
      container.appendChild(row);
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    const removeBtn = target.closest("[data-remove-row]");
    if (removeBtn) {
      const row = removeBtn.closest(".vol-dynamic-row");
      const parent = row?.parentElement;
      if (row && parent && parent.children.length > 1) {
        row.remove();
      }
    }
  });

  // Auto-submit dropdowns (e.g. inline task assignment or role selector)
  document.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) return;

    if (target.matches("[data-auto-submit]")) {
      const form = target.closest("form");
      if (!form) return;
      target.classList.add("is-submitting");
      form.submit();
      return;
    }

    if (target.matches("[data-action-select]")) {
      const option = target.selectedOptions?.[0];
      const actionUrl = option?.value || "";
      if (!actionUrl) return;

      const confirmMsg = option.dataset.confirm;
      if (confirmMsg && !window.confirm(confirmMsg)) {
        target.value = "";
        return;
      }

      target.classList.add("is-submitting");
      const form = document.createElement("form");
      form.method = "post";
      form.action = actionUrl;
      if (option.dataset.field && option.dataset.fieldValue !== undefined) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = option.dataset.field;
        input.value = option.dataset.fieldValue;
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    }
  });

  // Contribution kind switcher (money vs items)
  document.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement) || !target.matches("[data-contrib-kind]")) return;
    const form = target.closest("form");
    if (!form) return;
    const isItems = target.value === "items";
    form.querySelectorAll("[data-kind-money]").forEach((el) => { el.hidden = isItems; });
    form.querySelectorAll("[data-kind-items]").forEach((el) => { el.hidden = !isItems; });
  });

  // Activity cover image compression & live preview
  const coverFile = document.getElementById("activity-cover-file");
  const coverPreviewWrap = document.getElementById("activity-cover-preview-wrap");
  const coverPreview = document.getElementById("activity-cover-preview");
  const coverValue = document.getElementById("activity-cover-value");
  const coverRemove = document.getElementById("activity-cover-remove");
  const coverHint = document.getElementById("activity-cover-hint");

  coverFile?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      if (coverHint) {
        coverHint.textContent = "Vui lòng chọn tệp ảnh hợp lệ (PNG, JPG, WEBP, GIF).";
        coverHint.classList.add("is-error");
        coverHint.hidden = false;
      }
      event.target.value = "";
      return;
    }
    const form = coverFile.closest("form");
    const btn = form?.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 960);
      if (coverPreview && coverPreviewWrap && coverValue) {
        coverPreview.src = dataUrl;
        coverPreviewWrap.hidden = false;
        coverValue.value = dataUrl;
      }
      if (coverRemove) coverRemove.hidden = false;
      if (coverHint) {
        coverHint.textContent = "";
        coverHint.classList.remove("is-error");
        coverHint.hidden = true;
      }
    } catch {
      if (coverHint) {
        coverHint.textContent = "Không thể xử lý tệp ảnh đã chọn. Hãy thử ảnh khác.";
        coverHint.classList.add("is-error");
        coverHint.hidden = false;
      }
      event.target.value = "";
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  coverRemove?.addEventListener("click", () => {
    if (coverPreview) coverPreview.removeAttribute("src");
    if (coverPreviewWrap) coverPreviewWrap.hidden = true;
    if (coverValue) coverValue.value = "";
    if (coverFile) coverFile.value = "";
    coverRemove.hidden = true;
    if (coverHint) {
      coverHint.textContent = "";
      coverHint.classList.remove("is-error");
      coverHint.hidden = true;
    }
  });

  // Disbursement photo evidence compression
  document.addEventListener("change", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.matches("[data-evidence-file]")) return;
    const file = target.files?.[0];
    const hidden = target.parentElement?.querySelector('input[name="evidenceImage"]');
    if (!file || !hidden) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      target.value = "";
      return;
    }
    const form = target.closest("form");
    const btn = form?.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      hidden.value = await resizeImageToDataUrl(file, 720);
    } catch {
      hidden.value = "";
      target.value = "";
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  if (window.lucide) {
    window.lucide.createIcons();
  }
})();
