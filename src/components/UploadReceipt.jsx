
import { useState } from "react";
import { supabase } from "../services/supabase";

// ==========================================
// FORMAT TANGGAL INDONESIA
// ==========================================

// Database: YYYY-MM-DD
// Tampilan: DD/MM/YYYY

function toIndonesianDate(date) {
  if (!date) return "";

  const parts = date.split("-");

  if (parts.length !== 3) return "";

  const [year, month, day] = parts;

  return `${day}/${month}/${year}`;
}

function toDatabaseDate(date) {
  if (!date) return "";

  const parts = date.split("/");

  if (parts.length !== 3) return "";

  const [day, month, year] = parts;

  if (
    !/^\d{2}$/.test(day) ||
    !/^\d{2}$/.test(month) ||
    !/^\d{4}$/.test(year)
  ) {
    return "";
  }

  const d = new Date(
    Number(year),
    Number(month) - 1,
    Number(day)
  );

  if (
    d.getFullYear() !== Number(year) ||
    d.getMonth() !== Number(month) - 1 ||
    d.getDate() !== Number(day)
  ) {
    return "";
  }

  return `${year}-${month}-${day}`;
}

function createReceipt(file = null) {
  return {
    id: crypto.randomUUID(),
    file,
    preview: file ? URL.createObjectURL(file) : "",
    prefix: "",
    number: "",
    date: "",
    paymentCode: "",
    paymentMethod: "unknown",
    description: "",
    isCancelled: false,
    needsReview: false,
    reviewReason: "",
    status: file ? "waiting" : "manual",
    error: ""
  };
}

export default function UploadReceipt() {
  const [receipts, setReceipts] = useState([]);
  const [loadingOCR, setLoadingOCR] = useState(false);
  const [loadingSave, setLoadingSave] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function updateReceipt(id, changes) {
    setReceipts(current =>
      current.map(item =>
        item.id === id ? { ...item, ...changes } : item
      )
    );
  }

  // ==========================================
  // TAMBAH BANYAK FOTO
  // ==========================================

  function handleFileChange(e) {
    setError("");
    setMessage("");

    const files = Array.from(e.target.files || []);
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    const newItems = [];

    files.forEach(file => {
      if (!allowedTypes.includes(file.type)) {
        setError(`${file.name}: format harus JPG, PNG, atau WEBP.`);
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setError(`${file.name}: ukuran maksimal 5 MB.`);
        return;
      }

      newItems.push(createReceipt(file));
    });

    setReceipts(current => [...current, ...newItems]);
    e.target.value = "";
  }

  // ==========================================
  // TAMBAH NOTA MANUAL
  // ==========================================

  function addManualReceipt() {
    setReceipts(current => [
      ...current,
      createReceipt()
    ]);

    setError("");
    setMessage("");
  }

  // ==========================================
  // HAPUS NOTA
  // ==========================================

  function removeReceipt(id) {
    setReceipts(current => {
      const target = current.find(item => item.id === id);

      if (target?.preview) {
        URL.revokeObjectURL(target.preview);
      }

      return current.filter(item => item.id !== id);
    });
  }

  // ==========================================
  // KOMPRES FOTO
  // ==========================================

  async function compressImage(file) {
    const url = URL.createObjectURL(file);

    try {
      const image = new Image();

      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });

      const maxWidth = 1800;
      const scale = Math.min(1, maxWidth / image.width);

      const canvas = document.createElement("canvas");

      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);

      const context = canvas.getContext("2d");

      context.drawImage(
        image,
        0,
        0,
        canvas.width,
        canvas.height
      );

      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);

      return dataUrl.split(",")[1];
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // ==========================================
  // OCR BANYAK NOTA
  // ==========================================

  async function handleOCR() {
    const pending = receipts.filter(item =>
      item.file &&
      ["waiting", "error"].includes(item.status)
    );

    if (!pending.length) {
      setError("Tidak ada foto yang perlu dibaca AI.");
      return;
    }

    setError("");
    setMessage("");
    setLoadingOCR(true);

    let success = 0;

    try {
      for (let i = 0; i < pending.length; i++) {
        const item = pending[i];

        setProgress(
          `AI membaca foto ${i + 1} dari ${pending.length}: ${item.file.name}`
        );

        updateReceipt(item.id, {
          status: "processing",
          error: ""
        });

        try {
          const imageBase64 = await compressImage(item.file);

          const { data, error: functionError } =
            await supabase.functions.invoke("process-receipt", {
              body: {
                imageBase64,
                mimeType: "image/jpeg"
              }
            });

          if (functionError) {
            throw new Error(
              functionError.message || "Gagal menghubungi AI."
            );
          }

          if (!data?.success || !data?.data) {
            throw new Error(
              data?.error || "AI gagal membaca nota."
            );
          }

          const result = data.data;
          const code = (result.payment_code || "").toUpperCase();

          let method = result.payment_method || "unknown";

          if (code === "CASH") {
            method = "cash";
          } else if (code) {
            method = "transfer";
          }

          updateReceipt(item.id, {
            prefix: result.receipt_prefix || "",

            number:
              result.receipt_number != null
                ? String(result.receipt_number)
                : "",

            // Ubah tanggal OCR menjadi DD/MM/YYYY
            date: toIndonesianDate(result.receipt_date || ""),

            paymentCode: code,
            paymentMethod: method,

            description:
              result.description ||
              (result.is_cancelled ? "Nota cancel" : ""),

            isCancelled: Boolean(result.is_cancelled),
            needsReview: Boolean(result.needs_review),
            reviewReason: result.review_reason || "",

            status: "ready",
            error: ""
          });

          success++;
        } catch (err) {
          updateReceipt(item.id, {
            status: "error",
            error: err.message || "Gagal membaca nota."
          });
        }
      }

      setMessage(
        `${success} dari ${pending.length} foto berhasil dibaca. Periksa hasilnya sebelum Submit.`
      );
    } finally {
      setLoadingOCR(false);
      setProgress("");
    }
  }

  // ==========================================
  // SIMPAN SEMUA NOTA
  // ==========================================

  async function handleSubmit() {
    if (!receipts.length) {
      setError("Tambahkan foto atau nota manual terlebih dahulu.");
      return;
    }

    if (loadingOCR || loadingSave) return;

    for (let i = 0; i < receipts.length; i++) {
      const item = receipts[i];

      if (!item.prefix.trim() || !item.number.trim()) {
        setError(
          `Prefix dan nomor nota wajib diisi. Periksa Nota ${i + 1}.`
        );
        return;
      }

      if (!/^\d+$/.test(item.number.trim())) {
        setError(
          `Nomor nota harus berupa angka. Periksa Nota ${i + 1}.`
        );
        return;
      }

      if (item.date && !toDatabaseDate(item.date)) {
        setError(
          `Format tanggal Nota ${i + 1} tidak valid. Gunakan DD/MM/YYYY, contoh 24/12/2026.`
        );
        return;
      }

      if (["processing", "saving"].includes(item.status)) {
        setError("Tunggu sampai semua proses selesai.");
        return;
      }
    }

    setError("");
    setMessage("");
    setLoadingSave(true);

    let savedCount = 0;
    const failed = [];

    try {
      const {
        data: { user },
        error: userError
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Silakan login ulang.");
      }

      const itemsToSave = [...receipts];

      for (let i = 0; i < itemsToSave.length; i++) {
        const item = itemsToSave[i];

        setProgress(
          `Menyimpan nota ${i + 1} dari ${itemsToSave.length}`
        );

        updateReceipt(item.id, {
          status: "saving",
          error: ""
        });

        let uploadedPath = null;

        try {
          if (item.file) {
            const extension = item.file.name
              .split(".")
              .pop()
              .toLowerCase();

            const fileName = `${crypto.randomUUID()}.${extension}`;
            const filePath = `${user.id}/${fileName}`;

            const { error: uploadError } = await supabase.storage
              .from("receipt-images")
              .upload(filePath, item.file, {
                contentType: item.file.type,
                upsert: false
              });

            if (uploadError) throw uploadError;

            uploadedPath = filePath;
          }

          const finalDescription = [
            item.description.trim(),

            item.needsReview && item.reviewReason
              ? `Perlu diperiksa: ${item.reviewReason}`
              : ""
          ]
            .filter(Boolean)
            .join(" | ");

          const { error: insertError } = await supabase
            .from("receipts")
            .insert({
              created_by: user.id,

              receipt_prefix: item.prefix.trim().toUpperCase(),
              receipt_number: Number(item.number),

              // Simpan ke database sebagai YYYY-MM-DD
              receipt_date: toDatabaseDate(item.date) || null,

              payment_code:
                item.paymentCode.trim().toUpperCase() || null,

              payment_method: item.paymentMethod,
              description: finalDescription || null,
              image_path: uploadedPath,
              review_status: "pending",
              is_cancelled: item.isCancelled
            });

          if (insertError) throw insertError;

          savedCount++;

          updateReceipt(item.id, {
            status: "saved",
            error: ""
          });
        } catch (err) {
          console.error("SAVE RECEIPT ERROR:", err);

          const errorMessage = uploadedPath
            ? `Foto terunggah tetapi data gagal disimpan: ${err.message}`
            : err.message;

          failed.push(
            `Nota ${i + 1}: ${errorMessage}`
          );

          updateReceipt(item.id, {
            status: "error",
            error: errorMessage
          });
        }
      }

      if (savedCount > 0) {
        setMessage(
          `${savedCount} nota berhasil disimpan ke database!`
        );
      }

      if (failed.length > 0) {
        setError(failed.join("\n"));
      }

      setReceipts(current => {
        current
          .filter(item => item.status === "saved")
          .forEach(item => {
            if (item.preview) {
              URL.revokeObjectURL(item.preview);
            }
          });

        return current.filter(
          item => item.status !== "saved"
        );
      });
    } catch (err) {
      setError(err.message || "Gagal menyimpan nota.");
    } finally {
      setLoadingSave(false);
      setProgress("");
    }
  }

  const waitingCount = receipts.filter(item =>
    item.file &&
    ["waiting", "error"].includes(item.status)
  ).length;

  return (
    <section className="upload-section">

      <div className="upload-heading">
        <div>
          <h2>Upload dan Input Nota</h2>
          <p>
            Gunakan AI untuk membaca nota atau masukkan data secara manual.
            Periksa semuanya sebelum menyimpan.
          </p>
        </div>
        <span>📷</span>
      </div>

      <div className="upload-form">

        <label className="upload-file-label">
          📷 Pilih Banyak Foto Nota

          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={handleFileChange}
            disabled={loadingOCR || loadingSave}
          />
        </label>

        <p className="ocr-info">
          Kamu bisa memilih beberapa foto sekaligus.
          Setiap foto akan menjadi satu nota.
        </p>

        <button
          type="button"
          className="ocr-button"
          onClick={addManualReceipt}
          disabled={loadingOCR || loadingSave}
        >
          + Tambah Nota Manual
        </button>

        {receipts.length > 0 && (
          <>
            <div className="upload-heading">
              <div>
                <h3>Daftar Nota ({receipts.length})</h3>
                <p>
                  Periksa dan lengkapi setiap nota sebelum Submit.
                </p>
              </div>
            </div>

            {receipts.map((item, index) => (
              <div
                key={item.id}
                className="receipt-preview"
                style={{
                  display: "block",
                  padding: "15px",
                  marginBottom: "20px",
                  border: "1px solid #ddd",
                  borderRadius: "12px"
                }}
              >

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "10px"
                  }}
                >
                  <strong>Nota {index + 1}</strong>

                  <span>
                    {item.status === "waiting" && "⏳ Menunggu AI"}
                    {item.status === "processing" && "🔄 AI membaca"}
                    {item.status === "ready" && "✅ AI selesai"}
                    {item.status === "manual" && "✍️ Input manual"}
                    {item.status === "saving" && "💾 Menyimpan"}
                    {item.status === "saved" && "✅ Tersimpan"}
                    {item.status === "error" && "⚠️ Perlu diperiksa"}
                  </span>
                </div>

                {item.preview && (
                  <div style={{ marginTop: "12px" }}>
                    <img
                      src={item.preview}
                      alt={`Nota ${index + 1}`}
                      style={{
                        width: "100%",
                        maxWidth: "350px",
                        maxHeight: "300px",
                        objectFit: "contain",
                        borderRadius: "8px"
                      }}
                    />
                    <p>{item.file?.name}</p>
                  </div>
                )}

                {!item.file && (
                  <p className="ocr-info">
                    Nota manual tanpa foto.
                  </p>
                )}

                <div
                  style={{
                    padding: "12px",
                    marginTop: "12px",
                    marginBottom: "12px",
                    background: "rgba(59,130,246,0.08)",
                    borderRadius: "8px"
                  }}
                >
                  <strong>Periksa Data Nota</strong>
                  <p>
                    {item.status === "ready"
                      ? "Data telah diisi AI. Periksa dan edit jika ada kesalahan."
                      : "Isi data secara manual atau gunakan AI jika tersedia foto."}
                  </p>
                </div>

                <div className="upload-fields">

                  <div>
                    <label>Prefix Nota</label>
                    <input
                      value={item.prefix}
                      onChange={e =>
                        updateReceipt(item.id, {
                          prefix: e.target.value
                        })
                      }
                      placeholder="Contoh: AJ"
                      disabled={item.status === "saving"}
                    />
                  </div>

                  <div>
                    <label>Nomor Nota</label>
                    <input
                      value={item.number}
                      onChange={e =>
                        updateReceipt(item.id, {
                          number: e.target.value
                        })
                      }
                      placeholder="Contoh: 00357"
                      inputMode="numeric"
                      disabled={item.status === "saving"}
                    />
                  </div>

                  {/* TANGGAL INDONESIA */}

                  <div>
                    <label>Tanggal Nota (DD/MM/YYYY)</label>

                    <input
                      type="text"
                      value={item.date}
                      onChange={e => {
                        let value = e.target.value.replace(/\D/g, "");

                        if (value.length > 8) {
                          value = value.slice(0, 8);
                        }

                        if (value.length > 4) {
                          value =
                            value.slice(0, 2) +
                            "/" +
                            value.slice(2, 4) +
                            "/" +
                            value.slice(4);
                        } else if (value.length > 2) {
                          value =
                            value.slice(0, 2) +
                            "/" +
                            value.slice(2);
                        }

                        updateReceipt(item.id, {
                          date: value
                        });
                      }}
                      placeholder="24/12/2026"
                      inputMode="numeric"
                      maxLength={10}
                      disabled={item.status === "saving"}
                    />

                    <small style={{ color: "#777" }}>
                      Contoh: 24/12/2026
                    </small>
                  </div>

                  <div>
                    <label>Kode Pembayaran Asli</label>
                    <input
                      value={item.paymentCode}
                      onChange={e =>
                        updateReceipt(item.id, {
                          paymentCode: e.target.value
                        })
                      }
                      placeholder="Contoh: AS, PL, CASH"
                      disabled={item.status === "saving"}
                    />
                  </div>

                  <div>
                    <label>Metode Pembayaran</label>
                    <select
                      value={item.paymentMethod}
                      onChange={e =>
                        updateReceipt(item.id, {
                          paymentMethod: e.target.value
                        })
                      }
                      disabled={item.status === "saving"}
                    >
                      <option value="unknown">Belum diketahui</option>
                      <option value="cash">Cash</option>
                      <option value="transfer">Transfer</option>
                    </select>
                  </div>

                  <div>
                    <label>Status Nota</label>
                    <select
                      value={item.isCancelled ? "cancel" : "normal"}
                      onChange={e =>
                        updateReceipt(item.id, {
                          isCancelled: e.target.value === "cancel"
                        })
                      }
                      disabled={item.status === "saving"}
                    >
                      <option value="normal">Normal</option>
                      <option value="cancel">Nota Cancel / Dicoret</option>
                    </select>
                  </div>

                  <div className="full-width">
                    <label>Keterangan</label>
                    <textarea
                      value={item.description}
                      onChange={e =>
                        updateReceipt(item.id, {
                          description: e.target.value
                        })
                      }
                      placeholder="Keterangan nota..."
                      rows="3"
                      disabled={item.status === "saving"}
                    />
                  </div>

                </div>

                {item.needsReview && (
                  <div className="error-message">
                    <strong>Perlu pemeriksaan manual</strong>
                    <p>
                      {item.reviewReason ||
                        "Ada informasi yang belum meyakinkan."}
                    </p>
                  </div>
                )}

                {item.error && (
                  <div className="error-message">
                    {item.error}
                  </div>
                )}

                <button
                  type="button"
                  className="remove-photo-button"
                  onClick={() => removeReceipt(item.id)}
                  disabled={loadingOCR || loadingSave}
                >
                  Hapus Nota
                </button>

              </div>
            ))}

            <button
              type="button"
              className="ocr-button"
              onClick={handleOCR}
              disabled={
                loadingOCR ||
                loadingSave ||
                waitingCount === 0
              }
            >
              {loadingOCR
                ? "AI sedang membaca..."
                : `✨ Baca ${waitingCount} Foto dengan AI`}
            </button>

            {progress && (
              <p className="ocr-info">{progress}</p>
            )}

            <div
              style={{
                marginTop: "18px",
                padding: "15px",
                borderRadius: "10px",
                background: "rgba(34,197,94,0.10)"
              }}
            >
              <strong>Periksa Sebelum Submit</strong>
              <p>
                Pastikan semua prefix, nomor nota, tanggal,
                dan pembayaran sudah benar.
                Data baru akan disimpan setelah tombol Submit ditekan.
              </p>
            </div>

            <button
              type="button"
              className="upload-submit-button"
              onClick={handleSubmit}
              disabled={loadingOCR || loadingSave}
            >
              {loadingSave
                ? "Menyimpan..."
                : `✓ Submit dan Simpan ${receipts.length} Nota`}
            </button>
          </>
        )}

        {error && (
          <div
            className="error-message"
            style={{ whiteSpace: "pre-line" }}
          >
            {error}
          </div>
        )}

        {message && (
          <div className="success-message">
            {message}
          </div>
        )}

      </div>
    </section>
  );
}
