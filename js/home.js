(function () {
  "use strict";

  var api = window.NamaProdukAPI;
  var ui = window.NamaProdukUI;

  var partners = [];
  var state = {
    query: "",
    category: "",
    price: "all",
    hours: "all",
    sort: "name",
  };

  document.addEventListener("DOMContentLoaded", initialize);

  async function initialize() {
    ui.applyProductName();
    var yearEl = document.getElementById("current-year");
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    setupNavigation();
    bindFilters();
    await loadPartners();
  }

  function setupNavigation() {
    var toggle = document.getElementById("nav-toggle");
    var mobileNav = document.getElementById("mobile-nav");
    if (!toggle || !mobileNav) return;

    toggle.addEventListener("click", function () {
      var expanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!expanded));
      mobileNav.hidden = expanded;
    });

    mobileNav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        toggle.setAttribute("aria-expanded", "false");
        mobileNav.hidden = true;
      });
    });
  }

  function bindFilters() {
    var heroForm = document.getElementById("hero-search-form");
    var heroInput = document.getElementById("hero-search-input");
    var queryInput = document.getElementById("filter-query");
    var priceSelect = document.getElementById("filter-price");
    var hoursSelect = document.getElementById("filter-hours");
    var sortSelect = document.getElementById("filter-sort");
    var resetBtn = document.getElementById("filter-reset");

    if (heroForm && heroInput) {
      heroForm.addEventListener("submit", function (event) {
        event.preventDefault();
        state.query = heroInput.value.trim();
        if (queryInput) queryInput.value = state.query;
        renderPartners();
        var section = document.getElementById("mitra");
        if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    if (queryInput) {
      queryInput.addEventListener("input", function () {
        state.query = queryInput.value.trim();
        if (heroInput) heroInput.value = state.query;
        renderPartners();
      });
    }

    if (priceSelect) {
      priceSelect.addEventListener("change", function () {
        state.price = priceSelect.value;
        renderPartners();
      });
    }

    if (hoursSelect) {
      hoursSelect.addEventListener("change", function () {
        state.hours = hoursSelect.value;
        renderPartners();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener("change", function () {
        state.sort = sortSelect.value;
        renderPartners();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", resetFilters);
    }

    var partnerList = document.getElementById("partner-list");
    if (partnerList) {
      partnerList.addEventListener("click", function (event) {
        if (event.target.closest("[data-action='reset-empty']")) {
          resetFilters();
        }
      });
    }
  }

  function resetFilters() {
    state.query = "";
    state.category = "";
    state.price = "all";
    state.hours = "all";
    state.sort = "name";

    var heroInput = document.getElementById("hero-search-input");
    var queryInput = document.getElementById("filter-query");
    var priceSelect = document.getElementById("filter-price");
    var hoursSelect = document.getElementById("filter-hours");
    var sortSelect = document.getElementById("filter-sort");

    if (heroInput) heroInput.value = "";
    if (queryInput) queryInput.value = "";
    if (priceSelect) priceSelect.value = "all";
    if (hoursSelect) hoursSelect.value = "all";
    if (sortSelect) sortSelect.value = "name";

    renderCategoryChips();
    renderPartners();
  }

  async function loadPartners() {
    var list = document.getElementById("partner-list");
    var countEl = document.getElementById("partner-result-count");
    try {
      var raw = await api.listMitraDirektori();
      partners = raw.map(enrichPartner);
      renderCategoryChips();
      renderFooterPartners();
      renderPartners();
    } catch (error) {
      if (countEl) countEl.textContent = "Daftar tempat belum dapat dimuat.";
      if (list) {
        list.innerHTML =
          '<div class="empty-state">' +
            '<h3>Koneksi belum tersambung</h3>' +
            '<p>' + ui.escapeHtml(error.message || "Silakan periksa internet Anda lalu muat ulang halaman.") + '</p>' +
            '<button class="btn btn-primary btn-sm" type="button" onclick="window.location.reload()">Muat Ulang Halaman</button>' +
          '</div>';
      }
    }
  }

  function toMinutes(hhmm) {
    if (!hhmm) return null;
    var parts = hhmm.split(":").map(Number);
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  }

  function enrichPartner(item) {
    var prices = item.layanan.map(function (s) { return Number(s.harga) || 0; });
    var minPrice = prices.length ? Math.min.apply(null, prices) : 0;
    var maxPrice = prices.length ? Math.max.apply(null, prices) : 0;
    var openDays = item.jadwal.filter(function (d) { return d.buka; });
    var todayInfo = ui.getJakartaDate();
    var nowMins = ui.getJakartaMinutes();
    var todaySchedule = item.jadwal.find(function (d) { return d.hari === todayInfo.weekday; });
    var openToday = Boolean(todaySchedule && todaySchedule.buka);
    var openNow = false;
    if (openToday) {
      var startM = toMinutes(todaySchedule.jamMulai);
      var endM = toMinutes(todaySchedule.jamSelesai);
      openNow = startM !== null && endM !== null && nowMins >= startM && nowMins < endM;
    }

    return Object.assign({}, item, {
      minPrice: minPrice,
      maxPrice: maxPrice,
      openDays: openDays,
      todaySchedule: todaySchedule,
      openToday: openToday,
      openNow: openNow,
      visuals: ui.getMitraVisuals(item.kategori || item.slug, ""),
    });
  }

  function renderCategoryChips() {
    var container = document.getElementById("category-chips");
    if (!container) return;

    var counts = {};
    partners.forEach(function (p) {
      var cat = p.kategori || "Layanan";
      counts[cat] = (counts[cat] || 0) + 1;
    });
    var categories = Object.keys(counts).sort(function (a, b) { return a.localeCompare(b, "id"); });

    var html = '<button type="button" class="chip' + (state.category === "" ? " is-active" : "") + '" data-cat="" aria-pressed="' + (state.category === "") + '">Semua (' + partners.length + ')</button>';
    html += categories.map(function (cat) {
      var active = state.category === cat;
      return '<button type="button" class="chip' + (active ? " is-active" : "") + '" data-cat="' + ui.escapeHtml(cat) + '" aria-pressed="' + active + '">' + ui.escapeHtml(cat) + ' (' + counts[cat] + ')</button>';
    }).join("");

    container.innerHTML = html;
    container.onclick = function (event) {
      var btn = event.target.closest("[data-cat]");
      if (!btn) return;
      state.category = btn.getAttribute("data-cat");
      renderCategoryChips();
      renderPartners();
    };
  }

  function renderFooterPartners() {
    var container = document.getElementById("footer-partners");
    if (!container) return;
    var items = partners.slice(0, 4).map(function (p) {
      return '<li><a href="booking.html?mitra=' + encodeURIComponent(p.slug) + '">' + ui.escapeHtml(p.nama) + '</a></li>';
    }).join("");
    container.innerHTML = items +
      '<li><a href="mitra/login.html">Masuk Mitra (Pemilik Usaha)</a></li>' +
      '<li><a href="admin/index.html">Halaman Admin Platform</a></li>';
  }

  function matchesPrice(partner) {
    if (state.price === "all") return true;
    if (!partner.layanan.length) return false;
    return partner.layanan.some(function (s) {
      if (state.price === "under-35") return s.harga <= 35000;
      if (state.price === "under-60") return s.harga <= 60000;
      if (state.price === "under-150") return s.harga <= 150000;
      if (state.price === "over-100") return s.harga >= 100000;
      return true;
    });
  }

  function matchesHours(partner) {
    if (state.hours === "all") return true;
    if (state.hours === "open-now") return partner.openNow;
    if (state.hours === "early") {
      return partner.openDays.some(function (d) { return d.jamMulai && d.jamMulai <= "09:00"; });
    }
    if (state.hours === "late") {
      return partner.openDays.some(function (d) { return d.jamSelesai && d.jamSelesai >= "18:00"; });
    }
    return true;
  }

  function renderPartners() {
    var list = document.getElementById("partner-list");
    var countEl = document.getElementById("partner-result-count");
    if (!list) return;

    var q = state.query.toLocaleLowerCase("id");
    var filtered = partners.filter(function (p) {
      if (state.category && p.kategori !== state.category) return false;
      if (!matchesPrice(p)) return false;
      if (!matchesHours(p)) return false;
      if (q) {
        var text = [p.nama, p.kategori, p.alamat].concat(p.layanan.map(function (s) { return s.nama; }))
          .join(" ")
          .toLocaleLowerCase("id");
        if (text.indexOf(q) === -1) return false;
      }
      return true;
    });

    filtered.sort(function (a, b) {
      if (state.sort === "price-asc") return a.minPrice - b.minPrice || a.nama.localeCompare(b.nama, "id");
      if (state.sort === "price-desc") return b.maxPrice - a.maxPrice || a.nama.localeCompare(b.nama, "id");
      return a.nama.localeCompare(b.nama, "id");
    });

    if (countEl) {
      countEl.textContent = "Menampilkan " + filtered.length + " dari " + partners.length + " tempat layanan.";
    }

    if (!partners.length) {
      list.innerHTML =
        '<div class="empty-state">' +
          '<h3>Belum ada tempat layanan yang aktif</h3>' +
          '<p>Silakan kembali lagi nanti atau hubungi pengelola platform.</p>' +
        '</div>';
      return;
    }

    if (!filtered.length) {
      list.innerHTML =
        '<div class="empty-state">' +
          '<h3>Tidak ada tempat yang cocok</h3>' +
          '<p>Coba ganti kata kunci pencarian atau pilih "Semua harga" dan "Semua jam".</p>' +
          '<button class="btn btn-primary btn-sm" type="button" data-action="reset-empty">Tampilkan Semua Tempat</button>' +
        '</div>';
      return;
    }

    list.innerHTML = filtered.map(renderCard).join("");
  }

  function renderCard(partner) {
    var todayText;
    if (!partner.todaySchedule) {
      todayText = "Jadwal " + ui.escapeHtml(partner.jamMulai) + "–" + ui.escapeHtml(partner.jamSelesai);
    } else if (!partner.openToday) {
      todayText = '<span class="closed-now">Hari ini tutup</span> · Buka ' + partner.openDays.length + ' hari/minggu';
    } else if (partner.openNow) {
      todayText = '<span class="open-now">Sedang buka</span> · Tutup ' + ui.escapeHtml(partner.todaySchedule.jamSelesai) + ' WIB';
    } else {
      todayText = 'Hari ini: ' + ui.escapeHtml(partner.todaySchedule.jamMulai) + '–' + ui.escapeHtml(partner.todaySchedule.jamSelesai) + ' WIB';
    }

    var servicesHtml = partner.layanan.length
      ? '<ul class="service-mini">' +
          partner.layanan.slice(0, 3).map(function (s) {
            return '<li><span>' + ui.escapeHtml(s.nama) + ' (' + ui.formatDuration(s.durasi) + ')</span><strong>' + ui.formatRupiah(s.harga) + '</strong></li>';
          }).join("") +
          (partner.layanan.length > 3 ? '<li class="more">+ ' + (partner.layanan.length - 3) + ' layanan lainnya</li>' : "") +
        '</ul>'
      : '<p class="muted" style="margin:0;">Belum ada layanan tercantum.</p>';

    return (
      '<article class="mitra-card">' +
        '<div class="mitra-card-img">' +
          '<img src="' + ui.escapeHtml(partner.visuals.mainImage) + '" alt="Foto ' + ui.escapeHtml(partner.nama) + '" loading="lazy">' +
          '<span class="tag">' + ui.escapeHtml(partner.kategori || "Layanan") + '</span>' +
        '</div>' +
        '<div class="mitra-card-body">' +
          '<h3>' + ui.escapeHtml(partner.nama) + '</h3>' +
          '<ul class="meta-list">' +
            '<li>' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>' +
              '<span>' + ui.escapeHtml(partner.alamat || "Alamat belum dicantumkan") + '</span>' +
            '</li>' +
            '<li>' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>' +
              '<span>' + todayText + '</span>' +
            '</li>' +
          '</ul>' +
          servicesHtml +
          '<div class="mitra-card-foot">' +
            '<div class="price-from">' +
              '<small>Mulai dari</small>' +
              '<strong>' + (partner.layanan.length ? ui.formatRupiah(partner.minPrice) : "—") + '</strong>' +
            '</div>' +
            '<a class="btn btn-primary" href="booking.html?mitra=' + encodeURIComponent(partner.slug) + '">Pesan di Sini →</a>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }
})();
