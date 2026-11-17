(function () {
  "use strict";

  var api = window.NamaProdukAPI;
  var ui = window.NamaProdukUI;

  var mitra = null;
  var layanan = [];
  var weeklySchedule = [];
  var selectedService = null;
  var selectedDate = "";
  var selectedSlot = null;
  var partySize = 1;
  var isSubmitting = false;
  var slotRequestId = 0;

  var DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

  document.addEventListener("DOMContentLoaded", initialize);

  async function initialize() {
    ui.applyProductName();
    var params = new URLSearchParams(window.location.search);
    var slug = params.get("mitra");
    var requestedDate = params.get("tanggal");
    var loading = document.getElementById("booking-loading");

    try {
      if (!slug) {
        showNotFound();
        return;
      }

      mitra = await api.getMitraBySlug(slug);
      if (!mitra) {
        showNotFound();
        return;
      }

      ui.setPageBrand(mitra.nama, "Pesan di " + mitra.nama + " — " + ui.PRODUCT_NAME);
      updateWhatsAppLinks("Halo " + mitra.nama + ", saya ingin bertanya tentang layanan dan jadwal.");

      var loaded = await Promise.all([
        api.listLayanan(mitra.id, false),
        api.getJadwalMingguan(mitra.id),
      ]);
      layanan = loaded[0];
      weeklySchedule = loaded[1];

      populateBusinessHeader();
      document.getElementById("booking-content").hidden = false;

      renderServices();
      renderDates(requestedDate);
      bindStaticEvents();
      await renderSlots();
      updateCustomerForm();

      if (!layanan.length) {
        showError("Tempat ini belum menambahkan daftar layanan.");
      }
    } catch (error) {
      showError(error.message || "Halaman pemesanan belum dapat dimuat. Silakan muat ulang.");
      document.getElementById("booking-content").hidden = false;
    } finally {
      loading.hidden = true;
    }
  }

  function showNotFound() {
    document.getElementById("booking-loading").hidden = true;
    document.getElementById("booking-not-found").hidden = false;
  }

  function showError(message) {
    var error = document.getElementById("booking-error");
    error.textContent = message;
    error.hidden = false;
  }

  function clearError() {
    var error = document.getElementById("booking-error");
    error.textContent = "";
    error.hidden = true;
  }

  function populateBusinessHeader() {
    document.getElementById("business-category").textContent = mitra.kategori || "Layanan";
    document.getElementById("business-name").textContent = mitra.nama;
    document.getElementById("business-address").textContent = mitra.alamat || "Alamat belum dicantumkan";

    var photo = document.getElementById("business-photo");
    var visuals = ui.getMitraVisuals(mitra.kategori || mitra.slug, "");
    if (photo) {
      photo.src = visuals.mainImage;
      photo.alt = "Foto " + mitra.nama;
    }

    var todayWeekday = ui.getJakartaDate().weekday;
    var hoursEl = document.getElementById("business-hours-value");
    hoursEl.innerHTML = weeklySchedule.map(function (item) {
      var isToday = item.hari === todayWeekday;
      var cls = (isToday ? "is-today " : "") + (item.buka ? "" : "is-closed");
      return (
        '<li class="' + cls.trim() + '">' +
          '<strong>' + DAY_NAMES[item.hari] + (isToday ? " (Hari ini)" : "") + '</strong>' +
          '<span>' + (item.buka ? ui.escapeHtml(item.jamMulai + "–" + item.jamSelesai) : "Tutup") + '</span>' +
          (item.buka && item.istirahatMulai
            ? '<span style="display:block; font-size:0.78rem; color:var(--muted);">Istirahat ' + ui.escapeHtml(item.istirahatMulai + "–" + item.istirahatSelesai) + "</span>"
            : "") +
        '</li>'
      );
    }).join("");
  }

  function renderServices() {
    var list = document.getElementById("service-list");
    if (!layanan.length) {
      list.innerHTML = '<div class="empty-state"><p>Belum ada layanan yang tersedia.</p></div>';
      return;
    }

    list.innerHTML = layanan.map(function (item) {
      return (
        '<button class="option-card" type="button" data-service-id="' + ui.escapeHtml(item.id) + '" aria-pressed="false">' +
          '<strong>' + ui.escapeHtml(item.nama) + '</strong>' +
          '<span>Lama pengerjaan: ' + ui.escapeHtml(ui.formatDuration(item.durasi)) + '</span>' +
          '<span class="price">' + ui.formatRupiah(item.harga) + '</span>' +
        '</button>'
      );
    }).join("");

    list.addEventListener("click", function (event) {
      var button = event.target.closest("[data-service-id]");
      if (!button) return;
      selectedService = layanan.find(function (item) { return item.id === button.dataset.serviceId; }) || null;
      selectedSlot = null;
      clearError();

      list.querySelectorAll(".option-card").forEach(function (option) {
        var selected = option === button;
        option.classList.toggle("is-selected", selected);
        option.setAttribute("aria-pressed", String(selected));
      });

      document.getElementById("service-section").classList.add("is-done");
      document.getElementById("schedule-section").classList.remove("is-locked");

      renderSlots();
      updateCustomerForm();
    });
  }

  function renderDates(requestedDate) {
    var list = document.getElementById("date-list");
    var today = ui.getJakartaDate();
    var dates = [];

    for (var offset = 0; offset < 14; offset += 1) {
      var date = new Date(Date.UTC(today.year, today.month - 1, today.day + offset, 12));
      var iso = formatInputDate(date);
      var weekday = date.getUTCDay();
      var dayRule = weeklySchedule.find(function (w) { return w.hari === weekday; });
      dates.push({
        date: date,
        value: iso,
        weekday: weekday,
        isOpen: dayRule ? dayRule.buka : true,
        isToday: offset === 0,
        isTomorrow: offset === 1,
      });
    }

    var matched = requestedDate && dates.find(function (d) { return d.value === requestedDate && d.isOpen; });
    var firstOpen = dates.find(function (d) { return d.isOpen; }) || dates[0];
    selectedDate = (matched || firstOpen).value;

    list.innerHTML = dates.map(function (item) {
      var dayLabel = item.isToday
        ? "Hari ini"
        : item.isTomorrow
          ? "Besok"
          : new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: "UTC" }).format(item.date);
      var monthLabel = item.isOpen
        ? new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" }).format(item.date)
        : "Tutup";
      var isSel = item.value === selectedDate;
      return (
        '<button type="button" class="date-chip' +
          (isSel ? " is-selected" : "") +
          (item.isOpen ? "" : " is-closed") +
        '" data-date="' + item.value + '" aria-pressed="' + isSel + '">' +
          '<span>' + ui.escapeHtml(dayLabel) + '</span>' +
          '<strong>' + item.date.getUTCDate() + '</strong>' +
          '<small>' + ui.escapeHtml(monthLabel) + '</small>' +
        '</button>'
      );
    }).join("");

    list.addEventListener("click", function (event) {
      var button = event.target.closest("[data-date]");
      if (!button) return;
      selectedDate = button.dataset.date;
      selectedSlot = null;
      list.querySelectorAll(".date-chip").forEach(function (option) {
        var selected = option === button;
        option.classList.toggle("is-selected", selected);
        option.setAttribute("aria-pressed", String(selected));
      });
      renderSlots();
      updateCustomerForm();
    });
  }

  async function renderSlots() {
    var list = document.getElementById("slot-list");
    var hintEl = document.getElementById("selected-slot-hint");
    if (hintEl) hintEl.hidden = true;
    var requestId = ++slotRequestId;

    if (!selectedService) {
      list.innerHTML = '<p class="slot-message">Pilih salah satu layanan di Langkah 1 dulu untuk melihat jam yang kosong.</p>';
      return;
    }

    var weekday = new Date(selectedDate + "T12:00:00Z").getUTCDay();
    var dayRule = weeklySchedule.find(function (w) { return w.hari === weekday; });
    if (dayRule && !dayRule.buka) {
      list.innerHTML = '<p class="slot-message">Tempat libur/tutup pada hari ' + DAY_NAMES[weekday] + '. Silakan pilih tanggal lain di atas.</p>';
      return;
    }

    var serviceId = selectedService.id;
    var date = selectedDate;
    var currentParty = partySize;
    list.innerHTML = '<p class="slot-message">Sedang memeriksa jam yang tersedia…</p>';

    try {
      var slots = await api.getSlotTersedia(mitra.id, serviceId, date, currentParty);
      if (requestId !== slotRequestId) return;

      if (!slots.length || slots.every(function (slot) { return !slot.tersedia; })) {
        list.innerHTML =
          '<p class="slot-message">' +
            (currentParty > 1
              ? 'Tidak ada jam kosong berturut-turut untuk ' + currentParty + ' orang di tanggal ini. Coba kurangi jumlah orang atau pilih tanggal besok.'
              : 'Semua jam sudah penuh atau lewat pada tanggal ini. Silakan pilih tanggal lain di atas.') +
          '</p>';
        return;
      }

      list.innerHTML = slots.map(function (slot) {
        var label = slot.status === "terisi"
          ? "Penuh"
          : slot.status === "ditutup"
            ? "Tutup"
            : slot.status === "lewat"
              ? "Lewat"
              : "Kosong";
        var isSel = selectedSlot && selectedSlot.jamMulai === slot.jamMulai;
        return (
          '<button type="button" class="slot-btn' + (isSel ? " is-selected" : "") + '" data-time="' + slot.jamMulai + '" data-end="' + slot.jamSelesai + '"' +
          (!slot.tersedia ? " disabled" : "") +
          ' aria-label="Pukul ' + slot.jamMulai + ', ' + label + '">' +
            slot.jamMulai +
            (slot.tersedia ? "" : "<small>" + label + "</small>") +
          '</button>'
        );
      }).join("");
    } catch (error) {
      if (requestId !== slotRequestId) return;
      list.innerHTML = '<p class="slot-message">Jam belum dapat dimuat: ' + ui.escapeHtml(error.message) + '</p>';
    }
  }

  function bindStaticEvents() {
    var minusBtn = document.getElementById("party-minus");
    var plusBtn = document.getElementById("party-plus");
    var display = document.getElementById("party-display");
    var hiddenInput = document.getElementById("party-size");

    function updatePartyButtons() {
      display.textContent = String(partySize) + " orang";
      hiddenInput.value = String(partySize);
      minusBtn.disabled = partySize <= 1;
      plusBtn.disabled = partySize >= 12;
    }
    updatePartyButtons();

    minusBtn.addEventListener("click", function () {
      if (partySize <= 1) return;
      partySize -= 1;
      selectedSlot = null;
      updatePartyButtons();
      renderSlots();
      updateCustomerForm();
    });

    plusBtn.addEventListener("click", function () {
      if (partySize >= 12) return;
      partySize += 1;
      selectedSlot = null;
      updatePartyButtons();
      renderSlots();
      updateCustomerForm();
    });

    document.getElementById("slot-list").addEventListener("click", function (event) {
      var button = event.target.closest("[data-time]");
      if (!button || button.disabled) return;
      selectedSlot = { jamMulai: button.dataset.time, jamSelesai: button.dataset.end };

      document.querySelectorAll(".slot-btn").forEach(function (option) {
        option.classList.toggle("is-selected", option === button);
      });

      var hintEl = document.getElementById("selected-slot-hint");
      if (hintEl) {
        hintEl.textContent = "Jam dipilih: pukul " + selectedSlot.jamMulai + " – " + selectedSlot.jamSelesai + " WIB";
        hintEl.hidden = false;
      }

      document.getElementById("schedule-section").classList.add("is-done");
      updateCustomerForm();
    });

    document.getElementById("customer-name").addEventListener("input", function () {
      document.getElementById("form-error").hidden = true;
      updateCustomerForm();
    });
    document.getElementById("customer-phone").addEventListener("input", function () {
      document.getElementById("form-error").hidden = true;
      updateCustomerForm();
    });

    document.getElementById("receipt-guide").addEventListener("click", function () {
      var target = getNextBookingTarget();
      if (target && target.element) {
        target.element.scrollIntoView({ behavior: "smooth", block: "center" });
        if (target.focus) target.element.focus({ preventScroll: true });
      }
    });

    document.getElementById("customer-form").addEventListener("submit", handleSubmit);

    document.getElementById("copy-code-btn").addEventListener("click", async function () {
      var code = document.getElementById("success-code").textContent;
      try {
        await ui.copyText(code);
        ui.toast("Kode pesanan " + code + " berhasil disalin.", "success");
      } catch (e) {
        ui.toast("Silakan catat kode: " + code);
      }
    });

    document.getElementById("book-again-btn").addEventListener("click", function () {
      window.location.reload();
    });
  }

  function updateCustomerForm() {
    var endTime = "—";
    if (selectedService && selectedSlot) {
      var duration = selectedService.durasi * partySize;
      var parts = selectedSlot.jamMulai.split(":").map(Number);
      var endMinutes = parts[0] * 60 + parts[1] + duration;
      endTime = String(Math.floor(endMinutes / 60)).padStart(2, "0") + ":" + String(endMinutes % 60).padStart(2, "0");
    }

    var dateSummary = selectedDate
      ? ui.formatTanggal(selectedDate, { weekday: "long", day: "numeric", month: "long" })
      : "Belum dipilih";

    var name = document.getElementById("customer-name").value.trim();
    var phone = document.getElementById("customer-phone").value.trim();
    var complete = Boolean(
      selectedService &&
      selectedDate &&
      selectedSlot &&
      name.length >= 2 &&
      ui.isValidIndonesianPhone(phone),
    );

    document.getElementById("booking-summary").innerHTML =
      '<div class="summary-rows">' +
        '<div class="summary-row"><span>Tempat</span><strong>' + ui.escapeHtml(mitra.nama) + '</strong></div>' +
        '<div class="summary-row"><span>Layanan</span><strong class="' + (selectedService ? "" : "empty") + '">' + (selectedService ? ui.escapeHtml(selectedService.nama) : "Belum dipilih") + '</strong></div>' +
        '<div class="summary-row"><span>Jumlah orang</span><strong>' + partySize + ' orang</strong></div>' +
        '<div class="summary-row"><span>Tanggal</span><strong>' + ui.escapeHtml(dateSummary) + '</strong></div>' +
        '<div class="summary-row"><span>Jam</span><strong class="' + (selectedSlot ? "" : "empty") + '">' + (selectedSlot ? selectedSlot.jamMulai + "–" + endTime + " WIB" : "Belum dipilih") + '</strong></div>' +
      '</div>' +
      '<div class="summary-total">' +
        '<span>Perkiraan bayar di tempat</span>' +
        '<strong>' + (selectedService ? ui.formatRupiah(selectedService.harga * partySize) : "Rp 0") + '</strong>' +
      '</div>';

    var guideButton = document.getElementById("receipt-guide");
    var confirmButton = document.getElementById("confirm-booking");
    guideButton.hidden = complete;
    confirmButton.hidden = !complete;
    if (!complete) {
      guideButton.textContent = getNextBookingTarget().label;
    } else {
      document.getElementById("customer-step").classList.add("is-done");
    }
    if (!complete) {
      document.getElementById("customer-step").classList.remove("is-done");
    }
  }

  function getNextBookingTarget() {
    if (!selectedService) {
      return { element: document.getElementById("service-section"), label: "1. Pilih Layanan Dulu" };
    }
    if (!selectedSlot) {
      return { element: document.getElementById("schedule-section"), label: "2. Pilih Jam Kedatangan" };
    }
    var name = document.getElementById("customer-name").value.trim();
    if (name.length < 2) {
      return { element: document.getElementById("customer-name"), label: "3. Isi Nama Lengkap Anda", focus: true };
    }
    var phone = document.getElementById("customer-phone").value.trim();
    if (!ui.isValidIndonesianPhone(phone)) {
      return { element: document.getElementById("customer-phone"), label: "3. Isi Nomor WhatsApp Aktif", focus: true };
    }
    return { element: document.getElementById("customer-step"), label: "Kirim Pesanan Sekarang" };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    var errorBox = document.getElementById("form-error");
    var name = document.getElementById("customer-name").value.trim();
    var phone = document.getElementById("customer-phone").value.trim();

    if (!selectedService || !selectedDate || !selectedSlot) {
      return setFormError("Pilih layanan, tanggal, dan jam terlebih dahulu.");
    }
    if (name.length < 2) {
      return setFormError("Nama minimal terdiri dari 2 huruf.");
    }
    if (!ui.isValidIndonesianPhone(phone)) {
      return setFormError("Masukkan nomor WhatsApp Indonesia yang benar, contoh: 081234567890.");
    }

    var button = document.getElementById("confirm-booking");
    var service = selectedService;
    var date = selectedDate;
    var startTime = selectedSlot.jamMulai;

    isSubmitting = true;
    button.disabled = true;
    button.textContent = "Sedang Mengirim Pesanan…";
    errorBox.hidden = true;

    try {
      var booking = await api.buatBooking({
        mitraId: mitra.id,
        layananId: service.id,
        tanggal: date,
        jamMulai: startTime,
        nama: name,
        telepon: ui.phoneToWhatsApp(phone),
        jumlahOrang: partySize,
      });

      document.getElementById("booking-layout").hidden = true;
      document.getElementById("business-header").hidden = true;
      document.getElementById("booking-error").hidden = true;

      document.getElementById("success-code").textContent = booking.kode;
      var formattedDate = ui.formatTanggal(date);
      document.getElementById("success-details").innerHTML =
        '<div class="summary-row"><span>Tempat</span><strong>' + ui.escapeHtml(mitra.nama) + '</strong></div>' +
        '<div class="summary-row"><span>Layanan</span><strong>' + ui.escapeHtml(service.nama) + ' (' + partySize + ' orang)</strong></div>' +
        '<div class="summary-row"><span>Tanggal</span><strong>' + ui.escapeHtml(formattedDate) + '</strong></div>' +
        '<div class="summary-row"><span>Jam</span><strong>' + booking.jamMulai + '–' + booking.jamSelesai + ' WIB</strong></div>' +
        '<div class="summary-row"><span>Perkiraan bayar</span><strong>' + ui.formatRupiah(service.harga * partySize) + ' di tempat</strong></div>' +
        '<div class="summary-row"><span>Status</span><strong style="color:var(--amber-text);">Menunggu konfirmasi</strong></div>';

      var message =
        "Halo " + mitra.nama +
        ", saya " + name +
        " baru memesan layanan *" + service.nama + "*" +
        " untuk " + partySize + " orang" +
        " pada " + formattedDate +
        " pukul " + booking.jamMulai + "–" + booking.jamSelesai + " WIB." +
        "\nKode pesanan: *" + booking.kode + "*.";
      updateWhatsAppLinks(message);

      document.getElementById("booking-success").hidden = false;
      document.getElementById("booking-success").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      setFormError(error.message || "Pesanan belum berhasil dikirim. Silakan coba lagi.");
      selectedSlot = null;
      if (document.getElementById("selected-slot-hint")) {
        document.getElementById("selected-slot-hint").hidden = true;
      }
      updateCustomerForm();
      await renderSlots();
    } finally {
      isSubmitting = false;
      button.disabled = false;
      button.textContent = "Kirim Pesanan Sekarang";
    }
  }

  function setFormError(message) {
    var errorBox = document.getElementById("form-error");
    errorBox.textContent = message;
    errorBox.hidden = false;
    errorBox.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function updateWhatsAppLinks(message) {
    var phone = ui.phoneToWhatsApp(mitra.telepon);
    var headerWa = document.getElementById("persistent-whatsapp-link");
    var successWa = document.getElementById("whatsapp-link");

    if (!/^[0-9]{10,15}$/.test(phone)) {
      if (headerWa) headerWa.hidden = true;
      if (successWa) successWa.hidden = true;
      return;
    }

    var href = "https://wa.me/" + phone + "?text=" + encodeURIComponent(message);
    if (headerWa) {
      headerWa.href = href;
      headerWa.hidden = false;
    }
    if (successWa) {
      successWa.href = href;
      successWa.hidden = false;
    }
  }

  function formatInputDate(date) {
    return (
      date.getUTCFullYear() + "-" +
      String(date.getUTCMonth() + 1).padStart(2, "0") + "-" +
      String(date.getUTCDate()).padStart(2, "0")
    );
  }
})();
