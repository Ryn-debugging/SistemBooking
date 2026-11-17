(function () {
  "use strict";

  var api = window.NamaProdukAPI;
  var ui = window.NamaProdukUI;
  var DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  var slugEditedManually = false;
  var lastCreatedLink = "";

  document.addEventListener("DOMContentLoaded", initialize);

  async function initialize() {
    ui.applyProductName();
    ui.setPageBrand("Admin Platform", "Admin Platform — " + ui.PRODUCT_NAME);
    renderScheduleInputs();
    addServiceRow();

    var togglePw = document.getElementById("toggle-admin-pw");
    var pwInput = document.getElementById("admin-login-password");
    if (togglePw && pwInput) {
      togglePw.addEventListener("click", function () {
        var show = pwInput.type === "password";
        pwInput.type = show ? "text" : "password";
        togglePw.textContent = show ? "Sembunyikan" : "Lihat";
        togglePw.setAttribute("aria-pressed", String(show));
      });
    }

    var nameInput = document.getElementById("merchant-name");
    var slugInput = document.getElementById("merchant-slug");
    if (nameInput && slugInput) {
      slugInput.addEventListener("input", function () {
        slugEditedManually = slugInput.value.trim().length > 0;
      });
      nameInput.addEventListener("input", function () {
        if (slugEditedManually) return;
        slugInput.value = nameInput.value
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 60);
      });
    }

    document.getElementById("admin-login-form").addEventListener("submit", login);
    document.getElementById("admin-logout").addEventListener("click", logout);
    document.getElementById("merchant-schedule").addEventListener("change", toggleDay);
    document.getElementById("initial-services").addEventListener("click", removeService);
    document.getElementById("add-initial-service").addEventListener("click", addServiceRow);
    document.getElementById("merchant-form").addEventListener("submit", createMerchant);
    document.getElementById("admin-contact-form").addEventListener("submit", saveAdminContact);
    document.getElementById("merchant-list").addEventListener("submit", saveMerchantPhone);
    document.getElementById("merchant-list").addEventListener("click", handleMerchantCopy);
    document.getElementById("copy-created-link").addEventListener("click", async function () {
      if (!lastCreatedLink) return;
      try {
        await ui.copyText(lastCreatedLink);
        ui.toast("Link booking berhasil disalin.", "success");
      } catch (e) {}
    });

    try {
      var admin = await api.getSesiAdmin();
      if (admin) await showWorkspace(admin.email);
    } catch (error) {
      showLoginError(error.message);
    }
  }

  async function login(event) {
    event.preventDefault();
    showLoginError("");
    var submitBtn = document.getElementById("admin-login-submit");
    submitBtn.disabled = true;
    submitBtn.textContent = "Sedang masuk…";
    try {
      await api.loginAdmin(
        document.getElementById("admin-login-email").value,
        document.getElementById("admin-login-password").value,
      );
      var admin = await api.getSesiAdmin();
      if (!admin) {
        await api.logoutAdmin();
        throw new Error("Akun ini belum terdaftar sebagai pengelola platform.");
      }
      await showWorkspace(admin.email);
    } catch (error) {
      showLoginError(error.message || "Tidak dapat masuk.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Masuk sebagai Admin";
    }
  }

  async function showWorkspace(email) {
    document.getElementById("admin-login-panel").hidden = true;
    document.getElementById("admin-workspace").hidden = false;
    document.getElementById("admin-logout").hidden = false;
    document.getElementById("admin-email").textContent = email || "Pengelola";
    await Promise.all([renderMerchants(), loadAdminContact()]);
  }

  async function logout() {
    try {
      await api.logoutAdmin();
      window.location.reload();
    } catch (error) {
      showPageError(error.message);
    }
  }

  function showLoginError(message) {
    var element = document.getElementById("admin-login-error");
    element.textContent = message;
    element.hidden = !message;
  }

  function showPageError(message) {
    var element = document.getElementById("admin-page-error");
    element.textContent = message;
    element.hidden = !message;
  }

  async function loadAdminContact() {
    var error = document.getElementById("admin-contact-error");
    try {
      document.getElementById("admin-contact-phone").value = (await api.getKontakWhatsAppAdmin()) || "";
      error.hidden = true;
    } catch (loadError) {
      error.textContent = loadError.message || "Nomor WhatsApp admin belum dapat dimuat.";
      error.hidden = false;
    }
  }

  async function saveAdminContact(event) {
    event.preventDefault();
    var form = event.target;
    var input = document.getElementById("admin-contact-phone");
    var error = document.getElementById("admin-contact-error");
    var success = document.getElementById("admin-contact-success");
    var button = form.querySelector('button[type="submit"]');
    error.hidden = true;
    success.hidden = true;

    try {
      var phone = ui.phoneToWhatsApp(input.value);
      if (!/^[0-9]{10,15}$/.test(phone)) {
        throw new Error("Masukkan nomor WhatsApp yang benar (10–15 digit), contoh: 6281234567890.");
      }
      button.disabled = true;
      await api.simpanKontakWhatsAppAdmin(phone);
      input.value = phone;
      success.textContent = "Nomor WhatsApp admin berhasil disimpan.";
      success.hidden = false;
      ui.toast("Nomor WhatsApp admin disimpan.", "success");
    } catch (saveError) {
      error.textContent = saveError.message || "Nomor WhatsApp admin tidak dapat disimpan.";
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  }

  async function saveMerchantPhone(event) {
    var form = event.target.closest("[data-merchant-phone-form]");
    if (!form) return;
    event.preventDefault();
    var input = form.querySelector("[data-merchant-phone]");
    var error = form.querySelector("[data-merchant-phone-error]");
    var button = form.querySelector('button[type="submit"]');
    error.hidden = true;

    try {
      var phone = ui.phoneToWhatsApp(input.value);
      if (!/^[0-9]{10,15}$/.test(phone)) {
        throw new Error("Nomor WhatsApp harus 10–15 digit, contoh: 6281234567890.");
      }
      button.disabled = true;
      await api.simpanNomorWhatsAppMitra(form.dataset.mitraId, phone);
      input.value = phone;
      var status = document.getElementById("merchant-list-status");
      status.textContent = "Nomor WhatsApp usaha berhasil diperbarui.";
      status.hidden = false;
      ui.toast("Nomor WhatsApp usaha diperbarui.", "success");
    } catch (saveError) {
      error.textContent = saveError.message || "Nomor WhatsApp usaha belum dapat diperbarui.";
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  }

  async function handleMerchantCopy(event) {
    var btn = event.target.closest("[data-copy-link]");
    if (!btn) return;
    try {
      await ui.copyText(btn.getAttribute("data-copy-link"));
      ui.toast("Link booking disalin.", "success");
    } catch (e) {}
  }

  function renderScheduleInputs() {
    var container = document.getElementById("merchant-schedule");
    container.innerHTML = DAY_NAMES.map(function (name, index) {
      var openByDefault = index >= 1 && index <= 6;
      var disabled = openByDefault ? "" : " disabled";
      return (
        '<div class="weekly-row' + (openByDefault ? "" : " is-off") + '" id="new-row-' + index + '" role="group" aria-label="Jadwal hari ' + name + '">' +
          '<label class="day-toggle" for="new-open-' + index + '">' +
            '<input type="checkbox" data-open-day="' + index + '" id="new-open-' + index + '" ' + (openByDefault ? "checked" : "") + '>' +
            '<span>' + name + '</span>' +
          '</label>' +
          '<div class="weekly-times">' +
            '<div class="time-pair">' +
              '<label for="new-start-' + index + '">Jam Buka<input id="new-start-' + index + '" type="time" value="09:00"' + disabled + ' required></label>' +
              '<label for="new-end-' + index + '">Jam Tutup<input id="new-end-' + index + '" type="time" value="17:00"' + disabled + ' required></label>' +
            '</div>' +
            '<div class="time-pair">' +
              '<label for="new-break-start-' + index + '">Istirahat Mulai<input id="new-break-start-' + index + '" type="time" value=""' + disabled + '></label>' +
              '<label for="new-break-end-' + index + '">Istirahat Selesai<input id="new-break-end-' + index + '" type="time" value=""' + disabled + '></label>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join("");
  }

  function toggleDay(event) {
    var checkbox = event.target.closest("[data-open-day]");
    if (!checkbox) return;
    var day = checkbox.dataset.openDay;
    var row = document.getElementById("new-row-" + day);
    if (row) row.classList.toggle("is-off", !checkbox.checked);
    ["start", "end", "break-start", "break-end"].forEach(function (part) {
      var input = document.getElementById("new-" + part + "-" + day);
      input.disabled = !checkbox.checked;
      input.required = checkbox.checked && (part === "start" || part === "end");
    });
  }

  function addServiceRow() {
    var container = document.getElementById("initial-services");
    var row = document.createElement("div");
    row.className = "service-input-row";
    row.innerHTML =
      '<label>Nama layanan<input data-service-name maxlength="80" placeholder="Misal: Potong rambut" required></label>' +
      '<label>Lama pengerjaan<select data-service-duration>' +
        '<option value="30">30 menit</option>' +
        '<option value="60">1 jam (60 mnt)</option>' +
        '<option value="90">1 jam 30 mnt</option>' +
        '<option value="120">2 jam (120 mnt)</option>' +
        '<option value="150">2 jam 30 mnt</option>' +
        '<option value="180">3 jam (180 mnt)</option>' +
        '<option value="240">4 jam (240 mnt)</option>' +
      '</select></label>' +
      '<label>Harga (Rp)<input data-service-price type="number" min="0" step="1000" value="35000" required></label>' +
      '<button class="btn btn-danger btn-sm remove-service" type="button">Hapus</button>';
    container.appendChild(row);
  }

  function removeService(event) {
    var button = event.target.closest(".remove-service");
    if (!button) return;
    var rows = document.querySelectorAll(".service-input-row");
    if (rows.length === 1) {
      rows[0].querySelector("[data-service-name]").value = "";
      return;
    }
    button.closest(".service-input-row").remove();
  }

  function collectSchedule() {
    var schedule = [];
    for (var day = 0; day < 7; day += 1) {
      var buka = document.getElementById("new-open-" + day).checked;
      var mulai = document.getElementById("new-start-" + day).value;
      var selesai = document.getElementById("new-end-" + day).value;
      var istirahatMulai = document.getElementById("new-break-start-" + day).value;
      var istirahatSelesai = document.getElementById("new-break-end-" + day).value;
      if (buka && (!mulai || !selesai || mulai >= selesai)) {
        throw new Error("Jam buka dan tutup untuk " + DAY_NAMES[day] + " belum benar.");
      }
      if (buka && ((istirahatMulai && !istirahatSelesai) || (!istirahatMulai && istirahatSelesai) || (istirahatMulai && (istirahatMulai < mulai || istirahatMulai >= istirahatSelesai || istirahatSelesai > selesai)))) {
        throw new Error("Jam istirahat " + DAY_NAMES[day] + " harus berada di antara jam buka dan tutup.");
      }
      schedule.push({
        hari: day,
        buka: buka,
        jam_mulai: buka ? mulai : null,
        jam_selesai: buka ? selesai : null,
        istirahat_mulai: buka ? istirahatMulai || null : null,
        istirahat_selesai: buka ? istirahatSelesai || null : null,
      });
    }
    return schedule;
  }

  async function createMerchant(event) {
    event.preventDefault();
    var error = document.getElementById("merchant-form-error");
    var submitBtn = document.getElementById("merchant-submit-btn");
    error.hidden = true;

    submitBtn.disabled = true;
    submitBtn.textContent = "Mendaftarkan usaha…";

    try {
      var schedule = collectSchedule();
      var serviceRows = Array.from(document.querySelectorAll(".service-input-row"));
      var services = serviceRows.map(function (row) {
        return {
          nama: row.querySelector("[data-service-name]").value.trim(),
          durasi: Number(row.querySelector("[data-service-duration]").value),
          harga: Number(row.querySelector("[data-service-price]").value),
        };
      });
      if (!services.length || services.some(function (item) {
        return item.nama.length < 2 || item.durasi < 30 || item.durasi > 480 || item.durasi % 30 !== 0 || item.harga < 0;
      })) {
        throw new Error("Isi minimal satu layanan dengan nama minimal 2 huruf dan harga valid.");
      }
      var merchantPhone = ui.phoneToWhatsApp(document.getElementById("merchant-phone").value);
      if (!/^[0-9]{10,15}$/.test(merchantPhone)) {
        throw new Error("Masukkan nomor WhatsApp usaha yang benar (10–15 digit), contoh: 081234567890.");
      }

      var result = await api.adminTambahMitra({
        slug: document.getElementById("merchant-slug").value.trim().toLowerCase(),
        nama: document.getElementById("merchant-name").value.trim(),
        kategori: document.getElementById("merchant-category").value.trim(),
        alamat: document.getElementById("merchant-address").value.trim(),
        telepon: merchantPhone,
        emailPemilik: document.getElementById("merchant-owner-email").value.trim(),
        jadwal: schedule,
        layanan: services,
      });

      event.target.reset();
      slugEditedManually = false;
      renderScheduleInputs();
      document.getElementById("initial-services").innerHTML = "";
      addServiceRow();
      await renderMerchants();
      showPageError("");

      lastCreatedLink = new URL("../booking.html?mitra=" + encodeURIComponent(result.slug), window.location.href).href;
      document.getElementById("merchant-created-title").textContent = 'Usaha "' + result.nama + '" berhasil didaftarkan!';
      document.getElementById("merchant-created-link-wrap").innerHTML =
        'Link booking: <a href="' + ui.escapeHtml(lastCreatedLink) + '" target="_blank" rel="noopener noreferrer">' + ui.escapeHtml(lastCreatedLink) + '</a>';
      document.getElementById("merchant-created-box").hidden = false;
      document.getElementById("merchant-created-box").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (submitError) {
      error.textContent = submitError.message || "Usaha belum dapat didaftarkan.";
      error.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Daftarkan Usaha Baru";
    }
  }

  async function renderMerchants() {
    var container = document.getElementById("merchant-list");
    try {
      var merchants = await api.listMitraAdmin();
      if (!merchants.length) {
        container.innerHTML = '<div class="empty-state"><p>Belum ada usaha terdaftar.</p></div>';
        return;
      }
      var publicBase = new URL("../", window.location.href);
      container.innerHTML = merchants.map(function (merchant) {
        var href = new URL("booking.html?mitra=" + encodeURIComponent(merchant.slug), publicBase).href;
        return (
          '<article class="merchant-item">' +
            '<h3>' + ui.escapeHtml(merchant.nama) + '</h3>' +
            '<p>' + ui.escapeHtml(merchant.email || "Email pemilik belum dicatat") + '</p>' +
            '<div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:6px;">' +
              '<a class="btn btn-secondary btn-sm" href="' + ui.escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">Buka Link Booking</a>' +
              '<button class="btn btn-secondary btn-sm" type="button" data-copy-link="' + ui.escapeHtml(href) + '">Salin Link</button>' +
            '</div>' +
            '<form class="inline-form" data-merchant-phone-form data-mitra-id="' + ui.escapeHtml(merchant.id) + '">' +
              '<label>WhatsApp usaha untuk pelanggan<input type="tel" inputmode="tel" data-merchant-phone value="' + ui.escapeHtml(merchant.telepon || "") + '" placeholder="6281234567890" required></label>' +
              '<button class="btn btn-secondary btn-sm" type="submit">Simpan Nomor</button>' +
              '<p class="form-error" data-merchant-phone-error role="alert" hidden style="grid-column:1/-1; margin:0;"></p>' +
            '</form>' +
          '</article>'
        );
      }).join("");
    } catch (error) {
      showPageError(error.message || "Daftar usaha tidak dapat dimuat.");
    }
  }
})();
