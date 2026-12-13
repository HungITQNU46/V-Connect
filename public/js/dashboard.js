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

  // Organizer Notification Composer: dynamic recipient, character counters, preview & draft
  const notifForm = document.getElementById("org-notification-form");
  if (notifForm) {
    const DRAFT_KEY = "vconnect-org-notif-draft-v1";
    const titleInput = document.getElementById("notif-title-input");
    const msgInput = document.getElementById("notif-message-input");
    const typeSelect = document.getElementById("notif-type-select");
    const scopeSelect = document.getElementById("notif-scope-select");
    const actWrap = document.getElementById("notif-activity-wrap");
    const actSelect = document.getElementById("notif-activity-select");
    const userWrap = document.getElementById("notif-user-wrap");
    const userSelect = document.getElementById("notif-user-select");
    const targetHidden = document.getElementById("notif-target-value");
    const previewBox = document.getElementById("notif-preview-box");
    const previewToggle = document.getElementById("notif-preview-toggle");
    const previewType = document.getElementById("notif-preview-type");
    const previewTitle = document.getElementById("notif-preview-title");
    const previewBody = document.getElementById("notif-preview-body");
    const previewRecipient = document.getElementById("notif-preview-recipient");
    const saveDraftBtn = document.getElementById("notif-save-draft");
    const clearBtn = document.getElementById("notif-clear-btn");
    const draftStatus = document.getElementById("notif-draft-status");

    const syncTarget = () => {
      const scope = scopeSelect?.value || "all_my_volunteers";
      if (actWrap) actWrap.hidden = scope !== "activity";
      if (userWrap) userWrap.hidden = scope !== "user";
      if (actSelect) actSelect.required = scope === "activity";
      if (userSelect) userSelect.required = scope === "user";

      if (scope === "activity") {
        targetHidden.value = actSelect?.value ? `activity:${actSelect.value}` : "";
      } else if (scope === "user") {
        targetHidden.value = userSelect?.value ? `user:${userSelect.value}` : "";
      } else {
        targetHidden.value = "all_my_volunteers";
      }
      updatePreview();
    };

    const updateCharCounters = () => {
      document.querySelectorAll("[data-char-count]").forEach((counter) => {
        const el = document.getElementById(counter.dataset.charCount);
        if (!el) return;
        const max = Number(el.getAttribute("maxlength")) || 0;
        const len = el.value.length;
        counter.textContent = max ? `${len} / ${max}` : `${len}`;
        counter.classList.toggle("is-near-limit", max > 0 && len >= max * 0.88);
      });
    };

    const updatePreview = () => {
      if (!previewBox) return;
      if (previewType && typeSelect) {
        previewType.textContent = typeSelect.selectedOptions?.[0]?.textContent || "Thông báo";
        previewType.className = `vol-status-chip ${typeSelect.value === "urgent" ? "is-warn" : "is-open"}`;
      }
      if (previewTitle) {
        previewTitle.textContent = titleInput?.value.trim() || "Chưa nhập tiêu đề thông báo";
      }
      if (previewBody) {
        previewBody.textContent = msgInput?.value.trim() || "Nội dung thông báo sẽ hiển thị tại đây...";
      }
      if (previewRecipient) {
        const scope = scopeSelect?.value || "all_my_volunteers";
        let recText = "Tất cả TNV đã tham gia hoạt động của tổ chức";
        if (scope === "activity") {
          recText = actSelect?.value
            ? `TNV hoạt động: ${actSelect.selectedOptions?.[0]?.textContent || ""}`
            : "Chưa chọn hoạt động";
        } else if (scope === "user") {
          recText = userSelect?.value
            ? userSelect.selectedOptions?.[0]?.textContent || ""
            : "Chưa chọn tình nguyện viên";
        }
        previewRecipient.textContent = `Người nhận: ${recText}`;
      }
    };

    const showDraftNote = (msg) => {
      if (!draftStatus) return;
      draftStatus.textContent = msg;
      draftStatus.hidden = !msg;
    };

    // Restore saved draft if present
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (saved && (saved.title || saved.message)) {
        if (titleInput && saved.title) titleInput.value = saved.title;
        if (msgInput && saved.message) msgInput.value = saved.message;
        if (typeSelect && saved.type) typeSelect.value = saved.type;
        if (scopeSelect && saved.scope && !scopeSelect.querySelector(`option[value="${saved.scope}"]`)?.disabled) {
          scopeSelect.value = saved.scope;
        }
        if (actSelect && saved.activityId) actSelect.value = saved.activityId;
        if (userSelect && saved.userId) userSelect.value = saved.userId;
        showDraftNote("Đã khôi phục bản nháp thông báo đã lưu gần nhất.");
      }
    } catch {
      // ignore storage errors
    }

    scopeSelect?.addEventListener("change", syncTarget);
    actSelect?.addEventListener("change", syncTarget);
    userSelect?.addEventListener("change", syncTarget);
    typeSelect?.addEventListener("change", updatePreview);
    titleInput?.addEventListener("input", () => { updateCharCounters(); updatePreview(); });
    msgInput?.addEventListener("input", () => { updateCharCounters(); updatePreview(); });

    previewToggle?.addEventListener("click", () => {
      if (!previewBox) return;
      previewBox.hidden = !previewBox.hidden;
      updatePreview();
    });

    saveDraftBtn?.addEventListener("click", () => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          title: titleInput?.value || "",
          message: msgInput?.value || "",
          type: typeSelect?.value || "reminder",
          scope: scopeSelect?.value || "all_my_volunteers",
          activityId: actSelect?.value || "",
          userId: userSelect?.value || ""
        }));
        showDraftNote("Đã lưu nháp thông báo vào trình duyệt.");
      } catch {
        showDraftNote("Không thể lưu nháp trên trình duyệt này.");
      }
    });

    clearBtn?.addEventListener("click", () => {
      if (titleInput) titleInput.value = "";
      if (msgInput) msgInput.value = "";
      if (typeSelect) typeSelect.value = "reminder";
      if (scopeSelect) scopeSelect.value = "all_my_volunteers";
      if (actSelect) actSelect.value = "";
      if (userSelect) userSelect.value = "";
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* noop */ }
      syncTarget();
      updateCharCounters();
      showDraftNote("Đã xóa nội dung soạn thảo.");
    });

    notifForm.addEventListener("submit", (event) => {
      syncTarget();
      if (!targetHidden.value) {
        event.preventDefault();
        showDraftNote("Vui lòng chọn hoạt động hoặc tình nguyện viên cụ thể trước khi gửi.");
        return;
      }
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* noop */ }
    });

    syncTarget();
    updateCharCounters();
  }

  // Admin User Detail Read-Only Modal
  const detailDialog = document.getElementById("admin-user-detail-dialog");
  if (detailDialog) {
    const detailAvatar = document.getElementById("detail-avatar");
    const detailTitle = document.getElementById("admin-detail-title");
    const detailBadges = document.getElementById("detail-badges");
    const detailBody = document.getElementById("detail-body");

    const addBadge = (text, tone) => {
      const chip = document.createElement("span");
      chip.className = `vol-status-chip ${tone || ""}`.trim();
      chip.textContent = text;
      detailBadges.appendChild(chip);
    };

    const addInfoRow = (grid, label, value, isTabular = false, isFull = false) => {
      const item = document.createElement("div");
      item.className = `vol-detail-item${isFull ? " is-full" : ""}`;
      const dt = document.createElement("small");
      dt.textContent = label;
      const dd = document.createElement("strong");
      if (isTabular) dd.className = "vol-num-tabular";
      dd.textContent = value || "Chưa cập nhật";
      if (!value) dd.classList.add("is-muted");
      item.append(dt, dd);
      grid.appendChild(item);
    };

    const addTagSection = (container, label, items) => {
      if (!Array.isArray(items) || !items.length) return;
      const wrap = document.createElement("div");
      wrap.className = "vol-detail-item is-full";
      const dt = document.createElement("small");
      dt.textContent = label;
      const list = document.createElement("div");
      list.className = "vol-org-chips";
      items.forEach((tag) => {
        const span = document.createElement("span");
        span.className = "vol-detail-tag";
        span.textContent = tag;
        list.appendChild(span);
      });
      wrap.append(dt, list);
      container.appendChild(wrap);
    };

    document.addEventListener("click", (event) => {
      const closeTrigger = event.target instanceof Element ? event.target.closest("[data-close-detail]") : null;
      if (closeTrigger) {
        detailDialog.close();
        return;
      }

      const btn = event.target instanceof Element ? event.target.closest("[data-user-detail]") : null;
      if (!btn) return;

      let info;
      try {
        info = JSON.parse(btn.dataset.userDetail || "{}");
      } catch {
        return;
      }

      detailTitle.textContent = info.displayName || "Tài khoản";

      detailAvatar.className = `vol-table-avatar vol-detail-avatar ${info.avatarTone || "is-vol"}`;
      detailAvatar.replaceChildren();
      const initialsSpan = document.createElement("span");
      initialsSpan.className = "vol-avatar-initials";
      initialsSpan.textContent = info.initials || "VC";
      detailAvatar.appendChild(initialsSpan);
      if (info.avatar) {
        const img = document.createElement("img");
        img.src = info.avatar;
        img.alt = "";
        img.onerror = () => img.remove();
        detailAvatar.appendChild(img);
      }

      detailBadges.replaceChildren();
      addBadge(info.roleText || "Người dùng", info.role === "admin" ? "is-open" : "");
      addBadge(info.presenceText || "Ngoại tuyến", info.presenceTone || "is-offline");
      if (info.orgStatusText) {
        addBadge(info.orgStatusText, info.orgStatusTone || "is-warn");
      }

      detailBody.replaceChildren();

      if (info.role === "organizer") {
        const statsStrip = document.createElement("div");
        statsStrip.className = "vol-detail-stat-strip";
        [
          ["Hoạt động", String(info.activityCount || 0)],
          ["Chiến dịch tiếp sức", String(info.campaignCount || 0)],
          ["Quỹ huy động", info.totalRaised || "0đ"]
        ].forEach(([label, val]) => {
          const box = document.createElement("div");
          box.className = "vol-detail-stat-box";
          const sm = document.createElement("small");
          sm.textContent = label;
          const st = document.createElement("strong");
          st.className = "vol-num-tabular";
          st.textContent = val;
          box.append(sm, st);
          statsStrip.appendChild(box);
        });
        detailBody.appendChild(statsStrip);
      }

      const grid = document.createElement("div");
      grid.className = "vol-detail-info-grid";

      if (info.role === "organizer") {
        addInfoRow(grid, "Tên tổ chức / Câu lạc bộ", info.organizationName || info.displayName);
        addInfoRow(grid, "Người đại diện", info.repName);
      } else {
        addInfoRow(grid, "Họ và tên", info.displayName);
        addInfoRow(grid, "Vai trò", info.roleText);
      }
      addInfoRow(grid, "Email đăng nhập", info.email);
      addInfoRow(grid, "Số điện thoại", info.phone, true);
      addInfoRow(grid, "Khu vực hoạt động", info.region);
      addInfoRow(grid, "Ngày tạo tài khoản", info.createdAt, true);
      addInfoRow(grid, "Hoạt động gần nhất", info.presenceText === "Đang hoạt động" ? "Đang trực tuyến" : info.lastSeenLabel);

      if (info.role === "volunteer") {
        addInfoRow(
          grid,
          "Thành tích tình nguyện",
          `${info.joinedActivitiesCount || 0} hoạt động đã duyệt · ${info.verifiedHours || 0} giờ xác minh`,
          true
        );
      }

      if (info.lockReason) {
        addInfoRow(grid, "Lý do khóa tài khoản", info.lockReason, false, true);
      }
      if (info.bio) {
        addInfoRow(grid, "Giới thiệu", info.bio, false, true);
      }

      addTagSection(grid, "Kỹ năng", info.skills);
      addTagSection(grid, "Sở thích / Lĩnh vực quan tâm", info.interests);
      addTagSection(grid, "Lịch rảnh thường xuyên", info.availability);

      detailBody.appendChild(grid);
      detailDialog.showModal();
      if (window.lucide) window.lucide.createIcons();
    });

    detailDialog.addEventListener("click", (event) => {
      if (event.target === detailDialog) detailDialog.close();
    });
  }

  // =========================================================================
  // KYC FILE PREVIEW MODAL (Admin & Organizer — supports JPG, PNG & PDF)
  // =========================================================================
  const kycPreviewDialog = document.getElementById("kyc-file-preview-dialog");
  if (kycPreviewDialog) {
    const previewTitle = document.getElementById("kyc-preview-title");
    const previewFileName = document.getElementById("kyc-preview-filename");
    const previewOpenTab = document.getElementById("kyc-preview-open-tab");
    const previewStage = document.getElementById("kyc-preview-stage");

    const openKycPreview = ({ url, gallery, mime, title, fileName }) => {
      if (!url || !previewStage) return;
      const urls = Array.isArray(gallery) && gallery.length ? gallery : [url];
      if (previewTitle) previewTitle.textContent = title || "Tài liệu minh chứng";
      if (previewFileName) {
        previewFileName.textContent = urls.length > 1
          ? `${fileName ? `${fileName} · ` : ""}${urls.length} ảnh`
          : fileName || "";
      }
      if (previewOpenTab) previewOpenTab.href = urls[0];
      previewStage.replaceChildren();

      if (mime === "application/pdf") {
        const iframe = document.createElement("iframe");
        iframe.className = "vol-kyc-pdf-frame";
        iframe.src = urls[0];
        iframe.title = title || "Tài liệu PDF";
        previewStage.appendChild(iframe);
      } else {
        const img = document.createElement("img");
        img.className = "vol-kyc-img-frame";
        img.src = urls[0];
        img.alt = title || "Ảnh minh chứng";
        previewStage.appendChild(img);

        if (urls.length > 1) {
          const strip = document.createElement("div");
          strip.className = "vol-kyc-gallery-strip";
          urls.forEach((srcUrl, idx) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `vol-kyc-gallery-thumb${idx === 0 ? " is-active" : ""}`;
            const thumb = document.createElement("img");
            thumb.src = srcUrl;
            thumb.alt = `Ảnh ${idx + 1}`;
            btn.appendChild(thumb);
            btn.addEventListener("click", () => {
              img.src = srcUrl;
              if (previewOpenTab) previewOpenTab.href = srcUrl;
              strip.querySelectorAll(".vol-kyc-gallery-thumb").forEach((b) => b.classList.remove("is-active"));
              btn.classList.add("is-active");
            });
            strip.appendChild(btn);
          });
          previewStage.appendChild(strip);
        }
      }
      kycPreviewDialog.showModal();
      if (window.lucide) window.lucide.createIcons();
    };

    const closeKycPreview = () => {
      kycPreviewDialog.close();
      if (previewStage) previewStage.replaceChildren();
    };

    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest("[data-close-kyc-preview]")) {
        closeKycPreview();
        return;
      }
      const trigger = target.closest("[data-kyc-preview-url]");
      if (trigger) {
        let gallery = [];
        try {
          if (trigger.dataset.kycPreviewGallery) {
            gallery = JSON.parse(trigger.dataset.kycPreviewGallery);
          }
        } catch {
          gallery = [];
        }
        openKycPreview({
          url: trigger.dataset.kycPreviewUrl,
          gallery,
          mime: trigger.dataset.kycPreviewMime || "",
          title: trigger.dataset.kycPreviewTitle || "",
          fileName: trigger.dataset.kycPreviewName || ""
        });
      }
    });

    kycPreviewDialog.addEventListener("click", (event) => {
      if (event.target === kycPreviewDialog) closeKycPreview();
    });
  }

  // =========================================================================
  // ADMIN KYC REJECT MODAL & DECISION DROPDOWN (Phê duyệt / Đã xác minh / Từ chối)
  // =========================================================================
  const kycRejectDialog = document.getElementById("admin-kyc-reject-dialog");
  if (kycRejectDialog) {
    const rejectForm = document.getElementById("admin-kyc-reject-form");
    const rejectOrgLabel = document.getElementById("kyc-reject-org-label");
    const rejectInput = document.getElementById("kyc-reject-reason-input");
    let pendingDecisionSelect = null;
    let isSubmittingReject = false;

    const resetPendingSelect = () => {
      if (pendingDecisionSelect && !isSubmittingReject) {
        pendingDecisionSelect.value = pendingDecisionSelect.dataset.prevValue ?? "";
      }
      pendingDecisionSelect = null;
      isSubmittingReject = false;
    };

    const openRejectModal = (actionUrl, orgName, triggerSelect = null) => {
      if (!rejectForm) return;
      pendingDecisionSelect = triggerSelect;
      isSubmittingReject = false;
      rejectForm.action = actionUrl || "";
      if (rejectOrgLabel) {
        rejectOrgLabel.textContent = `Tổ chức: ${orgName || ""}`;
      }
      if (rejectInput) rejectInput.value = "";
      kycRejectDialog.showModal();
      rejectInput?.focus();
    };

    rejectForm?.addEventListener("submit", () => {
      isSubmittingReject = true;
    });

    kycRejectDialog.addEventListener("close", resetPendingSelect);

    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      if (target.closest("[data-close-kyc-reject]")) {
        kycRejectDialog.close();
        return;
      }

      const quickBtn = target.closest("[data-quick-reason]");
      if (quickBtn && rejectInput) {
        rejectInput.value = quickBtn.dataset.quickReason || "";
        rejectInput.focus();
        return;
      }

      const openBtn = target.closest("[data-open-kyc-reject]");
      if (openBtn && rejectForm) {
        openRejectModal(openBtn.dataset.rejectAction, openBtn.dataset.rejectOrg, null);
      }
    });

    document.addEventListener("change", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLSelectElement) || !target.matches("[data-kyc-decision-select]")) return;

      const decision = target.value;
      const prevValue = target.dataset.prevValue ?? "";
      const currentStatus = target.dataset.currentStatus || "";
      const orgName = target.dataset.orgName || "Ban tổ chức";

      if (decision === "approve" || decision === "verified") {
        if (currentStatus === "verified") {
          target.value = "verified";
          return;
        }
        const confirmMsg =
          decision === "verified"
            ? `Xác nhận đánh dấu "Đã xác minh" cho hồ sơ của ${orgName}?`
            : `Phê duyệt hồ sơ xác minh của ${orgName}?`;
        if (!window.confirm(confirmMsg)) {
          target.value = prevValue;
          return;
        }
        target.classList.add("is-submitting");
        const form = document.createElement("form");
        form.method = "post";
        form.action = target.dataset.approveAction || "";
        document.body.appendChild(form);
        form.submit();
        return;
      }

      if (decision === "reject") {
        openRejectModal(target.dataset.rejectAction, orgName, target);
      }
    });

    kycRejectDialog.addEventListener("click", (event) => {
      if (event.target === kycRejectDialog) kycRejectDialog.close();
    });
  }

  // =========================================================================
  // ORGANIZER 2-STEP KYC DYNAMIC FORM (Type 1 / Type 2 / Type 3)
  // =========================================================================
  const kycForm = document.getElementById("org-kyc-form");
  if (kycForm) {
    let config = null;
    try {
      config = JSON.parse(kycForm.dataset.kycConfig || "null");
    } catch {
      config = null;
    }

    if (config && config.types) {
      const dynamicContainer = document.getElementById("kyc-dynamic-fields");
      const errorBox = document.getElementById("kyc-form-error");
      const errorText = document.getElementById("kyc-form-error-text");
      const submitBtn = document.getElementById("kyc-submit-btn");
      const allowedMimes = ["application/pdf", "image/jpeg", "image/png"];
      const maxBytes = Number(config.maxBytes) || 5 * 1024 * 1024;
      const uploadedFiles = {}; // { [slot]: { fileName, mimeType, sizeBytes, dataUrl } }

      const showError = (msg) => {
        if (!errorBox || !errorText) return;
        errorText.textContent = msg || "";
        errorBox.hidden = !msg;
        if (msg) errorBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };

      const formatSize = (bytes) => {
        const n = Number(bytes) || 0;
        if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
        return `${Math.max(1, Math.round(n / 1024))} KB`;
      };

      const readFileAsDataUrl = (file) =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Không thể đọc tệp đã chọn."));
          reader.readAsDataURL(file);
        });

      const detectKycMime = (file) => {
        const raw = String(file.type || "").toLowerCase();
        if (raw === "image/jpg") return "image/jpeg";
        if (allowedMimes.includes(raw)) return raw;
        const name = String(file.name || "").toLowerCase();
        if (name.endsWith(".pdf")) return "application/pdf";
        if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
        if (name.endsWith(".png")) return "image/png";
        return raw;
      };

      const prepareKycFile = async (file, mime) => {
        const rawDataUrl = await readFileAsDataUrl(file);
        // Nếu là PDF hoặc ảnh nhỏ (<= 700KB), giữ nguyên file gốc
        if (mime === "application/pdf" || file.size <= 700 * 1024) {
          return {
            fileName: file.name,
            mimeType: mime,
            sizeBytes: file.size,
            dataUrl: rawDataUrl
          };
        }
        // Tự động nén ảnh dung lượng lớn (từ điện thoại) xuống tối đa 1800px để tải nhanh & không vượt giới hạn lưu trữ
        try {
          const compressed = await new Promise((resolve, reject) => {
            const objectUrl = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
              try {
                const maxSide = 1800;
                const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
                const w = Math.max(1, Math.round(img.width * scale));
                const h = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement("canvas");
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d");
                if (!ctx) {
                  URL.revokeObjectURL(objectUrl);
                  reject(new Error("Canvas unavailable"));
                  return;
                }
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, w, h);
                ctx.drawImage(img, 0, 0, w, h);
                const outUrl = canvas.toDataURL("image/jpeg", 0.85);
                URL.revokeObjectURL(objectUrl);
                resolve(outUrl);
              } catch (err) {
                URL.revokeObjectURL(objectUrl);
                reject(err);
              }
            };
            img.onerror = () => {
              URL.revokeObjectURL(objectUrl);
              reject(new Error("Image decode failed"));
            };
            img.src = objectUrl;
          });
          if (compressed && compressed.length < rawDataUrl.length) {
            const approxBytes = Math.round(((compressed.split(",")[1] || "").length * 3) / 4);
            return {
              fileName: file.name.replace(/\.png$/i, ".jpg"),
              mimeType: "image/jpeg",
              sizeBytes: approxBytes,
              dataUrl: compressed
            };
          }
        } catch {
          // fallback to original image
        }
        return {
          fileName: file.name,
          mimeType: mime,
          sizeBytes: file.size,
          dataUrl: rawDataUrl
        };
      };

      const normalizeSocialUrl = (raw) => {
        const trimmed = String(raw || "").trim();
        if (!trimmed) return "";
        const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        try {
          const parsed = new URL(withProto);
          if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.includes(".")) {
            return withProto;
          }
        } catch {
          // invalid URL
        }
        return "";
      };

      const getSelectedType = () => {
        const checked = kycForm.querySelector('input[name="organizationType"]:checked');
        return checked ? checked.value : "legal_entity";
      };

      const renderDynamicFields = () => {
        const typeKey = getSelectedType();
        const typeMeta = config.types[typeKey];
        if (!typeMeta || !dynamicContainer) return;

        // Highlight active radio card
        kycForm.querySelectorAll(".vol-kyc-type-card").forEach((card) => {
          const input = card.querySelector('input[type="radio"]');
          card.classList.toggle("is-selected", Boolean(input && input.checked));
        });

        showError("");
        dynamicContainer.replaceChildren();

        const heading = document.createElement("div");
        heading.className = "vol-kyc-dynamic-head";
        const h4 = document.createElement("h4");
        h4.textContent = `Tài liệu yêu cầu cho: ${typeMeta.title}`;
        const p = document.createElement("p");
        p.textContent = "Tất cả các mục có dấu (*) đều bắt buộc. Chấp nhận PDF, JPG, PNG (tối đa 5MB/tệp).";
        heading.append(h4, p);
        dynamicContainer.appendChild(heading);

        const uploadGrid = document.createElement("div");
        uploadGrid.className = "vol-kyc-upload-grid";

        typeMeta.documents.forEach((docDef) => {
          const pendingFile = uploadedFiles[docDef.slot] || null;
          const savedFile = config.existingType === typeKey ? config.existingDocs?.[docDef.slot] || null : null;
          const activeFile = pendingFile || savedFile;

          const card = document.createElement("div");
          card.className = `vol-kyc-upload-card${activeFile ? " has-file" : ""}`;

          const top = document.createElement("div");
          top.className = "vol-kyc-upload-head";
          const titleEl = document.createElement("strong");
          titleEl.textContent = `${docDef.label} *`;
          const hintEl = document.createElement("small");
          hintEl.textContent = docDef.hint;
          top.append(titleEl, hintEl);

          const body = document.createElement("div");
          body.className = "vol-kyc-upload-body";

          const fileInfo = document.createElement("div");
          fileInfo.className = "vol-kyc-file-state";
          if (activeFile) {
            if (activeFile.mimeType && activeFile.mimeType.startsWith("image/") && (activeFile.dataUrl || activeFile.url)) {
              const thumb = document.createElement("img");
              thumb.className = "vol-kyc-thumb";
              thumb.src = activeFile.dataUrl || activeFile.url;
              thumb.alt = "";
              fileInfo.appendChild(thumb);
            } else {
              const pdfBadge = document.createElement("span");
              pdfBadge.className = "vol-kyc-pdf-badge";
              pdfBadge.textContent = "PDF";
              fileInfo.appendChild(pdfBadge);
            }
            const meta = document.createElement("div");
            meta.className = "vol-kyc-file-meta";
            const fname = document.createElement("strong");
            fname.textContent = activeFile.fileName || "Tài liệu đã tải lên";
            const fsize = document.createElement("small");
            fsize.className = "vol-num-tabular";
            fsize.textContent = `${formatSize(activeFile.sizeBytes)} · ${pendingFile ? "Sẵn sàng nộp" : "Đã lưu trước đó"}`;
            meta.append(fname, fsize);
            fileInfo.appendChild(meta);
          } else {
            const empty = document.createElement("span");
            empty.className = "vol-kyc-empty-hint";
            empty.textContent = "Chưa chọn tệp (PDF, JPG, PNG · ≤ 5MB)";
            fileInfo.appendChild(empty);
          }

          const actions = document.createElement("div");
          actions.className = "vol-kyc-upload-actions";

          const labelBtn = document.createElement("label");
          labelBtn.className = "vol-mini-btn is-approve";
          labelBtn.innerHTML = `<i data-lucide="upload"></i><span>${activeFile ? "Đổi tệp" : "Chọn tệp"}</span>`;
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
          input.hidden = true;
          input.addEventListener("change", async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            showError("");
            const mime = detectKycMime(file);
            if (!allowedMimes.includes(mime)) {
              showError(`Tệp "${file.name}" không đúng định dạng. Chỉ hỗ trợ PDF, JPG, PNG.`);
              e.target.value = "";
              return;
            }
            if (file.size > maxBytes) {
              showError(`Tệp "${file.name}" (${formatSize(file.size)}) vượt quá giới hạn tối đa 5MB.`);
              e.target.value = "";
              return;
            }
            try {
              const prepared = await prepareKycFile(file, mime);
              uploadedFiles[docDef.slot] = prepared;
              renderDynamicFields();
            } catch (err) {
              showError(err.message || "Không thể đọc tệp đã chọn.");
            }
          });
          labelBtn.appendChild(input);
          actions.appendChild(labelBtn);

          if (activeFile && (activeFile.dataUrl || activeFile.url)) {
            const prevBtn = document.createElement("button");
            prevBtn.type = "button";
            prevBtn.className = "vol-mini-btn";
            prevBtn.dataset.kycPreviewUrl = activeFile.dataUrl || activeFile.url;
            prevBtn.dataset.kycPreviewMime = activeFile.mimeType || "";
            prevBtn.dataset.kycPreviewTitle = docDef.label;
            prevBtn.dataset.kycPreviewName = activeFile.fileName || "";
            prevBtn.innerHTML = '<i data-lucide="eye"></i>Xem';
            actions.appendChild(prevBtn);
          }

          body.append(fileInfo, actions);
          card.append(top, body);
          uploadGrid.appendChild(card);
        });

        dynamicContainer.appendChild(uploadGrid);

        // Loại 3: Link Fanpage/Website + Checkbox cam kết phi lợi nhuận
        if (typeMeta.requiresSocialLink || typeMeta.requiresCommitment) {
          const extraBox = document.createElement("div");
          extraBox.className = "vol-kyc-extra-box";

          if (typeMeta.requiresSocialLink) {
            const linkLabel = document.createElement("label");
            linkLabel.className = "vol-kyc-field-label";
            linkLabel.textContent = "Link Fanpage / Website hoạt động tình nguyện *";
            const linkInput = document.createElement("input");
            linkInput.type = "url";
            linkInput.name = "socialLink";
            linkInput.id = "kyc-social-link";
            linkInput.required = true;
            linkInput.maxLength = 400;
            linkInput.placeholder = "https://facebook.com/nhom-tinh-nguyen-cua-ban";
            linkInput.value = kycForm.dataset.draftSocialLink ?? config.existingSocialLink ?? "";
            linkInput.addEventListener("input", () => {
              kycForm.dataset.draftSocialLink = linkInput.value;
            });
            linkLabel.appendChild(linkInput);
            extraBox.appendChild(linkLabel);
          }

          if (typeMeta.requiresCommitment) {
            const checkLabel = document.createElement("label");
            checkLabel.className = "vol-kyc-commitment";
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.name = "nonProfitCommitted";
            checkbox.id = "kyc-nonprofit-checkbox";
            checkbox.required = true;
            checkbox.checked =
              kycForm.dataset.draftCommitted !== undefined
                ? kycForm.dataset.draftCommitted === "true"
                : Boolean(config.existingCommitted);
            checkbox.addEventListener("change", () => {
              kycForm.dataset.draftCommitted = String(checkbox.checked);
            });
            const span = document.createElement("span");
            span.textContent =
              "Tôi cam kết tổ chức/nhóm hoạt động hoàn toàn phi lợi nhuận, minh bạch tài chính và tự chịu hoàn toàn trách nhiệm trước pháp luật về mọi thông tin, giấy tờ đã cung cấp.";
            checkLabel.append(checkbox, span);
            extraBox.appendChild(checkLabel);
          }

          dynamicContainer.appendChild(extraBox);
        }

        if (window.lucide) window.lucide.createIcons();
      };

      kycForm.querySelectorAll('input[name="organizationType"]').forEach((radio) => {
        radio.addEventListener("change", renderDynamicFields);
      });

      kycForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        showError("");

        const typeKey = getSelectedType();
        const typeMeta = config.types[typeKey];
        if (!typeMeta) {
          showError("Vui lòng chọn loại hình tổ chức.");
          return;
        }

        const docsPayload = {};
        for (const docDef of typeMeta.documents) {
          const fresh = uploadedFiles[docDef.slot];
          const saved = config.existingType === typeKey ? config.existingDocs?.[docDef.slot] : null;
          if (fresh) {
            docsPayload[docDef.slot] = { fileName: fresh.fileName, dataUrl: fresh.dataUrl };
          } else if (!saved) {
            showError(`Vui lòng tải lên đầy đủ: ${docDef.label}.`);
            return;
          }
        }

        const socialInput = document.getElementById("kyc-social-link");
        const rawSocialLink = socialInput?.value.trim() || "";
        const socialLink = normalizeSocialUrl(rawSocialLink);
        const nonProfitCommitted = Boolean(document.getElementById("kyc-nonprofit-checkbox")?.checked);

        if (typeMeta.requiresSocialLink) {
          if (!socialLink) {
            showError("Vui lòng nhập đường dẫn Fanpage hoặc Website hợp lệ (ví dụ: https://facebook.com/ten-nhom).");
            socialInput?.focus({ preventScroll: true });
            return;
          }
          if (socialInput && socialInput.value.trim() !== socialLink) {
            socialInput.value = socialLink;
            kycForm.dataset.draftSocialLink = socialLink;
          }
        }
        if (typeMeta.requiresCommitment && !nonProfitCommitted) {
          showError("Vui lòng tích chọn cam kết hoạt động phi lợi nhuận và chịu trách nhiệm pháp lý.");
          return;
        }

        if (submitBtn) {
          submitBtn.disabled = true;
          const labelSpan = submitBtn.querySelector("span");
          if (labelSpan) labelSpan.textContent = "Đang tải hồ sơ lên...";
        }

        try {
          const response = await fetch(config.submitUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              organizationType: typeKey,
              documents: docsPayload,
              socialLink,
              nonProfitCommitted
            })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            const fallbackMsg =
              response.status === 413
                ? "Tổng dung lượng tệp tải lên quá lớn. Vui lòng chọn ảnh/tệp nhẹ hơn rồi thử lại."
                : response.status === 401 || response.status === 403
                  ? "Phiên đăng nhập đã hết hạn. Vui lòng tải lại trang và đăng nhập lại."
                  : `Không thể gửi hồ sơ xác minh (mã lỗi ${response.status}). Vui lòng thử lại.`;
            showError(data.error || fallbackMsg);
            return;
          }
          window.location.href = data.redirectUrl || window.location.pathname;
        } catch {
          showError("Lỗi kết nối máy chủ khi tải hồ sơ. Vui lòng kiểm tra mạng và thử lại.");
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            const labelSpan = submitBtn.querySelector("span");
            if (labelSpan) labelSpan.textContent = "Gửi hồ sơ xác minh";
          }
        }
      });

      renderDynamicFields();
    }
  }

  // =========================================================================
  // ORGANIZER 10-MINUTE ATTENDANCE SESSION CODE COUNTDOWN & COPY
  // =========================================================================
  const countdownBadges = document.querySelectorAll("[data-countdown-expires]");
  if (countdownBadges.length) {
    const tickCountdowns = () => {
      const now = Date.now();
      countdownBadges.forEach((el) => {
        const rawIso = el.dataset.countdownExpires || "";
        if (!rawIso) return;
        const targetMs = new Date(rawIso).getTime();
        if (Number.isNaN(targetMs)) return;
        const diffSec = Math.max(0, Math.floor((targetMs - now) / 1000));
        const prefix = el.dataset.countdownPrefix || "";
        const expiredLabel = el.dataset.countdownExpired || "Đã hết hạn";

        if (diffSec <= 0) {
          el.textContent = expiredLabel;
          el.classList.remove("is-open", "is-warn");
          el.classList.add("is-closed");
          const box = el.closest("[data-session-code-box]");
          if (box) {
            box.classList.remove("is-active");
            box.classList.add("is-expired");
            const hint = box.querySelector("[data-session-code-hint]");
            if (hint) {
              hint.textContent = "Mã phiên 10 ký tự đã hết hiệu lực sau 10 phút. Nhấn nút bên dưới để gửi mã điểm danh mới.";
            }
            const copyBtn = box.querySelector("[data-copy-session-code]");
            if (copyBtn) copyBtn.hidden = true;
          }
          el.dataset.countdownExpires = "";
          return;
        }

        const mm = String(Math.floor(diffSec / 60)).padStart(2, "0");
        const ss = String(diffSec % 60).padStart(2, "0");
        el.textContent = `${prefix}${mm}:${ss}`;
        if (diffSec <= 60) {
          el.classList.remove("is-open");
          el.classList.add("is-warn");
        }
      });
    };
    tickCountdowns();
    window.setInterval(tickCountdowns, 1000);
  }

  document.addEventListener("click", async (event) => {
    const copyBtn = event.target instanceof Element ? event.target.closest("[data-copy-session-code]") : null;
    if (!copyBtn) return;
    const code = copyBtn.dataset.copySessionCode || "";
    if (!code || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(code);
      const original = copyBtn.innerHTML;
      copyBtn.textContent = "Đã chép!";
      setTimeout(() => {
        copyBtn.innerHTML = original;
        if (window.lucide) window.lucide.createIcons();
      }, 1400);
    } catch {
      // ignore clipboard errors
    }
  });

  // =========================================================================
  // ORGANIZER BULK CONTRIBUTION APPROVAL & CSV STATEMENT AUTO-RECONCILIATION
  // =========================================================================
  const bulkForm = document.getElementById("bulk-contrib-form");
  const selectAllCheck = document.getElementById("bulk-contrib-select-all");
  const bulkCountEl = document.getElementById("bulk-contrib-count");
  const bulkHiddenWrap = document.getElementById("bulk-contrib-hidden-ids");
  const bulkActionInput = document.getElementById("bulk-contrib-action");

  if (bulkForm) {
    const getChecks = () => [...document.querySelectorAll(".vol-bulk-contrib-check")];
    const syncBulkBar = () => {
      const checks = getChecks();
      const checked = checks.filter((c) => c.checked);
      if (bulkCountEl) bulkCountEl.textContent = String(checked.length);
      bulkForm.hidden = checked.length === 0;
      if (selectAllCheck) {
        selectAllCheck.checked = checks.length > 0 && checked.length === checks.length;
        selectAllCheck.indeterminate = checked.length > 0 && checked.length < checks.length;
      }
    };

    selectAllCheck?.addEventListener("change", () => {
      getChecks().forEach((c) => { c.checked = Boolean(selectAllCheck.checked); });
      syncBulkBar();
    });

    document.addEventListener("change", (event) => {
      if (event.target instanceof HTMLInputElement && event.target.classList.contains("vol-bulk-contrib-check")) {
        syncBulkBar();
      }
    });

    document.getElementById("bulk-contrib-clear")?.addEventListener("click", () => {
      getChecks().forEach((c) => { c.checked = false; });
      syncBulkBar();
    });

    bulkForm.querySelectorAll("[data-bulk-submit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const selected = getChecks().filter((c) => c.checked).map((c) => c.value);
        if (!selected.length) return;
        const action = btn.dataset.bulkSubmit === "reject" ? "reject" : "confirm";
        const confirmMsg = action === "confirm"
          ? `Xác nhận hàng loạt ${selected.length} khoản đóng góp đã chọn?`
          : `Từ chối hàng loạt ${selected.length} khoản đóng góp đã chọn?`;
        if (!window.confirm(confirmMsg)) return;
        if (bulkActionInput) bulkActionInput.value = action;
        if (bulkHiddenWrap) {
          bulkHiddenWrap.replaceChildren();
          selected.forEach((id) => {
            const input = document.createElement("input");
            input.type = "hidden";
            input.name = "contributionIds";
            input.value = id;
            bulkHiddenWrap.appendChild(input);
          });
        }
        bulkForm.submit();
      });
    });
  }

  const csvFileInput = document.getElementById("statement-csv-file");
  const csvFileName = document.getElementById("statement-csv-filename");
  const csvContentInput = document.getElementById("statement-csv-content");
  const csvSubmitBtn = document.getElementById("statement-csv-submit");

  csvFileInput?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      if (csvFileName) csvFileName.textContent = "Chưa chọn file sao kê";
      if (csvContentInput) csvContentInput.value = "";
      if (csvSubmitBtn) csvSubmitBtn.disabled = true;
      return;
    }
    try {
      const text = await file.text();
      if (csvContentInput) csvContentInput.value = text;
      if (csvFileName) csvFileName.textContent = `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
      if (csvSubmitBtn) csvSubmitBtn.disabled = !text.trim();
    } catch {
      if (csvFileName) csvFileName.textContent = "Không thể đọc tệp CSV đã chọn.";
      if (csvSubmitBtn) csvSubmitBtn.disabled = true;
    }
  });

  // =========================================================================
  // ADMIN ESCROW DISBURSEMENT MODAL (Giải ngân Quỹ trung gian về BTC)
  // =========================================================================
  const adminDisburseDialog = document.getElementById("admin-disburse-dialog");
  if (adminDisburseDialog) {
    const disburseForm = document.getElementById("admin-disburse-form");
    const disburseMeta = document.getElementById("admin-disburse-meta");
    const disburseAmountInput = document.getElementById("admin-disburse-amount-input");
    const disburseTitleInput = document.getElementById("admin-disburse-title-input");

    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest("[data-close-admin-disburse]")) {
        adminDisburseDialog.close();
        return;
      }
      const btn = target.closest("[data-open-admin-disburse]");
      if (!btn || !disburseForm) return;
      disburseForm.action = btn.dataset.openAdminDisburse || "";
      const campTitle = btn.dataset.disburseTitle || "Chiến dịch Tiếp sức";
      const bankInfo = btn.dataset.disburseBank || "";
      const suggestedAmount = Number.parseInt(btn.dataset.disburseAmount || "0", 10) || 0;
      if (disburseMeta) {
        disburseMeta.innerHTML = `Chiến dịch: <strong>${campTitle.replace(/[<>&"]/g, "")}</strong><br>Tài khoản nhận giải ngân BTC: <strong>${bankInfo.replace(/[<>&"]/g, "")}</strong>`;
      }
      if (disburseAmountInput) disburseAmountInput.value = suggestedAmount > 0 ? String(suggestedAmount) : "";
      if (disburseTitleInput) disburseTitleInput.value = `Giải ngân Quỹ trung gian · ${campTitle.slice(0, 90)}`;
      adminDisburseDialog.showModal();
      if (window.lucide) window.lucide.createIcons();
    });

    adminDisburseDialog.addEventListener("click", (event) => {
      if (event.target === adminDisburseDialog) adminDisburseDialog.close();
    });
  }

  // Generate random SePay API Key & copy from input on Organizer Support page
  document.addEventListener("click", async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const genBtn = target.closest("[data-generate-sepay-key]");
    if (genBtn) {
      const input = document.getElementById("organizer-sepay-key-input");
      if (input) {
        const bytes = new Uint8Array(6);
        if (window.crypto?.getRandomValues) {
          window.crypto.getRandomValues(bytes);
        } else {
          for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
        }
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        input.value = `vcon_sepay_${hex}`;
        input.focus();
      }
      return;
    }

    const copyInputBtn = target.closest("[data-copy-input-value]");
    if (copyInputBtn) {
      const inputId = copyInputBtn.getAttribute("data-copy-input-value");
      const input = inputId ? document.getElementById(inputId) : null;
      const val = input ? String(input.value || "").trim() : "";
      if (!val || !navigator.clipboard) return;
      try {
        await navigator.clipboard.writeText(val);
        const orig = copyInputBtn.innerHTML;
        copyInputBtn.innerHTML = '<i data-lucide="check"></i>Đã chép';
        if (window.lucide) window.lucide.createIcons();
        window.setTimeout(() => {
          copyInputBtn.innerHTML = orig;
          if (window.lucide) window.lucide.createIcons();
        }, 1400);
      } catch {
        // ignore clipboard error
      }
    }
  });

  // =========================================================================
  // INLINE FORM VALIDATION & DRAFT PRESERVATION (KHÔNG MẤT DỮ LIỆU KHI NHẬP SAI)
  // =========================================================================
  function ensureInlineFormErrorBox(form) {
    let box = form.querySelector(".vol-inline-form-error");
    if (!box) {
      box = document.createElement("div");
      box.className = "notice notice-error vol-inline-form-error";
      box.setAttribute("role", "alert");
      box.hidden = true;
      box.style.marginTop = "14px";
      const actions = form.querySelector(".vol-dialog-actions");
      if (actions && actions.parentElement === form) {
        form.insertBefore(box, actions);
      } else {
        form.appendChild(box);
      }
    }
    return box;
  }

  function showInlineFormError(form, message, fieldEl) {
    form.querySelectorAll(".is-field-error").forEach((el) => el.classList.remove("is-field-error"));
    const box = ensureInlineFormErrorBox(form);
    box.innerHTML = `<i data-lucide="circle-alert"></i><span>${String(message || "Vui lòng kiểm tra lại thông tin đã nhập.")}</span>`;
    box.hidden = false;
    if (window.lucide) window.lucide.createIcons();
    if (fieldEl && typeof fieldEl.focus === "function") {
      fieldEl.classList.add("is-field-error");
      fieldEl.scrollIntoView({ behavior: "smooth", block: "center" });
      fieldEl.focus({ preventScroll: true });
    } else {
      box.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function clearInlineFormError(form) {
    const box = form.querySelector(".vol-inline-form-error");
    if (box) box.hidden = true;
  }

  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.classList.contains("is-field-error")) {
      target.classList.remove("is-field-error");
      const form = target.closest("form");
      if (form && !form.querySelector(".is-field-error")) clearInlineFormError(form);
    }
  });

  document.addEventListener("change", (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.classList.contains("is-field-error")) {
      target.classList.remove("is-field-error");
      const form = target.closest("form");
      if (form && !form.querySelector(".is-field-error")) clearInlineFormError(form);
    }
  });

  function setupFormDraftPersistence(panelId, dynamicConfig = null) {
    const panel = document.getElementById(panelId);
    const form = panel ? panel.querySelector("form") : null;
    if (!panel || !form) return null;

    const draftKey = `vconnect_draft_${panelId}_${window.location.pathname}`;
    const hasServerError = Boolean(document.querySelector(".vol-content > .vol-section > .notice.notice-error"));
    const hasServerSuccess = Boolean(document.querySelector(".vol-content > .vol-section > .notice.notice-success"));

    const saveDraft = () => {
      try {
        const fields = {};
        const skipNames = new Set(dynamicConfig ? dynamicConfig.rowFieldNames : []);
        form.querySelectorAll("input, select, textarea").forEach((el) => {
          if (!el.name || el.type === "file" || el.type === "password" || skipNames.has(el.name)) return;
          if (el.type === "checkbox" || el.type === "radio") {
            if (el.checked) fields[el.name] = el.value;
          } else {
            fields[el.name] = el.value;
          }
        });
        let rows = [];
        if (dynamicConfig) {
          rows = [...form.querySelectorAll(dynamicConfig.rowSelector)].map((row) => {
            const item = {};
            dynamicConfig.rowFieldNames.forEach((name) => {
              const input = row.querySelector(`[name="${name}"]`);
              item[name] = input ? input.value : "";
            });
            return item;
          });
        }
        window.sessionStorage.setItem(draftKey, JSON.stringify({ fields, rows, savedAt: Date.now() }));
      } catch {
        // ignore storage quota errors (e.g. very large base64 cover)
      }
    };

    const restoreDraft = () => {
      try {
        const raw = window.sessionStorage.getItem(draftKey);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.fields) return;
        // Chỉ khôi phục nếu nháp được lưu trong 10 phút gần đây
        if (parsed.savedAt && Date.now() - parsed.savedAt > 10 * 60 * 1000) {
          window.sessionStorage.removeItem(draftKey);
          return;
        }
        panel.hidden = false;
        Object.entries(parsed.fields).forEach(([name, value]) => {
          const el = form.querySelector(`[name="${name}"]`);
          if (!el || el.type === "file") return;
          el.value = value;
        });

        // Đồng bộ lại ảnh preview nếu có coverImage trong nháp
        const coverVal = parsed.fields.coverImage;
        if (coverVal) {
          const previewImg = form.querySelector("#activity-cover-preview");
          const previewWrap = form.querySelector("#activity-cover-preview-wrap");
          const removeBtn = form.querySelector("#activity-cover-remove");
          if (previewImg) previewImg.src = coverVal;
          if (previewWrap) previewWrap.hidden = false;
          if (removeBtn) removeBtn.hidden = false;
        }

        // Khôi phục lại danh sách đầu việc / hiện vật động
        if (dynamicConfig && Array.isArray(parsed.rows) && parsed.rows.length) {
          const addBtn = form.querySelector(dynamicConfig.addBtnSelector);
          while (form.querySelectorAll(dynamicConfig.rowSelector).length < parsed.rows.length && addBtn) {
            addBtn.click();
          }
          const domRows = [...form.querySelectorAll(dynamicConfig.rowSelector)];
          parsed.rows.forEach((rowData, idx) => {
            const rowEl = domRows[idx];
            if (!rowEl) return;
            dynamicConfig.rowFieldNames.forEach((name) => {
              const input = rowEl.querySelector(`[name="${name}"]`);
              if (input && rowData[name] !== undefined) input.value = rowData[name];
            });
          });
        }
        window.sessionStorage.removeItem(draftKey);
      } catch {
        // ignore malformed draft
      }
    };

    if (hasServerSuccess) {
      try { window.sessionStorage.removeItem(draftKey); } catch {}
    } else if (hasServerError) {
      restoreDraft();
    }

    form.addEventListener("submit", () => {
      saveDraft();
    });

    return { form, panel, saveDraft };
  }

  // 1. Form Tạo / Sửa hoạt động tình nguyện
  const activityDraft = setupFormDraftPersistence("activity-form-panel", {
    rowSelector: "[data-task-row]",
    addBtnSelector: "[data-add-task-row]",
    rowFieldNames: ["taskId", "taskName", "taskNeeded", "taskRequiredSkills", "taskPreferredSkills"]
  });
  if (activityDraft) {
    const { form } = activityDraft;
    const startInput = form.querySelector('input[name="startDate"]');
    const endInput = form.querySelector('input[name="endDate"]');
    const syncMinEndDate = () => {
      if (startInput && endInput) {
        if (startInput.value) endInput.min = startInput.value;
        else endInput.removeAttribute("min");
      }
    };
    syncMinEndDate();
    startInput?.addEventListener("change", () => {
      syncMinEndDate();
      if (endInput && endInput.value && startInput.value && endInput.value < startInput.value) {
        showInlineFormError(form, "Ngày kết thúc không được nhỏ hơn ngày bắt đầu. Vui lòng chọn lại ngày kết thúc.", endInput);
      } else {
        endInput?.classList.remove("is-field-error");
        clearInlineFormError(form);
      }
    });
    endInput?.addEventListener("change", () => {
      if (startInput && startInput.value && endInput.value && endInput.value < startInput.value) {
        showInlineFormError(form, "Ngày kết thúc không được nhỏ hơn ngày bắt đầu. Vui lòng chọn lại ngày kết thúc.", endInput);
      } else {
        endInput.classList.remove("is-field-error");
        clearInlineFormError(form);
      }
    });

    form.addEventListener("submit", (event) => {
      clearInlineFormError(form);
      const titleEl = form.querySelector('input[name="title"]');
      const locEl = form.querySelector('input[name="location"]');
      if (titleEl && !titleEl.value.trim()) {
        event.preventDefault();
        showInlineFormError(form, "Vui lòng nhập tên hoạt động.", titleEl);
        return;
      }
      if (locEl && !locEl.value.trim()) {
        event.preventDefault();
        showInlineFormError(form, "Vui lòng nhập địa điểm tổ chức.", locEl);
        return;
      }
      if (startInput && !startInput.value) {
        event.preventDefault();
        showInlineFormError(form, "Vui lòng chọn ngày bắt đầu hoạt động.", startInput);
        return;
      }
      if (startInput && endInput && startInput.value && endInput.value && endInput.value < startInput.value) {
        event.preventDefault();
        showInlineFormError(form, "Ngày kết thúc không được nhỏ hơn ngày bắt đầu. Bạn chỉ cần chỉnh lại ô Ngày kết thúc rồi bấm lưu lại.", endInput);
        return;
      }
      const taskNameInputs = [...form.querySelectorAll('input[name="taskName"]')];
      const emptyTask = taskNameInputs.find((inp) => !inp.value.trim());
      if (emptyTask) {
        event.preventDefault();
        showInlineFormError(form, "Vui lòng nhập tên cho tất cả các đầu việc (hoặc xóa dòng đầu việc trống).", emptyTask);
        return;
      }
    });
  }

  // 2. Form Tạo / Sửa chiến dịch Tiếp sức
  const supportDraft = setupFormDraftPersistence("support-form-panel", {
    rowSelector: "[data-item-row]",
    addBtnSelector: "[data-add-item-row]",
    rowFieldNames: ["itemId", "itemName", "itemTargetQty", "itemUnit"]
  });
  if (supportDraft) {
    const { form } = supportDraft;
    form.addEventListener("submit", (event) => {
      clearInlineFormError(form);
      const titleEl = form.querySelector('input[name="title"]');
      const deadlineEl = form.querySelector('input[name="deadline"]');
      const supportTypeEl = form.querySelector('select[name="supportType"]');
      const bankEl = form.querySelector('select[name="bankBin"]');
      const acctEl = form.querySelector('input[name="accountNumber"]');

      if (titleEl && !titleEl.value.trim()) {
        event.preventDefault();
        showInlineFormError(form, "Vui lòng nhập tên chiến dịch.", titleEl);
        return;
      }
      if (deadlineEl && !deadlineEl.value) {
        event.preventDefault();
        showInlineFormError(form, "Vui lòng chọn thời hạn kết thúc chiến dịch.", deadlineEl);
        return;
      }
      const supportType = supportTypeEl ? supportTypeEl.value : "both";
      const bankBin = bankEl ? bankEl.value.trim() : "";
      const acctClean = acctEl ? acctEl.value.replace(/[\s.-]/g, "").replace(/[^A-Za-z0-9]/g, "") : "";
      if (supportType !== "items" && (bankBin || acctClean)) {
        if (!bankBin) {
          event.preventDefault();
          showInlineFormError(form, "Vui lòng chọn ngân hàng tiếp nhận tương ứng với số tài khoản.", bankEl);
          return;
        }
        if (acctClean.length < 6) {
          event.preventDefault();
          showInlineFormError(form, "Số tài khoản ngân hàng (hoặc Số VA) phải có ít nhất 6 ký tự.", acctEl);
          return;
        }
      }
    });
  }

  // 3. Form Thêm / Gán ứng viên
  setupFormDraftPersistence("add-assignment-panel");

  // =========================================================================
  // DYNAMIC TOTP ATTENDANCE QR AUTO-ROTATOR (Tự xoay vòng mỗi 30 giây)
  // =========================================================================
  const dynamicQrImg = document.querySelector("[data-dynamic-qr-img]");
  if (dynamicQrImg) {
    const qrBase = dynamicQrImg.getAttribute("data-qr-base") || "";
    const stepSec = Math.max(10, Number.parseInt(dynamicQrImg.getAttribute("data-qr-step") || "30", 10) || 30);
    const countdownEl = document.getElementById("dynamic-qr-countdown");
    const barEl = document.getElementById("dynamic-qr-bar");
    const qrWrap = document.querySelector("[data-dynamic-qr-wrap]");
    let lastBucket = Math.floor(Date.now() / (stepSec * 1000));

    const refreshDynamicQrImage = (bucket) => {
      if (!qrBase) return;
      const nextUrl = `${qrBase}?b=${bucket}&ts=${Date.now()}`;
      const preloader = new Image();
      preloader.onload = () => {
        dynamicQrImg.src = nextUrl;
        if (qrWrap) {
          qrWrap.classList.remove("is-qr-rotated");
          void qrWrap.offsetWidth;
          qrWrap.classList.add("is-qr-rotated");
        }
      };
      preloader.src = nextUrl;
    };

    const tickDynamicQr = () => {
      const nowMs = Date.now();
      const stepMs = stepSec * 1000;
      const bucket = Math.floor(nowMs / stepMs);
      const remainingSec = Math.max(1, Math.ceil((stepMs - (nowMs % stepMs)) / 1000));

      if (countdownEl) {
        countdownEl.textContent = `Tự đổi sau ${remainingSec}s`;
        countdownEl.classList.toggle("is-warn", remainingSec <= 5);
        countdownEl.classList.toggle("is-open", remainingSec > 5);
      }
      if (barEl) {
        barEl.style.width = `${Math.max(4, Math.round((remainingSec / stepSec) * 100))}%`;
        barEl.classList.toggle("is-low", remainingSec <= 5);
      }

      if (bucket !== lastBucket) {
        lastBucket = bucket;
        refreshDynamicQrImage(bucket);
      }
    };

    tickDynamicQr();
    window.setInterval(tickDynamicQr, 1000);
  }

  if (window.lucide) {
    window.lucide.createIcons();
  }
})();
