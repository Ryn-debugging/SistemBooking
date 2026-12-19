# BookingYukk! — Sistem Booking Usaha Lokal untuk umkm


Web booking statis berbasis HTML, CSS, dan JavaScript vanilla dengan backend **Supabase** (PostgreSQL, Auth, RLS, dan Realtime) serta siap dideploy langsung ke **Vercel** tanpa proses build.

Tampilan dirancang dengan tema **biru–hitam** berkontras tinggi, huruf besar (`18px`), tombol lebar (`≥ 52px`), dan bahasa Indonesia yang sederhana agar mudah dipahami oleh semua kalangan, termasuk pengguna lanjut usia.

---

## Menjalankan Secara Lokal

1. Jalankan server statis dari folder proyek ini (misal **VS Code Live Server**, `npx serve .`, atau `python3 -m http.server 4173`).
2. Buka `http://localhost:4173/index.html` di browser yang terhubung internet (dibutuhkan untuk memuat `@supabase/supabase-js` dari CDN dan tersambung ke Supabase).
3. Hindari membuka file langsung via `file://` karena Supabase Auth memerlukan origin HTTP/HTTPS yang valid.

---

## Persiapan Deploy ke Supabase

Jalankan file SQL di folder `supabase/` melalui **Supabase → SQL Editor** sesuai urutan berikut (pastikan tabel dasar `mitra`, `layanan`, `booking`, `penutupan_jadwal` sudah ada):

1. `supabase/booking-access.sql` — RLS dasar, pengecekan slot, dan pembuatan booking terproteksi.
2. `supabase/tenant-scheduling.sql` — admin platform, jadwal buka/istirahat mingguan per hari, dan pemesanan rombongan (1–12 orang).
3. `supabase/platform-contact.sql` — nomor WhatsApp bantuan admin platform dan pengelolaan nomor WhatsApp mitra.
4. `supabase/dashboard-realtime.sql` — kolom `dibuat_pada` dan publikasi `supabase_realtime`.
5. `supabase/security-hardening.sql` — membatasi akses baca langsung kolom `mitra.telepon` dan menyalurkannya lewat RPC `get_mitra_public_contact()`.
6. **`supabase/deploy-fixes.sql`** — perbaikan kesiapan produksi (wajib dijalankan sebelum deploy):
   - Index unik dan awalan kode pesanan `BY-` yang aman dari bentrok.
   - Sinkronisasi otomatis `mitra.jam_mulai`/`jam_selesai` setiap kali `save_jadwal_mingguan()` dijalankan.
   - Fleksibilitas `tutup_jam()` untuk slot terakhir di jam tutup non-kelipatan 30 menit.
   - Akses baca terproteksi bagi pengguna terautentikasi untuk katalog publik (`layanan`, `jadwal_mingguan`, dan `list_mitra_publik()`) tanpa membuka isolasi antar-mitra pada tabel `mitra`.
7. Buat akun admin di **Supabase → Authentication → Users**, sesuaikan email pada `supabase/register-platform-admin.sql`, lalu jalankan di SQL Editor.
8. Setelah deploy ke Vercel, tambahkan domain produksi Vercel (misal `https://nama-proyek.vercel.app`) ke **Supabase → Authentication → URL Configuration** (`Site URL` dan `Redirect URLs`).

> **Catatan Keamanan:** File `js/supabase-client.js` hanya boleh berisi Project URL dan **Publishable key**. Jangan pernah menaruh `service_role` key atau password database di kode frontend.

---

## Persiapan Deploy ke Vercel

Proyek ini sudah dilengkapi `vercel.json` dan `.gitignore`:

- Hubungkan repository GitHub ke Vercel (**Add New Project → Import Git Repository**).
- Pengaturan build otomatis terbaca dari `vercel.json` (`framework: null`, `buildCommand: ""`, `outputDirectory: "."`).
- Rute singkat seperti `/admin`, `/mitra`, `/login`, `/dashboard`, dan `/booking` otomatis diarahkan ke file `.html` yang tepat, dan halaman `/mitra/*` serta `/admin/*` dilindungi header `X-Robots-Tag: noindex, nofollow`.

---

## Alur Halaman Utama

- **`index.html`** — Beranda direktori usaha aktif langsung dari Supabase (`Sedang buka sekarang` dihitung real-time berdasarkan zona waktu `Asia/Jakarta` dan `jadwal_mingguan`), pencarian layanan/alamat, filter kategori & harga & jam buka, panduan 3 langkah, contoh ulasan ilustrasi, Tanya Jawab, serta tautan langsung ke tiap usaha.
- **`booking.html?mitra=<slug>`** — Halaman pemesanan 3 langkah tanpa login:
  1. Pilih layanan (menampilkan durasi dan harga).
  2. Pilih jumlah orang (tombol `−`/`+`, 1–12 orang dilayani berurutan), tanggal (14 hari ke depan dengan penanda hari tutup), dan jam kosong.
  3. Isi nama & nomor WhatsApp aktif, tinjau ringkasan biaya, lalu kirim pesanan. Mendapat kode pesanan (`BY-...`) beserta tombol salin kode dan tombol konfirmasi ke WhatsApp tempat.
- **`mitra/login.html` & `mitra/dashboard.html`** — Login pemilik usaha menggunakan Supabase Auth. Dashboard menampilkan 4 kartu **Informasi Hari Ini**, pembaruan otomatis via Supabase Realtime, 5 tab (**Ringkasan**, **Daftar Pesanan**, **Jadwal & Jam Buka**, **Pelanggan**, **Layanan & Harga**), serta tombol bantuan WhatsApp admin platform.
- **`admin/index.html`** — Portal pengelola platform untuk mengatur nomor WhatsApp bantuan admin, mendaftarkan usaha baru yang terhubung ke akun Supabase Auth pemilik, menyalin link booking usaha, dan memperbarui nomor WhatsApp mitra.

---

## Struktur File

- `index.html`, `booking.html`, `404.html` — halaman publik dan halaman kesalahan.
- `mitra/login.html`, `mitra/dashboard.html` — portal autentikasi dan pengelolaan usaha mitra.
- `admin/index.html` — portal pengelola platform.
- `admin.html`, `login.html`, `dashboard.html`, `mitra.html`, `mitra/index.html` — pengalih URL kompatibilitas.
- `css/app.css` — seluruh sistem desain tema biru–hitam.
- `js/supabase-client.js` — inisialisasi klien Supabase (termasuk klien anonim terisolasi untuk katalog publik).
- `js/api.js` — lapisan akses Supabase (RPC, query, auth, realtime, terjemahan pesan galat).
- `js/utils.js` — format Rupiah/durasi/tanggal `Asia/Jakarta`, validasi nomor WhatsApp, toast, dan salin teks.
- `js/home.js`, `js/booking.js`, `js/login.js`, `js/dashboard.js`, `js/admin.js` — logika interaksi tiap halaman.
- `supabase/*.sql` — seluruh skrip migrasi database dan RLS Supabase.
- `vercel.json`, `.gitignore` — konfigurasi deploy statis Vercel dan pengabaian folder lokal.
