(() => {
  const attendanceQrBase = document.body.dataset.attendanceQrBase || "";
  const donationQrBase = document.body.dataset.donationQrBase || "";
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

  const functionViews = ["hoat-dong", "lich-tham-gia", "tiep-suc", "hanh-trinh"];

  function activateFunction(functionId) {
    if (!functionViews.includes(functionId)) functionId = "hoat-dong";

    functionViews.forEach((id) => {
      const view = document.getElementById(id);
      if (view) view.hidden = id !== functionId;
    });

    document.querySelectorAll("[data-function-link]").forEach((link) => {
      const isActive = link.dataset.functionLink === functionId;
      link.classList.toggle("is-current", isActive);
      if (isActive) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    if (window.location.hash !== `#${functionId}`) {
      history.replaceState(null, "", `#${functionId}`);
    }
  }

  document.querySelectorAll("[data-function-link]").forEach((link) => {
    link.addEventListener("click", () => {
      activateFunction(link.dataset.functionLink);
    });
  });

  window.addEventListener("hashchange", () => {
    const functionId = window.location.hash.slice(1);
    if (functionViews.includes(functionId)) activateFunction(functionId);
  });

  activateFunction(functionViews.includes(window.location.hash.slice(1)) ? window.location.hash.slice(1) : "hoat-dong");

  const storageKey = "vconnect-volunteer-dashboard";
  const defaults = {
    profile: {
      name: "",
      email: "",
      phone: "",
      region: "Quy Nhơn",
      skills: ["Truyền thông", "Môi trường"],
      availability: ["Thứ 7", "Chủ nhật"],
      avatar: ""
    },
    registrations: ["ACT-01", "ACT-02"],
    contributions: [
      { campaign: "Tiếp sức đồng bào vùng lũ", kind: "Ủng hộ tài chính", detail: "100.000đ", date: "02/12/2026", status: "Bản ghi minh họa" },
      { campaign: "Tủ sách cho em", kind: "Hiện vật", detail: "10 cuốn sách", date: "30/11/2026", status: "Bản ghi minh họa" },
      { campaign: "Suất ăn sẻ chia", kind: "Ủng hộ tài chính", detail: "50.000đ", date: "01/12/2026", status: "Bản ghi minh họa" }
    ]
  };
  let pendingDonation = null;
  const activities = [
    {
      id: "ACT-01",
      title: "Làm sạch bãi biển Quy Nhơn Xanh",
      location: "Quy Nhơn",
      category: "Môi trường",
      date: "14/12/2026",
      time: "07:00 – 11:30",
      organizer: "CLB Tình nguyện Trái Tim Xanh",
      icon: "waves",
      tone: "",
      filled: 24,
      needed: 35,
      skills: ["Môi trường", "Hậu cần"],
      task: "Thu gom rác, phân loại và ghi nhận khu vực bờ biển.",
      status: "Đã xác nhận",
      attendanceQr: true
    },
    {
      id: "ACT-02",
      title: "Chung tay hỗ trợ bà con sau mưa lũ",
      location: "Phú Yên",
      category: "Cứu trợ",
      date: "18/12/2026",
      time: "08:00 – 16:00",
      organizer: "Mạng lưới Tình nguyện Miền Trung",
      icon: "life-buoy",
      tone: "is-amber",
      filled: 19,
      needed: 30,
      skills: ["Hậu cần", "Sơ cứu"],
      task: "Đóng gói nhu yếu phẩm và hỗ trợ điểm tiếp nhận.",
      status: "Chờ duyệt",
      attendanceQr: false
    },
    {
      id: "ACT-03",
      title: "Lớp học Ánh Dương vùng cao Vân Canh",
      location: "Vân Canh",
      category: "Giáo dục",
      date: "21/12/2026",
      time: "08:30 – 15:00",
      organizer: "Đội Công tác xã hội",
      icon: "book-open",
      tone: "is-blue",
      filled: 14,
      needed: 20,
      skills: ["Giảng dạy", "Truyền thông"],
      task: "Đọc sách cùng học sinh và hướng dẫn kỹ năng học tập.",
      status: "Đang mở đăng ký",
      attendanceQr: true
    }
  ];
  const campaigns = [
    {
      id: "FUND-01",
      title: "Tiếp sức đồng bào vùng lũ miền Trung",
      description: "Nhu yếu phẩm, nước sạch và đồ dùng thiết yếu cho các hộ dân.",
      raised: 145500000,
      target: 200000000,
      icon: "life-buoy",
      tone: "is-orange",
      transparency: "Sao kê mẫu · 02/12",
      situation: "Các hộ dân miền Trung bị lũ lụt, hư hỏng nhà cửa và thiếu nhu yếu phẩm.",
      address: "Trung tâm Tình nguyện V-CONNECT, 18 Nguyễn Tất Thành, Quy Nhơn",
      bankName: "Ngân hàng TMCP Quân đội",
      accountName: "Quỹ tình nguyện V-CONNECT",
      accountNumber: "0123456789"
    },
    {
      id: "FUND-02",
      title: "Tủ sách và phòng máy tính vùng cao",
      description: "Sách thiếu nhi, dụng cụ học tập và thiết bị học tập số.",
      raised: 94000000,
      target: 120000000,
      icon: "book-open",
      tone: "is-blue",
      transparency: "Giải ngân mẫu · 30/11",
      situation: "Học sinh vùng cao thiếu sách, dụng cụ học tập và thiết bị học trực tuyến.",
      address: "Điểm tiếp nhận xã Vân Canh, huyện Vân Canh, Gia Lai",
      bankName: "Ngân hàng TMCP Ngoại thương Việt Nam",
      accountName: "Quỹ tình nguyện V-CONNECT",
      accountNumber: "9876543210"
    },
    {
      id: "FUND-03",
      title: "Suất ăn 0 đồng cho bệnh nhân",
      description: "Duy trì bữa ăn sẻ chia cho bệnh nhân và người nhà.",
      raised: 68500000,
      target: 90000000,
      icon: "heart",
      tone: "",
      transparency: "Sao kê mẫu · 01/12",
      situation: "Bệnh nhân và người nhà khó khăn đang thiếu suất ăn trong quá trình điều trị.",
      address: "Bệnh viện Đa khoa tỉnh Bình Định, Quy Nhơn",
      bankName: "Ngân hàng TMCP Công thương Việt Nam",
      accountName: "Quỹ tình nguyện V-CONNECT",
      accountNumber: "1020304050"
    }
  ];

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(defaults));
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (!saved || typeof saved !== "object") return cloneDefaults();
      return {
        profile: { ...defaults.profile, ...(saved.profile || {}) },
        registrations: Array.isArray(saved.registrations) ? saved.registrations : [...defaults.registrations],
        contributions: Array.isArray(saved.contributions) ? saved.contributions : [...defaults.contributions]
      };
    } catch (error) {
      console.warn("Không thể đọc dữ liệu tình nguyện viên đã lưu.", error);
      return cloneDefaults();
    }
  }

  let state = loadState();
  let toastTimer;

  function persistState() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      return true;
    } catch (error) {
      console.error("Không thể lưu dữ liệu tình nguyện viên.", error);
      showToast("Không lưu được thay đổi. Vui lòng kiểm tra bộ nhớ trình duyệt.");
      return false;
    }
  }

  function showToast(message) {
    const toast = document.getElementById("vol-toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
  }

  function formatMoney(value) {
    return new Intl.NumberFormat("vi-VN").format(value) + "đ";
  }

  function getInitials(name) {
    return name.trim().split(/\s+/).slice(-2).map((part) => part.charAt(0)).join("").toUpperCase() || "TN";
  }

  function updateProfileSummary() {
    const name = state.profile.name || "Tình nguyện viên";
    document.querySelectorAll("[data-profile-name]").forEach((el) => { el.textContent = name; });
    document.querySelectorAll("[data-profile-first-name]").forEach((el) => { el.textContent = name.trim().split(/\s+/).slice(-1)[0]; });
    document.querySelectorAll("[data-avatar-fallback]").forEach((el) => {
      el.textContent = getInitials(name);
      const avatar = el.querySelector("img");
      if (state.profile.avatar) {
        if (!avatar) {
          const image = document.createElement("img");
          image.alt = "";
          el.replaceChildren(image);
          image.src = state.profile.avatar;
        } else {
          avatar.src = state.profile.avatar;
        }
      } else if (avatar) {
        el.replaceChildren(document.createTextNode(getInitials(name)));
      }
    });
  }

  function renderActivities() {
    const keyword = document.getElementById("activity-search").value.trim().toLocaleLowerCase("vi");
    const location = document.getElementById("activity-location").value;
    const category = document.getElementById("activity-category").value;
    const results = activities.filter((activity) => {
      const searchable = [activity.title, activity.organizer, ...activity.skills].join(" ").toLocaleLowerCase("vi");
      return (!keyword || searchable.includes(keyword))
        && (!location || activity.location === location)
        && (!category || activity.category === category);
    });
    const grid = document.getElementById("activity-grid");
    if (!results.length) {
      grid.innerHTML = '<div class="vol-empty-state">Chưa tìm thấy hoạt động phù hợp. Hãy thử đổi từ khóa hoặc bộ lọc.</div>';
      return;
    }
    grid.innerHTML = results.map((activity) => {
      const percent = Math.min(100, Math.round(activity.filled / activity.needed * 100));
      const registered = state.registrations.includes(activity.id);
      return `
        <article class="vol-activity-card">
          <div class="vol-activity-banner ${activity.tone}">
            <div class="vol-activity-tags"><span class="vol-pill">${activity.category}</span><span class="vol-pill ${activity.category === "Cứu trợ" ? "is-urgent" : ""}">${activity.category === "Cứu trợ" ? "Cần tình nguyện viên" : "Đang mở đăng ký"}</span></div>
            <div class="vol-activity-meta"><i data-lucide="${activity.icon}"></i><span>${activity.organizer}</span></div>
          </div>
          <div class="vol-activity-body">
            <h3>${activity.title}</h3>
            <div class="vol-activity-location"><i data-lucide="map-pin"></i>${activity.location}</div>
            <div class="vol-activity-date"><i data-lucide="calendar-days"></i>${activity.date} · ${activity.time}</div>
            <div class="vol-skill-tags">${activity.skills.map((skill) => `<span>${skill}</span>`).join("")}</div>
            <div class="vol-activity-progress"><div class="vol-progress-label"><span>Đã đăng ký</span><strong>${activity.filled}/${activity.needed} người</strong></div><div class="vol-progress-track"><span style="width:${percent}%"></span></div></div>
            <div class="vol-card-actions"><button type="button" data-activity-details="${activity.id}">Chi tiết</button><button type="button" class="${registered ? "is-registered" : ""}" data-register-activity="${activity.id}">${registered ? "Đã đăng ký" : "Đăng ký"}</button></div>
          </div>
        </article>`;
    }).join("");
    lucide.createIcons();
  }

  function renderSchedule() {
    const registered = activities.filter((activity) => state.registrations.includes(activity.id));
    const activityStat = document.getElementById("stat-activities");
    if (activityStat) activityStat.textContent = String(registered.length);
    const list = document.getElementById("schedule-list");
    const dateFilter = document.getElementById("schedule-date-filter");
    const selectedDate = dateFilter?.value || "";
    const displayDate = selectedDate
      ? (() => {
          const [year, month, day] = selectedDate.split("-");
          return `${day}/${month}/${year}`;
        })()
      : "";
    const filtered = selectedDate
      ? registered.filter((activity) => activity.date === displayDate)
      : registered;
    if (!filtered.length) {
      list.innerHTML = selectedDate
        ? '<div class="vol-empty-state">Không có hoạt động đã đăng ký trong ngày này.</div>'
        : '<div class="vol-empty-state">Bạn chưa đăng ký hoạt động nào. Khám phá hoạt động phù hợp để bắt đầu nhé.</div>';
      return;
    }
    list.innerHTML = filtered.map((activity) => {
      const day = activity.date.split("/")[0];
      const pending = activity.status === "Chờ duyệt";
      return `<article class="vol-schedule-item"><span class="vol-schedule-date">THG 12<strong>${day}</strong></span><div class="vol-schedule-info"><strong>${activity.title}</strong><small>${activity.time} · ${activity.location}</small></div><div class="vol-schedule-actions"><span class="vol-status ${pending ? "is-pending" : ""}">${pending ? "Chờ duyệt" : "Đã xác nhận"}</span><button type="button" class="vol-detail-button" data-schedule-details="${activity.id}"><i data-lucide="scan-line"></i> Chi tiết</button></div></article>`;
    }).join("");
    lucide.createIcons();
  }

  function openScheduleDetail(activity) {
    const dialog = document.getElementById("activity-dialog");
    const qrSection = activity.attendanceQr
      ? `<div class="vol-attendance-qr"><img src="${attendanceQrBase}/${encodeURIComponent(activity.id)}" alt="Mã QR điểm danh cho ${activity.title}"><strong>Mã QR điểm danh</strong><small>Ban tổ chức đã tạo mã cho hoạt động này.</small></div>`
      : `<div class="vol-attendance-empty"><i data-lucide="qr-code"></i><strong>Chưa có mã QR điểm danh</strong><small>Ban tổ chức chưa mở điểm danh cho hoạt động này.</small></div>`;

    dialog.innerHTML = `<div class="vol-dialog-content"><div class="vol-dialog-heading"><div><span class="vol-section-kicker">CHI TIẾT NHIỆM VỤ</span><h2>${activity.title}</h2></div><button type="button" class="vol-icon-button" data-close-dialog aria-label="Đóng"><i data-lucide="x"></i></button></div><div class="vol-detail-grid"><div><span><i data-lucide="calendar-days"></i> Ngày & giờ</span><strong>${activity.date}</strong><small>${activity.time}</small></div><div><span><i data-lucide="map-pin"></i> Địa điểm</span><strong>${activity.location}</strong><small>${activity.organizer}</small></div></div><div class="vol-detail-section"><strong>Kỹ năng cần có</strong><div class="vol-skill-tags">${activity.skills.map((skill) => `<span>${skill}</span>`).join("")}</div></div><div class="vol-detail-section"><strong>Nhiệm vụ</strong><p>${activity.task}</p></div>${qrSection}<div class="vol-dialog-actions"><button type="button" class="vol-button vol-button-muted" data-close-dialog>Đóng</button></div></div>`;
    dialog.showModal();
    lucide.createIcons();
  }

  function renderCampaigns() {
    document.getElementById("campaign-grid").innerHTML = campaigns.map((campaign) => {
      const percent = Math.min(100, Math.round(campaign.raised / campaign.target * 100));
      return `<article class="vol-campaign-card"><div class="vol-campaign-top"><span class="vol-campaign-icon ${campaign.tone}"><i data-lucide="${campaign.icon}"></i></span><span>${campaign.transparency}</span></div><h3>${campaign.title}</h3><p>${campaign.description}</p><div class="vol-progress-label vol-campaign-total"><strong>${formatMoney(campaign.raised)}</strong><small>${percent}% mục tiêu ${formatMoney(campaign.target)}</small></div><div class="vol-progress-track"><span style="width:${percent}%"></span></div><div class="vol-card-actions"><button type="button" data-support-campaign="${campaign.id}">Tìm hiểu & tiếp sức</button></div></article>`;
    }).join("");
    lucide.createIcons();
  }

  function renderSupportHistory() {
    const list = document.getElementById("support-history-list");
    if (!list) return;
    list.replaceChildren();
    const historyCount = document.getElementById("support-history-count");
    if (historyCount) historyCount.textContent = `${state.contributions.length} bản ghi`;
    state.contributions.slice().reverse().forEach((contribution) => {
      const row = document.createElement("article");
      row.className = "vol-contribution-row";
      const icon = document.createElement("span");
      icon.className = "vol-history-icon is-amber";
      icon.innerHTML = '<i data-lucide="heart"></i>';
      const details = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = String(contribution.campaign || "Chiến dịch tình nguyện");
      const description = document.createElement("small");
      description.textContent = [contribution.kind, contribution.detail, contribution.status]
        .filter(Boolean)
        .map(String)
        .join(" · ");
      details.append(title, description);
      row.append(icon, details);
      list.append(row);
    });
    updateSupportStats();
    lucide.createIcons();
  }

  function renderJourney() {
    updateSupportStats();
    const dateFilter = document.getElementById("journey-date-filter");
    const typeFilter = document.getElementById("journey-type-filter");
    const activityList = document.getElementById("journey-activity-list");
    const donationList = document.getElementById("journey-donation-list");
    if (!dateFilter || !typeFilter || !activityList || !donationList) return;

    const selectedDate = dateFilter.value;
    const displayDate = selectedDate
      ? (() => {
          const [year, month, day] = selectedDate.split("-");
          return `${day}/${month}/${year}`;
        })()
      : "";
    const selectedType = typeFilter?.value || "activity";

    const registeredActivities = activities.filter((activity) => state.registrations.includes(activity.id));
    const filteredActivities = registeredActivities.filter((activity) => {
      if (selectedType && selectedType !== "activity") return false;
      return !displayDate || activity.date === displayDate;
    });

    const filteredDonations = state.contributions.filter((contribution) => {
      if (selectedType && selectedType !== "donation") return false;
      return !displayDate || contribution.date === displayDate;
    });

    const activityCard = document.getElementById("journey-activity-card");
    const donationCard = document.getElementById("journey-donation-card");

    if (activityCard && donationCard) {
      if (selectedType === "activity") {
        activityCard.hidden = false;
        donationCard.hidden = true;
      } else if (selectedType === "donation") {
        activityCard.hidden = true;
        donationCard.hidden = false;
      } else {
        activityCard.hidden = false;
        donationCard.hidden = true;
      }
    }

    const activityCount = document.getElementById("journey-activity-count");
    const donationCount = document.getElementById("journey-donation-count");
    if (activityCount) activityCount.textContent = `${filteredActivities.length} hoạt động`;
    if (donationCount) donationCount.textContent = `${filteredDonations.length} lần`;
    document.getElementById("journey-total-activities").textContent =
      `${registeredActivities.length} hoạt động`;

    activityList.innerHTML = filteredActivities.length
      ? filteredActivities.map((activity) => `
          <article class="vol-journey-record">
            <span class="vol-journey-record-icon"><i data-lucide="${activity.icon}"></i></span>
            <div><strong>${activity.title}</strong><small><i data-lucide="calendar-days"></i>${activity.date} · ${activity.time}</small><small><i data-lucide="map-pin"></i>${activity.location}</small></div>
            <span class="vol-journey-record-status">${activity.status}</span>
          </article>`).join("")
      : '<div class="vol-empty-state">Không có hoạt động phù hợp với bộ lọc.</div>';

    donationList.innerHTML = filteredDonations.length
      ? filteredDonations.slice().reverse().map((contribution) => `
          <article class="vol-journey-record">
            <span class="vol-journey-record-icon is-donation"><i data-lucide="heart-handshake"></i></span>
            <div><strong>${contribution.campaign}</strong><small>${contribution.kind} · ${contribution.detail}</small><small><i data-lucide="calendar-days"></i>${contribution.date || "Chưa cập nhật ngày"}</small></div>
            <span class="vol-journey-record-status is-donation">${contribution.status}</span>
          </article>`).join("")
      : '<div class="vol-empty-state">Không có quyên góp phù hợp với bộ lọc.</div>';

    const monthCounts = [0, 0, 0, 0, 0, 0];
    const monthLabels = ["T7", "T8", "T9", "T10", "T11", "T12"];
    if (selectedType === "donation") {
      state.contributions.forEach((contribution) => {
        if (!contribution.date) return;
        const parts = contribution.date.split("/");
        const month = Number(parts[1]);
        const year = Number(parts[2]);
        if ((!displayDate || contribution.date === displayDate) && year === 2026 && month >= 7 && month <= 12) {
          monthCounts[month - 7] += 1;
        }
      });
    } else {
      registeredActivities.forEach((activity) => {
        const parts = activity.date.split("/");
        const month = Number(parts[1]);
        const year = Number(parts[2]);
        if ((!displayDate || activity.date === displayDate) && year === 2026 && month >= 7 && month <= 12) {
          monthCounts[month - 7] += 1;
        }
      });
    }

    const maxCount = Math.max(...monthCounts, 1);
    const chart = document.getElementById("journey-chart");
    chart.innerHTML = monthCounts.map((count, index) => {
      const height = count ? Math.max(18, Math.round(count / maxCount * 100)) : 4;
      return `<div class="vol-journey-chart-column ${count > 0 && count === Math.max(...monthCounts) ? "is-current" : ""}"><strong>${count}</strong><span style="--chart-height:${height}%"></span><small>${monthLabels[index].replace("T", "")}</small></div>`;
    }).join("");

    const maxValue = Math.max(...monthCounts);
    const bestIndex = monthCounts.indexOf(maxValue);
    const activeMonth = document.getElementById("journey-active-month");
    activeMonth.textContent = maxValue > 0
      ? `Tháng cao điểm: ${monthLabels[bestIndex].replace("T", "")}/2026`
      : "Chưa có dữ liệu";

    lucide.createIcons();
  }

  function updateSupportStats() {
    let moneyTotal = 0;
    let goodsTotal = 0;

    state.contributions.forEach((contribution) => {
      const detail = String(contribution.detail || "");
      if (contribution.kind === "Ủng hộ tài chính") {
        moneyTotal += Number(detail.replace(/\D/g, "")) || 0;
      } else if (contribution.kind === "Hiện vật" || contribution.kind === "Đăng ký gửi hiện vật") {
        const quantity = detail.match(/\d+/);
        goodsTotal += quantity ? Number(quantity[0]) : 1;
      }
    });

    const moneyElement = document.getElementById("support-money-total");
    const goodsElement = document.getElementById("support-goods-total");
    const countElement = document.getElementById("support-count-total");
    if (moneyElement) moneyElement.textContent = formatMoney(moneyTotal);
    if (goodsElement) goodsElement.textContent = `${goodsTotal} món`;
    if (countElement) countElement.textContent = `${state.contributions.length} lần`;
  }

  function openProfileDialog() {
    const form = document.getElementById("profile-form");
    form.elements.namedItem("name").value = state.profile.name;
    form.elements.namedItem("email").value = state.profile.email;
    form.elements.namedItem("phone").value = state.profile.phone;
    form.elements.namedItem("region").value = state.profile.region;
    form.querySelectorAll('input[name="skills"]').forEach((input) => { input.checked = state.profile.skills.includes(input.value); });
    form.querySelectorAll('input[name="availability"]').forEach((input) => { input.checked = state.profile.availability.includes(input.value); });
    const preview = document.getElementById("profile-avatar-preview");
    const fallback = document.getElementById("profile-avatar-fallback");
    if (state.profile.avatar) {
      preview.src = state.profile.avatar;
      preview.hidden = false;
      fallback.hidden = true;
    } else {
      preview.hidden = true;
      fallback.hidden = false;
      fallback.textContent = getInitials(state.profile.name);
    }
    document.getElementById("profile-dialog").showModal();
  }

  function openActivityDialog(activity) {
    const dialog = document.getElementById("activity-dialog");
    const registered = state.registrations.includes(activity.id);
    dialog.innerHTML = `<div class="vol-dialog-content"><div class="vol-dialog-heading"><div><span class="vol-section-kicker">${activity.category} · ${activity.location}</span><h2>${activity.title}</h2></div><button type="button" class="vol-icon-button" data-close-dialog aria-label="Đóng"><i data-lucide="x"></i></button></div><p style="font-size:10px;line-height:1.7;color:#718077">Đơn vị tổ chức: <strong>${activity.organizer}</strong><br>Thời gian: <strong>${activity.date}, ${activity.time}</strong></p><div style="margin-top:16px;padding:13px;background:#f3f8f4;border-radius:12px"><strong style="font-size:10px">Nhiệm vụ dự kiến</strong><p style="margin-top:5px;font-size:9px;line-height:1.6;color:#718077">${activity.task}</p><p style="margin-top:8px;font-size:9px;color:#718077">Kỹ năng phù hợp: ${activity.skills.join(", ")}</p></div><p style="margin-top:12px;font-size:8px;color:#89958d">Đây là giao diện minh họa; đăng ký chưa được gửi đến ban tổ chức.</p><div class="vol-dialog-actions"><button type="button" class="vol-button vol-button-muted" data-close-dialog>Đóng</button><button type="button" class="vol-button vol-button-primary" data-register-activity="${activity.id}">${registered ? "Hủy đăng ký" : "Đăng ký tham gia"}</button></div></div>`;
    dialog.showModal();
    lucide.createIcons();
  }

  function openSupportDialog(campaign) {
    const dialog = document.getElementById("support-dialog");
    dialog.innerHTML = `<form id="support-form" class="vol-dialog-form"><div class="vol-dialog-heading"><div><span class="vol-section-kicker">TIẾP SỨC YÊU THƯƠNG</span><h2>${campaign.title}</h2></div><button type="button" class="vol-icon-button" data-close-dialog aria-label="Đóng"><i data-lucide="x"></i></button></div><div class="vol-campaign-situation"><strong>Mô tả hoàn cảnh</strong><p>${campaign.situation}</p></div><div class="vol-campaign-bank"><strong>Thông tin nhận quyên góp</strong><span><i data-lucide="map-pin"></i><b>Địa chỉ:</b> ${campaign.address}</span><span><b>Ngân hàng:</b> ${campaign.bankName}</span><span><b>Tên tài khoản:</b> ${campaign.accountName}</span><span><b>Số tài khoản:</b> ${campaign.accountNumber}</span></div><label class="vol-support-field" style="display:grid;gap:6px;color:#56665c;font-size:12px;font-weight:700">Hình thức sẻ chia<select name="kind" id="support-kind"><option value="Ủng hộ tài chính">Ủng hộ tài chính</option><option value="Đăng ký gửi hiện vật">Đăng ký gửi hiện vật</option></select></label><div class="vol-support-field" id="support-amount-field" style="display:grid;gap:6px;margin-top:12px;color:#56665c;font-size:12px;font-weight:700">Số tiền dự định ủng hộ (VNĐ)<input name="amount" type="number" min="10000" step="10000" value="50000"></div><div class="vol-support-field" id="support-item-field" hidden style="display:grid;gap:6px;margin-top:12px;color:#56665c;font-size:12px;font-weight:700">Hiện vật dự định gửi<input name="item" type="text" maxlength="100" placeholder="Ví dụ: sách, chăn ấm..."></div><label class="vol-support-field" style="display:grid;gap:6px;margin-top:12px;color:#56665c;font-size:12px;font-weight:700">Tên người tiếp sức<input name="name" required maxlength="80"></label><p style="margin-top:12px;padding:10px;color:#8a641c;background:#fff7e6;border-radius:9px;font-size:11px;line-height:1.6">Sau khi xác nhận, hệ thống sẽ hiển thị mã QR chuyển khoản hoặc hướng dẫn gửi hiện vật.</p><div class="vol-dialog-actions"><button type="button" class="vol-button vol-button-muted" data-close-dialog>Đóng</button><button type="submit" class="vol-button vol-button-primary"><i data-lucide="heart"></i>Xác nhận quyên góp</button></div></form>`;
    dialog.querySelector('[name="name"]').value = state.profile.name;
    dialog.showModal();
    lucide.createIcons();
  }

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("[data-open-profile]")) {
      openProfileDialog();
      return;
    }
    const closeButton = target.closest("[data-close-dialog]");
    if (closeButton) {
      closeButton.closest("dialog").close();
      return;
    }
    const activityButton = target.closest("[data-activity-details]");
    if (activityButton) {
      const activity = activities.find((item) => item.id === activityButton.dataset.activityDetails);
      if (activity) openActivityDialog(activity);
      return;
    }
    const scheduleDetailButton = target.closest("[data-schedule-details]");
    if (scheduleDetailButton) {
      const activity = activities.find((item) => item.id === scheduleDetailButton.dataset.scheduleDetails);
      if (activity) openScheduleDetail(activity);
      return;
    }
    const registerButton = target.closest("[data-register-activity]");
    if (registerButton) {
      const id = registerButton.dataset.registerActivity;
      const registered = state.registrations.includes(id);
      state.registrations = registered
        ? state.registrations.filter((item) => item !== id)
        : [...state.registrations, id];
      if (!persistState()) return;
      document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
      renderActivities();
      renderSchedule();
      renderJourney();
      showToast(registered ? "Đã xóa đăng ký trong bản xem trước." : "Đã ghi nhận đăng ký trong bản xem trước.");
      return;
    }
    const supportButton = target.closest("[data-support-campaign]");
    if (supportButton) {
      const campaign = campaigns.find((item) => item.id === supportButton.dataset.supportCampaign);
      if (campaign) openSupportDialog(campaign);
      return;
    }
    const confirmDonationButton = target.closest("[data-confirm-donation]");
    if (confirmDonationButton) {
      if (!pendingDonation) return;
      state.contributions = [...state.contributions, pendingDonation];
      if (!persistState()) return;
      const contributionStat = document.getElementById("stat-contributions");
      if (contributionStat) contributionStat.textContent = String(state.contributions.length);
      renderSupportHistory();
      renderJourney();
      confirmDonationButton.closest("dialog").close();
      pendingDonation = null;
      showToast("Đã ghi nhận quyên góp trong bản xem trước.");
      return;
    }
    const certificateButton = target.closest("[data-certificate]");
    if (certificateButton) {
      const dialog = document.getElementById("certificate-dialog");
      const content = document.createElement("div");
      content.className = "vol-dialog-content";
      const heading = document.createElement("div");
      heading.className = "vol-dialog-heading";
      const copy = document.createElement("div");
      copy.innerHTML = '<span class="vol-section-kicker">CHỨNG NHẬN ĐIỆN TỬ</span><h2>Bản xem trước chứng nhận</h2>';
      const close = document.createElement("button");
      close.type = "button";
      close.className = "vol-icon-button";
      close.setAttribute("data-close-dialog", "");
      close.setAttribute("aria-label", "Đóng");
      close.innerHTML = '<i data-lucide="x"></i>';
      heading.append(copy, close);
      const message = document.createElement("p");
      message.style.cssText = "padding:16px;background:#f1f8f3;border-radius:12px;font-size:10px;line-height:1.8;color:#526459";
      message.textContent = `Chứng nhận tham gia “${certificateButton.dataset.certificate}” là dữ liệu minh họa. Hệ thống chưa phát hành hoặc xác thực chứng nhận điện tử.`;
      content.append(heading, message);
      dialog.replaceChildren(content);
      dialog.showModal();
      lucide.createIcons();
    }
  });

  document.getElementById("activity-search").addEventListener("input", renderActivities);
  document.getElementById("activity-location").addEventListener("change", renderActivities);
  document.getElementById("activity-category").addEventListener("change", renderActivities);
  document.getElementById("schedule-date-filter").addEventListener("change", renderSchedule);
  document.getElementById("journey-date-filter").addEventListener("change", renderJourney);
  document.getElementById("journey-type-filter").addEventListener("change", renderJourney);

  document.getElementById("profile-avatar-file").addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 1024 * 1024) {
      showToast("Vui lòng chọn ảnh hợp lệ có dung lượng tối đa 1 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const preview = document.getElementById("profile-avatar-preview");
      preview.src = reader.result;
      preview.hidden = false;
      document.getElementById("profile-avatar-fallback").hidden = true;
    });
    reader.addEventListener("error", () => showToast("Không thể đọc ảnh đã chọn."));
    reader.readAsDataURL(file);
  });

  document.getElementById("profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const preview = document.getElementById("profile-avatar-preview");
    state.profile = {
      ...state.profile,
      name: form.elements.namedItem("name").value.trim(),
      email: form.elements.namedItem("email").value.trim(),
      phone: form.elements.namedItem("phone").value.trim(),
      region: form.elements.namedItem("region").value,
      skills: [...form.querySelectorAll('input[name="skills"]:checked')].map((input) => input.value),
      availability: [...form.querySelectorAll('input[name="availability"]:checked')].map((input) => input.value),
      avatar: preview.hidden ? "" : preview.src
    };
    if (!persistState()) return;
    updateProfileSummary();
    document.getElementById("profile-dialog").close();
    showToast("Hồ sơ tình nguyện viên đã được cập nhật trên trình duyệt này.");
  });

  document.getElementById("support-dialog").addEventListener("change", (event) => {
    if (event.target.id !== "support-kind") return;
    const isItem = event.target.value === "Đăng ký gửi hiện vật";
    const amountField = document.getElementById("support-amount-field");
    const itemField = document.getElementById("support-item-field");
    amountField.hidden = isItem;
    itemField.hidden = !isItem;
    amountField.style.display = isItem ? "none" : "grid";
    itemField.style.display = isItem ? "grid" : "none";
    amountField.querySelector("input").required = !isItem;
    itemField.querySelector("input").required = isItem;
  });

  document.getElementById("support-dialog").addEventListener("submit", (event) => {
    if (event.target.id !== "support-form") return;
    event.preventDefault();
    const form = event.target;
    const campaign = campaigns.find((item) => item.title === form.closest("dialog").querySelector("h2").textContent);
    const kind = form.elements.namedItem("kind").value;
    const detail = kind === "Ủng hộ tài chính"
      ? formatMoney(Number(form.elements.namedItem("amount").value))
      : form.elements.namedItem("item").value.trim();
    pendingDonation = {
      campaign: campaign ? campaign.title : "Chiến dịch tình nguyện",
      campaignId: campaign ? campaign.id : "",
      kind,
      detail,
      date: (() => {
        const now = new Date();
        const day = String(now.getDate()).padStart(2, "0");
        const month = String(now.getMonth() + 1).padStart(2, "0");
        return `${day}/${month}/${now.getFullYear()}`;
      })(),
      status: "Bản ghi thử — chưa phát sinh ủng hộ"
    };

    const dialog = form.closest("dialog");
    const donationQr = kind === "Ủng hộ tài chính"
      ? `<div class="vol-donation-confirm-qr"><img src="${donationQrBase}/${encodeURIComponent(pendingDonation.campaignId)}" alt="Mã QR ngân hàng quyên góp"><strong>Quét mã QR để chuyển khoản</strong><small>${campaign ? campaign.accountName : ""} · ${campaign ? campaign.accountNumber : ""}</small></div>`
      : `<div class="vol-donation-confirm-address"><i data-lucide="map-pin"></i><strong>Địa chỉ gửi hiện vật</strong><span>${campaign ? campaign.address : ""}</span></div>`;

    dialog.innerHTML = `<div class="vol-dialog-content"><div class="vol-dialog-heading"><div><span class="vol-section-kicker">XÁC NHẬN QUYÊN GÓP</span><h2>${pendingDonation.campaign}</h2></div><button type="button" class="vol-icon-button" data-close-dialog aria-label="Đóng"><i data-lucide="x"></i></button></div><div class="vol-donation-confirm-summary"><strong>${kind}</strong><span>${detail}</span><small>Người tiếp sức: ${form.elements.namedItem("name").value.trim()}</small></div>${donationQr}<div class="vol-dialog-actions"><button type="button" class="vol-button vol-button-muted" data-close-dialog>Quay lại</button><button type="button" class="vol-button vol-button-primary" data-confirm-donation><i data-lucide="circle-check"></i>Hoàn tất quyên góp</button></div></div>`;
    lucide.createIcons();
  });

  updateProfileSummary();
  renderActivities();
  renderSchedule();
  renderCampaigns();
  renderJourney();
  const contributionStat = document.getElementById("stat-contributions");
  if (contributionStat) contributionStat.textContent = String(state.contributions.length);
  renderSupportHistory();
  lucide.createIcons();
})();
