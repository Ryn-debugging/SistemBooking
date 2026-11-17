(function (global) {
  "use strict";

  var SUPABASE_URL = "https://smbyoqohqnnikrzsyyzr.supabase.co";
  var SUPABASE_KEY = "sb_publishable_sxVQaG_5Y2dAPzZ7yYcuBw_DZiBLzLE";

  if (global.supabase && typeof global.supabase.createClient === "function") {
    // Publishable key aman untuk browser; keamanan data tetap dijaga oleh RLS Supabase.
    global.NamaProdukSupabase = global.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    // Klien anonim khusus halaman publik agar pemilik/admin yang sedang login
    // tetap bisa melihat direktori & halaman booking semua mitra aktif tanpa terblokir RLS.
    var memoryStorage = {
      getItem: function () { return null; },
      setItem: function () {},
      removeItem: function () {},
    };
    global.NamaProdukPublicSupabase = global.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        storageKey: "bookingyukk-public-anon",
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storage: memoryStorage,
      },
    });
  } else {
    global.NamaProdukSupabase = null;
    global.NamaProdukPublicSupabase = null;
  }
})(window);
