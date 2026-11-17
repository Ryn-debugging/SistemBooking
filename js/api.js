(function (global) {
  "use strict";

  var PRODUCT_NAME = "BookingYukk!";

  function client() {
    if (!global.NamaProdukSupabase) {
      throw new Error("Koneksi ke server belum siap. Periksa internet Anda lalu muat ulang halaman.");
    }
    return global.NamaProdukSupabase;
  }

  function publicClient() {
    return global.NamaProdukPublicSupabase || client();
  }

  function friendlyError(error) {
    if (!error) return "Terjadi gangguan. Silakan coba lagi.";
    var msg = String(error.message || error.error_description || "");
    var code = String(error.code || "");
    var lower = msg.toLowerCase();

    if (lower.indexOf("failed to fetch") !== -1 || lower.indexOf("network") !== -1 || lower.indexOf("fetch") !== -1 && lower.indexOf("error") !== -1) {
      return "Tidak bisa terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.";
    }
    if (lower.indexOf("invalid login credentials") !== -1) {
      return "Email atau kata sandi salah. Silakan periksa kembali.";
    }
    if (lower.indexOf("email not confirmed") !== -1) {
      return "Email akun ini belum dikonfirmasi. Hubungi admin platform.";
    }
    if (lower.indexOf("too many requests") !== -1 || code === "429") {
      return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
    }
    if (code === "23505") {
      return "Data ini sudah digunakan. Silakan pakai nama atau kode lain.";
    }
    if (code === "23503") {
      return "Data ini masih dipakai oleh pesanan pelanggan sehingga tidak bisa dihapus.";
    }
    if (code === "42501" || lower.indexOf("permission denied") !== -1) {
      return "Anda tidak memiliki izin atau sesi masuk sudah berakhir. Silakan masuk kembali.";
    }
    return msg || "Permintaan ke server gagal. Silakan coba lagi.";
  }

  function throwIfError(result) {
    if (result && result.error) {
      throw new Error(friendlyError(result.error));
    }
    return result.data;
  }

  function toTime(value) {
    return String(value || "").slice(0, 5);
  }

  function minutes(time) {
    var parts = toTime(time).split(":").map(Number);
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  }

  function timeFromMinutes(value) {
    return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
  }

  function dateInJakarta() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }

  function mapMitra(row) {
    if (!row) return null;
    return {
      id: row.id,
      slug: row.slug,
      nama: row.nama,
      kategori: row.kategori,
      alamat: row.alamat,
      telepon: row.telepon || "",
      jamMulai: toTime(row.jam_mulai || "09:00"),
      jamSelesai: toTime(row.jam_selesai || "17:00"),
    };
  }

  function mapLayanan(row) {
    return {
      id: row.id,
      mitraId: row.mitra_id,
      nama: row.nama,
      durasi: Number(row.durasi || 30),
      harga: Number(row.harga || 0),
    };
  }

  function mapJadwal(row) {
    return {
      hari: Number(row.hari),
      buka: Boolean(row.buka),
      jamMulai: toTime(row.jam_mulai),
      jamSelesai: toTime(row.jam_selesai),
      istirahatMulai: toTime(row.istirahat_mulai),
      istirahatSelesai: toTime(row.istirahat_selesai),
    };
  }

  function mapBooking(row) {
    var relatedService = Array.isArray(row.layanan) ? row.layanan[0] : row.layanan;
    return {
      id: row.id,
      kode: row.kode,
      mitraId: row.mitra_id,
      layananId: row.layanan_id,
      layananNama: relatedService ? relatedService.nama : "Layanan",
      durasi: Number(row.durasi_menit || (relatedService ? relatedService.durasi : 30)),
      jumlahOrang: Number(row.jumlah_orang || 1),
      hargaLayanan: Number(relatedService ? relatedService.harga : 0),
      tanggal: row.tanggal,
      dibuatPada: row.dibuat_pada,
      jamMulai: toTime(row.jam_mulai),
      jamSelesai: toTime(row.jam_selesai),
      nama: row.nama,
      telepon: row.telepon,
      status: row.status,
    };
  }

  var api = {
    PRODUCT_NAME: PRODUCT_NAME,

    async listMitra() {
      var result = await publicClient()
        .from("mitra")
        .select("id, slug, nama, kategori, alamat")
        .eq("is_active", true)
        .order("nama");
      return throwIfError(result);
    },

    async listMitraDirektori() {
      var result = await publicClient()
        .from("mitra")
        .select("id, slug, nama, kategori, alamat, jam_mulai, jam_selesai, layanan(id, mitra_id, nama, durasi, harga), jadwal_mingguan(hari, buka, jam_mulai, jam_selesai, istirahat_mulai, istirahat_selesai)")
        .eq("is_active", true)
        .order("nama");
      var rows = throwIfError(result) || [];
      return rows.map(function (row) {
        var layanan = (row.layanan || []).map(mapLayanan).sort(function (a, b) {
          return a.harga - b.harga || a.nama.localeCompare(b.nama, "id");
        });
        var jadwal = (row.jadwal_mingguan || []).map(mapJadwal).sort(function (a, b) {
          return a.hari - b.hari;
        });
        return {
          id: row.id,
          slug: row.slug,
          nama: row.nama,
          kategori: row.kategori,
          alamat: row.alamat,
          jamMulai: toTime(row.jam_mulai || "09:00"),
          jamSelesai: toTime(row.jam_selesai || "17:00"),
          layanan: layanan,
          jadwal: jadwal,
        };
      });
    },

    async getMitraBySlug(slug) {
      var result = await publicClient()
        .from("mitra")
        .select("id, slug, nama, kategori, alamat, jam_mulai, jam_selesai")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();
      var profile = throwIfError(result);
      if (!profile) return null;
      var mitra = mapMitra(profile);
      try {
        mitra.telepon = (await api.getMitraPublicContact(slug)) || "";
      } catch (e) {
        mitra.telepon = "";
      }
      return mitra;
    },

    async getMitraPublicContact(slug) {
      var result = await publicClient().rpc("get_mitra_public_contact", {
        p_slug: slug,
      });
      return throwIfError(result);
    },

    async listLayanan(mitraId, useAuth) {
      var db = useAuth ? client() : publicClient();
      var result = await db
        .from("layanan")
        .select("id, mitra_id, nama, durasi, harga")
        .eq("mitra_id", mitraId)
        .order("harga", { ascending: true })
        .order("nama", { ascending: true });
      return throwIfError(result).map(mapLayanan);
    },

    async listBooking(mitraId, tanggal) {
      var query = client()
        .from("booking")
        .select("id, kode, mitra_id, layanan_id, nama, telepon, tanggal, jam_mulai, jam_selesai, status, jumlah_orang, durasi_menit, dibuat_pada, layanan ( nama, durasi, harga )")
        .eq("mitra_id", mitraId)
        .order("dibuat_pada", { ascending: false });
      if (tanggal) query = query.eq("tanggal", tanggal);
      return throwIfError(await query).map(mapBooking);
    },

    subscribeDashboardRealtime(mitraId, onChange, onStatus) {
      var channel = client().channel("mitra-dashboard-" + mitraId);
      ["booking", "penutupan_jadwal", "jadwal_mingguan", "layanan"].forEach(function (table) {
        channel.on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: table,
            filter: "mitra_id=eq." + mitraId,
          },
          onChange,
        );
      });
      channel.subscribe(onStatus);
      return channel;
    },

    async unsubscribeDashboardRealtime(channel) {
      if (channel) {
        try { await client().removeChannel(channel); } catch (e) {}
      }
    },

    async getSlotTersedia(mitraId, layananId, tanggal, jumlahOrang) {
      var result = await publicClient().rpc("get_slot_tersedia", {
        p_mitra_id: mitraId,
        p_layanan_id: layananId,
        p_tanggal: tanggal,
        p_jumlah_orang: Number(jumlahOrang) || 1,
      });
      return throwIfError(result).map(function (slot) {
        return {
          jamMulai: toTime(slot.jam_mulai),
          jamSelesai: toTime(slot.jam_selesai),
          status: slot.status,
          tersedia: slot.tersedia,
        };
      });
    },

    async buatBooking(input) {
      var result = await publicClient().rpc("create_booking", {
        p_mitra_id: input.mitraId,
        p_layanan_id: input.layananId,
        p_tanggal: input.tanggal,
        p_jam_mulai: input.jamMulai,
        p_nama: String(input.nama || "").trim(),
        p_telepon: input.telepon,
        p_jumlah_orang: Number(input.jumlahOrang) || 1,
      });
      var rows = throwIfError(result);
      var row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) {
        throw new Error("Pesanan tidak dapat diproses. Silakan coba lagi.");
      }
      return {
        id: row.booking_id,
        kode: row.kode,
        tanggal: row.tanggal,
        jamMulai: toTime(row.jam_mulai),
        jamSelesai: toTime(row.jam_selesai),
        status: row.status,
        jumlahOrang: Number(row.jumlah_orang || 1),
      };
    },

    async updateStatusBooking(id, status) {
      if (["menunggu", "diterima", "dibatalkan"].indexOf(status) === -1) {
        throw new Error("Status booking tidak valid.");
      }
      var result = await client()
        .from("booking")
        .update({ status: status })
        .eq("id", id)
        .select("id, status")
        .single();
      return throwIfError(result);
    },

    async tutupJam(mitraId, tanggal, jamMulai, jamSelesai) {
      var result = await client().rpc("tutup_jam", {
        p_mitra_id: mitraId,
        p_tanggal: tanggal,
        p_jam_mulai: jamMulai,
        p_jam_selesai: jamSelesai,
      });
      throwIfError(result);
    },

    async bukaJam(mitraId, tanggal, jamMulai, jamSelesai) {
      var result = await client().rpc("buka_jam", {
        p_mitra_id: mitraId,
        p_tanggal: tanggal,
        p_jam_mulai: jamMulai,
        p_jam_selesai: jamSelesai,
      });
      throwIfError(result);
    },

    async tambahLayanan(mitraId, input) {
      var nama = String(input.nama || "").trim();
      var durasi = Number(input.durasi);
      var harga = Number(input.harga);
      if (nama.length < 2 || nama.length > 80) {
        throw new Error("Nama layanan harus 2 sampai 80 huruf.");
      }
      if (!Number.isInteger(durasi) || durasi < 30 || durasi > 480 || durasi % 30 !== 0) {
        throw new Error("Lama layanan harus kelipatan 30 menit (30–480 menit).");
      }
      if (!Number.isFinite(harga) || harga < 0) {
        throw new Error("Harga layanan tidak boleh kurang dari 0.");
      }
      var result = await client()
        .from("layanan")
        .insert({
          mitra_id: mitraId,
          nama: nama,
          durasi: durasi,
          harga: Math.round(harga),
        })
        .select("id, mitra_id, nama, durasi, harga")
        .single();
      return mapLayanan(throwIfError(result));
    },

    async ubahLayanan(id, input) {
      var nama = String(input.nama || "").trim();
      var durasi = Number(input.durasi);
      var harga = Number(input.harga);
      if (nama.length < 2 || nama.length > 80) {
        throw new Error("Nama layanan harus 2 sampai 80 huruf.");
      }
      if (!Number.isInteger(durasi) || durasi < 30 || durasi > 480 || durasi % 30 !== 0) {
        throw new Error("Lama layanan harus kelipatan 30 menit (30–480 menit).");
      }
      if (!Number.isFinite(harga) || harga < 0) {
        throw new Error("Harga layanan tidak boleh kurang dari 0.");
      }
      var result = await client()
        .from("layanan")
        .update({
          nama: nama,
          durasi: durasi,
          harga: Math.round(harga),
        })
        .eq("id", id)
        .select("id, mitra_id, nama, durasi, harga")
        .single();
      return mapLayanan(throwIfError(result));
    },

    async hapusLayanan(id) {
      var result = await client().from("layanan").delete().eq("id", id);
      throwIfError(result);
    },

    async loginMitra(email, password) {
      var trimmedEmail = String(email || "").trim();
      if (!trimmedEmail || !password) {
        throw new Error("Isi email dan kata sandi terlebih dahulu.");
      }
      var result = await client().auth.signInWithPassword({
        email: trimmedEmail,
        password: password,
      });
      var authData = throwIfError(result);
      var profileResult = await client()
        .from("mitra")
        .select("id, slug, nama, kategori, alamat, telepon, jam_mulai, jam_selesai, auth_user_id")
        .eq("auth_user_id", authData.user.id)
        .maybeSingle();
      var profile = throwIfError(profileResult);
      if (!profile) {
        await client().auth.signOut();
        throw new Error("Akun ini belum terhubung dengan data usaha mitra. Hubungi admin platform.");
      }
      return mapMitra(profile);
    },

    async loginAdmin(email, password) {
      var trimmed = String(email || "").trim();
      if (!trimmed || !password) {
        throw new Error("Isi email dan kata sandi terlebih dahulu.");
      }
      var result = await client().auth.signInWithPassword({
        email: trimmed,
        password: password,
      });
      var authData = throwIfError(result);
      var check = await client().rpc("is_platform_admin");
      var isAdmin = throwIfError(check);
      if (!isAdmin) {
        await client().auth.signOut();
        throw new Error("Akun ini belum terdaftar sebagai pengelola platform.");
      }
      return authData;
    },

    async logoutMitra() {
      var result = await client().auth.signOut();
      if (result && result.error) throw new Error(friendlyError(result.error));
    },

    async logoutAdmin() {
      var result = await client().auth.signOut();
      if (result && result.error) throw new Error(friendlyError(result.error));
    },

    async getSesiMitra() {
      var authResult = await client().auth.getSession();
      if (authResult.error || !authResult.data.session || !authResult.data.session.user) {
        return null;
      }
      var profileResult = await client()
        .from("mitra")
        .select("id, slug, nama, kategori, alamat, telepon, jam_mulai, jam_selesai, auth_user_id")
        .eq("auth_user_id", authResult.data.session.user.id)
        .maybeSingle();
      var profile = throwIfError(profileResult);
      return profile ? mapMitra(profile) : null;
    },

    async getSesiAdmin() {
      var authResult = await client().auth.getSession();
      if (authResult.error || !authResult.data.session) return null;
      var result = await client().rpc("is_platform_admin");
      if (result.error || !result.data) return null;
      return authResult.data.session.user;
    },

    async listMitraAdmin() {
      var result = await client().rpc("admin_list_mitra");
      return throwIfError(result);
    },

    async getKontakWhatsAppAdmin() {
      var result = await client().rpc("get_platform_contact_whatsapp");
      return throwIfError(result) || "";
    },

    async simpanKontakWhatsAppAdmin(phone) {
      var normalizedPhone = String(phone || "").replace(/\D/g, "");
      if (normalizedPhone.indexOf("0") === 0) {
        normalizedPhone = "62" + normalizedPhone.slice(1);
      }
      if (!/^[0-9]{10,15}$/.test(normalizedPhone)) {
        throw new Error("Nomor WhatsApp admin harus berisi 10 sampai 15 digit (misal: 6281234567890).");
      }
      var result = await client().rpc("set_platform_contact_whatsapp", {
        p_phone: normalizedPhone,
      });
      throwIfError(result);
    },

    async simpanNomorWhatsAppMitra(mitraId, phone) {
      var normalizedPhone = String(phone || "").replace(/\D/g, "");
      if (normalizedPhone.indexOf("0") === 0) {
        normalizedPhone = "62" + normalizedPhone.slice(1);
      }
      if (!/^[0-9]{10,15}$/.test(normalizedPhone)) {
        throw new Error("Nomor WhatsApp usaha harus berisi 10 sampai 15 digit.");
      }
      var result = await client().rpc("admin_update_mitra_whatsapp", {
        p_mitra_id: mitraId,
        p_phone: normalizedPhone,
      });
      throwIfError(result);
    },

    async adminTambahMitra(input) {
      var result = await client().rpc("admin_create_mitra", {
        p_slug: input.slug,
        p_nama: input.nama,
        p_kategori: input.kategori,
        p_alamat: input.alamat,
        p_telepon: input.telepon,
        p_email_pemilik: input.emailPemilik,
        p_jadwal: input.jadwal,
        p_layanan: input.layanan,
      });
      var rows = throwIfError(result);
      if (!rows || !rows.length) throw new Error("Usaha belum berhasil dibuat.");
      return rows[0];
    },

    async getJadwalMingguan(mitraId) {
      var result = await publicClient().rpc("get_jadwal_operasional", {
        p_mitra_id: mitraId,
      });
      return throwIfError(result).map(mapJadwal);
    },

    async simpanJadwalMingguan(mitraId, jadwal) {
      var result = await client().rpc("save_jadwal_mingguan", {
        p_mitra_id: mitraId,
        p_jadwal: jadwal,
      });
      throwIfError(result);
    },

    async getRingkasan(mitraId, tanggal) {
      var bookings = await api.listBooking(mitraId, tanggal);
      var schedule = await api.getJadwalHarian(mitraId, tanggal);
      return {
        booking: bookings.length,
        menunggu: bookings.filter(function (item) { return item.status === "menunggu"; }).length,
        slotKosong: schedule.filter(function (slot) { return slot.status === "kosong"; }).length,
      };
    },

    async getJadwalHarian(mitraId, tanggal) {
      var weekly = await api.getJadwalMingguan(mitraId);
      var weekday = new Date(tanggal + "T12:00:00Z").getUTCDay();
      var daily = weekly.find(function (item) {
        return item.hari === weekday;
      });
      if (!daily || !daily.buka) return [];

      var bookingResult = await client()
        .from("booking")
        .select("kode, tanggal, jam_mulai, jam_selesai, status, jumlah_orang")
        .eq("mitra_id", mitraId)
        .eq("tanggal", tanggal)
        .neq("status", "dibatalkan");
      var bookings = throwIfError(bookingResult);

      var closureResult = await client()
        .from("penutupan_jadwal")
        .select("jam_mulai, jam_selesai")
        .eq("mitra_id", mitraId)
        .eq("tanggal", tanggal);
      var closures = throwIfError(closureResult);

      var today = dateInJakarta();
      var nowFormatted = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date());
      var nowParts = nowFormatted.split(":").map(Number);
      var currentMinutes = (nowParts[0] || 0) * 60 + (nowParts[1] || 0);
      var pastDate = tanggal < today;
      var slots = [];

      for (var start = minutes(daily.jamMulai); start < minutes(daily.jamSelesai); start += 30) {
        var end = Math.min(start + 30, minutes(daily.jamSelesai));
        var booking = bookings.find(function (item) {
          return start < minutes(item.jam_selesai) && end > minutes(item.jam_mulai);
        });
        var breakTime = daily.istirahatMulai &&
          start < minutes(daily.istirahatSelesai) &&
          end > minutes(daily.istirahatMulai);
        var closed = closures.some(function (item) {
          return start < minutes(item.jam_selesai) && end > minutes(item.jam_mulai);
        });
        var isPast = pastDate || (tanggal === today && start <= currentMinutes);
        slots.push({
          jamMulai: timeFromMinutes(start),
          jamSelesai: timeFromMinutes(end),
          status: booking ? "terisi" : breakTime ? "istirahat" : closed ? "ditutup" : isPast ? "lewat" : "kosong",
          bookingKode: booking ? booking.kode : null,
          jumlahOrang: Number(booking ? booking.jumlah_orang : 0),
        });
      }
      return slots;
    },
  };

  global.NamaProdukAPI = api;
})(window);
