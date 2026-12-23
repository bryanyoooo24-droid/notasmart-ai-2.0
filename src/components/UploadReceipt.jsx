
import { useState } from "react";
import { supabase } from "../services/supabase";

export default function UploadReceipt() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");

  const [prefix, setPrefix] = useState("");
  const [number, setNumber] = useState("");
  const [date, setDate] = useState("");
  const [paymentCode, setPaymentCode] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("unknown");
  const [description, setDescription] = useState("");
  const [isCancelled, setIsCancelled] = useState(false);

  const [loadingOCR, setLoadingOCR] = useState(false);
  const [loading, setLoading] = useState(false);

  const [needsReview, setNeedsReview] = useState(false);
  const [reviewReason, setReviewReason] = useState("");

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function handleFileChange(e) {
    const selectedFile = e.target.files?.[0];

    setError("");
    setMessage("");

    if (!selectedFile) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(selectedFile.type)) {
      setError("Format foto harus JPG, PNG, atau WEBP.");
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setError("Ukuran foto maksimal 5 MB.");
      return;
    }

    if (preview) URL.revokeObjectURL(preview);

    setFile(selectedFile);
    setPreview(URL.createObjectURL(selectedFile));

    // Reset hasil OCR sebelumnya
    setPrefix("");
    setNumber("");
    setDate("");
    setPaymentCode("");
    setPaymentMethod("unknown");
    setDescription("");
    setIsCancelled(false);
    setNeedsReview(false);
    setReviewReason("");
  }

  // Mengubah foto menjadi Base64
  async function compressImage(selectedFile) {
    const imageUrl = URL.createObjectURL(selectedFile);

    try {
      const image = new Image();

      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = imageUrl;
      });

      const maxWidth = 1800;
      const scale = Math.min(1, maxWidth / image.width);

      const canvas = document.createElement("canvas");

      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);

      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);

      return dataUrl.split(",")[1];

    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  }

  // MEMBACA NOTA DENGAN GEMINI AI
  async function handleOCR() {
    if (!file) {
      setError("Pilih foto nota terlebih dahulu.");
      return;
    }

    setError("");
    setMessage("");
    setLoadingOCR(true);

    try {
      const imageBase64 = await compressImage(file);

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
        throw new Error(data?.error || "AI gagal membaca nota.");
      }

      const result = data.data;

      setPrefix(result.receipt_prefix || "");
      setNumber(
        result.receipt_number != null
          ? String(result.receipt_number)
          : ""
      );

      setDate(result.receipt_date || "");

      const code = (result.payment_code || "").toUpperCase();

      setPaymentCode(code);

      let method = result.payment_method || "unknown";

      if (code === "CASH") {
        method = "cash";
      } else if (code && code !== "CASH") {
        method = "transfer";
      }

      setPaymentMethod(method);

      setIsCancelled(Boolean(result.is_cancelled));

      setDescription(
        result.description ||
        (result.is_cancelled ? "Nota cancel" : "")
      );

      setNeedsReview(Boolean(result.needs_review));

      setReviewReason(result.review_reason || "");

      setMessage(
        "AI berhasil membaca nota! Silakan periksa hasilnya."
      );

    } catch (err) {
      console.error("OCR ERROR:", err);
      setError(err.message || "Gagal membaca nota.");
    } finally {
      setLoadingOCR(false);
    }
  }

  // MENYIMPAN NOTA
  async function handleSubmit(e) {
    e.preventDefault();

    setError("");
    setMessage("");

    if (!file) {
      setError("Pilih foto nota terlebih dahulu.");
      return;
    }

    if (!prefix.trim() || !number.trim()) {
      setError("Prefix dan nomor nota wajib diisi.");
      return;
    }

    if (!/^\d+$/.test(number.trim())) {
      setError("Nomor nota harus berupa angka.");
      return;
    }

    setLoading(true);

    let uploadedPath = null;

    try {
      const {
        data: { user },
        error: userError
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Silakan login ulang.");
      }

      const extension = file.name.split(".").pop().toLowerCase();

      const fileName = `${crypto.randomUUID()}.${extension}`;
      const filePath = `${user.id}/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from("receipt-images")
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false
        });

      if (uploadError) throw uploadError;

      uploadedPath = filePath;

      const finalDescription = [
        description.trim(),
        needsReview && reviewReason
          ? `Perlu diperiksa: ${reviewReason}`
          : ""
      ].filter(Boolean).join(" | ");

      const { error: insertError } = await supabase
        .from("receipts")
        .insert({
          created_by: user.id,
          receipt_prefix: prefix.trim().toUpperCase(),
          receipt_number: Number(number),
          receipt_date: date || null,
          payment_code: paymentCode.trim().toUpperCase() || null,
          payment_method: paymentMethod,
          description: finalDescription || null,
          image_path: filePath,
          review_status: "pending",
          is_cancelled: isCancelled
        });

      if (insertError) throw insertError;

      setMessage("Nota berhasil disimpan!");

      setFile(null);
      if (preview) URL.revokeObjectURL(preview);
      setPreview("");

      setPrefix("");
      setNumber("");
      setDate("");
      setPaymentCode("");
      setPaymentMethod("unknown");
      setDescription("");
      setIsCancelled(false);
      setNeedsReview(false);
      setReviewReason("");

      e.target.reset();

    } catch (err) {
      console.error("SAVE RECEIPT ERROR:", err);

      setError(
        uploadedPath
          ? "Foto sudah terunggah, tetapi data gagal disimpan: " + err.message
          : err.message
      );

    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="upload-section">

      <div className="upload-heading">
        <div>
          <h2>Upload Foto Nota</h2>
          <p>Unggah foto dan biarkan AI membaca informasinya.</p>
        </div>
        <span>📷</span>
      </div>

      <form className="upload-form" onSubmit={handleSubmit}>

        <label className="upload-file-label">
          Pilih Foto Nota

          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
          />
        </label>

        {preview && (
          <div className="receipt-preview">
            <img src={preview} alt="Pratinjau nota" />

            <button
              type="button"
              className="remove-photo-button"
              onClick={() => {
                URL.revokeObjectURL(preview);
                setFile(null);
                setPreview("");
              }}
            >
              Hapus foto
            </button>
          </div>
        )}

        <button
          type="button"
          className="ocr-button"
          onClick={handleOCR}
          disabled={!file || loadingOCR || loading}
        >
          {loadingOCR
            ? "AI sedang membaca nota..."
            : "✨ Baca Nota dengan AI"}
        </button>

        {loadingOCR && (
          <p className="ocr-info">
            Gemini sedang menganalisis nomor nota,
            tanggal, dan pembayaran.
          </p>
        )}

        <div className="upload-fields">

          <div>
            <label>Prefix Nota</label>
            <input
              value={prefix}
              onChange={e => setPrefix(e.target.value)}
              placeholder="Contoh: AJ"
              required
            />
          </div>

          <div>
            <label>Nomor Nota</label>
            <input
              value={number}
              onChange={e => setNumber(e.target.value)}
              placeholder="Contoh: 00357"
              inputMode="numeric"
              required
            />
          </div>

          <div>
            <label>Tanggal Nota</label>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
            />
          </div>

          <div>
            <label>Kode Pembayaran Asli</label>
            <input
              value={paymentCode}
              onChange={e => setPaymentCode(e.target.value)}
              placeholder="Contoh: AS, VE, CASH"
            />
          </div>

          <div>
            <label>Metode Pembayaran</label>
            <select
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value)}
            >
              <option value="unknown">Belum diketahui</option>
              <option value="cash">Cash</option>
              <option value="transfer">Transfer</option>
            </select>
          </div>

          <div>
            <label>Status Nota</label>
            <select
              value={isCancelled ? "cancel" : "normal"}
              onChange={e => setIsCancelled(e.target.value === "cancel")}
            >
              <option value="normal">Normal</option>
              <option value="cancel">Nota Cancel / Dicoret</option>
            </select>
          </div>

          <div className="full-width">
            <label>Keterangan</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Keterangan nota..."
              rows="3"
            />
          </div>

        </div>

        {needsReview && (
          <div className="error-message">
            <strong>Perlu pemeriksaan manual</strong>
            <p>{reviewReason || "Ada informasi yang belum meyakinkan."}</p>
            <p>Periksa kembali hasil AI sebelum menyimpan.</p>
          </div>
        )}

        {error && (
          <div className="error-message">{error}</div>
        )}

        {message && (
          <div className="success-message">{message}</div>
        )}

        <button
          className="upload-submit-button"
          type="submit"
          disabled={loading || loadingOCR}
        >
          {loading ? "Menyimpan..." : "Upload dan Simpan Nota"}
        </button>

      </form>
    </section>
  );
}
