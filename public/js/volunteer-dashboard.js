(() => {
  "use strict";

  // ==========================================
  // 1. STATE
  // ==========================================

  const state = {
    profile: {
      name: "",
      email: "",
      phone: "",
      avatar: "",
      bio: "",
      volunteerProfile: {}
    },
    activities: [],
    applications: [],
    campaigns: [],
    donations: [],
    certificates: [],
    notifications: [],
    unreadNotifications: 0,
    summary: {},
    activitiesLoading: true,
    activityError: "",
    pendingAvatarDataUrl: null
  };

  const functionViews = [
    "hoat-dong",
    "lich-tham-gia",
    "tiep-suc",
    "lich-su-quyen-gop",
    "hanh-trinh"
  ];

  let donationHistoryMode = "money";
  let pendingSupportProofs = []; // [{ name, dataUrl }] (tối đa 6 ảnh)
  let donationPollTimer = 0;

  function stopDonationStatusPolling() {
    if (donationPollTimer) {
      window.clearInterval(donationPollTimer);
      donationPollTimer = 0;
    }
  }

  const statusLabels = {
    pending: "Chờ duyệt",
    approved: "Đã xác nhận",
    rejected: "Đã từ chối",
    cancelled: "Đã hủy",
    completed: "Đã hoàn thành"
  };

  const categoryIcons = {
    "Môi trường": ["waves", ""],
    "Cứu trợ": ["life-buoy", "is-amber"],
    "Cứu trợ khẩn cấp": ["life-buoy", "is-amber"],
    "Giáo dục": ["book-open", "is-blue"],
    "Y tế": ["heart-pulse", "is-rose"],
    "Y tế cộng đồng": ["heart-pulse", "is-rose"],
    "An sinh xã hội": ["hand-heart", ""]
  };

  let toastTimer;
  let activitySearchTimer;
  let activityRequestId = 0;

  // ==========================================
  // 2. HELPER FUNCTIONS
  // ==========================================

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});

    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(path, {
      ...options,
      headers,
      credentials: "same-origin"
    });

    const contentType = response.headers.get("content-type") || "";

    const result = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      const message =
        typeof result === "object" && result
          ? result.error || result.message
          : result;

      throw new Error(
        message || `Yêu cầu thất bại (${response.status}).`
      );
    }

    return result;
  }

  function showToast(message) {
    const toast = document.getElementById("vol-toast");
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("is-visible");

    window.clearTimeout(toastTimer);

    toastTimer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 3600);
  }

  function createDate(value) {
    if (!value) return null;

    const date = new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
  }

  function dateKey(value) {
    const date = createDate(value);
    if (!date) return "";

    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function formatDate(value) {
    const date = createDate(value);

    return date
      ? new Intl.DateTimeFormat("vi-VN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric"
        }).format(date)
      : "Chưa cập nhật";
  }

  function formatTime(value) {
    const date = createDate(value);

    return date
      ? new Intl.DateTimeFormat("vi-VN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false
        }).format(date)
      : "";
  }

  function formatMoney(value) {
    return `${new Intl.NumberFormat("vi-VN").format(
      Number(value) || 0
    )}đ`;
  }

  function formatDisplayName(value, fallback = "Tình nguyện viên") {
    const raw = String(value || "").trim().replace(/\s+/g, " ");
    if (!raw) return fallback;
    if (raw === raw.toLocaleLowerCase("vi-VN")) {
      return raw
        .split(" ")
        .map(w => (w ? w.charAt(0).toLocaleUpperCase("vi-VN") + w.slice(1) : ""))
        .join(" ");
    }
    return raw;
  }

  function isSafeAvatarUrl(url) {
    const s = String(url || "").trim();
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s) || /^https?:\/\//i.test(s);
  }

  function formatIsoToViDate(iso) {
    const match = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
  }

  function initVietnameseDateInputs() {
    document.querySelectorAll("[data-vi-date]").forEach(wrapper => {
      const input = wrapper.querySelector('input[type="date"]');
      const label = wrapper.querySelector(".vol-vi-date-text");
      const clearBtn = wrapper.querySelector(".vol-vi-date-clear");
      if (!input || !label) return;

      const sync = () => {
        const formatted = formatIsoToViDate(input.value);
        if (formatted) {
          label.textContent = formatted;
          label.classList.remove("is-placeholder");
          if (clearBtn) clearBtn.hidden = false;
        } else {
          label.textContent = "dd/mm/yyyy";
          label.classList.add("is-placeholder");
          if (clearBtn) clearBtn.hidden = true;
        }
      };

      input.addEventListener("change", sync);
      input.addEventListener("input", sync);
      wrapper.addEventListener("click", event => {
        if (event.target.closest(".vol-vi-date-clear")) return;
        try {
          if (typeof input.showPicker === "function") {
            input.showPicker();
          } else {
            input.focus();
          }
        } catch {
          input.focus();
        }
      });

      clearBtn?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        input.value = "";
        sync();
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });

      sync();
    });
  }

  function getInitials(name) {
    return String(name || "Tình nguyện viên")
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map(part => part.charAt(0))
      .join("")
      .toUpperCase() || "TN";
  }

  function currentApplication(activityId) {
    return state.applications.find(application => {
      const id = application.activity?._id || application.activity;
      return String(id) === String(activityId);
    });
  }

  function applicationIsActive(application) {
    return application &&
      ["pending", "approved"].includes(application.status);
  }

  // ==========================================
  // CHUẨN HÓA VÀ ÁNH XẠ DỮ LIỆU HOẠT ĐỘNG
  // ==========================================

  function mapActivity(activity, application = currentApplication(activity?._id)) {
    if (!activity) return null;

    const iconData =
      categoryIcons[activity.category] || ["heart-handshake", ""];

    const start = createDate(activity.startsAt);

    // Chuẩn hóa ảnh bìa Base64 từ MongoDB.
    // Xóa khoảng trắng thừa để trình duyệt đọc đúng Data URL.
    let coverImage = activity.coverImage || "";

    if (typeof coverImage === "string") {
      coverImage = coverImage.trim();

      if (coverImage.startsWith("data:image/")) {
        coverImage = coverImage.replace(/\s/g, "");
      }
    } else {
      coverImage = "";
    }

    return {
      ...activity,

      // Giữ lại ảnh bìa sau khi chuẩn hóa.
      coverImage,

      id: String(activity._id),
      date: formatDate(activity.startsAt),
      dateKey: dateKey(activity.startsAt),

      // Ưu tiên khung giờ do ban tổ chức nhập (timeRange).
      // Nếu không có thì mới ghép từ startsAt/endsAt.
      time: activity.timeRange
        ? String(activity.timeRange)
        : [
            formatTime(activity.startsAt),
            formatTime(activity.endsAt)
          ].filter(Boolean).join(" – "),

      organizer:
        activity.organizer?.organizationName ||
        activity.organizer?.name ||
        "Ban tổ chức",

      icon: iconData[0],
      tone: iconData[1],

      // Backend hiện chưa trả approvedCount.
      // Dùng null để phân biệt với trường hợp thực tế bằng 0.
      filled: activity.approvedCount == null
        ? null
        : Number(activity.approvedCount),

      needed: Number(activity.capacity) || 0,
      skills: activity.requiredSkills || [],
      tasks: activity.tasks || [],
      application,

      status: application
        ? statusLabels[application.status] || "Đang cập nhật"
        : "Đang mở đăng ký",

      startDate: start
    };
  }

  function mapCampaign(campaign) {
    const iconData =
      categoryIcons[campaign.category] || ["heart-handshake", ""];

    const latestEntry = (campaign.transparency || [])[0];

    return {
      ...campaign,
      id: String(campaign._id),
      raised: Number(campaign.raisedAmount) || 0,
      disbursed: Number(campaign.disbursedAmount) || 0,
      target: Number(campaign.targetAmount) || 0,
      icon: iconData[0],
      tone: iconData[1],
      situation: campaign.situation || campaign.description || "",
      address: campaign.receivingAddress || campaign.receiveAddress || "",
      organizerName:
        campaign.organizer?.organizationName ||
        campaign.organizer?.name ||
        "Ban tổ chức",

      transparencyText: latestEntry
        ? `${latestEntry.title} · ${formatDate(latestEntry.createdAt)}`
        : "Đang kêu gọi ủng hộ"
    };
  }

  function donationLabel(donation) {
    if (donation.status === "confirmed") return "Đã xác nhận";
    if (donation.status === "rejected") return "Không được xác nhận";
    if (donation.status === "cancelled") return "Đã hủy";

    return "Chờ ban tổ chức xác nhận";
  }

  function donationDescription(donation) {
    if (donation.kind === "money") {
      return formatMoney(donation.amount);
    }

    return `${donation.itemDescription || "Hiện vật"}${
      donation.quantity ? ` · ${donation.quantity}` : ""
    }`;
  }

  function donationKindLabel(donation) {
    return donation.kind === "money"
      ? "Ủng hộ tài chính"
      : "Đăng ký gửi hiện vật";
  }

  // ==========================================
  // 3. NAVIGATION
  // ==========================================

  function activateFunction(functionId) {
    if (!functionViews.includes(functionId)) {
      functionId = "hoat-dong";
    }

    functionViews.forEach(id => {
      const view = document.getElementById(id);
      if (view) view.hidden = id !== functionId;
    });

    document.querySelectorAll("[data-function-link]").forEach(link => {
      const active = link.dataset.functionLink === functionId;

      link.classList.toggle("is-current", active);

      if (active) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    if (window.location.hash !== `#${functionId}`) {
      history.replaceState(null, "", `#${functionId}`);
    }
  }

  // ==========================================
  // 4. PROFILE
  // ==========================================

  function updateProfileSummary() {
    const name = formatDisplayName(state.profile.name, "Tình nguyện viên");

    document.querySelectorAll("[data-profile-name]").forEach(element => {
      element.textContent = name;
    });

    document.querySelectorAll("[data-avatar-fallback]").forEach(element => {
      const avatar = isSafeAvatarUrl(state.profile.avatar) ? state.profile.avatar : "";
      const initials = getInitials(name);

      if (!avatar) {
        element.replaceChildren(document.createTextNode(initials));
        return;
      }

      const image = document.createElement("img");
      image.alt = "";
      image.src = avatar;
      image.onerror = () => {
        element.replaceChildren(document.createTextNode(initials));
      };

      element.replaceChildren(image);
    });
  }

  function openProfileDialog() {
    const dialog = document.getElementById("profile-dialog");
    const profile = state.profile;
    const volunteer = profile.volunteerProfile || {};

    document.getElementById("profile-name-input").value =
      profile.name || "";

    document.getElementById("profile-email-input").value =
      profile.email || "";

    document.getElementById("profile-phone-input").value =
      profile.phone || "";

    document.getElementById("profile-region-input").value =
      volunteer.region || "";

    ["skills", "interests", "availability"].forEach(field => {
      const selected = volunteer[field] || [];

      document.querySelectorAll(
        `#profile-form input[name="${field}"]`
      ).forEach(checkbox => {
        checkbox.checked = selected.includes(checkbox.value);
      });
    });

    const preview = document.getElementById("profile-avatar-preview");
    const fallback = document.getElementById("profile-avatar-fallback");

    if (profile.avatar) {
      preview.src = profile.avatar;
      preview.hidden = false;
      fallback.hidden = true;
    } else {
      preview.hidden = true;
      fallback.hidden = false;
      fallback.textContent = getInitials(profile.name);
    }

    state.pendingAvatarDataUrl = null;

    document.getElementById("profile-avatar-file").value = "";

    dialog.showModal();
  }

  async function submitProfile(event) {
    event.preventDefault();

    const form = event.target;
    const button = form.querySelector('[type="submit"]');

    const getChecked = name => [
      ...form.querySelectorAll(`input[name="${name}"]:checked`)
    ].map(input => input.value);

    const payload = {
      name: document.getElementById("profile-name-input").value.trim(),
      phone: document.getElementById("profile-phone-input").value.trim(),

      volunteerProfile: {
        region: document.getElementById("profile-region-input").value,
        skills: getChecked("skills"),
        interests: getChecked("interests"),
        availability: getChecked("availability")
      }
    };

    if (!payload.name) {
      showToast("Vui lòng nhập họ và tên.");
      return;
    }

    try {
      button.disabled = true;

      const result = await api("/api/volunteer/profile", {
        method: "PATCH",
        body: JSON.stringify(payload)
      });

      if (result.profile) {
        state.profile = result.profile;
      }

      if (state.pendingAvatarDataUrl) {
        const avatarResult = await api(
          "/api/volunteer/profile/avatar",
          {
            method: "POST",
            body: JSON.stringify({
              dataUrl: state.pendingAvatarDataUrl
            })
          }
        );

        if (avatarResult.profile) {
          state.profile = avatarResult.profile;
        } else {
          const refreshed = await api("/api/volunteer/profile");
          state.profile = refreshed.profile;
        }
      }

      updateProfileSummary();

      document.getElementById("profile-dialog").close();

      showToast("Cập nhật hồ sơ thành công!");

    } catch (error) {
      showToast(error.message || "Không thể cập nhật hồ sơ.");
    } finally {
      button.disabled = false;
    }
  }

  function handleAvatarChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      showToast("Vui lòng chọn ảnh JPEG, PNG hoặc WebP.");
      event.target.value = "";
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outputType = file.type === "image/png" ? "image/png" : "image/jpeg";
        let dataUrl = canvas.toDataURL(outputType, 0.85);
        if (dataUrl.length > 700000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        }
        URL.revokeObjectURL(objectUrl);

        state.pendingAvatarDataUrl = dataUrl;
        const preview = document.getElementById("profile-avatar-preview");
        preview.src = dataUrl;
        preview.hidden = false;
        document.getElementById("profile-avatar-fallback").hidden = true;
      } catch {
        URL.revokeObjectURL(objectUrl);
        showToast("Không thể xử lý ảnh đã chọn.");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      showToast("Không thể đọc ảnh đã chọn.");
    };
    img.src = objectUrl;
  }

  async function submitPasswordChange(event) {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('[type="submit"]');
    const currentPassword = form.elements.currentPassword.value;
    const newPassword = form.elements.newPassword.value;
    const confirmPassword = form.elements.confirmPassword.value;

    if (newPassword.length < 8) {
      showToast("Mật khẩu mới phải có ít nhất 8 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("Mật khẩu nhập lại chưa khớp.");
      return;
    }

    try {
      button.disabled = true;
      const result = await api("/api/volunteer/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
      });
      form.reset();
      showToast(result.message || "Đổi mật khẩu thành công!");
    } catch (error) {
      showToast(error.message || "Không thể đổi mật khẩu.");
    } finally {
      button.disabled = false;
    }
  }

  // ==========================================
  // 5. ACTIVITIES
  // ==========================================

  function renderActivities() {
    const grid = document.getElementById("activity-grid");
    if (!grid) return;

    const results = state.activities;

    if (state.activitiesLoading) {
      grid.innerHTML =
        '<div class="vol-empty-state">Đang tải hoạt động...</div>';
      return;
    }

    if (state.activityError) {
      grid.innerHTML =
        `<div class="vol-empty-state">${escapeHtml(state.activityError)}</div>`;
      return;
    }

    if (!results.length) {
      grid.innerHTML =
        '<div class="vol-empty-state">Không tìm thấy hoạt động đang mở đăng ký phù hợp.</div>';
      return;
    }

    grid.innerHTML = results.map(activity => {
      const percent = activity.needed && activity.filled !== null
        ? Math.min(
            100,
            Math.round(activity.filled / activity.needed * 100)
          )
        : 0;

      const filledText = activity.filled === null
        ? "Chưa cập nhật số người"
        : `${activity.filled}/${activity.needed} TNV (${percent}%)`;

      // Ngày dạng khoảng: 10/12/2026 - 11/12/2026
      const startText = createDate(activity.startsAt)
        ? formatDate(activity.startsAt)
        : "";
      const endText = createDate(activity.endsAt)
        ? formatDate(activity.endsAt)
        : "";

      const dateText = endText && endText !== startText
        ? `${startText} - ${endText}`
        : (startText || activity.date);

      const status = activity.application?.status;
      const active = ["pending", "approved"].includes(status);
      const disabled = ["rejected", "completed"].includes(status);

      const buttonText = active
        ? "Hủy đăng ký"
        : status === "cancelled"
          ? "Đăng ký lại"
          : statusLabels[status] || "Đăng ký ngay";

      return `
        <article class="vol-activity-card">
          <div class="vol-activity-banner ${escapeHtml(activity.tone)}">

            ${
              activity.coverImage
                ? `<img
                    class="vol-activity-cover"
                    src="${escapeHtml(activity.coverImage)}"
                    alt="${escapeHtml(activity.title)}"
                    onerror="this.remove()"
                  >`
                : ""
            }

            <div class="vol-activity-tags">
              <span class="vol-pill">${escapeHtml(activity.category)}</span>

              <span class="vol-pill vol-pill-status ${
                activity.category === "Cứu trợ" ? "is-urgent" : ""
              }">
                <i data-lucide="flame"></i>
                ${
                  activity.category === "Cứu trợ"
                    ? "Cần tình nguyện viên"
                    : "Đang mở đăng ký"
                }
              </span>
            </div>

            <div class="vol-activity-meta">
              <i data-lucide="building-2"></i>
              <span>${escapeHtml(activity.organizer)}</span>
              <i data-lucide="badge-check" class="vol-verified"></i>
            </div>
          </div>

          <div class="vol-activity-body">
            <h3>${escapeHtml(activity.title)}</h3>

            <div class="vol-activity-location">
              <i data-lucide="map-pin"></i>
              ${escapeHtml(activity.location)}
            </div>

            <div class="vol-activity-date">
              <i data-lucide="calendar-days"></i>
              ${escapeHtml(dateText)} (${escapeHtml(activity.time)})
            </div>

            <div class="vol-skill-tags">
              ${activity.skills.map(skill =>
                `<span>${escapeHtml(skill)}</span>`
              ).join("")}
            </div>

            <div class="vol-activity-progress">
              <div class="vol-progress-label">
                <span>Tiến độ tuyển quân</span>
                <strong>${escapeHtml(filledText)}</strong>
              </div>

              <div class="vol-progress-track">
                <span style="width:${percent}%"></span>
              </div>
            </div>

            <div class="vol-card-actions">
              <button type="button"
                data-activity-details="${escapeHtml(activity.id)}">
                Chi tiết &amp; Đầu việc
              </button>

              <button type="button"
                class="${active ? "is-registered" : ""}"
                data-register-activity="${escapeHtml(activity.id)}"
                ${disabled ? "disabled" : ""}>
                ${escapeHtml(buttonText)}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join("");

    window.lucide?.createIcons();
  }

  function addFilterOptions(selectId, values) {
    const select = document.getElementById(selectId);
    if (!select) return;

    const knownValues = new Set(
      [...select.options].map(option => option.value)
    );

    values.filter(Boolean).forEach(value => {
      if (knownValues.has(value)) return;

      select.add(new Option(value, value));
      knownValues.add(value);
    });
  }

  async function loadActivities() {
    const requestId = ++activityRequestId;
    const params = new URLSearchParams();

    const keyword =
      document.getElementById("activity-search")?.value.trim() || "";

    const location =
      document.getElementById("activity-location")?.value || "";

    const category =
      document.getElementById("activity-category")?.value || "";

    const selectedDate =
      document.getElementById("activity-date")?.value || "";

    if (keyword) params.set("q", keyword);
    if (location) params.set("location", location);
    if (category) params.set("category", category);

    if (selectedDate) {
      const start = new Date(`${selectedDate}T00:00:00`);
      const end = new Date(start.getTime() + 86400000 - 1);

      params.set("startDate", start.toISOString());
      params.set("endDate", end.toISOString());
    }

    state.activitiesLoading = true;
    state.activityError = "";

    renderActivities();

    try {
      const result = await api(
        `/api/volunteer/activities?${params.toString()}`
      );

      if (requestId !== activityRequestId) return;

      const activities = result.activities || [];

      addFilterOptions(
        "activity-location",
        activities.map(activity => activity.location)
      );

      addFilterOptions(
        "activity-category",
        activities.map(activity => activity.category)
      );

      state.activities = activities.map(activity =>
        mapActivity(activity)
      ).filter(Boolean);

    } catch (error) {
      if (requestId === activityRequestId) {
        state.activities = [];
        state.activityError =
          "Không tải được danh sách hoạt động. Vui lòng thử lại.";
      }

      throw error;

    } finally {
      if (requestId === activityRequestId) {
        state.activitiesLoading = false;
        renderActivities();
      }
    }
  }

  async function showActivityDetails(activityId) {
    try {
      const result = await api(
        `/api/volunteer/activities/${encodeURIComponent(activityId)}`
      );

      const activity = mapActivity(
        result.activity,
        currentApplication(activityId)
      );

      if (!activity) {
        showToast("Không tìm thấy hoạt động.");
        return;
      }

      openActivityDialog(activity);

    } catch (error) {
      showToast(error.message || "Không thể tải chi tiết hoạt động.");
    }
  }

  function openActivityDialog(activity) {
    const dialog = document.getElementById("activity-dialog");

    const assigned = new Set(
      (activity.application?.assignedTasks || []).map(
        task => String(task.taskId)
      )
    );

    const taskList = activity.tasks.length
      ? `<ul>${activity.tasks.map(task => `
          <li>
            <strong>${escapeHtml(task.title || task.name)}</strong>
            ${
              task.description
                ? ` — ${escapeHtml(task.description)}`
                : ""
            }
            ${
              assigned.has(String(task._id))
                ? ' <span class="vol-status" style="margin-left:6px;">Đã phân công cho bạn</span>'
                : ""
            }
          </li>
        `).join("")}</ul>`
      : "<p>Chưa có nhiệm vụ cụ thể được cập nhật.</p>";

    const description = activity.description
      ? `
        <div class="vol-detail-section">
          <strong>Thông tin hoạt động</strong>
          <p>${escapeHtml(activity.description)}</p>
        </div>
      `
      : "";

    const status = activity.application?.status;
    const active = ["pending", "approved"].includes(status);
    const disabled = ["rejected", "completed"].includes(status);

    const taskPickerHtml = (!active && !disabled && activity.tasks.length)
      ? `
        <div class="vol-detail-section">
          <label style="display:grid;gap:6px;">
            <strong>Chọn đầu việc mong muốn tham gia</strong>
            <select id="register-task-select" class="vol-dialog-input">
              ${activity.tasks.map(task => `
                <option value="${escapeHtml(task._id)}">${escapeHtml(task.title || task.name)} (${task.filled || 0}/${task.needed || 1} TNV)</option>
              `).join("")}
            </select>
          </label>
        </div>
      `
      : "";

    const announcements = Array.isArray(activity.announcements) ? activity.announcements : [];
    const announcementsHtml = announcements.length
      ? `
        <div class="vol-detail-section">
          <strong>Thông báo mới từ Ban tổ chức</strong>
          <ul>
            ${announcements.slice(0, 3).map(an => `
              <li><strong>${escapeHtml(an.title)}</strong>: ${escapeHtml(an.message)} <small>(${escapeHtml(formatDate(an.sentAt))})</small></li>
            `).join("")}
          </ul>
        </div>
      `
      : "";

    const sessionExpMs = activity.attendanceSessionExpiresAt
      ? new Date(activity.attendanceSessionExpiresAt).getTime()
      : 0;
    const hasActiveSession = sessionExpMs > Date.now();
    const sessionSecLeft = hasActiveSession
      ? Math.max(0, Math.floor((sessionExpMs - Date.now()) / 1000))
      : 0;
    const sessionMmSs = `${String(Math.floor(sessionSecLeft / 60)).padStart(2, "0")}:${String(sessionSecLeft % 60).padStart(2, "0")}`;

    const checkinHtml = status === "approved"
      ? `
        <div class="vol-detail-section vol-checkin-box">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
            <strong>Điểm danh QR hoặc Mã phiên 10 ký tự</strong>
            <button type="button" class="vol-button vol-button-primary" data-open-qr-scanner="${escapeHtml(activity.id)}">
              <i data-lucide="qr-code"></i>Quét mã QR ngay
            </button>
          </div>
          <p class="vol-checkin-meta">
            Check-in: <b>${activity.application.checkedInAt ? escapeHtml(formatTime(activity.application.checkedInAt)) : "Chưa điểm danh"}</b>
            · Check-out: <b>${activity.application.checkedOutAt ? escapeHtml(formatTime(activity.application.checkedOutAt)) : "Chưa ghi nhận"}</b>
          </p>
          ${
            hasActiveSession
              ? `<p class="vol-checkin-session-note">
                  <span class="vol-status-chip is-open vol-num-tabular" data-vol-countdown="${escapeHtml(new Date(sessionExpMs).toISOString())}" data-countdown-prefix="Mã phiên còn ">Mã phiên còn ${sessionMmSs}</span>
                  <span>Kiểm tra mã 10 ký tự trong mục <b>Thông báo</b> (biểu tượng chuông).</span>
                </p>`
              : `<p class="vol-field-hint" style="margin:4px 0 0;">Mã phiên 10 ký tự có hiệu lực 30 giây khi Ban tổ chức nhấn gửi (xem trong mục Thông báo), hoặc bạn có thể quét mã QR động bất cứ lúc nào.</p>`
          }
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px;">
            <input id="vol-checkin-code" type="text" class="vol-dialog-input" placeholder="Nhập mã phiên 10 ký tự từ Thông báo" maxlength="64" style="flex:1;min-width:200px;">
            <button type="button" class="vol-button vol-button-primary" data-vol-checkin="${escapeHtml(activity.id)}" data-checkin-action="checkin">Check-in</button>
            <button type="button" class="vol-button vol-button-muted" data-vol-checkin="${escapeHtml(activity.id)}" data-checkin-action="checkout">Check-out</button>
          </div>
        </div>
      `
      : "";

    const completionHtml = status === "completed"
      ? `
        <div class="vol-detail-section">
          <strong>Kết quả nghiệm thu</strong>
          <p>
            Giờ xác minh: <b>${Number(activity.application.verifiedHours) || 0} giờ</b>
            ${activity.application.rating ? ` · Đánh giá: <b>${activity.application.rating}/5★</b>` : ""}
            ${activity.application.badge ? ` · Huy hiệu: <b>${escapeHtml(activity.application.badge)}</b>` : ""}
            ${activity.application.certificateCode ? ` · Mã e-Cert: <b>${escapeHtml(activity.application.certificateCode)}</b>` : ""}
          </p>
        </div>
      `
      : "";

    const action = disabled
      ? `<span class="vol-status">${escapeHtml(
          statusLabels[status]
        )}</span>`
      : `
        <button type="button"
          class="vol-button vol-button-primary"
          data-register-activity="${escapeHtml(activity.id)}">
          ${active ? "Hủy đăng ký" : "Đăng ký tham gia"}
        </button>
      `;

    dialog.innerHTML = `
      <div class="vol-dialog-content">
        <div class="vol-dialog-heading">
          <div>
            <span class="vol-section-kicker">
              ${escapeHtml(activity.category)} ·
              ${escapeHtml(activity.location)}
            </span>

            <h2>${escapeHtml(activity.title)}</h2>
          </div>

          <button type="button"
            class="vol-icon-button"
            data-close-dialog
            aria-label="Đóng">
            <i data-lucide="x"></i>
          </button>
        </div>

        <p class="vol-detail-copy">
          Đơn vị tổ chức:
          <strong>${escapeHtml(activity.organizer)}</strong>
          <br>
          Thời gian:
          <strong>${escapeHtml(activity.date)}${activity.time ? `, ${escapeHtml(activity.time)}` : ""}</strong>
        </p>

        ${description}

        <div class="vol-detail-section">
          <strong>Kỹ năng cần có</strong>

          <div class="vol-skill-tags">
            ${
              activity.skills.map(skill =>
                `<span>${escapeHtml(skill)}</span>`
              ).join("") || "Không yêu cầu kỹ năng cụ thể."
            }
          </div>
        </div>

        <div class="vol-detail-section">
          <strong>Nhiệm vụ &amp; Đầu việc</strong>
          ${taskList}
        </div>

        ${taskPickerHtml}
        ${announcementsHtml}
        ${checkinHtml}
        ${completionHtml}

        ${
          activity.application
            ? `
              <div class="vol-detail-section">
                <strong>Trạng thái đăng ký</strong>
                <p>
                  ${escapeHtml(activity.status)}
                  ${activity.application.taskName ? ` · Đầu việc: <b>${escapeHtml(activity.application.taskName)}</b>` : ""}
                  ${
                    activity.application.reviewNote
                      ? ` · ${escapeHtml(activity.application.reviewNote)}`
                      : ""
                  }
                </p>
              </div>
            `
            : ""
        }

        <div class="vol-dialog-actions">
          <button type="button"
            class="vol-button vol-button-muted"
            data-close-dialog>
            Đóng
          </button>

          ${action}
        </div>
      </div>
    `;

    dialog.showModal();
    window.lucide?.createIcons();
  }

  async function toggleRegistration(activityId) {
    const application = currentApplication(activityId);

    try {
      if (applicationIsActive(application)) {
        const confirmed = window.confirm(
          "Bạn có chắc chắn muốn hủy đăng ký hoạt động này không?"
        );

        if (!confirmed) return;

        await api(
          `/api/volunteer/activities/${encodeURIComponent(activityId)}/registrations`,
          { method: "DELETE" }
        );

        showToast("Đã hủy đăng ký hoạt động.");

      } else {
        const selectedTaskId = document.getElementById("register-task-select")?.value || "";
        await api(
          `/api/volunteer/activities/${encodeURIComponent(activityId)}/registrations`,
          {
            method: "POST",
            body: JSON.stringify(selectedTaskId ? { taskId: selectedTaskId } : {})
          }
        );

        showToast(
          "Đăng ký hoạt động thành công. Vui lòng chờ ban tổ chức duyệt."
        );
      }

      const dialog = document.getElementById("activity-dialog");

      if (dialog.open) dialog.close();

      await refreshDashboard();

    } catch (error) {
      showToast(error.message || "Không thể thực hiện đăng ký.");
    }
  }

  async function submitCheckIn(activityId, action) {
    const codeInput = document.getElementById("vol-checkin-code");
    const code = codeInput?.value.trim() || "";
    if (!code) {
      showToast("Vui lòng nhập mã phiên điểm danh từ ban tổ chức.");
      return;
    }
    try {
      const result = await api(
        `/api/volunteer/activities/${encodeURIComponent(activityId)}/checkin`,
        {
          method: "POST",
          body: JSON.stringify({ code, action })
        }
      );
      showToast(result.message || "Điểm danh thành công!");
      await refreshDashboard();
      await showActivityDetails(activityId);
    } catch (error) {
      showToast(error.message || "Không thể điểm danh.");
    }
  }

  // ==========================================
  // 5B. IN-APP QR ATTENDANCE CAMERA SCANNER
  // ==========================================
  const qrScannerState = {
    stream: null,
    rafId: 0,
    facingMode: "environment",
    contextActivityId: "",
    busy: false,
    detector: null
  };

  function getQrScanAction() {
    const checked = document.querySelector('input[name="qrScanAction"]:checked');
    return checked ? checked.value : "auto";
  }

  function setQrScannerStatus(text) {
    const el = document.getElementById("qr-scanner-status");
    if (el) el.textContent = text;
  }

  function setQrScannerResult(type, text) {
    const box = document.getElementById("qr-scanner-result");
    if (!box) return;
    if (!text) {
      box.hidden = true;
      box.className = "notice";
      box.textContent = "";
      return;
    }
    box.hidden = false;
    box.className = `notice ${type === "error" ? "notice-error" : "notice-success"}`;
    box.innerHTML = `<i data-lucide="${type === "error" ? "circle-alert" : "circle-check"}"></i><span>${escapeHtml(text)}</span>`;
    refreshIcons();
  }

  function stopQrScannerCamera() {
    if (qrScannerState.rafId) {
      cancelAnimationFrame(qrScannerState.rafId);
      qrScannerState.rafId = 0;
    }
    if (qrScannerState.stream) {
      qrScannerState.stream.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      qrScannerState.stream = null;
    }
    const video = document.getElementById("qr-scanner-video");
    if (video) video.srcObject = null;
  }

  async function handleDecodedAttendanceQr(qrText) {
    if (qrScannerState.busy || !qrText) return;
    qrScannerState.busy = true;
    stopQrScannerCamera();
    setQrScannerStatus("Đã nhận diện mã QR · Đang xác thực...");
    setQrScannerResult("", "");

    try {
      const result = await api("/api/volunteer/attendance/scan", {
        method: "POST",
        body: JSON.stringify({
          qrData: qrText,
          activityId: qrScannerState.contextActivityId || "",
          action: getQrScanAction()
        })
      });
      setQrScannerStatus("Điểm danh thành công!");
      setQrScannerResult("success", result.message || "Điểm danh bằng mã QR thành công!");
      showToast(result.message || "Điểm danh thành công!");
      await refreshDashboard();

      const activityDialog = document.getElementById("activity-dialog");
      if (activityDialog?.open && result.activityId) {
        await showActivityDetails(result.activityId);
      }
      setTimeout(() => {
        const scannerDialog = document.getElementById("qr-scanner-dialog");
        if (scannerDialog?.open) scannerDialog.close();
      }, 1500);
    } catch (error) {
      setQrScannerResult("error", error.message || "Không thể điểm danh bằng mã QR này.");
      setQrScannerStatus("Quét lại hoặc chọn ảnh mã QR hợp lệ");
      qrScannerState.busy = false;
      setTimeout(() => {
        const scannerDialog = document.getElementById("qr-scanner-dialog");
        if (scannerDialog?.open && !qrScannerState.busy) {
          startQrScannerCamera();
        }
      }, 1400);
      return;
    }
    qrScannerState.busy = false;
  }

  function decodeCanvasQr(canvas, ctx) {
    if (typeof window.jsQR === "function") {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = window.jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "attemptBoth"
      });
      if (found && found.data) return found.data;
    }
    return "";
  }

  async function scanQrVideoFrame() {
    const dialog = document.getElementById("qr-scanner-dialog");
    const video = document.getElementById("qr-scanner-video");
    const canvas = document.getElementById("qr-scanner-canvas");
    if (!dialog?.open || !video || !canvas || qrScannerState.busy) return;

    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      try {
        if (qrScannerState.detector) {
          const codes = await qrScannerState.detector.detect(video);
          if (codes && codes.length && codes[0].rawValue) {
            await handleDecodedAttendanceQr(codes[0].rawValue);
            return;
          }
        } else {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const raw = decodeCanvasQr(canvas, ctx);
            if (raw) {
              await handleDecodedAttendanceQr(raw);
              return;
            }
          }
        }
      } catch {
        // continue scanning next frame
      }
    }
    qrScannerState.rafId = requestAnimationFrame(scanQrVideoFrame);
  }

  async function startQrScannerCamera() {
    stopQrScannerCamera();
    const video = document.getElementById("qr-scanner-video");
    if (!video) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setQrScannerStatus('Trình duyệt không hỗ trợ camera. Hãy bấm "Chọn ảnh mã QR".');
      return;
    }

    if ("BarcodeDetector" in window && !qrScannerState.detector) {
      try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        if (supported.includes("qr_code")) {
          qrScannerState.detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        }
      } catch {
        qrScannerState.detector = null;
      }
    }

    setQrScannerStatus("Đang mở camera...");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: qrScannerState.facingMode },
          width: { ideal: 960 },
          height: { ideal: 720 }
        },
        audio: false
      });
      qrScannerState.stream = stream;
      video.srcObject = stream;
      await video.play();
      setQrScannerStatus("Đưa mã QR điểm danh vào khung hình...");
      qrScannerState.rafId = requestAnimationFrame(scanQrVideoFrame);
    } catch {
      setQrScannerStatus('Không truy cập được camera. Hãy cấp quyền hoặc bấm "Chọn ảnh mã QR".');
    }
  }

  async function decodeQrFromUploadedImage(file) {
    if (!file) return;
    setQrScannerResult("", "");
    setQrScannerStatus("Đang đọc mã QR từ ảnh...");
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Không thể đọc tệp ảnh đã chọn."));
        image.src = objectUrl;
      });
      const canvas = document.getElementById("qr-scanner-canvas");
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let decoded = "";
      if ("BarcodeDetector" in window) {
        try {
          const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
          const hits = await detector.detect(canvas);
          if (hits && hits.length && hits[0].rawValue) decoded = hits[0].rawValue;
        } catch {
          // fallback to jsQR
        }
      }
      if (!decoded) {
        decoded = decodeCanvasQr(canvas, ctx);
      }
      if (!decoded) {
        setQrScannerResult("error", "Không tìm thấy mã QR rõ nét trong ảnh. Vui lòng chụp lại rõ hơn hoặc dùng camera trực tiếp.");
        setQrScannerStatus("Sẵn sàng quét lại");
        return;
      }
      await handleDecodedAttendanceQr(decoded);
    } catch (error) {
      setQrScannerResult("error", error.message || "Không thể đọc ảnh mã QR.");
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function openQrScanner(activityId = "") {
    const dialog = document.getElementById("qr-scanner-dialog");
    if (!dialog) return;
    qrScannerState.contextActivityId = String(activityId || "").trim();
    qrScannerState.busy = false;
    setQrScannerResult("", "");
    const autoRadio = dialog.querySelector('input[name="qrScanAction"][value="auto"]');
    if (autoRadio) autoRadio.checked = true;
    if (!dialog.open) dialog.showModal();
    refreshIcons();
    await startQrScannerCamera();
  }

  // ==========================================
  // 6. SCHEDULE
  // ==========================================

  function renderSchedule() {
    const list = document.getElementById("schedule-list");
    if (!list) return;

    const dateFilter =
      document.getElementById("schedule-date-filter")?.value || "";

    const registrations = state.applications
      .filter(application =>
        ["pending", "approved", "rejected"].includes(application.status) &&
        application.activity
      )
      .map(application =>
        mapActivity(application.activity, application)
      )
      .filter(Boolean)
      .filter(activity =>
        !dateFilter || activity.dateKey === dateFilter
      );

    if (!registrations.length) {
      list.innerHTML =
        '<div class="vol-empty-state">Chưa có đăng ký hoạt động cần theo dõi.</div>';
      return;
    }

    list.innerHTML = registrations.map(activity => {
      const month = activity.startDate
        ? activity.startDate.getMonth() + 1
        : "";

      const day = activity.startDate
        ? String(activity.startDate.getDate()).padStart(2, "0")
        : "--";

      const pending = activity.application.status === "pending";
      const rejected = activity.application.status === "rejected";

      const statusClass = pending
        ? "is-pending"
        : rejected
          ? "is-rejected"
          : "";

      return `
        <article class="vol-schedule-item">
          <span class="vol-schedule-date">
            THG ${String(month).padStart(2, "0")}
            <strong>${day}</strong>
          </span>

          <div class="vol-schedule-info">
            <strong>${escapeHtml(activity.title)}</strong>

            <small>
              ${escapeHtml(activity.time || "Cả ngày")} ·
              ${escapeHtml(activity.location)}
              ${activity.application?.taskName ? ` · Đầu việc: ${escapeHtml(activity.application.taskName)}` : ""}
            </small>
          </div>

          <div class="vol-schedule-actions">
            <span class="vol-status ${statusClass}">
              ${escapeHtml(activity.status)}
            </span>

            ${
              !pending && !rejected
                ? `<button type="button"
                    class="vol-detail-button vol-schedule-qr-btn"
                    data-open-qr-scanner="${escapeHtml(activity.id)}">
                    <i data-lucide="qr-code"></i> Quét QR
                  </button>`
                : ""
            }

            <button type="button"
              class="vol-detail-button"
              data-schedule-details="${escapeHtml(activity.id)}">
              <i data-lucide="scan-line"></i> Chi tiết
            </button>
          </div>
        </article>
      `;
    }).join("");

    window.lucide?.createIcons();
  }

  // ==========================================
  // 7. CAMPAIGNS AND DONATIONS
  // ==========================================

  function formatCampaignProgress(raised, target) {
    const r = Number(raised) || 0;
    const t = Number(target) || 0;
    if (t <= 0 || r <= 0) return { label: "0%", width: 0 };
    const raw = Math.min(100, (r / t) * 100);
    let label;
    if (raw < 0.01) label = "< 0.01%";
    else if (raw < 1) label = `${raw.toFixed(2).replace(/\.?0+$/, "")}%`;
    else if (raw < 10) label = `${raw.toFixed(1).replace(/\.0$/, "")}%`;
    else label = `${Math.round(raw)}%`;
    return { label, width: Math.max(1.5, raw) };
  }

  function renderCampaigns() {
    const grid = document.getElementById("campaign-grid");
    if (!grid) return;

    if (!state.campaigns.length) {
      grid.innerHTML =
        '<div class="vol-empty-state">Chưa có chiến dịch đang tiếp nhận. Ban tổ chức cần tạo chiến dịch trước.</div>';
      return;
    }

    grid.innerHTML = state.campaigns.map(campaign => {
      const prog = formatCampaignProgress(campaign.raised, campaign.target);
      const raisedLabel = campaign.target > 0
        ? `${formatMoney(campaign.raised)} (${prog.label})`
        : "Kêu gọi hiện vật";

      const coverHtml = campaign.coverImage
        ? `<div class="vol-campaign-cover"><img src="${escapeHtml(campaign.coverImage)}" alt="Ảnh bìa ${escapeHtml(campaign.title)}" loading="lazy"></div>`
        : "";

      return `
      <article class="vol-campaign-card${campaign.coverImage ? " has-cover" : ""}">
        ${coverHtml}
        <div class="vol-campaign-top">
          <span class="vol-campaign-icon ${escapeHtml(campaign.tone)}">
            <i data-lucide="${escapeHtml(campaign.icon)}"></i>
          </span>

          <span>${escapeHtml(campaign.transparencyText)}</span>
        </div>

        <h3>${escapeHtml(campaign.title)}</h3>

        <p>${escapeHtml(campaign.description || "")}</p>

        <div class="vol-progress-label vol-campaign-total">
          <strong>${escapeHtml(raisedLabel)}</strong>

          <small>
            ${campaign.target > 0 ? `Mục tiêu ${formatMoney(campaign.target)}` : escapeHtml(campaign.organizerName)}
          </small>
        </div>

        <div class="vol-progress-track">
          <span style="width:${prog.width}%"></span>
        </div>

        <div class="vol-card-actions">
          <button type="button"
            data-support-campaign="${escapeHtml(campaign.id)}">
            Tìm hiểu &amp; tiếp sức
          </button>
        </div>
      </article>
    `;
    }).join("");

    window.lucide?.createIcons();
  }

  async function openSupportDialog(campaignId) {
    try {
      const result = await api(
        `/api/volunteer/campaigns/${encodeURIComponent(campaignId)}`
      );

      const campaign = result.campaign;

      if (!campaign) {
        showToast("Không tìm thấy chiến dịch.");
        return;
      }

      const dialog = document.getElementById("support-dialog");
      const allowMoney = campaign.supportType !== "items";
      const allowItems = campaign.supportType !== "money";
      const prog = formatCampaignProgress(campaign.raisedAmount || 0, campaign.targetAmount || 0);

      const bankHtml = (campaign.bankName || campaign.accountNumber)
        ? `
          <div class="vol-detail-section vol-qr-inline" style="margin:0;">
            ${campaign.hasBankQr && campaign.qrUrl ? `
              <div style="display:flex;flex-direction:column;align-items:center;gap:8px;flex:0 0 auto;">
                <img id="support-vietqr-img" data-qr-base="${escapeHtml(campaign.qrUrl)}" src="${escapeHtml(campaign.qrUrl)}" alt="Mã VietQR ủng hộ" style="width:186px;height:186px;border-radius:12px;border:1px solid #d7e5dd;background:#fff;padding:6px;image-rendering:pixelated;">
                <a id="support-vietqr-download" class="vol-mini-btn" href="${escapeHtml(campaign.qrUrl)}" download="vietqr-vconnect-${escapeHtml(campaign.id)}.png" style="width:100%;justify-content:center;">
                  <i data-lucide="download"></i>Tải ảnh QR
                </a>
              </div>
            ` : ""}
            <div style="min-width:0;flex:1;">
              ${campaign.hasBankQr ? '<span class="vol-status-chip is-open" style="margin-bottom:6px;display:inline-flex;">VietQR NAPAS 247</span>' : ""}
              <strong>Thông tin chuyển khoản ngân hàng</strong>
              <p style="margin:6px 0 4px;">${escapeHtml(campaign.bankName || "")}${campaign.bankCode ? ` (${escapeHtml(campaign.bankCode)})` : ""} · STK: <b class="vol-num-tabular">${escapeHtml(campaign.accountNumber || "—")}</b>
                ${campaign.accountNumber ? `<button type="button" class="vol-mini-btn" data-copy-text="${escapeHtml(campaign.accountNumber)}" style="margin-left:6px;">Sao chép STK</button>` : ""}
              </p>
              <p style="margin:0 0 4px;">Chủ TK: <b>${escapeHtml(campaign.accountName || "—")}</b></p>
              ${campaign.transferNote ? `<p style="margin:0;font-size:12.5px;">Nội dung CK: <b>${escapeHtml(campaign.transferNote)}</b></p>` : ""}
            </div>
          </div>
        `
        : "";

      const itemsHtml = (campaign.neededItems || []).length
        ? `
          <div class="vol-detail-section" style="margin:0;">
            <strong>Hiện vật đang cần tiếp nhận</strong>
            <ul>
              ${campaign.neededItems.map(it => `<li>${escapeHtml(it.name)}: <b class="vol-num-tabular">${it.receivedQty || 0}/${it.targetQty} ${escapeHtml(it.unit || "phần")}</b></li>`).join("")}
            </ul>
          </div>
        `
        : "";

      const transparencyHtml = (campaign.transparency || []).length
        ? `
          <div class="vol-detail-section" style="margin:0;">
            <strong>Sao kê &amp; giải ngân minh bạch (${campaign.transparency.length} đợt)</strong>
            <ul>
              ${campaign.transparency.slice(0, 4).map(t => `
                <li>
                  <b>${escapeHtml(t.title)}</b> (${escapeHtml(formatDate(t.createdAt))})
                  ${t.amount > 0 ? ` · ${escapeHtml(formatMoney(t.amount))}` : ""}
                  ${t.description ? ` — ${escapeHtml(t.description)}` : ""}
                </li>
              `).join("")}
            </ul>
          </div>
        `
        : "";

      dialog.innerHTML = `
        <form id="support-form" class="vol-dialog-form vol-support-modal-form" novalidate>
          <div class="vol-dialog-heading">
            <div>
              <span class="vol-section-kicker">TIẾP SỨC YÊU THƯƠNG</span>
              <h2>${escapeHtml(campaign.title)}</h2>
            </div>

            <button type="button"
              class="vol-icon-button"
              data-close-dialog
              aria-label="Đóng">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="vol-support-desc-box">
            ${campaign.coverImage ? `<img src="${escapeHtml(campaign.coverImage)}" alt="Ảnh bìa ${escapeHtml(campaign.title)}" style="width:100%;max-height:220px;object-fit:cover;border-radius:12px;">` : ""}
            <p class="vol-support-desc-text">${escapeHtml(campaign.description || "")}</p>
            ${campaign.targetAmount > 0 ? `
              <div class="vol-support-modal-progress">
                <div class="vol-progress-label">
                  <span>Tiến độ gây quỹ</span>
                  <strong class="vol-num-tabular">${escapeHtml(formatMoney(campaign.raisedAmount || 0))} / ${escapeHtml(formatMoney(campaign.targetAmount))} (${prog.label})</strong>
                </div>
                <div class="vol-progress-track"><span style="width:${prog.width}%"></span></div>
              </div>
            ` : ""}
          </div>

          ${transparencyHtml}

          <div class="vol-support-choice-section">
            <span class="vol-section-kicker" style="margin-bottom:6px;display:block;">Chọn hình thức quyên góp</span>
            <input type="hidden" name="kind" id="support-kind" value="">
            <div class="vol-support-choice-grid" role="group" aria-label="Chọn hình thức quyên góp">
              ${allowMoney ? `
                <button type="button" class="vol-support-choice-card" data-select-support-kind="money" aria-pressed="false">
                  <span class="vol-support-choice-icon is-money"><i data-lucide="banknote"></i></span>
                  <span class="vol-support-choice-copy">
                    <strong>Quyên góp Tiền</strong>
                    <small>Chuyển khoản VietQR trực tiếp tới STK Ban tổ chức</small>
                  </span>
                  <span class="vol-support-choice-arrow"><i data-lucide="chevron-right"></i></span>
                </button>
              ` : ""}
              ${allowItems ? `
                <button type="button" class="vol-support-choice-card" data-select-support-kind="in_kind" aria-pressed="false">
                  <span class="vol-support-choice-icon is-goods"><i data-lucide="package-open"></i></span>
                  <span class="vol-support-choice-copy">
                    <strong>Quyên góp Hiện vật</strong>
                    <small>Đăng ký gửi áo ấm, sách vở, nhu yếu phẩm</small>
                  </span>
                  <span class="vol-support-choice-arrow"><i data-lucide="chevron-right"></i></span>
                </button>
              ` : ""}
            </div>
          </div>

          <div id="support-form-body" class="vol-support-form-body" hidden>
            <!-- Nhánh 1: Form Thanh toán Tiền (VietQR trực tiếp tới STK Ban tổ chức + Tự động SePay) -->
            <div id="support-money-field" class="vol-support-branch" hidden>
              <div class="vol-sup-auto-hint">
                <i data-lucide="zap"></i>
                <span>${
                  campaign.organizerHasSepay
                    ? 'Ban tổ chức đã kết nối <strong>SePay Tự động</strong>. Nhập số tiền và bấm <strong>Tạo mã QR chuyển khoản</strong> — tiền đi thẳng vào STK Ban tổ chức và tự động xác nhận trong 2–5 giây.'
                    : 'Tiền ủng hộ được chuyển <strong>trực tiếp vào tài khoản ngân hàng của Ban tổ chức</strong> (không qua trung gian). Nhập số tiền rồi bấm <strong>Tạo mã QR chuyển khoản</strong> kèm mã <code>VCONxxxxxx</code> để đối soát nhanh.'
                }</span>
              </div>
              <div class="vol-sup-amount-presets" aria-label="Chọn nhanh số tiền">
                <button type="button" class="vol-mini-btn" data-quick-amount="20000">20.000đ</button>
                <button type="button" class="vol-mini-btn" data-quick-amount="50000">50.000đ</button>
                <button type="button" class="vol-mini-btn" data-quick-amount="100000">100.000đ</button>
                <button type="button" class="vol-mini-btn" data-quick-amount="200000">200.000đ</button>
                <button type="button" class="vol-mini-btn" data-quick-amount="500000">500.000đ</button>
              </div>
              <label class="vol-sup-field">
                <span>Số tiền quyên góp (VNĐ) *</span>
                <input name="amount"
                  id="support-amount-input"
                  type="number"
                  min="10000"
                  step="1000"
                  placeholder="Ví dụ: 50000 (tối thiểu 10.000đ)">
              </label>
            </div>

            <!-- Nhánh 2: Form Quyên góp Hiện vật -->
            <div id="support-goods-field" class="vol-support-branch" hidden>
              ${itemsHtml}
              ${
                campaign.receivingAddress
                  ? `<div class="vol-support-address-pill"><i data-lucide="map-pin"></i><span><strong>Địa chỉ tiếp nhận:</strong> ${escapeHtml(campaign.receivingAddress)}</span></div>`
                  : ""
              }
              <div class="vol-form-grid">
                <label class="vol-sup-field">
                  <span>Danh mục vật phẩm</span>
                  <select name="itemCategory">
                    <option value="Quần áo / Chăn ấm">Quần áo / Chăn ấm</option>
                    <option value="Sách vở / Đồ dùng học tập">Sách vở / Đồ dùng học tập</option>
                    <option value="Lương thực / Nhu yếu phẩm">Lương thực / Nhu yếu phẩm</option>
                    <option value="Y tế / Dụng cụ">Y tế / Dụng cụ</option>
                    <option value="Hiện vật khác">Hiện vật khác</option>
                  </select>
                </label>

                <label class="vol-sup-field">
                  <span>Phương thức bàn giao</span>
                  <select name="deliveryMethod" id="support-delivery-method">
                    <option value="Gửi trực tiếp tại điểm tập kết">Gửi trực tiếp tại điểm tập kết</option>
                    <option value="Ship / Chuyển phát">Ship / Chuyển phát</option>
                  </select>
                </label>
              </div>

              <div class="vol-donation-items-head">
                <strong>Danh sách hiện vật quyên góp *</strong>
                <button type="button" class="vol-mini-btn is-approve" id="support-add-item-btn">
                  <i data-lucide="plus"></i>Thêm món đồ
                </button>
              </div>
              <div id="support-items-rows" class="vol-donation-items-rows">
                <div class="vol-donation-item-row" data-donation-item-row>
                  <input name="itemRowName" maxlength="140" placeholder="Tên món đồ (VD: Áo ấm trẻ em)">
                  <input name="itemRowQty" type="number" min="1" step="1" value="1" placeholder="SL">
                  <input name="itemRowUnit" maxlength="30" value="phần" placeholder="Đơn vị">
                  <select name="itemRowCondition">
                    <option value="Mới 100%">Mới 100%</option>
                    <option value="Đã qua sử dụng (còn tốt)">Đã qua sử dụng</option>
                  </select>
                  <button type="button" class="vol-icon-button" data-remove-donation-item aria-label="Xóa món đồ"><i data-lucide="trash-2"></i></button>
                </div>
              </div>

              <div class="vol-form-grid">
                <label class="vol-sup-field">
                  <span>Thời gian hẹn giao nhận (tùy chọn)</span>
                  <input name="appointmentTime" maxlength="120" placeholder="VD: 09:00 ngày 15/12/2026">
                </label>
                <label class="vol-sup-field" id="support-shipping-status-wrap" hidden>
                  <span>Tình trạng gửi hàng</span>
                  <select name="deliveryStatus">
                    <option value="pending">Chưa gửi (Chờ xác nhận)</option>
                    <option value="in_transit">Đã gửi ship (Đang vận chuyển)</option>
                  </select>
                </label>
              </div>
            </div>

            <!-- Trường chung: Ảnh minh chứng (nhiều ảnh) + Lời nhắn -->
            <div class="vol-sup-field" id="support-proof-field-wrap">
              <span id="support-proof-caption">Hình ảnh đính kèm (tùy chọn · tối đa 6 ảnh)</span>
              <div class="vol-sup-upload-row">
                <label class="vol-mini-btn is-approve" style="cursor:pointer;">
                  <i data-lucide="image-plus"></i>Chọn ảnh từ thiết bị
                  <input id="support-proof-file" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
                </label>
                <span id="support-proof-filename" class="vol-field-hint">Chưa chọn ảnh (JPG, PNG, WebP · có thể chọn nhiều ảnh)</span>
              </div>
              <div id="support-proof-gallery" class="vol-sup-proof-gallery" hidden></div>
            </div>

            <label class="vol-sup-field">
              <span>Lời nhắn / ghi chú gửi ban tổ chức (tùy chọn)</span>
              <input name="note" maxlength="300" placeholder="VD: Chúc các em mùa đông ấm áp...">
            </label>
          </div>

          <div class="vol-dialog-actions">
            <button type="button"
              class="vol-button vol-button-muted"
              data-close-dialog>
              Đóng
            </button>

            <button type="submit"
              id="support-submit-btn"
              class="vol-button vol-button-primary"
              hidden>
              <i data-lucide="heart-handshake"></i><span>Gửi đóng góp</span>
            </button>
          </div>
        </form>
      `;

      dialog.dataset.campaignId = campaignId;
      dialog.dataset.hasBankQr = campaign.hasBankQr ? "1" : "";
      dialog.dataset.organizerHasSepay = campaign.organizerHasSepay ? "1" : "";
      dialog.dataset.bankName = campaign.bankName || "";
      dialog.dataset.bankCode = campaign.bankCode || "";
      dialog.dataset.accountNumber = campaign.accountNumber || "";
      dialog.dataset.accountName = campaign.accountName || "";
      dialog.dataset.campaignTitle = campaign.title || "";
      pendingSupportProofs = [];
      stopDonationStatusPolling();

      dialog.showModal();
      window.lucide?.createIcons();

    } catch (error) {
      showToast(error.message || "Không thể tải chiến dịch.");
    }
  }

  function updateSupportFields(selectedKind) {
    const kindInput = document.getElementById("support-kind");
    if (selectedKind && kindInput) {
      kindInput.value = selectedKind;
    }
    const kind = kindInput?.value || "";
    const formBody = document.getElementById("support-form-body");
    const moneyField = document.getElementById("support-money-field");
    const goodsField = document.getElementById("support-goods-field");
    const proofCaption = document.getElementById("support-proof-caption");
    const submitBtn = document.getElementById("support-submit-btn");

    document.querySelectorAll("[data-select-support-kind]").forEach(btn => {
      const active = btn.dataset.selectSupportKind === kind;
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    if (!formBody || !moneyField || !goodsField) return;

    const hasChoice = kind === "money" || kind === "in_kind";
    formBody.hidden = !hasChoice;
    moneyField.hidden = kind !== "money";
    goodsField.hidden = kind !== "in_kind";
    if (submitBtn) {
      submitBtn.hidden = !hasChoice;
      const span = submitBtn.querySelector("span");
      if (span) {
        span.textContent = kind === "money" ? "Tạo mã QR chuyển khoản" : "Xác nhận quyên góp hiện vật";
      }
    }
    const proofWrap = document.getElementById("support-proof-field-wrap");
    if (proofWrap) {
      // Ở nhánh Tiền: người dùng quét QR trước rồi mới có thể đính kèm biên lai bổ sung (nếu muốn) ở bước QR
      proofWrap.hidden = kind === "money";
    }
    if (proofCaption) {
      proofCaption.textContent =
        kind === "money"
          ? "Ảnh chụp biên lai / chuyển khoản (tùy chọn · tối đa 6 ảnh)"
          : "Hình ảnh hiện vật đính kèm (tùy chọn · tối đa 6 ảnh)";
    }
    if (hasChoice) {
      formBody.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function compressSupportProofImage(file, maxDim = 1100) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(objectUrl);
            reject(new Error("Trình duyệt không hỗ trợ xử lý ảnh."));
            return;
          }
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
          URL.revokeObjectURL(objectUrl);
          resolve(dataUrl);
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Tệp ảnh không hợp lệ."));
      };
      img.src = objectUrl;
    });
  }

  function renderPendingSupportProofs() {
    const gallery = document.getElementById("support-proof-gallery");
    const countLabel = document.getElementById("support-proof-filename");
    if (!gallery) return;

    if (!pendingSupportProofs.length) {
      gallery.hidden = true;
      gallery.innerHTML = "";
      if (countLabel) {
        countLabel.textContent = "Chưa chọn ảnh (JPG, PNG, WebP · có thể chọn nhiều ảnh)";
      }
      return;
    }

    gallery.hidden = false;
    gallery.innerHTML = pendingSupportProofs.map((item, idx) => `
      <div class="vol-sup-proof-thumb">
        <img src="${escapeHtml(item.dataUrl)}" alt="${escapeHtml(item.name || `Ảnh ${idx + 1}`)}">
        <button type="button" class="vol-sup-proof-remove" data-remove-proof-index="${idx}" aria-label="Xóa ảnh">&times;</button>
      </div>
    `).join("");

    if (countLabel) {
      countLabel.textContent = `Đã chọn ${pendingSupportProofs.length}/6 ảnh (bấm để thêm nữa)`;
    }
  }

  async function submitDonation(event) {
    event.preventDefault();

    const form = event.target;
    const dialog = document.getElementById("support-dialog");
    const campaignId = dialog.dataset.campaignId;
    const button = form.querySelector('[type="submit"]');

    const kind = form.elements.kind.value;
    if (kind !== "money" && kind !== "in_kind") {
      showToast("Vui lòng chọn hình thức Quyên góp Tiền hoặc Quyên góp Hiện vật trước.");
      return;
    }
    const note = form.elements.note ? form.elements.note.value.trim() : "";
    const proofImages = pendingSupportProofs.map(p => p.dataUrl);
    const proofImage = proofImages[0] || "";

    let payload;
    if (kind === "money") {
      const amount = Number(form.elements.amount.value);
      if (!Number.isInteger(amount) || amount < 10000) {
        showToast("Số tiền quyên góp tối thiểu là 10.000 VNĐ.");
        return;
      }
      payload = { kind: "money", amount, note, proofImage, proofImages };
    } else {
      const itemRows = [...form.querySelectorAll("[data-donation-item-row]")];
      const itemsList = itemRows
        .map(row => ({
          name: row.querySelector('[name="itemRowName"]')?.value.trim() || "",
          quantity: Number.parseInt(row.querySelector('[name="itemRowQty"]')?.value, 10) || 0,
          unit: row.querySelector('[name="itemRowUnit"]')?.value.trim() || "phần",
          condition: row.querySelector('[name="itemRowCondition"]')?.value || "Mới 100%"
        }))
        .filter(it => it.name && it.quantity >= 1);

      if (!itemsList.length) {
        showToast("Vui lòng nhập ít nhất 1 hiện vật với tên và số lượng hợp lệ.");
        return;
      }

      const deliveryMethod = form.elements.deliveryMethod?.value || "Gửi trực tiếp tại điểm tập kết";
      const deliveryStatus =
        deliveryMethod === "Ship / Chuyển phát"
          ? form.elements.deliveryStatus?.value || "pending"
          : "pending";

      payload = {
        kind: "in_kind",
        itemCategory: form.elements.itemCategory?.value || "Nhu yếu phẩm & Hiện vật",
        itemCondition: itemsList[0].condition,
        itemsList,
        itemDescription: itemsList.map(it => it.name).join(", "),
        quantity: itemsList.reduce((sum, it) => sum + it.quantity, 0),
        itemUnit: itemsList.length === 1 ? itemsList[0].unit : "món",
        deliveryMethod,
        deliveryStatus,
        appointmentTime: form.elements.appointmentTime?.value.trim() || "",
        note,
        proofImage,
        proofImages
      };
    }

    try {
      button.disabled = true;

      const createdRes = await api(
        `/api/volunteer/campaigns/${encodeURIComponent(campaignId)}/donations`,
        {
          method: "POST",
          body: JSON.stringify(payload)
        }
      );

      pendingSupportProofs = [];

      if (kind === "money" && createdRes?.donation) {
        renderLiveVietQrPaymentStep(dialog, createdRes.donation);
        await refreshDashboard();
        return;
      }

      dialog.close();

      showToast(
        "Đã ghi nhận vào Lịch sử quyên góp! Ban tổ chức sẽ đối soát và xác nhận."
      );

      await refreshDashboard();

    } catch (error) {
      showToast(error.message || "Không thể gửi thông tin quyên góp.");
    } finally {
      button.disabled = false;
    }
  }

  function renderLiveVietQrPaymentStep(dialog, donation) {
    stopDonationStatusPolling();
    const organizerHasSepay = Boolean(donation.organizerHasSepay || dialog.dataset.organizerHasSepay === "1");
    const bankName = donation.bankName || dialog.dataset.bankName || "Ngân hàng tiếp nhận";
    const bankCode = donation.bankCode || dialog.dataset.bankCode || "";
    const accountNumber = donation.accountNumber || dialog.dataset.accountNumber || "";
    const accountName = donation.accountName || dialog.dataset.accountName || "";
    const campaignTitle = donation.campaign?.title || dialog.dataset.campaignTitle || "Chiến dịch Tiếp sức";
    const payCode = donation.paymentCode || "";
    const qrUrl = donation.qrUrl || "";

    dialog.innerHTML = `
      <div class="vol-dialog-form vol-support-modal-form vol-live-pay-wrap" data-live-donation-id="${escapeHtml(donation._id)}">
        <div class="vol-dialog-heading">
          <div>
            <span class="vol-section-kicker">${organizerHasSepay ? "VIETQR TRỰC TIẾP BAN TỔ CHỨC · TỰ ĐỘNG SEPAY" : "CHUYỂN KHOẢN VIETQR TRỰC TIẾP BAN TỔ CHỨC"}</span>
            <h2>${escapeHtml(campaignTitle)}</h2>
          </div>
          <button type="button" class="vol-icon-button" data-close-dialog aria-label="Đóng">
            <i data-lucide="x"></i>
          </button>
        </div>

        <div id="live-pay-status-banner" class="vol-live-pay-banner is-waiting">
          <span class="vol-live-pulse"></span>
          <div>
            <strong>${organizerHasSepay ? "Đang chờ SePay tự động xác nhận chuyển khoản..." : "Quét mã QR để chuyển thẳng vào tài khoản Ban tổ chức"}</strong>
            <small>${
              organizerHasSepay
                ? `Quét mã QR bên dưới bằng app ngân hàng / MoMo. Giữ nguyên nội dung <b>${escapeHtml(payCode)}</b> để tự động cộng quỹ trong 2–5 giây.`
                : `Giữ nguyên nội dung <b>${escapeHtml(payCode)}</b> khi chuyển khoản để Ban tổ chức đối soát sao kê CSV tự động và cập nhật vào Lịch sử quyên góp.`
            }</small>
          </div>
        </div>

        <div class="vol-detail-section vol-qr-inline vol-live-qr-card" style="margin:0;">
          ${qrUrl ? `
            <div style="display:flex;flex-direction:column;align-items:center;gap:8px;flex:0 0 auto;">
              <img src="${escapeHtml(qrUrl)}" alt="Mã VietQR chuyển khoản ${escapeHtml(payCode)}" style="width:204px;height:204px;border-radius:12px;border:1px solid #d7e5dd;background:#fff;padding:6px;image-rendering:pixelated;">
              <a class="vol-mini-btn" href="${escapeHtml(qrUrl)}" download="vietqr-${escapeHtml(payCode)}.png" style="width:100%;justify-content:center;">
                <i data-lucide="download"></i>Tải ảnh QR
              </a>
            </div>
          ` : ""}

          <div class="vol-live-pay-details">
            <span class="vol-status-chip is-open" style="align-self:flex-start;">${organizerHasSepay ? "VietQR NAPAS 247 · SePay Tự động" : "VietQR NAPAS 247"}</span>
            <div class="vol-live-pay-row">
              <small>Số tiền cần chuyển</small>
              <strong class="vol-dh-amount vol-num-tabular">${escapeHtml(formatMoney(donation.amount || 0))}</strong>
            </div>
            <div class="vol-live-pay-row">
              <small>Ngân hàng &amp; Số tài khoản</small>
              <div>
                <strong>${escapeHtml(bankName)}${bankCode ? ` (${escapeHtml(bankCode)})` : ""}</strong>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px;">
                  <b class="vol-num-tabular">${escapeHtml(accountNumber || "Chưa cấu hình")}</b>
                  ${accountNumber ? `<button type="button" class="vol-mini-btn" data-copy-text="${escapeHtml(accountNumber)}">Sao chép STK</button>` : ""}
                </div>
              </div>
            </div>
            ${accountName ? `
              <div class="vol-live-pay-row">
                <small>Chủ tài khoản</small>
                <strong>${escapeHtml(accountName)}</strong>
              </div>
            ` : ""}
            <div class="vol-live-pay-code-box">
              <small>Nội dung chuyển khoản (bắt buộc giữ nguyên)</small>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:4px;">
                <strong class="vol-num-tabular">${escapeHtml(payCode)}</strong>
                <button type="button" class="vol-mini-btn is-approve" data-copy-text="${escapeHtml(payCode)}">
                  <i data-lucide="copy"></i>Sao chép mã
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="vol-live-proof-optional">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span class="vol-field-hint">Tùy chọn: Đính kèm ảnh biên lai chuyển khoản để Ban tổ chức lưu đối chiếu bổ sung</span>
            <label class="vol-mini-btn" style="cursor:pointer;">
              <i data-lucide="image-plus"></i>Đính kèm ảnh biên lai
              <input id="live-pay-proof-input" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-attach-proof-for="${escapeHtml(donation._id)}">
            </label>
          </div>
          <small id="live-pay-proof-status" class="vol-field-hint" hidden></small>
        </div>

        <div class="vol-dialog-actions" id="live-pay-actions">
          <button type="button" class="vol-button vol-button-muted" data-close-dialog>Đóng</button>
          <button type="button" class="vol-button vol-button-primary" data-go-donation-history>
            <i data-lucide="receipt-text"></i>Đã chuyển khoản · Xem Lịch sử
          </button>
        </div>
      </div>
    `;

    window.lucide?.createIcons();

    const donationId = donation._id;
    let pollTicks = 0;
    donationPollTimer = window.setInterval(async () => {
      if (!dialog.open || pollTicks > 90) {
        stopDonationStatusPolling();
        return;
      }
      pollTicks += 1;
      try {
        const res = await api(`/api/volunteer/donations/${encodeURIComponent(donationId)}/status`);
        if (res.status === "confirmed") {
          stopDonationStatusPolling();
          const banner = document.getElementById("live-pay-status-banner");
          if (banner) {
            banner.className = "vol-live-pay-banner is-confirmed";
            banner.innerHTML = `
              <i data-lucide="badge-check" style="width:24px;height:24px;flex-shrink:0;"></i>
              <div>
                <strong>Thanh toán thành công! Đã tự động ghi nhận vào Lịch sử quyên góp.</strong>
                <small>Mã biên nhận điện tử: <b class="vol-num-tabular">${escapeHtml(res.receiptCode || "")}</b> · Tiến độ quỹ đã được cập nhật tự động.</small>
              </div>
            `;
          }
          const actions = document.getElementById("live-pay-actions");
          if (actions) {
            actions.innerHTML = `
              <a class="vol-button vol-button-muted" href="/api/volunteer/donations/${encodeURIComponent(donationId)}/receipt/download" target="_blank" rel="noopener">
                <i data-lucide="file-down"></i>Tải biên nhận
              </a>
              <button type="button" class="vol-button vol-button-primary" data-go-donation-history>
                <i data-lucide="receipt-text"></i>Xem Lịch sử quyên góp
              </button>
            `;
          }
          window.lucide?.createIcons();
          showToast("Hệ thống đã tự động xác nhận khoản chuyển khoản của bạn!");
          await refreshDashboard();
        }
      } catch {
        // ignore transient polling error
      }
    }, 4000);
  }

  // ==========================================
  // 8B. DONATION HISTORY (MONEY & IN-KIND TABLES + DETAIL MODAL)
  // ==========================================

  function formatDateOnly(value) {
    if (!value) return "—";
    const d = createDate(value);
    if (!d) return "—";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()}`;
  }

  function formatTimeOnly(value) {
    if (!value) return "—";
    const d = createDate(value);
    if (!d) return "—";
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${min}`;
  }

  function formatDateTimeFull(value) {
    if (!value) return "—";
    const datePart = formatDateOnly(value);
    const timePart = formatTimeOnly(value);
    return datePart === "—" ? "—" : `${datePart} · ${timePart}`;
  }

  function getMoneyStatusMeta(status) {
    if (status === "confirmed") return { label: "Đã xác nhận", cls: "is-open" };
    if (status === "rejected" || status === "cancelled") return { label: "Từ chối", cls: "is-closed" };
    return { label: "Chờ xác nhận", cls: "is-warn" };
  }

  function getItemDeliveryMeta(donation) {
    const ds = donation.deliveryStatus || "pending";
    if (donation.status === "confirmed" || ds === "received") {
      return { label: "Đã nhận", cls: "is-open", key: "confirmed" };
    }
    if (donation.status === "rejected" || donation.status === "cancelled" || ds === "rejected") {
      return { label: "Từ chối", cls: "is-closed", key: "rejected" };
    }
    if (ds === "in_transit") {
      return { label: "Đang vận chuyển", cls: "is-done", key: "in_transit" };
    }
    return { label: "Chờ xác nhận", cls: "is-warn", key: "pending" };
  }

  function renderDonationHistory() {
    const allDonations = Array.isArray(state.donations) ? state.donations : [];
    const moneyAll = allDonations.filter(d => d.kind === "money");
    const itemsAll = allDonations.filter(d => d.kind !== "money");

    const totalMoney = moneyAll.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const totalItemQty = itemsAll.reduce((sum, d) => sum + (Number(d.quantity) || 0), 0);

    const elMoneyTotal = document.getElementById("dh-stat-money-total");
    const elMoneyCount = document.getElementById("dh-stat-money-count");
    const elItemsCount = document.getElementById("dh-stat-items-count");
    const elItemsQty = document.getElementById("dh-stat-items-qty");
    const tabMoneyBadge = document.getElementById("dh-tab-money-badge");
    const tabItemsBadge = document.getElementById("dh-tab-items-badge");

    if (elMoneyTotal) elMoneyTotal.textContent = formatMoney(totalMoney);
    if (elMoneyCount) elMoneyCount.textContent = `${moneyAll.length} giao dịch`;
    if (elItemsCount) elItemsCount.textContent = `${itemsAll.length} lượt`;
    if (elItemsQty) elItemsQty.textContent = `${totalItemQty} hiện vật`;
    if (tabMoneyBadge) tabMoneyBadge.textContent = String(moneyAll.length);
    if (tabItemsBadge) tabItemsBadge.textContent = String(itemsAll.length);

    document.querySelectorAll("[data-donation-mode]").forEach(btn => {
      const active = btn.dataset.donationMode === donationHistoryMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    const moneyPanel = document.getElementById("donation-money-panel");
    const itemsPanel = document.getElementById("donation-items-panel");
    if (moneyPanel) moneyPanel.hidden = donationHistoryMode !== "money";
    if (itemsPanel) itemsPanel.hidden = donationHistoryMode !== "in_kind";

    const query = (document.getElementById("donation-history-search")?.value || "").trim().toLowerCase();
    const statusFilter = document.getElementById("donation-history-status")?.value || "";

    const filterRow = (d) => {
      if (statusFilter) {
        if (d.kind === "money") {
          const st = d.status === "cancelled" ? "rejected" : (d.status || "pending");
          if (st !== statusFilter) return false;
        } else {
          const meta = getItemDeliveryMeta(d);
          if (meta.key !== statusFilter) return false;
        }
      }
      if (!query) return true;
      const hay = [
        d.transactionCode,
        d.receiptCode,
        d.campaign?.title,
        d.organizerName,
        d.bankName,
        d.accountNumber,
        d.itemCategory,
        d.itemName,
        d.itemDescription,
        d.deliveryMethod,
        d.note
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(query);
    };

    const moneyRows = moneyAll.filter(filterRow);
    const itemRows = itemsAll.filter(filterRow);

    const moneyTbody = document.getElementById("donation-money-tbody");
    if (moneyTbody) {
      if (!moneyRows.length) {
        moneyTbody.innerHTML = `
          <tr>
            <td colspan="7">
              <div class="vol-empty-state" style="padding:36px 16px;">
                <i data-lucide="banknote"></i>
                <strong>Chưa có giao dịch quyên góp tiền phù hợp</strong>
                <span>Khi bạn ủng hộ tài chính cho chiến dịch Tiếp sức, thông tin giao dịch sẽ tự động lưu tại đây.</span>
              </div>
            </td>
          </tr>
        `;
      } else {
        moneyTbody.innerHTML = moneyRows.map(d => {
          const st = getMoneyStatusMeta(d.status);
          const bankLabel = d.bankName
            ? `${d.bankName}${d.bankCode ? ` (${d.bankCode})` : ""}`
            : "Tài khoản chiến dịch";
          return `
            <tr>
              <td>
                <strong class="vol-dh-amount vol-num-tabular">${escapeHtml(formatMoney(d.amount || 0))}</strong>
                <div class="vol-dh-sub vol-num-tabular">${escapeHtml(d.transactionCode || "")}</div>
              </td>
              <td>
                <span class="vol-num-tabular vol-dh-date">${escapeHtml(formatDateOnly(d.createdAt))}</span>
              </td>
              <td>
                <span class="vol-num-tabular vol-dh-date">${escapeHtml(formatTimeOnly(d.createdAt))}</span>
              </td>
              <td>
                <strong class="vol-dh-bank">${escapeHtml(bankLabel)}</strong>
                <div class="vol-dh-sub vol-num-tabular">STK: ${escapeHtml(d.accountNumber || "Chưa cập nhật")}</div>
              </td>
              <td>
                <strong class="vol-dh-campaign">${escapeHtml(d.campaign?.title || "Chiến dịch Tiếp sức")}</strong>
                ${d.organizerName ? `<div class="vol-dh-sub">${escapeHtml(d.organizerName)}</div>` : ""}
              </td>
              <td>
                <span class="vol-status-chip ${st.cls}">${escapeHtml(st.label)}</span>
              </td>
              <td>
                <button type="button" class="vol-mini-btn is-approve" data-donation-detail="${escapeHtml(d._id)}">
                  <i data-lucide="eye"></i>Xem chi tiết
                </button>
              </td>
            </tr>
          `;
        }).join("");
      }
    }

    const itemsTbody = document.getElementById("donation-items-tbody");
    if (itemsTbody) {
      if (!itemRows.length) {
        itemsTbody.innerHTML = `
          <tr>
            <td colspan="6">
              <div class="vol-empty-state" style="padding:36px 16px;">
                <i data-lucide="package-open"></i>
                <strong>Chưa có lượt đăng ký quyên góp hiện vật phù hợp</strong>
                <span>Mọi đăng ký ủng hộ vật phẩm (quần áo, sách vở, nhu yếu phẩm...) sẽ tự động ghi nhận tại đây.</span>
              </div>
            </td>
          </tr>
        `;
      } else {
        itemsTbody.innerHTML = itemRows.map(d => {
          const delMeta = getItemDeliveryMeta(d);
          const itemCount = Array.isArray(d.itemsList) && d.itemsList.length ? d.itemsList.length : 1;
          const mainItemLabel = d.itemName || d.itemDescription || "Hiện vật tiếp sức";
          const qtyText = `${Number(d.quantity) || 1} ${d.itemUnit || "phần"}`;
          return `
            <tr>
              <td>
                <span class="vol-dh-cat-pill">${escapeHtml(d.itemCategory || "Hiện vật tiếp sức")}</span>
                <strong class="vol-dh-item-title">${escapeHtml(mainItemLabel)}</strong>
                <div class="vol-dh-sub vol-num-tabular">Số lượng: <b>${escapeHtml(qtyText)}</b>${itemCount > 1 ? ` · ${itemCount} món đồ` : ""}</div>
              </td>
              <td>
                <span class="vol-num-tabular vol-dh-date">${escapeHtml(formatDateOnly(d.createdAt))}</span>
              </td>
              <td>
                <span class="vol-num-tabular vol-dh-date">${escapeHtml(formatTimeOnly(d.createdAt))}</span>
              </td>
              <td>
                <strong class="vol-dh-campaign">${escapeHtml(d.campaign?.title || "Chiến dịch Tiếp sức")}</strong>
                ${d.organizerName ? `<div class="vol-dh-sub">${escapeHtml(d.organizerName)}</div>` : ""}
              </td>
              <td>
                <div class="vol-dh-delivery-stack">
                  <span class="vol-dh-delivery-method"><i data-lucide="${d.deliveryMethod === "Ship / Chuyển phát" ? "truck" : "map-pin"}"></i>${escapeHtml(d.deliveryMethod || "Gửi trực tiếp tại điểm tập kết")}</span>
                  <span class="vol-status-chip ${delMeta.cls}">${escapeHtml(delMeta.label)}</span>
                </div>
              </td>
              <td>
                <button type="button" class="vol-mini-btn is-approve" data-donation-detail="${escapeHtml(d._id)}">
                  <i data-lucide="eye"></i>Xem chi tiết
                </button>
              </td>
            </tr>
          `;
        }).join("");
      }
    }

    const summaryEl = document.getElementById("donation-history-summary");
    if (summaryEl) {
      const shownCount = donationHistoryMode === "money" ? moneyRows.length : itemRows.length;
      const modeLabel = donationHistoryMode === "money" ? "giao dịch quyên góp tiền" : "lượt quyên góp hiện vật";
      summaryEl.innerHTML = `Hiển thị <strong>${shownCount}</strong> ${modeLabel}`;
    }

    window.lucide?.createIcons();
  }

  function openDonationDetail(donationId) {
    const donation = (state.donations || []).find(d => String(d._id) === String(donationId));
    const dialog = document.getElementById("donation-detail-dialog");
    if (!donation || !dialog) {
      showToast("Không tìm thấy thông tin giao dịch quyên góp.");
      return;
    }

    const isMoney = donation.kind === "money";
    const receiptDownloadBtn = donation.status === "confirmed"
      ? `<a class="vol-button vol-button-primary" href="/api/volunteer/donations/${encodeURIComponent(donation._id)}/receipt/download" target="_blank" rel="noopener">
          <i data-lucide="file-down"></i>Tải biên nhận điện tử
        </a>`
      : "";

    const proofList =
      Array.isArray(donation.proofImages) && donation.proofImages.length
        ? donation.proofImages
        : donation.proofImage
          ? [donation.proofImage]
          : [];

    const proofBlock = proofList.length
      ? `
        <div class="vol-detail-section vol-dh-proof-box">
          <strong>${isMoney ? "Ảnh chụp biên lai / giao dịch" : "Hình ảnh hiện vật đính kèm"} (${proofList.length} ảnh)</strong>
          <div class="vol-dh-proof-grid">
            ${proofList.map((imgUrl, idx) => `
              <a href="${escapeHtml(imgUrl)}" target="_blank" rel="noopener" title="Mở ảnh ${idx + 1} kích thước đầy đủ">
                <img src="${escapeHtml(imgUrl)}" alt="Ảnh đính kèm ${idx + 1}">
              </a>
            `).join("")}
          </div>
        </div>
      `
      : "";

    if (isMoney) {
      const st = getMoneyStatusMeta(donation.status);
      const bankDisplay = donation.bankName
        ? `${donation.bankName}${donation.bankCode ? ` (${donation.bankCode})` : ""}`
        : "Chưa cập nhật";

      dialog.innerHTML = `
        <div class="vol-dialog-form vol-dh-modal-body">
          <div class="vol-dialog-heading">
            <div>
              <span class="vol-section-kicker">CHI TIẾT QUYÊN GÓP TIỀN</span>
              <h2>${escapeHtml(formatMoney(donation.amount || 0))}</h2>
            </div>
            <button type="button" class="vol-icon-button" data-close-dialog aria-label="Đóng">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="vol-dh-modal-badges">
            <span class="vol-status-chip ${st.cls}">${escapeHtml(st.label)}</span>
            <span class="vol-status-chip is-offline vol-num-tabular">Mã GD: ${escapeHtml(donation.transactionCode || "—")}</span>
            ${donation.paymentCode ? `<span class="vol-status-chip is-done vol-num-tabular">Mã CK: ${escapeHtml(donation.paymentCode)}</span>` : ""}
            ${donation.receiptCode ? `<span class="vol-status-chip is-open vol-num-tabular">Biên nhận: ${escapeHtml(donation.receiptCode)}</span>` : ""}
          </div>

          <div class="vol-detail-info-grid">
            <div class="vol-detail-item is-full">
              <small>Tên quỹ / Chiến dịch</small>
              <strong>${escapeHtml(donation.campaign?.title || "Chiến dịch Tiếp sức")}</strong>
            </div>
            <div class="vol-detail-item">
              <small>Thời gian giao dịch</small>
              <strong class="vol-num-tabular">${escapeHtml(formatDateTimeFull(donation.createdAt))}</strong>
            </div>
            <div class="vol-detail-item">
              <small>Đơn vị tiếp nhận</small>
              <strong>${escapeHtml(donation.organizerName || "Ban tổ chức V-CONNECT")}</strong>
            </div>
            <div class="vol-detail-item">
              <small>Ngân hàng tiếp nhận</small>
              <strong>${escapeHtml(bankDisplay)}</strong>
            </div>
            <div class="vol-detail-item">
              <small>Số tài khoản nhận quỹ</small>
              <strong class="vol-num-tabular">${escapeHtml(donation.accountNumber || "Chưa cập nhật")}</strong>
            </div>
            ${donation.accountName ? `
              <div class="vol-detail-item is-full">
                <small>Chủ tài khoản tiếp nhận</small>
                <strong>${escapeHtml(donation.accountName)}</strong>
              </div>
            ` : ""}
            <div class="vol-detail-item is-full">
              <small>Lời nhắn ủng hộ</small>
              <strong class="${donation.note ? "" : "is-muted"}">${escapeHtml(donation.note || "Không có lời nhắn kèm theo")}</strong>
            </div>
            ${donation.organizerNote ? `
              <div class="vol-detail-item is-full">
                <small>Ghi chú từ Ban tổ chức</small>
                <strong>${escapeHtml(donation.organizerNote)}</strong>
              </div>
            ` : ""}
          </div>

          ${proofBlock}

          <div class="vol-dialog-actions">
            <button type="button" class="vol-button vol-button-muted" data-close-dialog>Đóng</button>
            ${receiptDownloadBtn}
          </div>
        </div>
      `;
    } else {
      const delMeta = getItemDeliveryMeta(donation);
      const items = Array.isArray(donation.itemsList) && donation.itemsList.length
        ? donation.itemsList
        : [
            {
              name: donation.itemName || donation.itemDescription || "Hiện vật tiếp sức",
              quantity: donation.quantity || 1,
              unit: donation.itemUnit || "phần",
              condition: donation.itemCondition || "Mới 100%"
            }
          ];

      dialog.innerHTML = `
        <div class="vol-dialog-form vol-dh-modal-body">
          <div class="vol-dialog-heading">
            <div>
              <span class="vol-section-kicker">CHI TIẾT QUYÊN GÓP HIỆN VẬT</span>
              <h2>${escapeHtml(donation.campaign?.title || "Chiến dịch Tiếp sức")}</h2>
            </div>
            <button type="button" class="vol-icon-button" data-close-dialog aria-label="Đóng">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div class="vol-dh-modal-badges">
            <span class="vol-status-chip ${delMeta.cls}">${escapeHtml(delMeta.label)}</span>
            <span class="vol-status-chip is-done">${escapeHtml(donation.itemCategory || "Hiện vật tiếp sức")}</span>
            <span class="vol-status-chip is-offline vol-num-tabular">Mã ĐK: ${escapeHtml(donation.transactionCode || "—")}</span>
          </div>

          <div class="vol-detail-section">
            <strong>Danh sách chi tiết từng món đồ (${items.length})</strong>
            <div class="vol-table-wrap" style="margin-top:8px;">
              <table class="vol-dh-subtable">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Tên món đồ</th>
                    <th>Số lượng</th>
                    <th>Tình trạng vật phẩm</th>
                  </tr>
                </thead>
                <tbody>
                  ${items.map((it, idx) => `
                    <tr>
                      <td class="vol-num-tabular">${idx + 1}</td>
                      <td><strong>${escapeHtml(it.name)}</strong></td>
                      <td class="vol-num-tabular">${escapeHtml(`${it.quantity} ${it.unit || "phần"}`)}</td>
                      <td><span class="vol-detail-tag">${escapeHtml(it.condition || "Mới 100%")}</span></td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>

          <div class="vol-detail-info-grid">
            <div class="vol-detail-item">
              <small>Thời gian đăng ký</small>
              <strong class="vol-num-tabular">${escapeHtml(formatDateTimeFull(donation.createdAt))}</strong>
            </div>
            <div class="vol-detail-item">
              <small>Phương thức bàn giao</small>
              <strong>${escapeHtml(donation.deliveryMethod || "Gửi trực tiếp tại điểm tập kết")}</strong>
            </div>
            <div class="vol-detail-item is-full">
              <small>Địa điểm tiếp nhận / hẹn giao</small>
              <strong class="${donation.deliveryAddress ? "" : "is-muted"}">${escapeHtml(donation.deliveryAddress || donation.campaign?.receivingAddress || "Liên hệ Ban tổ chức để nhận địa chỉ tập kết")}</strong>
            </div>
            <div class="vol-detail-item">
              <small>Thời gian hẹn giao nhận</small>
              <strong class="${donation.appointmentTime ? "" : "is-muted"}">${escapeHtml(donation.appointmentTime || "Chưa ấn định lịch hẹn")}</strong>
            </div>
            <div class="vol-detail-item">
              <small>Đơn vị tiếp nhận</small>
              <strong>${escapeHtml(donation.organizerName || "Ban tổ chức V-CONNECT")}</strong>
            </div>
            <div class="vol-detail-item is-full">
              <small>Lời nhắn người quyên góp</small>
              <strong class="${donation.note ? "" : "is-muted"}">${escapeHtml(donation.note || "Không có ghi chú")}</strong>
            </div>
            <div class="vol-detail-item is-full">
              <small>Ghi chú từ Ban tổ chức</small>
              <strong class="${donation.organizerNote ? "" : "is-muted"}">${escapeHtml(donation.organizerNote || "Chưa có ghi chú phản hồi từ Ban tổ chức")}</strong>
            </div>
          </div>

          ${proofBlock}

          <div class="vol-dialog-actions">
            <button type="button" class="vol-button vol-button-muted" data-close-dialog>Đóng</button>
            ${receiptDownloadBtn}
          </div>
        </div>
      `;
    }

    dialog.showModal();
    window.lucide?.createIcons();
  }

  // ==========================================
  // 8. SUPPORT STATISTICS
  // ==========================================

  function renderSupportStats() {
    const summary = state.summary || {};

    document.getElementById("support-count-total").textContent =
      `${Number(summary.confirmedDonations) || 0} lần`;

    document.getElementById("support-money-total").textContent =
      formatMoney(summary.totalMoneyDonated || 0);

    document.getElementById("support-goods-total").textContent =
      `${Number(summary.confirmedItemQuantity) || 0} phần`;
  }

  function renderNotifications() {
    const badge = document.getElementById("vol-notif-badge");
    const subtitle = document.getElementById("vol-notif-subtitle");
    const markAllBtn = document.getElementById("vol-mark-all-read");
    const list = document.getElementById("volunteer-notification-list");
    const unread = Number(state.unreadNotifications) || 0;

    if (badge) {
      badge.textContent = unread > 99 ? "99+" : String(unread);
      badge.hidden = unread <= 0;
    }
    if (subtitle) {
      subtitle.textContent = unread > 0 ? `${unread} thông báo chưa đọc` : "Bạn đã xem hết thông báo";
    }
    if (markAllBtn) {
      markAllBtn.hidden = unread <= 0;
    }

    if (!list) return;
    if (!state.notifications.length) {
      list.innerHTML =
        '<div class="vol-notif-empty"><i data-lucide="bell-off"></i><strong>Chưa có thông báo nào</strong><span>Cập nhật từ Ban tổ chức sẽ hiện tại đây.</span></div>';
      window.lucide?.createIcons();
      return;
    }

    list.innerHTML = state.notifications.map(item => {
      const senderName =
        item.sender?.organizationName ||
        item.sender?.name ||
        "Hệ thống V-CONNECT";

      const attCode = String(item.attendanceCode || "").trim().toUpperCase();
      const expMs = item.expiresAt ? new Date(item.expiresAt).getTime() : 0;
      const isCodeActive = Boolean(attCode && expMs > Date.now());
      const secLeft = isCodeActive ? Math.max(0, Math.floor((expMs - Date.now()) / 1000)) : 0;
      const mmss = `${String(Math.floor(secLeft / 60)).padStart(2, "0")}:${String(secLeft % 60).padStart(2, "0")}`;
      const actId = item.activity?._id || item.activity || "";

      const codeBarHtml = attCode
        ? `
          <div class="vol-notif-code-bar ${isCodeActive ? "is-active" : "is-expired"}">
            <span class="vol-notif-code-pill vol-num-tabular">${escapeHtml(attCode)}</span>
            <span
              class="vol-status-chip vol-num-tabular ${isCodeActive ? "is-open" : "is-closed"}"
              data-vol-countdown="${isCodeActive ? escapeHtml(new Date(expMs).toISOString()) : ""}"
              data-countdown-prefix="Còn "
              data-countdown-expired="Đã hết hạn">
              ${isCodeActive ? `Còn ${mmss}` : "Đã hết hạn"}
            </span>
            ${
              isCodeActive
                ? `<button type="button" class="vol-mini-btn" data-copy-text="${escapeHtml(attCode)}"><i data-lucide="copy"></i>Chép</button>
                   ${actId ? `<button type="button" class="vol-mini-btn is-approve" data-use-attendance-code="${escapeHtml(attCode)}" data-attendance-activity="${escapeHtml(String(actId))}">Điểm danh</button>` : ""}`
                : ""
            }
          </div>
        `
        : "";

      return `
        <article class="vol-notif-item ${item.isRead ? "" : "is-unread"}" data-read-notification="${escapeHtml(item._id)}">
          <span class="vol-notif-item-icon"><i data-lucide="${attCode ? "key-round" : item.isRead ? "bell" : "bell-ring"}"></i></span>
          <div class="vol-notif-item-copy">
            <strong>${escapeHtml(item.title || item.message)}</strong>
            ${item.title ? `<p>${escapeHtml(item.message)}</p>` : ""}
            ${codeBarHtml}
            <small>${escapeHtml(senderName)}${item.activity?.title ? ` · ${escapeHtml(item.activity.title)}` : ""} · ${escapeHtml(formatDate(item.createdAt))}</small>
          </div>
          ${item.isRead ? "" : '<span class="vol-notif-dot" aria-label="Chưa đọc"></span>'}
        </article>
      `;
    }).join("");

    window.lucide?.createIcons();
    tickVolunteerCountdowns();
  }

  function tickVolunteerCountdowns() {
    const now = Date.now();
    document.querySelectorAll("[data-vol-countdown]").forEach(el => {
      const iso = el.dataset.volCountdown || "";
      if (!iso) return;
      const target = new Date(iso).getTime();
      if (Number.isNaN(target)) return;
      const diffSec = Math.max(0, Math.floor((target - now) / 1000));
      const prefix = el.dataset.countdownPrefix || "";
      const expiredText = el.dataset.countdownExpired || "Đã hết hạn";

      if (diffSec <= 0) {
        el.textContent = expiredText;
        el.classList.remove("is-open", "is-warn");
        el.classList.add("is-closed");
        const bar = el.closest(".vol-notif-code-bar");
        if (bar) {
          bar.classList.remove("is-active");
          bar.classList.add("is-expired");
          bar.querySelectorAll("button").forEach(btn => {
            btn.hidden = true;
          });
        }
        el.dataset.volCountdown = "";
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
  }

  async function markNotificationRead(notifId) {
    try {
      const target = state.notifications.find(n => String(n._id) === String(notifId));
      if (!target || target.isRead) return;
      const result = await api(`/api/volunteer/notifications/${encodeURIComponent(notifId)}/read`, {
        method: "PATCH"
      });
      target.isRead = true;
      state.unreadNotifications = Number(result.unreadCount) || 0;
      renderNotifications();
    } catch (error) {
      showToast(error.message || "Không thể cập nhật thông báo.");
    }
  }

  async function markAllNotificationsRead() {
    try {
      await api("/api/volunteer/notifications/read-all", { method: "POST" });
      state.notifications.forEach(n => { n.isRead = true; });
      state.unreadNotifications = 0;
      renderNotifications();
      showToast("Đã đánh dấu tất cả thông báo là đã đọc.");
    } catch (error) {
      showToast(error.message || "Không thể cập nhật thông báo.");
    }
  }

  // ==========================================
  // 9. CERTIFICATES
  // ==========================================

  function renderCertificates() {
    const list = document.getElementById("journey-certificate-list");
    if (!list) return;

    if (!state.certificates.length) {
      list.innerHTML =
        '<div class="vol-empty-state">Chưa có chứng nhận được cấp.</div>';
      return;
    }

    list.innerHTML = state.certificates.map(certificate => {
      const activityTitle =
        certificate.activity?.title || "Hoạt động tình nguyện";

      const href =
        `/api/volunteer/certificates/${encodeURIComponent(certificate._id)}/download`;

      return `
        <article class="vol-journey-record">
          <span class="vol-journey-record-icon">
            <i data-lucide="award"></i>
          </span>

          <div>
            <strong>${escapeHtml(activityTitle)}</strong>

            <small>
              ${escapeHtml(certificate.code)} ·
              ${escapeHtml(formatDate(certificate.issuedAt))} ·
              ${Number(certificate.verifiedHours) || 0} giờ
            </small>
          </div>

          <a class="vol-detail-button" href="${href}" target="_blank" rel="noopener noreferrer">
            Xem &amp; Tải PNG/PDF
          </a>
        </article>
      `;
    }).join("");

    window.lucide?.createIcons();
  }

  // ==========================================
  // 10. JOURNEY
  // ==========================================

  function renderJourney() {
    renderSupportStats();

    const activityList =
      document.getElementById("journey-activity-list");

    const donationList =
      document.getElementById("journey-donation-list");

    if (!activityList || !donationList) return;

    const selectedDate =
      document.getElementById("journey-date-filter")?.value || "";

    const selectedType =
      document.getElementById("journey-type-filter")?.value || "activity";

    const completedApplications = state.applications.filter(application =>
      application.status === "completed" && application.activity
    );

    const completedActivities = completedApplications
      .map(application =>
        mapActivity(application.activity, application)
      )
      .filter(Boolean)
      .filter(activity =>
        !selectedDate || activity.dateKey === selectedDate
      );

    const donations = state.donations.filter(donation =>
      !selectedDate || dateKey(donation.createdAt) === selectedDate
    );

    const showActivities = selectedType !== "donation";
    const showDonations = selectedType === "donation";

    document.getElementById("journey-activity-card").hidden =
      !showActivities;

    document.getElementById("journey-donation-card").hidden =
      !showDonations;

    document.getElementById("journey-certificate-card").hidden =
      selectedType === "donation";

    document.getElementById("journey-badge-card").hidden =
      selectedType === "donation";

    document.getElementById("journey-total-activities").textContent =
      `${state.summary.completedApplications || 0} hoạt động`;

    document.getElementById("journey-verified-hours").textContent =
      `${state.summary.verifiedHours || 0} giờ`;

    document.getElementById("journey-activity-count").textContent =
      `${completedActivities.length} hoạt động`;

    document.getElementById("journey-donation-count").textContent =
      `${donations.length} lần`;

    const badges = document.getElementById("journey-badges");
    const earnedBadges = state.summary.badges || [];

    badges.innerHTML = earnedBadges.length
      ? earnedBadges.map(badge =>
          `<span>${escapeHtml(badge.title)}</span>`
        ).join("")
      : "<small>Huy hiệu sẽ xuất hiện khi bạn tích lũy giờ tình nguyện đã xác minh.</small>";

    const verifiedSkills = state.summary.verifiedSkills || [];

    document.getElementById("journey-verified-skills").innerHTML =
      verifiedSkills.length
        ? verifiedSkills.map(skill =>
            `<span>${escapeHtml(skill)}</span>`
          ).join("")
        : "<small>Chưa có kỹ năng được xác nhận.</small>";

    activityList.innerHTML = completedActivities.length
      ? completedActivities.map(activity => `
          <article class="vol-journey-record">
            <span class="vol-journey-record-icon">
              <i data-lucide="${escapeHtml(activity.icon)}"></i>
            </span>

            <div>
              <strong>${escapeHtml(activity.title)}</strong>

              <small>
                <i data-lucide="calendar-days"></i>
                ${escapeHtml(activity.date)} ·
                ${escapeHtml(activity.time)}
              </small>

              <small>
                <i data-lucide="map-pin"></i>
                ${escapeHtml(activity.location)}
              </small>
            </div>

            <span class="vol-journey-record-status">
              ${escapeHtml(activity.status)}
            </span>
          </article>
        `).join("")
      : '<div class="vol-empty-state">Chưa có hoạt động hoàn thành được ghi nhận.</div>';

    donationList.innerHTML = donations.length
      ? donations.map(donation => {
          const campaignTitle =
            donation.campaign?.title || "Chiến dịch tình nguyện";

          const receipt = donation.status === "confirmed"
            ? `
              <a class="vol-detail-button"
                href="/api/volunteer/donations/${encodeURIComponent(donation._id)}/receipt/download">
                Tải biên nhận
              </a>
            `
            : "";

          return `
            <article class="vol-journey-record">
              <span class="vol-journey-record-icon is-donation">
                <i data-lucide="heart-handshake"></i>
              </span>

              <div>
                <strong>${escapeHtml(campaignTitle)}</strong>

                <small>
                  ${escapeHtml(donationKindLabel(donation))} ·
                  ${escapeHtml(donationDescription(donation))}
                </small>

                <small>
                  <i data-lucide="calendar-days"></i>
                  ${escapeHtml(formatDate(donation.createdAt))}
                </small>
              </div>

              <span class="vol-journey-record-status is-donation">
                ${escapeHtml(donationLabel(donation))}
              </span>

              ${receipt}
            </article>
          `;
        }).join("")
      : '<div class="vol-empty-state">Chưa có khoản tiếp sức nào được ghi nhận.</div>';

    renderCertificates();

    renderMonthlyChart(
      completedApplications,
      state.donations,
      selectedType
    );

    window.lucide?.createIcons();
  }

  function renderMonthlyChart(applications, donations, selectedType) {
    const chart = document.getElementById("journey-chart");
    if (!chart) return;

    const months = [];
    const now = new Date();

    for (let offset = 5; offset >= 0; offset--) {
      const date = new Date(
        now.getFullYear(),
        now.getMonth() - offset,
        1
      );

      months.push({
        year: date.getFullYear(),
        month: date.getMonth(),
        label: new Intl.DateTimeFormat("vi-VN", {
          month: "short"
        }).format(date)
      });
    }

    const counts = months.map(month => {
      if (selectedType === "donation") {
        return donations.filter(donation => {
          const date = createDate(donation.createdAt);

          return donation.status === "confirmed" &&
            date &&
            date.getFullYear() === month.year &&
            date.getMonth() === month.month;
        }).length;
      }

      return applications.filter(application => {
        const date = createDate(application.activity?.startsAt);

        return date &&
          date.getFullYear() === month.year &&
          date.getMonth() === month.month;
      }).length;
    });

    const maxCount = Math.max(...counts, 1);

    chart.innerHTML = counts.map((count, index) => {
      const height = count
        ? Math.max(18, Math.round(count / maxCount * 100))
        : 4;

      return `
        <div class="vol-journey-chart-column ${
          count > 0 && count === maxCount ? "is-current" : ""
        }">
          <strong>${count}</strong>
          <span style="--chart-height:${height}%"></span>
          <small>${escapeHtml(months[index].label)}</small>
        </div>
      `;
    }).join("");

    const bestIndex = counts.indexOf(Math.max(...counts));

    document.getElementById("journey-active-month").textContent =
      Math.max(...counts) > 0
        ? `Tháng cao điểm: ${months[bestIndex].label} ${months[bestIndex].year}`
        : "Chưa có dữ liệu";
  }

  // ==========================================
  // 11. REFRESH DASHBOARD
  // ==========================================

  async function refreshDashboard() {
    const activityLoad = loadActivities().catch(error => {
      showToast(
        `Không tải được danh sách hoạt động: ${error.message}`
      );
    });

    try {
      const [
        profile,
        registrations,
        campaigns,
        journey,
        donationsResult,
        certificates,
        notificationsResult
      ] = await Promise.all([
        api("/api/volunteer/profile"),
        api("/api/volunteer/registrations"),
        api("/api/volunteer/campaigns"),
        api("/api/volunteer/journey"),
        api("/api/volunteer/donations"),
        api("/api/volunteer/certificates"),
        api("/api/volunteer/notifications")
      ]);

      // Cập nhật hồ sơ
      state.profile = profile.profile || state.profile;

      // Cập nhật danh sách đăng ký
      state.applications =
        registrations.registrations || [];

      // Cập nhật chiến dịch
      state.campaigns =
        (campaigns.campaigns || []).map(mapCampaign);

      const journeyData = journey.journey || journey;
      const journeySummary = journeyData.summary || {};

      state.donations =
        donationsResult.donations ||
        journeyData.recentDonations ||
        [];

      state.certificates =
        certificates.certificates || [];

      state.notifications =
        notificationsResult.notifications || [];
      state.unreadNotifications =
        Number(notificationsResult.unreadCount) || 0;

      const confirmedDonations = state.donations.filter(
        donation => donation.status === "confirmed"
      );

      const verifiedSkills = [
        ...new Set([
          ...(journeySummary.verifiedSkills || []),
          ...state.certificates.flatMap(
            certificate => certificate.verifiedSkills || []
          )
        ])
      ];

      state.summary = {
        ...journeySummary,

        completedActivities:
          Number(journeySummary.completedApplications) || 0,

        verifiedHours:
          Number(journeySummary.verifiedHours) ||
          state.certificates.reduce(
            (total, certificate) =>
              total + (Number(certificate.verifiedHours) || 0),
            0
          ),

        confirmedDonations:
          Number(journeySummary.confirmedDonations) ||
          confirmedDonations.length,

        totalMoneyDonated:
          Number(journeySummary.totalMoneyDonated) || 0,

        confirmedItemQuantity:
          Number(journeySummary.confirmedItemQuantity) ||
          confirmedDonations
            .filter(donation => donation.kind === "in_kind")
            .reduce(
              (total, donation) =>
                total + (Number(donation.quantity) || 0),
              0
            ),

        badges: Array.isArray(journeySummary.badges) ? journeySummary.badges : [],
        verifiedSkills
      };

      updateProfileSummary();
      renderSchedule();
      renderActivities();
      renderCampaigns();
      renderDonationHistory();
      renderJourney();
      renderNotifications();

    } catch (error) {
      console.error("Lỗi tải Volunteer Dashboard:", error);

      showToast(
        error.message || "Không thể tải dữ liệu trang tình nguyện viên."
      );
    }

    await activityLoad;
  }

  // ==========================================
  // 12. EVENT BINDING
  // ==========================================

  function bindEvents() {
    // Điều hướng
    document.querySelectorAll("[data-function-link]").forEach(link => {
      link.addEventListener("click", event => {
        event.preventDefault();

        activateFunction(link.dataset.functionLink);
      });
    });

    // Hồ sơ cá nhân
    document.querySelector("[data-open-profile]")?.addEventListener(
      "click",
      openProfileDialog
    );

    document.getElementById("profile-form")?.addEventListener(
      "submit",
      submitProfile
    );

    document.getElementById("volunteer-password-form")?.addEventListener(
      "submit",
      submitPasswordChange
    );

    document.getElementById("vol-mark-all-read")?.addEventListener(
      "click",
      markAllNotificationsRead
    );

    const notifMenu = document.getElementById("vol-notif-menu");
    const notifToggle = document.getElementById("vol-notif-toggle");
    const notifPopover = document.getElementById("vol-notif-popover");
    const closeNotifPopover = () => {
      if (!notifPopover || notifPopover.hidden) return;
      notifPopover.hidden = true;
      notifToggle?.setAttribute("aria-expanded", "false");
    };

    notifToggle?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!notifPopover) return;
      const willOpen = notifPopover.hidden;
      notifPopover.hidden = !willOpen;
      notifToggle.setAttribute("aria-expanded", String(willOpen));
    });

    document.addEventListener("click", (event) => {
      if (notifMenu && !notifMenu.contains(event.target)) {
        closeNotifPopover();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeNotifPopover();
    });

    document.getElementById("profile-avatar-file")?.addEventListener(
      "change",
      handleAvatarChange
    );

    // Bộ lọc ngày định dạng dd/mm/yyyy
    initVietnameseDateInputs();

    // Bộ lọc hoạt động
    [
      "activity-search",
      "activity-location",
      "activity-category",
      "activity-date"
    ].forEach(id => {
      const element = document.getElementById(id);
      if (!element) return;

      element.addEventListener(
        id === "activity-search" ? "input" : "change",
        () => {
          window.clearTimeout(activitySearchTimer);

          activitySearchTimer = window.setTimeout(() => {
            loadActivities().catch(error => {
              console.error(error);
            });
          }, id === "activity-search" ? 350 : 0);
        }
      );
    });

    // Lịch tham gia
    document.getElementById("schedule-date-filter")?.addEventListener(
      "change",
      renderSchedule
    );

    // Hành trình
    document.getElementById("journey-date-filter")?.addEventListener(
      "change",
      renderJourney
    );

    document.getElementById("journey-type-filter")?.addEventListener(
      "change",
      renderJourney
    );

    // Các nút trong Dashboard
    document.addEventListener("click", async event => {
      const closeButton = event.target.closest("[data-close-dialog]");

      if (closeButton) {
        closeButton.closest("dialog")?.close();
        return;
      }

      const detailButton =
        event.target.closest("[data-activity-details]");

      if (detailButton) {
        await showActivityDetails(
          detailButton.dataset.activityDetails
        );
        return;
      }

      const scheduleButton =
        event.target.closest("[data-schedule-details]");

      if (scheduleButton) {
        await showActivityDetails(
          scheduleButton.dataset.scheduleDetails
        );
        return;
      }

      const registerButton =
        event.target.closest("[data-register-activity]");

      if (registerButton) {
        await toggleRegistration(
          registerButton.dataset.registerActivity
        );
        return;
      }

      const supportButton =
        event.target.closest("[data-support-campaign]");

      if (supportButton) {
        await openSupportDialog(
          supportButton.dataset.supportCampaign
        );
        return;
      }

      const quickAmountBtn = event.target.closest("[data-quick-amount]");
      if (quickAmountBtn) {
        const input = document.getElementById("support-amount-input");
        if (input) {
          input.value = quickAmountBtn.dataset.quickAmount || "";
          input.focus();
        }
        return;
      }

      if (event.target.closest("[data-go-donation-history]")) {
        stopDonationStatusPolling();
        document.getElementById("support-dialog")?.close();
        donationHistoryMode = "money";
        activateFunction("lich-su-quyen-gop");
        renderDonationHistory();
        return;
      }

      const removeProofBtn = event.target.closest("[data-remove-proof-index]");
      if (removeProofBtn) {
        const idx = Number.parseInt(removeProofBtn.dataset.removeProofIndex, 10);
        if (Number.isInteger(idx) && idx >= 0 && idx < pendingSupportProofs.length) {
          pendingSupportProofs.splice(idx, 1);
          renderPendingSupportProofs();
        }
        return;
      }

      const selectSupportKindBtn = event.target.closest("[data-select-support-kind]");
      if (selectSupportKindBtn) {
        updateSupportFields(selectSupportKindBtn.dataset.selectSupportKind);
        return;
      }

      const donationDetailBtn = event.target.closest("[data-donation-detail]");
      if (donationDetailBtn) {
        openDonationDetail(donationDetailBtn.dataset.donationDetail);
        return;
      }

      const donationModeBtn = event.target.closest("[data-donation-mode]");
      if (donationModeBtn) {
        donationHistoryMode = donationModeBtn.dataset.donationMode === "in_kind" ? "in_kind" : "money";
        renderDonationHistory();
        return;
      }

      if (event.target.closest("#support-add-item-btn")) {
        const container = document.getElementById("support-items-rows");
        if (container && container.children.length < 20) {
          const row = document.createElement("div");
          row.className = "vol-donation-item-row";
          row.setAttribute("data-donation-item-row", "");
          row.innerHTML =
            '<input name="itemRowName" maxlength="140" placeholder="Tên món đồ (VD: Sách giáo khoa)">' +
            '<input name="itemRowQty" type="number" min="1" step="1" value="1" placeholder="SL">' +
            '<input name="itemRowUnit" maxlength="30" value="phần" placeholder="Đơn vị">' +
            '<select name="itemRowCondition"><option value="Mới 100%">Mới 100%</option><option value="Đã qua sử dụng (còn tốt)">Đã qua sử dụng</option></select>' +
            '<button type="button" class="vol-icon-button" data-remove-donation-item aria-label="Xóa món đồ"><i data-lucide="trash-2"></i></button>';
          container.appendChild(row);
          window.lucide?.createIcons();
        }
        return;
      }

      const removeItemBtn = event.target.closest("[data-remove-donation-item]");
      if (removeItemBtn) {
        const row = removeItemBtn.closest("[data-donation-item-row]");
        const parent = row?.parentElement;
        if (row && parent && parent.children.length > 1) {
          row.remove();
        }
        return;
      }

      const openQrBtn = event.target.closest("[data-open-qr-scanner]");
      if (openQrBtn) {
        await openQrScanner(openQrBtn.dataset.openQrScanner || "");
        return;
      }

      if (event.target.closest("[data-close-qr-scanner]")) {
        stopQrScannerCamera();
        document.getElementById("qr-scanner-dialog")?.close();
        return;
      }

      const checkinButton =
        event.target.closest("[data-vol-checkin]");

      if (checkinButton) {
        await submitCheckIn(
          checkinButton.dataset.volCheckin,
          checkinButton.dataset.checkinAction || "checkin"
        );
        return;
      }

      const useCodeBtn = event.target.closest("[data-use-attendance-code]");
      if (useCodeBtn) {
        event.stopPropagation();
        const code = useCodeBtn.dataset.useAttendanceCode || "";
        const actId = useCodeBtn.dataset.attendanceActivity || "";
        const notifPopover = document.getElementById("vol-notif-popover");
        if (notifPopover) notifPopover.hidden = true;
        if (actId) {
          await showActivityDetails(actId);
          const input = document.getElementById("vol-checkin-code");
          if (input && code) {
            input.value = code;
            input.focus();
          }
        }
        return;
      }

      const copyBtn = event.target.closest("[data-copy-text]");
      if (copyBtn) {
        event.stopPropagation();
        const text = copyBtn.dataset.copyText || "";
        if (text && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text).catch(() => {});
          showToast(`Đã sao chép: ${text}`);
        }
        return;
      }

      const notifRow =
        event.target.closest("[data-read-notification]");

      if (notifRow) {
        await markNotificationRead(notifRow.dataset.readNotification);
        return;
      }
    });

    // Bộ lọc tìm kiếm & trạng thái Lịch sử quyên góp
    document.getElementById("donation-history-search")?.addEventListener("input", renderDonationHistory);
    document.getElementById("donation-history-status")?.addEventListener("change", renderDonationHistory);

    // Chọn loại quyên góp, phương thức giao, ảnh đính kèm & tự cập nhật số tiền trên mã VietQR
    let qrAmountTimer;
    document.getElementById("support-dialog")?.addEventListener(
      "change",
      async event => {
        if (event.target.id === "support-kind") {
          updateSupportFields();
          return;
        }
        if (event.target.id === "support-delivery-method") {
          const shipWrap = document.getElementById("support-shipping-status-wrap");
          if (shipWrap) {
            shipWrap.hidden = event.target.value !== "Ship / Chuyển phát";
          }
          return;
        }
        if (event.target.id === "live-pay-proof-input") {
          const donationId = event.target.dataset.attachProofFor || "";
          const files = [...(event.target.files || [])].slice(0, 6);
          event.target.value = "";
          if (!donationId || !files.length) return;
          const statusEl = document.getElementById("live-pay-proof-status");
          if (statusEl) { statusEl.hidden = false; statusEl.textContent = "Đang tải ảnh biên lai lên..."; }
          try {
            const proofImages = [];
            for (const f of files) {
              if (!f.type.startsWith("image/") || f.type === "image/svg+xml") continue;
              proofImages.push(await compressSupportProofImage(f, 1000));
            }
            if (!proofImages.length) {
              if (statusEl) statusEl.textContent = "Vui lòng chọn tệp ảnh JPG, PNG hoặc WebP.";
              return;
            }
            const res = await api(`/api/volunteer/donations/${encodeURIComponent(donationId)}/proof`, {
              method: "POST",
              body: JSON.stringify({ proofImages })
            });
            if (statusEl) statusEl.textContent = `✓ ${res.message || "Đã đính kèm ảnh biên lai."}`;
            showToast(res.message || "Đã đính kèm ảnh biên lai.");
            await refreshDashboard();
          } catch (err) {
            if (statusEl) statusEl.textContent = err.message || "Không thể đính kèm ảnh biên lai.";
          }
          return;
        }
        if (event.target.id === "support-proof-file") {
          const files = [...(event.target.files || [])];
          event.target.value = "";
          if (!files.length) return;

          const remaining = Math.max(0, 6 - pendingSupportProofs.length);
          if (remaining <= 0) {
            showToast("Bạn chỉ có thể đính kèm tối đa 6 ảnh cho mỗi lần quyên góp.");
            return;
          }

          const toProcess = files.slice(0, remaining);
          if (files.length > remaining) {
            showToast(`Tối đa 6 ảnh — hệ thống đã chọn ${remaining} ảnh tiếp theo.`);
          }

          for (const file of toProcess) {
            if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
              showToast(`Bỏ qua "${file.name}": chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.`);
              continue;
            }
            try {
              const compressed = await compressSupportProofImage(file, 1000);
              pendingSupportProofs.push({ name: file.name, dataUrl: compressed });
            } catch {
              showToast(`Không thể xử lý ảnh "${file.name}".`);
            }
          }
          renderPendingSupportProofs();
        }
      }
    );
    document.getElementById("support-dialog")?.addEventListener(
      "input",
      event => {
        if (event.target.name !== "amount") return;
        const img = document.getElementById("support-vietqr-img");
        if (!img?.dataset.qrBase) return;
        window.clearTimeout(qrAmountTimer);
        qrAmountTimer = window.setTimeout(() => {
          const val = Number.parseInt(event.target.value, 10);
          const nextUrl = Number.isInteger(val) && val >= 1000
            ? `${img.dataset.qrBase}?amount=${val}`
            : img.dataset.qrBase;
          img.src = nextUrl;
          const dl = document.getElementById("support-vietqr-download");
          if (dl) dl.href = nextUrl;
        }, 350);
      }
    );

    // Gửi quyên góp
    document.getElementById("support-dialog")?.addEventListener(
      "submit",
      submitDonation
    );

    // Chuyển tab bằng URL
    window.addEventListener("hashchange", () => {
      activateFunction(window.location.hash.slice(1));
    });

    // Thanh công cụ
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

    // Máy quét QR điểm danh (tắt camera khi đóng, đổi camera, chọn ảnh QR)
    const qrDialog = document.getElementById("qr-scanner-dialog");
    qrDialog?.addEventListener("close", () => {
      stopQrScannerCamera();
      qrScannerState.busy = false;
    });
    document.getElementById("qr-switch-camera")?.addEventListener("click", () => {
      qrScannerState.facingMode =
        qrScannerState.facingMode === "environment" ? "user" : "environment";
      startQrScannerCamera();
    });
    document.getElementById("qr-image-file")?.addEventListener("change", async event => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (file) await decodeQrFromUploadedImage(file);
    });

    // Dừng polling kiểm tra thanh toán khi đóng support-dialog
    document.getElementById("support-dialog")?.addEventListener("close", () => {
      stopDonationStatusPolling();
    });

    // Đóng dialog khi bấm bên ngoài nội dung
    document.querySelectorAll("dialog").forEach(dialog => {
      dialog.addEventListener("click", event => {
        if (event.target === dialog) {
          dialog.close();
        }
      });
    });
  }

  // ==========================================
  // 13. INITIALIZE
  // ==========================================

  async function init() {
    bindEvents();

    activateFunction(
      window.location.hash.slice(1) || "hoat-dong"
    );

    await refreshDashboard();

    window.setInterval(tickVolunteerCountdowns, 1000);
    window.lucide?.createIcons();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

})();
