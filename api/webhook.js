const axios = require("axios");

const PENDING_TTL_MS = 30 * 60 * 1000; // 30 phút

function parseFallbackContent(rawContent) {
  const content = String(rawContent || "").trim();
  if (!content) {
    return { donorName: "Một người ẩn danh", message: "" };
  }

  let cleaned = content.replace(/\.?\s*CT\s+tu\b.*$/i, "").trim();
  cleaned = cleaned.replace(/^(?:[A-Z0-9]+\.){2,}/, "").trim();

  return {
    donorName: "Một người ẩn danh",
    message: cleaned || content
  };
}

async function isDuplicateTransaction(cleanUrl, authParam, transactionId) {
  if (!transactionId) return false;
  try {
    const queryUrl =
      `${cleanUrl}/donations.json?orderBy=${encodeURIComponent('"id"')}` +
      `&equalTo=${encodeURIComponent(JSON.stringify(String(transactionId)))}&${authParam}`;
    const res = await axios.get(queryUrl);
    const data = res.data;
    return Boolean(data && typeof data === "object" && Object.keys(data).length > 0);
  } catch (e) {
    // Nếu DB chưa index "id", bỏ qua bước kiểm tra để không chặn giao dịch hợp lệ
    return false;
  }
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(200).json({ ok: true, message: "Webhook is ready" });
  }

  try {
    const body = req.body || {};
    const amount = Number(body.transferAmount ?? body.amount ?? 0);
    const rawContent = String(body.content ?? body.description ?? "").trim();
    const gateway = String(body.gateway ?? body.bankName ?? "").trim();
    const transactionId = String(body.id ?? body.referenceCode ?? "").trim() || String(Date.now());

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(200).json({ ok: true, ignored: "Non-incoming transaction" });
    }

    const dbUrl = process.env.FIREBASE_DB_URL;
    const dbSecret = process.env.FIREBASE_DB_SECRET;

    if (!dbUrl || !dbSecret) {
      return res.status(500).json({ ok: false, error: "Missing Firebase environment variables" });
    }

    const cleanUrl = dbUrl.replace(/\/+$/, "");
    const authParam = `auth=${encodeURIComponent(dbSecret)}`;

    const duplicate = await isDuplicateTransaction(cleanUrl, authParam, transactionId);
    if (duplicate) {
      return res.status(200).json({ ok: true, ignored: "Duplicate transaction", id: transactionId });
    }

    let { donorName, message } = parseFallbackContent(rawContent);

    // Tìm mã đơn dạng VGxxxxxx trong nội dung chuyển khoản
    const match = rawContent.toUpperCase().match(/\bVG[A-Z0-9]{6}\b/);
    if (match) {
      const orderCode = match[0];
      const pendingUrl = `${cleanUrl}/pendingDonations/${orderCode}.json?${authParam}`;
      const pendingRes = await axios.get(pendingUrl);
      const draft = pendingRes.data;

      if (draft && typeof draft === "object") {
        const draftTime = Number(draft.createdAt || 0);
        const isExpired = draftTime > 0 && Date.now() - draftTime > PENDING_TTL_MS;

        if (!isExpired) {
          donorName = String(draft.donorName || "Một người ẩn danh").trim() || "Một người ẩn danh";
          message = String(draft.message || "").trim();
        }

        // Xóa bản nháp sau khi đã xử lý
        await axios.delete(pendingUrl).catch(() => {});
      }
    }

    const firebaseEndpoint = `${cleanUrl}/donations.json?${authParam}`;
    const payload = {
      id: transactionId,
      donorName,
      amount,
      message,
      gateway,
      createdAt: Date.now()
    };

    await axios.post(firebaseEndpoint, payload);

    return res.status(200).json({ ok: true, saved: payload });
  } catch (err) {
    console.error("Webhook error:", err.message);
    return res.status(500).json({ ok: false, error: err.message });
  }
};
