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
    "hanh-trinh"
  ];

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

    const checkinHtml = status === "approved"
      ? `
        <div class="vol-detail-section vol-checkin-box">
          <strong>Điểm danh QR / Mã phiên từ Ban tổ chức</strong>
          <p class="vol-checkin-meta">
            Check-in: <b>${activity.application.checkedInAt ? escapeHtml(formatTime(activity.application.checkedInAt)) : "Chưa điểm danh"}</b>
            · Check-out: <b>${activity.application.checkedOutAt ? escapeHtml(formatTime(activity.application.checkedOutAt)) : "Chưa ghi nhận"}</b>
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <input id="vol-checkin-code" type="text" class="vol-dialog-input" placeholder="Nhập mã phiên 10 ký tự từ QR ban tổ chức" style="flex:1;min-width:200px;">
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

  function renderCampaigns() {
    const grid = document.getElementById("campaign-grid");
    if (!grid) return;

    if (!state.campaigns.length) {
      grid.innerHTML =
        '<div class="vol-empty-state">Chưa có chiến dịch đang tiếp nhận. Ban tổ chức cần tạo chiến dịch trước.</div>';
      return;
    }

    grid.innerHTML = state.campaigns.map(campaign => {
      const pct = campaign.target > 0
        ? Math.min(100, Math.round((campaign.raised / campaign.target) * 100))
        : 0;
      const raisedLabel = campaign.target > 0
        ? `${formatMoney(campaign.raised)} (${pct}%)`
        : "Kêu gọi hiện vật";

      return `
      <article class="vol-campaign-card">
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
          <span style="width:${pct}%"></span>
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
      const defaultKind = allowMoney ? "money" : "in_kind";
      const pct = campaign.targetAmount > 0
        ? Math.min(100, Math.round(((campaign.raisedAmount || 0) / campaign.targetAmount) * 100))
        : 0;

      const bankHtml = (campaign.bankName || campaign.accountNumber)
        ? `
          <div class="vol-detail-section vol-qr-inline" style="margin:10px 0;">
            ${campaign.hasBankQr && campaign.qrUrl ? `<img id="support-vietqr-img" data-qr-base="${escapeHtml(campaign.qrUrl)}" src="${escapeHtml(campaign.qrUrl)}" alt="Mã VietQR ủng hộ" style="width:132px;height:132px;border-radius:10px;border:1px solid #e2e8f0;background:#fff;padding:4px;">` : ""}
            <div>
              ${campaign.hasBankQr ? '<span class="vol-status-chip is-open" style="margin-bottom:6px;display:inline-flex;">VietQR NAPAS 247</span>' : ""}
              <strong>Thông tin chuyển khoản ngân hàng</strong>
              <p style="margin:4px 0;">${escapeHtml(campaign.bankName || "")}${campaign.bankCode ? ` (${escapeHtml(campaign.bankCode)})` : ""} · STK: <b>${escapeHtml(campaign.accountNumber || "—")}</b>
                ${campaign.accountNumber ? `<button type="button" class="vol-mini-btn" data-copy-text="${escapeHtml(campaign.accountNumber)}" style="margin-left:6px;">Sao chép STK</button>` : ""}
              </p>
              <p style="margin:0 0 4px;">Chủ TK: <b>${escapeHtml(campaign.accountName || "—")}</b></p>
              ${campaign.transferNote ? `<p style="margin:0;font-size:12px;">Nội dung CK: <b>${escapeHtml(campaign.transferNote)}</b></p>` : ""}
            </div>
          </div>
        `
        : "";

      const itemsHtml = (campaign.neededItems || []).length
        ? `
          <div class="vol-detail-section">
            <strong>Hiện vật đang cần tiếp nhận</strong>
            <ul>
              ${campaign.neededItems.map(it => `<li>${escapeHtml(it.name)}: <b>${it.receivedQty || 0}/${it.targetQty} ${escapeHtml(it.unit || "phần")}</b></li>`).join("")}
            </ul>
          </div>
        `
        : "";

      const transparencyHtml = (campaign.transparency || []).length
        ? `
          <div class="vol-detail-section">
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
        <form id="support-form" class="vol-dialog-form">
          <div class="vol-dialog-heading">
            <div>
              <span class="vol-section-kicker">
                TIẾP SỨC YÊU THƯƠNG
              </span>

              <h2>${escapeHtml(campaign.title)}</h2>
            </div>

            <button type="button"
              class="vol-icon-button"
              data-close-dialog
              aria-label="Đóng">
              <i data-lucide="x"></i>
            </button>
          </div>

          <p>${escapeHtml(campaign.description || "")}</p>
          ${campaign.targetAmount > 0 ? `<p><strong>Tiến độ gây quỹ:</strong> ${escapeHtml(formatMoney(campaign.raisedAmount || 0))} / ${escapeHtml(formatMoney(campaign.targetAmount))} (${pct}%)</p>` : ""}

          ${
            campaign.receivingAddress
              ? `<p><strong>Địa chỉ tiếp nhận hiện vật:</strong> ${escapeHtml(campaign.receivingAddress)}</p>`
              : ""
          }

          ${bankHtml}
          ${itemsHtml}
          ${transparencyHtml}

          <label>Hình thức đóng góp
            <select name="kind" id="support-kind" required>
              ${allowMoney ? `<option value="money" ${defaultKind === "money" ? "selected" : ""}>Ủng hộ tiền</option>` : ""}
              ${allowItems ? `<option value="in_kind" ${defaultKind === "in_kind" ? "selected" : ""}>Ủng hộ hiện vật</option>` : ""}
            </select>
          </label>

          <div id="support-money-field" ${defaultKind !== "money" ? "hidden" : ""}>
            <label>Số tiền (VNĐ)
              <input name="amount"
                type="number"
                min="10000"
                step="1000"
                placeholder="Ví dụ: 50000">
            </label>
          </div>

          <div id="support-goods-field" ${defaultKind !== "in_kind" ? "hidden" : ""}>
            <label>Tên hiện vật
              <input name="itemDescription"
                maxlength="300"
                placeholder="Ví dụ: Sách vở, quần áo, mì gói...">
            </label>

            <label>Số lượng
              <input name="quantity"
                type="number"
                min="1"
                step="1"
                placeholder="Nhập số lượng">
            </label>
          </div>

          <label>Ghi chú / lời nhắn gửi ban tổ chức (tùy chọn)
            <input name="note" maxlength="300" placeholder="VD: Đã chuyển khoản lúc 10h, gửi qua Viettel Post...">
          </label>

          <div class="vol-dialog-actions">
            <button type="button"
              class="vol-button vol-button-muted"
              data-close-dialog>
              Đóng
            </button>

            <button type="submit"
              class="vol-button vol-button-primary">
              Gửi đóng góp
            </button>
          </div>
        </form>
      `;

      dialog.dataset.campaignId = campaignId;

      dialog.showModal();
      window.lucide?.createIcons();

    } catch (error) {
      showToast(error.message || "Không thể tải chiến dịch.");
    }
  }

  function updateSupportFields() {
    const kind = document.getElementById("support-kind")?.value;

    const moneyField =
      document.getElementById("support-money-field");

    const goodsField =
      document.getElementById("support-goods-field");

    if (!moneyField || !goodsField) return;

    moneyField.hidden = kind !== "money";
    goodsField.hidden = kind !== "in_kind";
  }

  async function submitDonation(event) {
    event.preventDefault();

    const form = event.target;
    const dialog = document.getElementById("support-dialog");
    const campaignId = dialog.dataset.campaignId;
    const button = form.querySelector('[type="submit"]');

    const kind = form.elements.kind.value;

    const note = form.elements.note ? form.elements.note.value.trim() : "";
    const payload = kind === "money"
      ? {
          kind: "money",
          amount: Number(form.elements.amount.value),
          note
        }
      : {
          kind: "in_kind",
          itemDescription: form.elements.itemDescription.value.trim(),
          quantity: Number(form.elements.quantity.value),
          note
        };

    if (
      kind === "money" &&
      (!Number.isInteger(payload.amount) || payload.amount < 10000)
    ) {
      showToast("Số tiền quyên góp tối thiểu là 10.000 VNĐ.");
      return;
    }

    if (
      kind === "in_kind" &&
      (
        !payload.itemDescription ||
        !Number.isInteger(payload.quantity) ||
        payload.quantity < 1
      )
    ) {
      showToast("Vui lòng nhập tên hiện vật và số lượng hợp lệ.");
      return;
    }

    try {
      button.disabled = true;

      await api(
        `/api/volunteer/campaigns/${encodeURIComponent(campaignId)}/donations`,
        {
          method: "POST",
          body: JSON.stringify(payload)
        }
      );

      dialog.close();

      showToast(
        "Đã gửi thông tin đóng góp. Vui lòng chờ ban tổ chức xác nhận."
      );

      await refreshDashboard();

    } catch (error) {
      showToast(error.message || "Không thể gửi thông tin quyên góp.");
    } finally {
      button.disabled = false;
    }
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

      return `
        <article class="vol-notif-item ${item.isRead ? "" : "is-unread"}" data-read-notification="${escapeHtml(item._id)}">
          <span class="vol-notif-item-icon"><i data-lucide="${item.isRead ? "bell" : "bell-ring"}"></i></span>
          <div class="vol-notif-item-copy">
            <strong>${escapeHtml(item.title || item.message)}</strong>
            ${item.title ? `<p>${escapeHtml(item.message)}</p>` : ""}
            <small>${escapeHtml(senderName)}${item.activity?.title ? ` · ${escapeHtml(item.activity.title)}` : ""} · ${escapeHtml(formatDate(item.createdAt))}</small>
          </div>
          ${item.isRead ? "" : '<span class="vol-notif-dot" aria-label="Chưa đọc"></span>'}
        </article>
      `;
    }).join("");

    window.lucide?.createIcons();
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

      const checkinButton =
        event.target.closest("[data-vol-checkin]");

      if (checkinButton) {
        await submitCheckIn(
          checkinButton.dataset.volCheckin,
          checkinButton.dataset.checkinAction || "checkin"
        );
        return;
      }

      const notifRow =
        event.target.closest("[data-read-notification]");

      if (notifRow) {
        await markNotificationRead(notifRow.dataset.readNotification);
        return;
      }

      const copyBtn = event.target.closest("[data-copy-text]");
      if (copyBtn) {
        const text = copyBtn.dataset.copyText || "";
        if (text && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text).catch(() => {});
          showToast(`Đã sao chép: ${text}`);
        }
        return;
      }
    });

    // Chọn loại quyên góp & tự cập nhật số tiền trên mã VietQR
    let qrAmountTimer;
    document.getElementById("support-dialog")?.addEventListener(
      "change",
      event => {
        if (event.target.id === "support-kind") {
          updateSupportFields();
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
          img.src = Number.isInteger(val) && val >= 10000
            ? `${img.dataset.qrBase}?amount=${val}`
            : img.dataset.qrBase;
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

    window.lucide?.createIcons();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

})();
