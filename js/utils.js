(function (global) {
  "use strict";
  var PRODUCT_NAME = global.NamaProdukAPI.PRODUCT_NAME;

  var CATEGORY_IMAGES = {
    barbershop: {
      mainImage: "assets/images/barbershop-main.jpg",
      detailImage: "assets/images/barbershop-detail.jpg",
      altImage: "assets/images/hero-studio.jpg",
    },
    salon: {
      mainImage: "assets/images/salon-main.jpg",
      detailImage: "assets/images/salon-detail.jpg",
      altImage: "assets/images/hero-studio.jpg",
    },
    laundry: {
      mainImage: "assets/images/laundry-main.jpg",
      detailImage: "assets/images/laundry-detail.jpg",
      altImage: "assets/images/hero-studio.jpg",
    },
  };

  function getMitraVisuals(slugOrCategory, basePath) {
    var prefix = typeof basePath === "string" && (basePath === "" || basePath.endsWith("/")) ? basePath : "";
    var key = String(slugOrCategory || "").toLowerCase();
    var item;
    if (key.indexOf("barber") !== -1) item = CATEGORY_IMAGES.barbershop;
    else if (key.indexOf("laundry") !== -1 || key.indexOf("cuci") !== -1) item = CATEGORY_IMAGES.laundry;
    else if (key.indexOf("salon") !== -1 || key.indexOf("spa") !== -1 || key.indexOf("pijat") !== -1) item = CATEGORY_IMAGES.salon;
    else {
      item = {
        mainImage: "assets/images/hero-studio.jpg",
        detailImage: "assets/images/salon-detail.jpg",
        altImage: "assets/images/barbershop-detail.jpg",
      };
    }
    return {
      mainImage: prefix + item.mainImage,
      detailImage: prefix + item.detailImage,
      altImage: prefix + item.altImage,
    };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[character];
    });
  }

  function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(Number(value) || 0);
  }

  function formatDuration(minutes) {
    var total = Number(minutes) || 0;
    if (total < 60) return total + " menit";
    var hours = Math.floor(total / 60);
    var mins = total % 60;
    return mins ? hours + " jam " + mins + " menit" : hours + " jam";
  }

  function formatTanggal(value, options) {
    if (!value) return "";
    var parts = String(value).split("-").map(Number);
    var date = new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12));
    var opts = options
      ? Object.assign({ timeZone: "UTC" }, options)
      : { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
    if (!opts.timeZone) opts.timeZone = "UTC";
    return new Intl.DateTimeFormat("id-ID", opts).format(date);
  }

  function getJakartaDate() {
    var parts = new Intl.DateTimeFormat("en", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(new Date());
    var year = Number(parts.find(function (p) { return p.type === "year"; }).value);
    var month = Number(parts.find(function (p) { return p.type === "month"; }).value);
    var day = Number(parts.find(function (p) { return p.type === "day"; }).value);
    return {
      year: year,
      month: month,
      day: day,
      iso: year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0"),
      weekday: new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay(),
    };
  }

  function getJakartaMinutes() {
    var formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date());
    var parts = formatted.split(":").map(Number);
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  }

  function phoneToWhatsApp(value) {
    var digits = String(value || "").replace(/\D/g, "");
    if (digits.indexOf("0") === 0) return "62" + digits.slice(1);
    if (digits.indexOf("62") === 0) return digits;
    if (digits.indexOf("8") === 0) return "62" + digits;
    return digits;
  }

  function isValidIndonesianPhone(value) {
    var digits = String(value || "").replace(/\D/g, "");
    if (digits.indexOf("62") === 0) digits = "0" + digits.slice(2);
    else if (digits.indexOf("8") === 0) digits = "0" + digits;
    return /^08[1-9][0-9]{7,11}$/.test(digits);
  }

  function applyProductName() {
    document.querySelectorAll("[data-product-name]").forEach(function (element) {
      element.textContent = PRODUCT_NAME;
    });
    document.title = document.title.replace(/NamaProduk/g, PRODUCT_NAME);
    document.querySelectorAll('meta[name="description"]').forEach(function (element) {
      element.content = element.content.replace(/NamaProduk/g, PRODUCT_NAME);
    });
  }

  function setPageBrand(name, title, ariaLabel) {
    document.querySelectorAll("[data-page-brand]").forEach(function (element) {
      element.textContent = name;
      if (ariaLabel && element.tagName === "A") {
        element.setAttribute("aria-label", ariaLabel);
      }
    });
    document.querySelectorAll("[data-brand-mark]").forEach(function (element) {
      if (element.querySelector("img")) return;
      element.textContent = String(name).trim().charAt(0).toUpperCase();
    });
    if (title) document.title = title;
  }

  function toast(message, type) {
    var wrap = document.getElementById("toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "toast-wrap";
      wrap.className = "toast-wrap";
      wrap.setAttribute("aria-live", "polite");
      document.body.appendChild(wrap);
    }
    var item = document.createElement("div");
    item.className = "toast" + (type ? " is-" + type : "");
    item.setAttribute("role", "status");
    item.textContent = message;
    wrap.appendChild(item);
    window.setTimeout(function () {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, 4200);
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    var temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
  }

  global.NamaProdukUI = {
    PRODUCT_NAME: PRODUCT_NAME,
    escapeHtml: escapeHtml,
    formatRupiah: formatRupiah,
    formatDuration: formatDuration,
    formatTanggal: formatTanggal,
    getJakartaDate: getJakartaDate,
    getJakartaMinutes: getJakartaMinutes,
    phoneToWhatsApp: phoneToWhatsApp,
    isValidIndonesianPhone: isValidIndonesianPhone,
    applyProductName: applyProductName,
    setPageBrand: setPageBrand,
    getMitraVisuals: getMitraVisuals,
    toast: toast,
    copyText: copyText,
  };
})(window);
