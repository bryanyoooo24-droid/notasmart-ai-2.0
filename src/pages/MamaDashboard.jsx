
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import UploadReceipt from "../components/UploadReceipt";

// =================================
// PENGATURAN TANGGAL
// =================================

function getJakartaDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = {};
  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return `${values.year}-${values.month}-${values.day}`;
}

function formatDate(date) {
  if (!date) return "-";

  const parsed = new Date(`${date}T12:00:00+07:00`);

  return parsed.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

// Format tanggal nota menjadi DD/MM/YYYY
function formatReceiptDate(dateString) {
  if (!dateString) return "-";

  const datePart = String(dateString).split("T")[0];

  // Jika sudah dalam format DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(datePart)) {
    return datePart;
  }

  const [year, month, day] = datePart.split("-");

  if (!year || !month || !day) return dateString;

  return `${day}/${month}/${year}`;
}

// Konversi DD/MM/YYYY menjadi YYYY-MM-DD
function toDatabaseDate(value) {
  const input = String(value || "").trim();

  if (!input) {
    return { valid: true, value: null };
  }

  const match = input.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);

  if (!match) {
    return {
      valid: false,
      message: "Format tanggal harus DD/MM/YYYY. Contoh: 24/12/2026.",
    };
  }

  const [, day, month, year] = match;

  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day)
  );

  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return {
      valid: false,
      message: "Tanggal tidak valid. Silakan periksa kembali.",
    };
  }

  return {
    valid: true,
    value: `${year}-${month}-${day}`,
  };
}

function formatUploadDate(date) {
  if (!date) return "-";

  return new Date(date).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getUploadDate(receipt) {
  if (!receipt.created_at) return "";
  return getJakartaDate(new Date(receipt.created_at));
}

// =================================
// FORM EDIT
// =================================

const initialForm = {
  receipt_prefix: "",
  receipt_number: "",
  receipt_date: "",
  payment_code: "",
  payment_method: "unknown",
  description: "",
  is_cancelled: false,
  review_status: "pending",
};

export default function MamaDashboard({ profile }) {
  const today = getJakartaDate();

  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // PENCARIAN
  const [todaySearch, setTodaySearch] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [archiveSearch, setArchiveSearch] = useState("");

  // RIWAYAT
  const [historyDate, setHistoryDate] = useState(today);

  // EDIT NOTA
  const [editingReceipt, setEditingReceipt] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageLoading, setImageLoading] = useState(false);

  // =================================
  // MEMUAT DATA NOTA
  // =================================

  async function loadReceipts() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("receipts")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
    } else {
      setReceipts(data || []);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadReceipts();
  }, []);

  // =================================
  // PEMISAHAN NOTA
  // =================================

  const activeReceipts = useMemo(() => {
    return receipts.filter((r) => !r.archived_at);
  }, [receipts]);

  const archivedReceipts = useMemo(() => {
    return receipts.filter((r) => Boolean(r.archived_at));
  }, [receipts]);

  // =================================
  // NOTA HARI INI
  // =================================

  const todayReceipts = useMemo(() => {
    return activeReceipts.filter(
      (r) => getUploadDate(r) === today
    );
  }, [activeReceipts, today]);

  const filteredTodayReceipts = useMemo(() => {
    const keyword = todaySearch.toLowerCase().trim();

    if (!keyword) return todayReceipts;

    return todayReceipts.filter((r) =>
      [
        r.receipt_prefix,
        r.receipt_number,
        r.receipt_date,
        r.payment_code,
        r.payment_method,
        r.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(keyword)
    );
  }, [todayReceipts, todaySearch]);

  // =================================
  // RIWAYAT NOTA
  // =================================

  const historyReceipts = useMemo(() => {
    return activeReceipts.filter(
      (r) => getUploadDate(r) === historyDate
    );
  }, [activeReceipts, historyDate]);

  const filteredHistoryReceipts = useMemo(() => {
    const keyword = historySearch.toLowerCase().trim();

    if (!keyword) return historyReceipts;

    return historyReceipts.filter((r) =>
      [
        r.receipt_prefix,
        r.receipt_number,
        r.receipt_date,
        r.payment_code,
        r.payment_method,
        r.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(keyword)
    );
  }, [historyReceipts, historySearch]);

  // =================================
  // PENCARIAN ARSIP
  // =================================

  const filteredArchivedReceipts = useMemo(() => {
    const keyword = archiveSearch.toLowerCase().trim();

    if (!keyword) return archivedReceipts;

    return archivedReceipts.filter((r) =>
      [
        r.receipt_prefix,
        r.receipt_number,
        r.receipt_date,
        r.payment_code,
        r.payment_method,
        r.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(keyword)
    );
  }, [archivedReceipts, archiveSearch]);

  // =================================
  // STATISTIK HARI INI
  // =================================

  const todayWaiting = todayReceipts.filter(
    (r) => r.review_status === "pending"
  ).length;

  const todayNeedsReview = todayReceipts.filter(
    (r) => r.review_status === "needs_review"
  ).length;

  const todayCancelled = todayReceipts.filter(
    (r) => r.is_cancelled
  ).length;

  // =================================
  // DETEKSI NOMOR NOTA HILANG
  // =================================

  const missingNumbers = useMemo(() => {
    const prefixGroups = {};

    receipts.forEach((receipt) => {
      const prefix = receipt.receipt_prefix || "LAINNYA";
      const number = Number(receipt.receipt_number);

      if (!Number.isInteger(number) || number < 0) return;

      if (!prefixGroups[prefix]) {
        prefixGroups[prefix] = new Set();
      }

      prefixGroups[prefix].add(number);
    });

    const missing = [];

    Object.entries(prefixGroups).forEach(([prefix, numbers]) => {
      const sorted = [...numbers].sort((a, b) => a - b);

      if (sorted.length < 2) return;

      const smallest = sorted[0];
      const largest = sorted[sorted.length - 1];

      for (let number = smallest + 1; number < largest; number++) {
        if (!numbers.has(number)) {
          missing.push({
            prefix,
            number,
            formatted: `${prefix} ${String(number).padStart(5, "0")}`,
          });
        }
      }
    });

    return missing;
  }, [receipts]);

  // =================================
  // LOGOUT
  // =================================

  async function logout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      alert("Gagal logout: " + error.message);
      return;
    }

    window.location.replace("/");
  }

  // =================================
  // MEMBUKA EDIT NOTA
  // =================================

  async function openEditor(receipt) {
    setEditingReceipt(receipt);
    setEditError("");
    setImageUrl("");
    setImageLoading(false);

    setForm({
      receipt_prefix: receipt.receipt_prefix || "",
      receipt_number: receipt.receipt_number ?? "",
      receipt_date: formatReceiptDate(receipt.receipt_date) === "-"
        ? ""
        : formatReceiptDate(receipt.receipt_date),
      payment_code: receipt.payment_code || "",
      payment_method: receipt.payment_method || "unknown",
      description: receipt.description || "",
      is_cancelled: Boolean(receipt.is_cancelled),
      review_status: receipt.review_status || "pending",
    });

    if (receipt.image_path) {
      setImageLoading(true);

      const { data, error } = await supabase.storage
        .from("receipt-images")
        .createSignedUrl(receipt.image_path, 3600);

      if (error) {
        setEditError(
          "Foto tidak dapat dibuka: " + error.message
        );
      } else {
        setImageUrl(data?.signedUrl || "");
      }

      setImageLoading(false);
    }
  }

  // =================================
  // TUTUP EDIT
  // =================================

  function closeEditor() {
    if (saving) return;

    setEditingReceipt(null);
    setForm(initialForm);
    setEditError("");
    setImageUrl("");
  }

  // =================================
  // FORM CHANGE
  // =================================

  function handleFormChange(event) {
    const { name, value, type, checked } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  // =================================
  // SIMPAN EDIT
  // =================================

  async function saveReceipt(event) {
    event.preventDefault();

    if (!editingReceipt) return;

    if (
      !form.receipt_prefix.trim() ||
      String(form.receipt_number).trim() === ""
    ) {
      setEditError("Prefix dan nomor nota wajib diisi.");
      return;
    }

    const receiptNumber = Number(form.receipt_number);

    if (!Number.isInteger(receiptNumber) || receiptNumber < 0) {
      setEditError("Nomor nota harus berupa angka bulat yang valid.");
      return;
    }

    if (
      !["cash", "transfer", "unknown"].includes(form.payment_method)
    ) {
      setEditError("Metode pembayaran tidak valid.");
      return;
    }

    if (
      !["pending", "reviewed", "needs_review"].includes(form.review_status)
    ) {
      setEditError("Status pemeriksaan tidak valid.");
      return;
    }

    // Validasi tanggal nota
    const parsedDate = toDatabaseDate(form.receipt_date);

    if (!parsedDate.valid) {
      setEditError(parsedDate.message);
      return;
    }

    setSaving(true);
    setEditError("");

    const updatedData = {
      receipt_prefix: form.receipt_prefix.trim().toUpperCase(),
      receipt_number: receiptNumber,
      receipt_date: parsedDate.value,
      payment_code: form.payment_code.trim().toUpperCase() || null,
      payment_method: form.payment_method,
      description: form.description.trim() || null,
      is_cancelled: form.is_cancelled,
      review_status: form.review_status,
    };

    const { error } = await supabase
      .from("receipts")
      .update(updatedData)
      .eq("id", editingReceipt.id);

    if (error) {
      setEditError("Gagal menyimpan perubahan: " + error.message);
      setSaving(false);
      return;
    }

    await loadReceipts();

    setSaving(false);
    setEditingReceipt(null);
    setForm(initialForm);
    setImageUrl("");

    alert("Perubahan nota berhasil disimpan!");
  }

  // =================================
  // TABEL NOTA
  // =================================

  function ReceiptTable({ items, emptyMessage }) {
    if (items.length === 0) {
      return (
        <div className="ns-empty">
          {emptyMessage}
        </div>
      );
    }

    return (
      <div className="ns-table-scroll">
        <table className="ns-table">
          <thead>
            <tr>
              <th>Nomor Nota</th>
              <th>Tanggal Nota</th>
              <th>Kode Pembayaran</th>
              <th>Metode</th>
              <th>Keterangan</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>

          <tbody>
            {items.map((receipt) => (
              <tr key={receipt.id}>
                <td className="ns-receipt-number">
                  {receipt.receipt_prefix || "LAINNYA"}{" "}
                  {String(receipt.receipt_number ?? "-").padStart(5, "0")}
                </td>

                <td>{formatReceiptDate(receipt.receipt_date)}</td>

                <td>{receipt.payment_code || "-"}</td>

                <td>{receipt.payment_method || "-"}</td>

                <td>{receipt.description || "-"}</td>

                <td>
                  <span
                    className={
                      receipt.is_cancelled
                        ? "ns-status cancelled"
                        : receipt.review_status === "needs_review"
                          ? "ns-status cancelled"
                          : receipt.review_status === "pending"
                            ? "ns-status pending"
                            : "ns-status normal"
                    }
                  >
                    {receipt.is_cancelled
                      ? "Cancel"
                      : receipt.review_status === "needs_review"
                        ? "Perlu diperiksa"
                        : receipt.review_status === "pending"
                          ? "Menunggu"
                          : "Sudah diperiksa"}
                  </span>
                </td>

                <td>
                  <button
                    type="button"
                    className="ns-refresh-button"
                    onClick={() => openEditor(receipt)}
                  >
                    ✎ Lihat / Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // =================================
  // TAMPILAN DASHBOARD
  // =================================

  return (
    <div className="ns-layout">

      {/* SIDEBAR */}

      <aside className="ns-sidebar">
        <div className="ns-brand">
          <div className="ns-brand-logo">N</div>
          <div>
            <h2>NotaSmart</h2>
            <span>AI MANAGEMENT</span>
          </div>
        </div>

        <div className="ns-menu-label">MENU UTAMA</div>

        <nav className="ns-nav">
          <a href="#dashboard"><span>▦</span> Dashboard Hari Ini</a>
          <a href="#riwayat-nota"><span>▤</span> Riwayat Nota</a>
          <a href="#input-nota"><span>＋</span> Input Nota</a>
          <a href="#perlu-diperiksa"><span>◉</span> Perlu Diperiksa</a>
          <a href="#nomor-hilang"><span>⌕</span> Nomor Hilang</a>
          <a href="#arsip-nota"><span>▣</span> Arsip Nota</a>
        </nav>

        <div className="ns-sidebar-bottom">
          <div className="ns-profile-mini">
            <div className="ns-avatar ns-avatar-small">👩🏻</div>

            <div className="ns-profile-info">
              <strong>{profile?.full_name || "Mama"}</strong>
              <span>Administrator</span>
            </div>
          </div>

          <button
            type="button"
            className="ns-logout"
            onClick={logout}
          >
            ↪ Keluar dari akun
          </button>
        </div>
      </aside>

      {/* MAIN */}

      <main className="ns-main" id="dashboard">

        {/* TOPBAR */}

        <header className="ns-topbar">
          <div>
            <h1>Dashboard Harian</h1>
            <p>Ringkasan nota yang diunggah hari ini.</p>
          </div>

          <div className="ns-topbar-right">
            <span className="ns-admin-badge">● Admin</span>
            <div className="ns-avatar">👩🏻</div>
          </div>
        </header>

        {/* WELCOME */}

        <section className="ns-welcome">
          <div className="ns-welcome-text">
            <span className="ns-eyebrow">
              NOTASMART AI · ADMIN PANEL
            </span>

            <h2>
              Selamat datang, {profile?.full_name || "Mama"}! 👋
            </h2>

            <p>
              Berikut adalah ringkasan nota yang masuk hari ini.
              Untuk tanggal lain, buka menu Riwayat Nota.
            </p>

            <a href="#riwayat-nota" className="ns-primary-button">
              Lihat Riwayat Nota →
            </a>
          </div>

          <div className="ns-welcome-avatar">
            <div className="ns-avatar-circle">👩🏻</div>
            <div className="ns-avatar-decoration">✦</div>
          </div>
        </section>

        {/* STATISTIK HARI INI */}

        <section className="ns-section">
          <div className="ns-section-heading">
            <div>
              <h2>Ringkasan Hari Ini</h2>
              <p>{formatDate(today)}</p>
            </div>

            <button
              type="button"
              className="ns-refresh-button"
              onClick={loadReceipts}
              disabled={loading}
            >
              ↻ {loading ? "Memuat..." : "Refresh"}
            </button>
          </div>

          <div className="ns-stats-grid">
            <div className="ns-stat-card">
              <div className="ns-stat-icon blue">▤</div>
              <span>Nota Masuk Hari Ini</span>
              <strong>{todayReceipts.length}</strong>
              <small>Berdasarkan tanggal upload</small>
            </div>

            <div className="ns-stat-card">
              <div className="ns-stat-icon orange">◷</div>
              <span>Menunggu Verifikasi</span>
              <strong>{todayWaiting}</strong>
              <small>Nota hari ini</small>
            </div>

            <div className="ns-stat-card">
              <div className="ns-stat-icon red">!</div>
              <span>Perlu Diperiksa</span>
              <strong>{todayNeedsReview}</strong>
              <small>Nota hari ini</small>
            </div>

            <div className="ns-stat-card">
              <div className="ns-stat-icon red">⊗</div>
              <span>Nota Cancel</span>
              <strong>{todayCancelled}</strong>
              <small>Nota hari ini</small>
            </div>

            <div className="ns-stat-card">
              <div className="ns-stat-icon purple">▣</div>
              <span>Total Nota Aktif</span>
              <strong>{activeReceipts.length}</strong>
              <small>Semua tanggal</small>
            </div>

            <div className="ns-stat-card">
              <div className="ns-stat-icon purple">▤</div>
              <span>Total Arsip</span>
              <strong>{archivedReceipts.length}</strong>
              <small>Nota tersimpan di arsip</small>
            </div>
          </div>
        </section>

        {/* NOTA HARI INI */}

        <section className="ns-section" id="nota-hari-ini">
          <div className="ns-section-heading">
            <div>
              <h2>Nota Masuk Hari Ini</h2>
              <p>
                Hanya menampilkan nota yang diunggah pada hari ini.
              </p>
            </div>
          </div>

          <div className="ns-table-card">
            <div className="ns-table-toolbar">
              <input
                type="search"
                placeholder="Cari nomor, prefix, pembayaran..."
                value={todaySearch}
                onChange={(e) => setTodaySearch(e.target.value)}
              />

              <span>
                {filteredTodayReceipts.length} nota ditemukan
              </span>
            </div>

            {loading ? (
              <div className="ns-empty">Memuat data nota...</div>
            ) : error ? (
              <div className="ns-error">
                Gagal memuat nota: {error}
              </div>
            ) : (
              <ReceiptTable
                items={filteredTodayReceipts}
                emptyMessage={
                  todayReceipts.length === 0
                    ? "Belum ada nota yang diunggah hari ini."
                    : "Nota yang dicari tidak ditemukan."
                }
              />
            )}
          </div>
        </section>

        {/* RIWAYAT NOTA */}

        <section className="ns-section" id="riwayat-nota">
          <div className="ns-section-heading">
            <div>
              <h2>Riwayat Nota</h2>
              <p>
                Pilih tanggal untuk melihat nota yang pernah diunggah.
              </p>
            </div>
          </div>

          <div className="ns-table-card">
            <div
              style={{
                display: "flex",
                gap: "14px",
                flexWrap: "wrap",
                alignItems: "center",
                padding: "18px",
              }}
            >
              <label style={{ flex: "1 1 220px" }}>
                <strong>Pilih Tanggal Upload</strong>

                <input
                  type="date"
                  value={historyDate}
                  max={today}
                  onChange={(e) => {
                    setHistoryDate(e.target.value);
                    setHistorySearch("");
                  }}
                  style={inputStyle}
                />
              </label>

              <button
                type="button"
                className="ns-refresh-button"
                onClick={() => setHistoryDate(today)}
              >
                Hari Ini
              </button>
            </div>

            <div style={{ padding: "0 18px 18px" }}>
              <h3 style={{ marginBottom: "5px" }}>
                Riwayat {formatDate(historyDate)}
              </h3>

              <p style={{ color: "#64748b", marginTop: 0 }}>
                {historyReceipts.length} nota aktif ditemukan pada tanggal ini.
              </p>

              <div className="ns-table-toolbar">
                <input
                  type="search"
                  placeholder="Cari nomor, prefix, pembayaran..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                />

                <span>
                  {filteredHistoryReceipts.length} nota ditemukan
                </span>
              </div>

              {loading ? (
                <div className="ns-empty">Memuat riwayat...</div>
              ) : error ? (
                <div className="ns-error">{error}</div>
              ) : (
                <ReceiptTable
                  items={filteredHistoryReceipts}
                  emptyMessage={
                    historyReceipts.length === 0
                      ? "Tidak ada nota aktif yang diunggah pada tanggal ini."
                      : "Nota yang dicari tidak ditemukan."
                  }
                />
              )}
            </div>
          </div>
        </section>

        {/* ARSIP NOTA */}

        <section className="ns-section" id="arsip-nota">
          <div className="ns-section-heading">
            <div>
              <h2>Arsip Nota</h2>
              <p>
                Nota yang sudah berusia minimal 30 hari berdasarkan tanggal nota.
              </p>
            </div>

            <span className="ns-admin-badge">
              {archivedReceipts.length} Nota
            </span>
          </div>

          <div className="ns-table-card">
            <div className="ns-table-toolbar">
              <input
                type="search"
                placeholder="Cari nomor, prefix, pembayaran..."
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
              />

              <span>
                {filteredArchivedReceipts.length} nota ditemukan
              </span>
            </div>

            {loading ? (
              <div className="ns-empty">Memuat arsip...</div>
            ) : filteredArchivedReceipts.length === 0 ? (
              <div className="ns-empty">
                <h3>Belum ada nota di arsip</h3>
                <p>
                  Nota akan muncul di sini setelah proses arsip otomatis berjalan.
                </p>
              </div>
            ) : (
              <div className="ns-table-scroll">
                <table className="ns-table">
                  <thead>
                    <tr>
                      <th>Nomor Nota</th>
                      <th>Tanggal Nota</th>
                      <th>Kode Pembayaran</th>
                      <th>Metode</th>
                      <th>Tanggal Upload</th>
                      <th>Diarsipkan</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredArchivedReceipts.map((receipt) => (
                      <tr key={receipt.id}>
                        <td className="ns-receipt-number">
                          {receipt.receipt_prefix}{" "}
                          {String(receipt.receipt_number ?? "-").padStart(5, "0")}
                        </td>

                        <td>{formatReceiptDate(receipt.receipt_date)}</td>
                        <td>{receipt.payment_code || "-"}</td>
                        <td>{receipt.payment_method || "-"}</td>
                        <td>{formatUploadDate(receipt.created_at)}</td>
                        <td>{formatUploadDate(receipt.archived_at)}</td>

                        <td>
                          <button
                            type="button"
                            className="ns-refresh-button"
                            onClick={() => openEditor(receipt)}
                          >
                            👁 Lihat Nota
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* PERLU DIPERIKSA */}

        <section className="ns-section" id="perlu-diperiksa">
          <div className="ns-section-heading">
            <div>
              <h2>Nota Perlu Diperiksa</h2>
              <p>
                Nota yang diunggah hari ini dan membutuhkan perhatian Mama.
              </p>
            </div>
          </div>

          <div className="ns-table-card">
            <ReceiptTable
              items={todayReceipts.filter((r) =>
                ["pending", "needs_review"].includes(r.review_status)
              )}
              emptyMessage="Tidak ada nota hari ini yang menunggu pemeriksaan."
            />
          </div>
        </section>

        {/* NOMOR HILANG */}

        <section className="ns-section" id="nomor-hilang">
          <div className="ns-section-heading">
            <div>
              <h2>Deteksi Nomor Nota Hilang</h2>
              <p>
                Memeriksa seluruh nota, termasuk nota yang sudah diarsipkan.
              </p>
            </div>
          </div>

          <div className="ns-table-card">
            {missingNumbers.length === 0 ? (
              <div className="ns-empty">
                <h3>Belum ditemukan nomor yang hilang.</h3>
                <p>
                  Nomor diperiksa berdasarkan urutan setiap prefix.
                </p>
              </div>
            ) : (
              <div className="ns-table-scroll">
                <table className="ns-table">
                  <thead>
                    <tr>
                      <th>Prefix</th>
                      <th>Nomor Hilang</th>
                      <th>Posisi</th>
                      <th>Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {missingNumbers.map((item) => (
                      <tr key={`${item.prefix}-${item.number}`}>
                        <td>{item.prefix}</td>

                        <td className="ns-receipt-number">
                          {item.formatted}
                        </td>

                        <td>
                          Antara nomor{" "}
                          {String(item.number - 1).padStart(5, "0")}
                          {" dan "}
                          {String(item.number + 1).padStart(5, "0")}
                        </td>

                        <td>
                          <span className="ns-status pending">
                            Belum ditemukan
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* INPUT NOTA */}

        <section className="ns-section" id="input-nota">
          <div className="ns-section-heading">
            <div>
              <h2>Input Nota Milik Mama</h2>
              <p>Upload foto nota untuk dibaca menggunakan AI.</p>
            </div>
          </div>

          <div className="ns-upload-card">
            <UploadReceipt />
          </div>
        </section>

        <footer className="ns-footer">
          NotaSmart AI © 2026 · Smart Receipt Management System
        </footer>
      </main>

      {/* MODAL EDIT NOTA */}

      {editingReceipt && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(10, 20, 40, 0.65)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: "20px",
            overflowY: "auto",
          }}
        >
          <div
            style={{
              background: "#fff",
              color: "#172033",
              width: "100%",
              maxWidth: "850px",
              maxHeight: "92vh",
              overflowY: "auto",
              borderRadius: "18px",
              padding: "26px",
              boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                marginBottom: "20px",
              }}
            >
              <div>
                <h2 style={{ margin: 0 }}>Edit / Verifikasi Nota</h2>
                <p style={{ color: "#64748b", marginBottom: 0 }}>
                  Periksa hasil OCR dan perbaiki jika ada kesalahan.
                </p>
              </div>

              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                style={{
                  border: 0,
                  background: "#f1f5f9",
                  borderRadius: "10px",
                  padding: "10px 14px",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            {/* FOTO NOTA */}

            <div style={{ marginBottom: "22px" }}>
              <h3>Foto Nota Asli</h3>

              {imageLoading && <p>Memuat foto nota...</p>}

              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Foto nota asli"
                  style={{
                    width: "100%",
                    maxHeight: "350px",
                    objectFit: "contain",
                    background: "#f1f5f9",
                    borderRadius: "12px",
                  }}
                />
              )}

              {!imageLoading && !imageUrl && (
                <p style={{ color: "#64748b" }}>
                  Foto tidak tersedia atau tidak dapat diakses.
                </p>
              )}
            </div>

            {/* FORM EDIT */}

            <form onSubmit={saveReceipt}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "16px",
                }}
              >
                <label>
                  <strong>Prefix Nota</strong>
                  <input
                    name="receipt_prefix"
                    value={form.receipt_prefix}
                    onChange={handleFormChange}
                    required
                    style={inputStyle}
                  />
                </label>

                <label>
                  <strong>Nomor Nota</strong>
                  <input
                    name="receipt_number"
                    type="number"
                    min="0"
                    step="1"
                    value={form.receipt_number}
                    onChange={handleFormChange}
                    required
                    style={inputStyle}
                  />
                </label>

                <label>
                  <strong>Tanggal Nota</strong>
                  <input
                    name="receipt_date"
                    type="text"
                    value={form.receipt_date}
                    onChange={handleFormChange}
                    placeholder="DD/MM/YYYY"
                    style={inputStyle}
                  />
                  <small style={{ color: "#64748b" }}>
                    Contoh: 24/12/2026
                  </small>
                </label>

                <label>
                  <strong>Kode Pembayaran Asli</strong>
                  <input
                    name="payment_code"
                    value={form.payment_code}
                    onChange={handleFormChange}
                    placeholder="Contoh: AS, VE, CASH"
                    style={inputStyle}
                  />
                </label>

                <label>
                  <strong>Metode Pembayaran</strong>
                  <select
                    name="payment_method"
                    value={form.payment_method}
                    onChange={handleFormChange}
                    style={inputStyle}
                  >
                    <option value="cash">Cash</option>
                    <option value="transfer">Transfer</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </label>

                <label>
                  <strong>Status Pemeriksaan</strong>
                  <select
                    name="review_status"
                    value={form.review_status}
                    onChange={handleFormChange}
                    style={inputStyle}
                  >
                    <option value="pending">Menunggu (Pending)</option>
                    <option value="reviewed">Sudah Diperiksa</option>
                    <option value="needs_review">Perlu Diperiksa Ulang</option>
                  </select>
                </label>
              </div>

              <label style={{ display: "block", marginTop: "18px" }}>
                <strong>Keterangan / Deskripsi</strong>

                <textarea
                  name="description"
                  value={form.description}
                  onChange={handleFormChange}
                  rows="3"
                  style={{
                    ...inputStyle,
                    resize: "vertical",
                  }}
                />
              </label>

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  marginTop: "18px",
                  padding: "14px",
                  background: "#fff7ed",
                  borderRadius: "10px",
                }}
              >
                <input
                  type="checkbox"
                  name="is_cancelled"
                  checked={form.is_cancelled}
                  onChange={handleFormChange}
                  style={{ width: "18px", height: "18px" }}
                />

                <span>
                  <strong>Nota Cancel / Dicoret</strong>
                  <br />
                  <small>Nota tetap disimpan, tidak dihapus.</small>
                </span>
              </label>

              {editError && (
                <div
                  style={{
                    background: "#fee2e2",
                    color: "#991b1b",
                    padding: "12px",
                    borderRadius: "10px",
                    marginTop: "18px",
                  }}
                >
                  {editError}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "24px",
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  onClick={closeEditor}
                  disabled={saving}
                  style={secondaryButtonStyle}
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  style={primaryButtonStyle}
                >
                  {saving ? "Menyimpan..." : "✓ Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// =================================
// STYLE FORM EDIT
// =================================

const inputStyle = {
  display: "block",
  width: "100%",
  boxSizing: "border-box",
  padding: "12px",
  marginTop: "7px",
  border: "1px solid #cbd5e1",
  borderRadius: "9px",
  fontSize: "14px",
  background: "#fff",
  color: "#172033",
};

const primaryButtonStyle = {
  border: 0,
  background: "#2563eb",
  color: "#fff",
  padding: "12px 20px",
  borderRadius: "9px",
  cursor: "pointer",
  fontWeight: 600,
};

const secondaryButtonStyle = {
  border: "1px solid #cbd5e1",
  background: "#fff",
  color: "#334155",
  padding: "12px 20px",
  borderRadius: "9px",
  cursor: "pointer",
};
