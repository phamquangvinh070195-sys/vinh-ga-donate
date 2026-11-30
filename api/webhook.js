const axios = require("axios");

module.exports = async (req, res) => {
  // Chỉ nhận dữ liệu gửi tới bằng phương thức POST từ SePay
  if (req.method !== "POST") {
    return res.status(200).json({ ok: true, message: "Webhook is ready" });
  }

  try {
    const body = req.body || {};

    // SePay thường gửi tiền vào qua trường transferAmount (hoặc amount tùy phiên bản)
    const amount = Number(body.transferAmount ?? body.amount ?? 0);
    const content = String(body.content ?? body.description ?? "").trim();
    const gateway = String(body.gateway ?? body.bankName ?? "").trim();
    const transactionId = String(body.id ?? body.referenceCode ?? Date.now());

    // Bỏ qua nếu không có tiền vào dương
    if (amount <= 0) {
      return res.status(200).json({ ok: true, ignored: "Non-incoming transaction" });
    }

    // Tách tên người gửi & lời nhắn từ nội dung chuyển khoản (nếu viewer gõ theo cú pháp TEN | LOI NHAN)
    let donorName = "Một người ẩn danh";
    let message = content;

    if (content.includes("|")) {
      const parts = content.split("|");
      donorName = (parts[0] || "Một người ẩn danh").trim();
      message = parts.slice(1).join("|").trim();
    } else if (content.length > 0) {
      message = content;
    }

    const dbUrl = process.env.FIREBASE_DB_URL;
    const dbSecret = process.env.FIREBASE_DB_SECRET;

    if (!dbUrl || !dbSecret) {
      return res.status(500).json({ ok: false, error: "Missing Firebase environment variables" });
    }

    const cleanUrl = dbUrl.replace(/\/+$/, "");
    const firebaseEndpoint = `${cleanUrl}/donations.json?auth=${encodeURIComponent(dbSecret)}`;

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