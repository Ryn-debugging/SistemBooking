(function () {
  "use strict";

  var api = window.NamaProdukAPI;
  var ui = window.NamaProdukUI;

  document.addEventListener("DOMContentLoaded", async function () {
    ui.applyProductName();
    var error = document.getElementById("login-error");
    var form = document.getElementById("login-form");
    var submitBtn = document.getElementById("login-submit");
    var toggleBtn = document.getElementById("toggle-password");
    var passwordInput = document.getElementById("password");

    if (toggleBtn && passwordInput) {
      toggleBtn.addEventListener("click", function () {
        var show = passwordInput.type === "password";
        passwordInput.type = show ? "text" : "password";
        toggleBtn.textContent = show ? "Sembunyikan" : "Lihat";
        toggleBtn.setAttribute("aria-pressed", String(show));
      });
    }

    try {
      var existing = await api.getSesiMitra();
      if (existing) {
        window.location.replace("dashboard.html");
        return;
      }
    } catch (sessionError) {
      error.textContent = sessionError.message || "Sesi belum dapat diperiksa. Silakan coba lagi.";
      error.hidden = false;
    }

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      error.hidden = true;
      submitBtn.disabled = true;
      submitBtn.textContent = "Sedang masuk…";

      try {
        await api.loginMitra(
          document.getElementById("email").value,
          passwordInput.value,
        );
        window.location.href = "dashboard.html";
      } catch (loginError) {
        error.textContent = loginError.message || "Email atau kata sandi belum cocok.";
        error.hidden = false;
        submitBtn.disabled = false;
        submitBtn.textContent = "Masuk ke Dashboard";
      }
    });
  });
})();
