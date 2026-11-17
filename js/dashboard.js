(function () {
  "use strict";

  var api = window.NamaProdukAPI;
  var ui = window.NamaProdukUI;

  var session = null;
  var today = ui.getJakartaDate().iso;
  var bookingCache = [];
  var serviceCache = [];
  var realtimeChannel = null;
  var refreshTimer = null;

  var dateMode = "all";
  var statusFilter = "semua";

  var DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

  document.addEventListener("DOMContentLoaded", initialize);

  async function initialize() {
    ui.applyProductName();
    try {
      session = await api.getSesiMitra();
      if (!session) {
        window.location.replace("login.html");
        return;
      }

      ui.setPageBrand(session.nama, session.nama + " — Dashboard Mitra");
      document.getElementById("dashboard-business-name").textContent = session.nama;
      document.getElementById("today-date-label").textContent =
        "Hari ini: " + ui.formatTanggal(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

      var bookingLink = document.getElementById("public-booking-link");
      if (bookingLink) {
        bookingLink.href = "../booking.html?mitra=" + encodeURIComponent(session.slug);
      }

      document.getElementById("booking-date").value = today;
      document.getElementById("schedule-date").value = today;

      bindEvents();
      await renderAdminContactLink();

      realtimeChannel = api.subscribeDashboardRealtime(
        session.id,
        scheduleRealtimeRefresh,
        handleRealtimeStatus,
      );
      await refreshAll();
    } catch (error) {
      showError(error.message || "Dashboard belum dapat dimuat. Silakan masuk kembali.");
    }
  }

  async function renderAdminContactLink() {
    var link = document.getElementById("contact-admin-link");
    if (!link) return;
    try {
      var phone = await api.getKontakWhatsAppAdmin();
      if (!phone || !/^[0-9]{10,15}$/.test(ui.phoneToWhatsApp(phone))) {
        link.hidden = true;
        return;
      }
      var message = "Halo pengelola " + ui.PRODUCT_NAME + ", saya dari " + session.nama + ". Saya butuh bantuan.";
      link.href = "https://wa.me/" + ui.phoneToWhatsApp(phone) + "?text=" + encodeURIComponent(message);
      link.hidden = false;
    } catch (e) {
      link.hidden = true;
    }
  }

  function bindEvents() {
    document.getElementById("logout-button").addEventListener("click", async function () {
      try {
        await api.unsubscribeDashboardRealtime(realtimeChannel);
        await api.logoutMitra();
        window.location.href = "login.html";
      } catch (error) {
        showError(error.message || "Tidak dapat keluar. Silakan coba lagi.");
      }
    });

    document.querySelectorAll(".dash-tab").forEach(function (button) {
      button.addEventListener("click", function () {
        activateTab(button.dataset.tab);
      });
      button.addEventListener("keydown", handleTabKeydown);
    });

    document.getElementById("go-all-bookings").addEventListener("click", function () {
      activateTab("bookings");
    });

    // Date mode segmented buttons
    document.querySelectorAll("[data-date-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        dateMode = btn.getAttribute("data-date-mode");
        document.querySelectorAll("[data-date-mode]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        document.getElementById("booking-date").hidden = dateMode !== "selected";
        renderBookings();
      });
    });

    // Status segmented buttons
    document.querySelectorAll("[data-status-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        statusFilter = btn.getAttribute("data-status-filter");
        document.querySelectorAll("[data-status-filter]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        renderBookings();
      });
    });

    document.getElementById("booking-date").addEventListener("change", renderBookings);
    document.getElementById("booking-search").addEventListener("input", renderBookings);

    // Schedule date + prev/next
    document.getElementById("schedule-date").addEventListener("change", renderSchedule);
    document.getElementById("sched-prev").addEventListener("click", function () {
      var input = document.getElementById("schedule-date");
      if (input.value) {
        input.value = addDays(input.value, -1);
        renderSchedule();
      }
    });
    document.getElementById("sched-next").addEventListener("click", function () {
      var input = document.getElementById("schedule-date");
      if (input.value) {
        input.value = addDays(input.value, 1);
        renderSchedule();
      }
    });

    document.getElementById("weekly-hours-list").addEventListener("change", handleWeeklyHoursToggle);
    document.getElementById("weekly-hours-form").addEventListener("submit", saveWeeklyHours);

    document.getElementById("recent-bookings").addEventListener("click", handleBookingAction);
    document.getElementById("booking-list").addEventListener("click", handleBookingAction);
    document.getElementById("schedule-grid").addEventListener("click", handleScheduleAction);

    document.getElementById("add-service-button").addEventListener("click", function () {
      openServiceDialog();
    });
    document.getElementById("service-list").addEventListener("click", handleServiceAction);
    document.getElementById("close-service-dialog").addEventListener("click", closeServiceDialog);
    document.getElementById("cancel-service").addEventListener("click", closeServiceDialog);
    document.getElementById("service-form").addEventListener("submit", saveService);
  }

  function activateTab(tab) {
    document.querySelectorAll(".dash-tab").forEach(function (button) {
      var selected = button.dataset.tab === tab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
    document.querySelectorAll(".dashboard-panel").forEach(function (panel) {
      panel.hidden = panel.id !== "panel-" + tab;
    });
    if (tab === "schedule") {
      renderSchedule();
      renderWeeklyHours();
    }
    if (tab === "services") renderServices();
  }

  function handleTabKeydown(event) {
    var tabs = Array.from(document.querySelectorAll(".dash-tab"));
    var current = tabs.indexOf(event.currentTarget);
    var next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    tabs[next].focus();
    activateTab(tabs[next].dataset.tab);
  }

  async function refreshAll() {
    try {
      clearError();
      bookingCache = await api.listBooking(session.id);
      await Promise.all([
        renderStats(bookingCache),
        renderOverview(bookingCache),
        renderBookings(),
        renderCustomers(bookingCache),
        renderSchedule(),
        renderWeeklyHours(),
        renderServices(),
      ]);
    } catch (error) {
      showError(error.message || "Data dashboard belum dapat dimuat.");
    }
  }

  async function renderStats(bookings) {
    var todayBookings = bookings.filter(function (item) { return item.tanggal === today; });
    var schedule = await api.getJadwalHarian(session.id, today);
    var acceptedRevenue = todayBookings.reduce(function (total, item) {
      return total + (item.status === "diterima" ? item.hargaLayanan * item.jumlahOrang : 0);
    }, 0);
    var pendingToday = todayBookings.filter(function (item) { return item.status === "menunggu"; }).length;
    var allPending = bookings.filter(function (item) { return item.status === "menunggu"; }).length;

    document.getElementById("stat-bookings").textContent = todayBookings.length;
    document.getElementById("stat-revenue").textContent = ui.formatRupiah(acceptedRevenue);
    document.getElementById("stat-pending").textContent = pendingToday;
    document.getElementById("stat-available").textContent = schedule.filter(function (slot) {
      return slot.status === "kosong";
    }).length;

    var pendingCard = document.getElementById("kpi-pending-card");
    if (pendingCard) pendingCard.classList.toggle("has-items", pendingToday > 0);

    var badge = document.getElementById("tab-pending-badge");
    if (badge) {
      badge.textContent = String(allPending);
      badge.hidden = allPending === 0;
    }
  }

  function renderBookings() {
    var date = document.getElementById("booking-date").value;
    var search = document.getElementById("booking-search").value.trim().toLocaleLowerCase("id");
    var list = document.getElementById("booking-list");

    var bookings = bookingCache.filter(function (item) {
      var matchesDate = dateMode !== "selected" || item.tanggal === date;
      var matchesStatus = statusFilter === "semua" || item.status === statusFilter;
      var matchesSearch = !search ||
        String(item.nama || "").toLocaleLowerCase("id").indexOf(search) !== -1 ||
        String(item.kode || "").toLocaleLowerCase("id").indexOf(search) !== -1;
      return matchesDate && matchesStatus && matchesSearch;
    }).sort(function (first, second) {
      if (dateMode === "selected") return compareBookingDate(first, second);
      return String(second.dibuatPada || "").localeCompare(String(first.dibuatPada || ""));
    });

    document.getElementById("booking-result-count").textContent =
      bookings.length + " pesanan ditemukan.";

    if (!bookings.length) {
      list.innerHTML = '<div class="empty-state"><p>Tidak ada pesanan yang cocok dengan pilihan di atas.</p></div>';
      return;
    }

    list.innerHTML = bookings.map(function (item) {
      return bookingCard(item, true);
    }).join("");
  }

  async function renderOverview(bookings) {
    var lastSevenDays = [];
    for (var offset = 6; offset >= 0; offset -= 1) {
      lastSevenDays.push(addDays(today, -offset));
    }
    var dailyCounts = lastSevenDays.map(function (date) {
      return bookings.filter(function (item) { return item.tanggal === date; }).length;
    });
    var maxCount = Math.max.apply(null, dailyCounts.concat([1]));

    document.getElementById("weekly-trend").innerHTML = lastSevenDays.map(function (date, index) {
      var height = dailyCounts[index] ? Math.max(10, Math.round(dailyCounts[index] / maxCount * 100)) : 0;
      var isToday = date === today;
      return (
        '<div class="bar-col' + (isToday ? " is-today" : "") + '">' +
          '<span class="bar-val">' + dailyCounts[index] + '</span>' +
          '<div class="bar-track" aria-hidden="true"><div class="bar-fill" style="height:' + height + '%"></div></div>' +
          '<span class="bar-day">' + (isToday ? "Hari ini" : ui.escapeHtml(ui.formatTanggal(date, { weekday: "short" }))) + '</span>' +
        '</div>'
      );
    }).join("");

    var weekBookings = bookings.filter(function (item) {
      return lastSevenDays.indexOf(item.tanggal) !== -1;
    });
    var statusCounts = {
      diterima: countStatus(weekBookings, "diterima"),
      menunggu: countStatus(weekBookings, "menunggu"),
      dibatalkan: countStatus(weekBookings, "dibatalkan"),
    };
    var total = weekBookings.length;

    document.getElementById("status-ratio").innerHTML = total
      ? '<div class="ratio-bar" role="img" aria-label="Diterima ' + statusCounts.diterima + ', menunggu ' + statusCounts.menunggu + ', dibatalkan ' + statusCounts.dibatalkan + '">' +
          '<span class="r-ok" style="width:' + (statusCounts.diterima / total * 100) + '%"></span>' +
          '<span class="r-wait" style="width:' + (statusCounts.menunggu / total * 100) + '%"></span>' +
          '<span class="r-cancel" style="width:' + (statusCounts.dibatalkan / total * 100) + '%"></span>' +
        '</div>' +
        '<ul class="ratio-legend">' +
          '<li><i class="r-ok"></i><span>Diterima</span><strong>' + statusCounts.diterima + '</strong></li>' +
          '<li><i class="r-wait"></i><span>Menunggu</span><strong>' + statusCounts.menunggu + '</strong></li>' +
          '<li><i class="r-cancel"></i><span>Dibatalkan</span><strong>' + statusCounts.dibatalkan + '</strong></li>' +
        '</ul>'
      : '<div class="empty-state"><p>Belum ada pesanan dalam 7 hari terakhir.</p></div>';

    var recent = bookings.slice(0, 5);
    document.getElementById("recent-bookings").innerHTML = recent.length
      ? recent.map(function (item) { return bookingCard(item, true); }).join("")
      : '<div class="empty-state"><p>Belum ada pesanan yang masuk.</p></div>';
  }

  function renderCustomers(bookings) {
    var list = document.getElementById("customer-list");
    if (!bookings.length) {
      list.innerHTML = '<div class="empty-state"><p>Belum ada pelanggan yang memesan.</p></div>';
      return;
    }

    var map = {};
    var unique = [];
    bookings.forEach(function (b) {
      var key = ui.phoneToWhatsApp(b.telepon) || b.nama;
      if (!map[key]) {
        map[key] = {
          nama: b.nama,
          telepon: b.telepon,
          waPhone: ui.phoneToWhatsApp(b.telepon),
          count: 0,
          latest: b,
        };
        unique.push(map[key]);
      }
      map[key].count += 1;
    });

    list.innerHTML = unique.map(function (cust) {
      var b = cust.latest;
      var initials = String(cust.nama || "?").trim().split(/\s+/).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join("") || "?";
      var message = "Halo " + cust.nama + ", saya dari " + session.nama + " terkait pesanan " + b.kode + ".";
      var wa = "https://wa.me/" + cust.waPhone + "?text=" + encodeURIComponent(message);
      var dateText = ui.formatTanggal(b.tanggal, { day: "numeric", month: "short", year: "numeric" });

      return (
        '<article class="customer-row">' +
          '<div class="avatar" aria-hidden="true">' + ui.escapeHtml(initials) + '</div>' +
          '<div class="row-main">' +
            '<strong>' + ui.escapeHtml(cust.nama) + '</strong>' +
            '<span>' + ui.escapeHtml(cust.telepon) + ' · Terakhir: ' + ui.escapeHtml(b.layananNama) + ' (' + ui.escapeHtml(dateText) + ')</span>' +
          '</div>' +
          '<div class="customer-count"><strong>' + cust.count + '×</strong><span>pesanan</span></div>' +
          '<a class="btn btn-wa btn-sm" href="' + wa + '" target="_blank" rel="noopener noreferrer">Chat WhatsApp</a>' +
        '</article>'
      );
    }).join("");
  }

  function bookingCard(item, includeActions) {
    var message = "Halo " + item.nama + ", saya dari " + session.nama + " terkait pesanan " + item.kode + ".";
    var wa = "https://wa.me/" + ui.phoneToWhatsApp(item.telepon) + "?text=" + encodeURIComponent(message);
    var dateLabel = ui.formatTanggal(item.tanggal, { weekday: "short", day: "numeric", month: "short" });
    var statusText = item.status === "diterima" ? "Diterima" : item.status === "menunggu" ? "Menunggu" : "Dibatalkan";

    var actions = includeActions
      ? '<div class="row-actions">' +
          (item.status === "menunggu"
            ? '<button class="btn btn-success btn-sm" type="button" data-booking-action="diterima" data-id="' + ui.escapeHtml(item.id) + '">Terima</button>'
            : "") +
          (item.status !== "dibatalkan"
            ? '<button class="btn btn-danger btn-sm" type="button" data-booking-action="dibatalkan" data-id="' + ui.escapeHtml(item.id) + '">Batalkan</button>'
            : "") +
          '<a class="btn btn-wa btn-sm" href="' + wa + '" target="_blank" rel="noopener noreferrer">WhatsApp</a>' +
        '</div>'
      : "";

    return (
      '<article class="row-item' + (item.status === "menunggu" ? " is-pending" : "") + '">' +
        '<div class="row-main">' +
          '<strong>' + ui.escapeHtml(item.nama) + '</strong>' +
          '<span>' + ui.escapeHtml(item.telepon) + ' · ' + item.jumlahOrang + ' orang · Kode: ' + ui.escapeHtml(item.kode) + '</span>' +
        '</div>' +
        '<div class="row-sub">' +
          '<strong>' + ui.escapeHtml(item.layananNama) + '</strong>' +
          '<span>' + ui.escapeHtml(dateLabel) + ' · ' + item.jamMulai + '–' + item.jamSelesai + ' WIB</span>' +
        '</div>' +
        '<span class="status-badge st-' + item.status + '">' + statusText + '</span>' +
        actions +
      '</article>'
    );
  }

  function countStatus(bookings, status) {
    return bookings.filter(function (item) { return item.status === status; }).length;
  }

  function compareBookingDate(first, second) {
    return first.tanggal.localeCompare(second.tanggal) || first.jamMulai.localeCompare(second.jamMulai);
  }

  function addDays(date, amount) {
    var parts = String(date).split("-").map(Number);
    var value = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, (parts[2] || 1) + amount, 12));
    return value.toISOString().slice(0, 10);
  }

  function scheduleRealtimeRefresh() {
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(function () {
      refreshAll().catch(function (error) {
        showError(error.message || "Pembaruan otomatis gagal.");
      });
    }, 200);
  }

  function handleRealtimeStatus(status) {
    var indicator = document.getElementById("realtime-status");
    if (!indicator) return;
    if (status === "SUBSCRIBED") {
      indicator.textContent = "Pembaruan Otomatis Aktif";
      indicator.classList.remove("is-off");
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
      indicator.textContent = "Pembaruan Otomatis Terputus (muat ulang bila perlu)";
      indicator.classList.add("is-off");
    }
  }

  async function handleBookingAction(event) {
    var button = event.target.closest("[data-booking-action]");
    if (!button) return;
    var action = button.dataset.bookingAction;
    if (action === "dibatalkan" && !window.confirm("Yakin ingin membatalkan pesanan ini?")) {
      return;
    }
    button.disabled = true;
    try {
      await api.updateStatusBooking(button.dataset.id, action);
      ui.toast(
        action === "diterima" ? "Pesanan berhasil diterima." : "Pesanan berhasil dibatalkan.",
        "success",
      );
      await refreshAll();
    } catch (error) {
      showError(error.message);
      button.disabled = false;
    }
  }

  async function renderSchedule() {
    var date = document.getElementById("schedule-date").value;
    var grid = document.getElementById("schedule-grid");
    if (!date) return;

    try {
      var slots = await api.getJadwalHarian(session.id, date);
      if (!slots.length) {
        grid.innerHTML = '<div class="empty-state"><p>Tempat tutup pada tanggal ini.</p></div>';
        return;
      }

      grid.innerHTML = slots.map(function (slot) {
        var label = slot.status === "terisi"
          ? "Sudah dipesan"
          : slot.status === "istirahat"
            ? "Jam istirahat"
            : slot.status === "ditutup"
              ? "Ditutup"
              : slot.status === "lewat"
                ? "Sudah lewat"
                : "Kosong";
        var cls = slot.status === "kosong"
          ? "is-free"
          : slot.status === "terisi"
            ? "is-booked"
            : slot.status === "ditutup" || slot.status === "istirahat"
              ? "is-closed"
              : "is-past";
        var canToggle = slot.status === "kosong" || slot.status === "ditutup";

        return (
          '<article class="slot-cell ' + cls + '">' +
            '<strong>' + slot.jamMulai + '–' + slot.jamSelesai + '</strong>' +
            '<span>' + label + (slot.bookingKode ? " · " + ui.escapeHtml(slot.bookingKode) : "") + '</span>' +
            (canToggle
              ? '<button type="button" class="btn btn-sm ' + (slot.status === "kosong" ? "btn-secondary" : "btn-primary") + '" data-schedule-action="' +
                  (slot.status === "kosong" ? "tutup" : "buka") +
                  '" data-start="' + slot.jamMulai +
                  '" data-end="' + slot.jamSelesai + '">' +
                  (slot.status === "kosong" ? "Tutup Jam" : "Buka Lagi") +
                '</button>'
              : "") +
          '</article>'
        );
      }).join("");
    } catch (error) {
      grid.innerHTML = '<div class="empty-state"><p>' + ui.escapeHtml(error.message) + '</p></div>';
    }
  }

  async function renderWeeklyHours() {
    var list = document.getElementById("weekly-hours-list");
    if (!list) return;
    try {
      var schedule = await api.getJadwalMingguan(session.id);
      var byDay = {};
      schedule.forEach(function (item) { byDay[item.hari] = item; });

      list.innerHTML = DAY_NAMES.map(function (name, index) {
        var item = byDay[index] || { buka: false, jamMulai: "09:00", jamSelesai: "17:00", istirahatMulai: "", istirahatSelesai: "" };
        var disabled = item.buka ? "" : " disabled";
        return (
          '<div class="weekly-row' + (item.buka ? "" : " is-off") + '" id="weekly-row-' + index + '" role="group" aria-label="Jadwal hari ' + name + '">' +
            '<label class="day-toggle" for="weekly-open-' + index + '">' +
              '<input type="checkbox" id="weekly-open-' + index + '" data-day-open="' + index + '" ' + (item.buka ? "checked" : "") + '>' +
              '<span>' + name + '</span>' +
            '</label>' +
            '<div class="weekly-times">' +
              '<div class="time-pair">' +
                '<label for="weekly-start-' + index + '">Jam Buka<input id="weekly-start-' + index + '" type="time" data-day-field="jam_mulai" value="' + (item.jamMulai || "09:00") + '"' + disabled + ' required></label>' +
                '<label for="weekly-end-' + index + '">Jam Tutup<input id="weekly-end-' + index + '" type="time" data-day-field="jam_selesai" value="' + (item.jamSelesai || "17:00") + '"' + disabled + ' required></label>' +
              '</div>' +
              '<div class="time-pair">' +
                '<label for="weekly-break-start-' + index + '">Istirahat Mulai (opsional)<input id="weekly-break-start-' + index + '" type="time" data-day-field="istirahat_mulai" value="' + (item.istirahatMulai || "") + '"' + disabled + '></label>' +
                '<label for="weekly-break-end-' + index + '">Istirahat Selesai (opsional)<input id="weekly-break-end-' + index + '" type="time" data-day-field="istirahat_selesai" value="' + (item.istirahatSelesai || "") + '"' + disabled + '></label>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join("");
    } catch (error) {
      showError(error.message || "Jam buka mingguan belum dapat dimuat.");
    }
  }

  function handleWeeklyHoursToggle(event) {
    var checkbox = event.target.closest("[data-day-open]");
    if (!checkbox) return;
    var day = checkbox.dataset.dayOpen;
    var row = document.getElementById("weekly-row-" + day);
    if (row) row.classList.toggle("is-off", !checkbox.checked);

    document.querySelectorAll('[id$="-' + day + '"][data-day-field]').forEach(function (input) {
      input.disabled = !checkbox.checked;
      input.required = checkbox.checked && (input.dataset.dayField === "jam_mulai" || input.dataset.dayField === "jam_selesai");
    });
  }

  async function saveWeeklyHours(event) {
    event.preventDefault();
    var errorBox = document.getElementById("weekly-hours-error");
    var saveBtn = document.getElementById("save-weekly-btn");
    errorBox.hidden = true;

    var schedule = [];
    for (var day = 0; day < 7; day += 1) {
      var isOpen = document.getElementById("weekly-open-" + day).checked;
      var start = document.getElementById("weekly-start-" + day).value || null;
      var end = document.getElementById("weekly-end-" + day).value || null;
      var breakStart = document.getElementById("weekly-break-start-" + day).value || null;
      var breakEnd = document.getElementById("weekly-break-end-" + day).value || null;

      if (isOpen && (!start || !end || start >= end)) {
        errorBox.textContent = "Jam buka dan tutup hari " + DAY_NAMES[day] + " belum benar.";
        errorBox.hidden = false;
        return;
      }
      if (isOpen && ((breakStart && !breakEnd) || (!breakStart && breakEnd) || (breakStart && (breakStart < start || breakStart >= breakEnd || breakEnd > end)))) {
        errorBox.textContent = "Jam istirahat hari " + DAY_NAMES[day] + " harus berada di antara jam buka dan jam tutup.";
        errorBox.hidden = false;
        return;
      }
      schedule.push({
        hari: day,
        buka: isOpen,
        jam_mulai: isOpen ? start : null,
        jam_selesai: isOpen ? end : null,
        istirahat_mulai: isOpen ? breakStart : null,
        istirahat_selesai: isOpen ? breakEnd : null,
      });
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "Menyimpan…";
    try {
      await api.simpanJadwalMingguan(session.id, schedule);
      ui.toast("Jam buka mingguan berhasil disimpan.", "success");
      await refreshAll();
    } catch (error) {
      errorBox.textContent = error.message || "Jam buka belum dapat disimpan.";
      errorBox.hidden = false;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Simpan Jam Buka Mingguan";
    }
  }

  async function handleScheduleAction(event) {
    var button = event.target.closest("[data-schedule-action]");
    if (!button) return;
    button.disabled = true;
    var date = document.getElementById("schedule-date").value;
    var action = button.dataset.scheduleAction;
    try {
      if (action === "tutup") {
        await api.tutupJam(session.id, date, button.dataset.start, button.dataset.end);
        ui.toast("Jam " + button.dataset.start + " berhasil ditutup.", "success");
      } else {
        await api.bukaJam(session.id, date, button.dataset.start, button.dataset.end);
        ui.toast("Jam " + button.dataset.start + " dibuka kembali.", "success");
      }
      await refreshAll();
    } catch (error) {
      showError(error.message);
      button.disabled = false;
    }
  }

  async function renderServices() {
    var list = document.getElementById("service-list");
    serviceCache = await api.listLayanan(session.id, true);
    if (!serviceCache.length) {
      list.innerHTML = '<div class="empty-state"><p>Belum ada layanan. Tekan tombol <strong>+ Tambah Layanan Baru</strong> di atas.</p></div>';
      return;
    }

    list.innerHTML = serviceCache.map(function (item) {
      return (
        '<article class="service-row">' +
          '<div>' +
            '<h3>' + ui.escapeHtml(item.nama) + '</h3>' +
            '<p>Lama: ' + ui.escapeHtml(ui.formatDuration(item.durasi)) + ' · Harga: <strong>' + ui.formatRupiah(item.harga) + '</strong></p>' +
          '</div>' +
          '<div class="row-actions">' +
            '<button class="btn btn-secondary btn-sm" type="button" data-service-action="edit" data-id="' + ui.escapeHtml(item.id) + '">Ubah</button>' +
            '<button class="btn btn-danger btn-sm" type="button" data-service-action="delete" data-id="' + ui.escapeHtml(item.id) + '">Hapus</button>' +
          '</div>' +
        '</article>'
      );
    }).join("");
  }

  async function handleServiceAction(event) {
    var button = event.target.closest("[data-service-action]");
    if (!button) return;
    var service = serviceCache.find(function (item) { return item.id === button.dataset.id; });
    if (!service) return;

    if (button.dataset.serviceAction === "edit") {
      openServiceDialog(service);
      return;
    }

    if (!window.confirm('Yakin ingin menghapus layanan "' + service.nama + '"?')) return;
    button.disabled = true;
    try {
      await api.hapusLayanan(service.id);
      ui.toast('Layanan "' + service.nama + '" dihapus.', "success");
      await refreshAll();
    } catch (error) {
      showError(error.message);
      button.disabled = false;
    }
  }

  function openServiceDialog(service) {
    var form = document.getElementById("service-form");
    form.reset();
    document.getElementById("service-form-error").hidden = true;
    document.getElementById("service-dialog-title").textContent = service ? "Ubah Layanan" : "Tambah Layanan Baru";
    document.getElementById("service-id").value = service ? service.id : "";

    var durationSelect = document.getElementById("service-duration");
    if (service) {
      document.getElementById("service-name").value = service.nama;
      // Ensure non-standard duration option is selectable if pre-existing
      if (!durationSelect.querySelector('option[value="' + service.durasi + '"]')) {
        var opt = document.createElement("option");
        opt.value = String(service.durasi);
        opt.textContent = ui.formatDuration(service.durasi);
        durationSelect.appendChild(opt);
      }
      durationSelect.value = String(service.durasi);
      document.getElementById("service-price").value = service.harga;
    } else {
      durationSelect.value = "30";
    }

    document.getElementById("service-dialog").showModal();
    document.getElementById("service-name").focus();
  }

  function closeServiceDialog() {
    document.getElementById("service-dialog").close();
  }

  async function saveService(event) {
    event.preventDefault();
    var id = document.getElementById("service-id").value;
    var errorBox = document.getElementById("service-form-error");
    var saveBtn = document.getElementById("save-service-btn");
    errorBox.hidden = true;

    var input = {
      nama: document.getElementById("service-name").value,
      durasi: document.getElementById("service-duration").value,
      harga: document.getElementById("service-price").value,
    };

    saveBtn.disabled = true;
    saveBtn.textContent = "Menyimpan…";
    try {
      if (id) await api.ubahLayanan(id, input);
      else await api.tambahLayanan(session.id, input);
      closeServiceDialog();
      ui.toast(id ? "Layanan berhasil diperbarui." : "Layanan baru berhasil ditambahkan.", "success");
      await refreshAll();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "Simpan Layanan";
    }
  }

  function showError(message) {
    var element = document.getElementById("dashboard-error");
    element.textContent = message;
    element.hidden = false;
  }

  function clearError() {
    var element = document.getElementById("dashboard-error");
    element.textContent = "";
    element.hidden = true;
  }
})();
