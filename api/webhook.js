const axios = require("axios");

function parseDonationContent(rawContent) {
  const content = String(rawContent || "").trim();
  if (!content) {
    return { donorName: "Một người ẩn danh", message: "" };
  }

  // Trường hợp 1: Vẫn giữ ký tự "|" (TEN | LOI NHAN)
  if (content.includes("|")) {
    const parts = content.split("|");
    const namePart = (parts[0] || "").trim();
    const msgPart = parts.slice(1).join("|").trim();
    return {
      donorName: namePart || "Một người ẩn danh",
      message: msgPart || content
    };
  }

  // Trường hợp 2: Ngân hàng xóa dấu "|" và gắn mã giao dịch / đuôi ".CT tu ..."
  let cleaned = content.replace(/\.?\s*CT\s+tu\b.*$/i, "").trim();
  cleaned = cleaned.replace(/^(?:[A-Z0-9]+\.){2,}/, "").trim();

  if (!cleaned) {
    return { donorName: "Một người ẩn danh", message: content };
  }

  // Tách từ đầu tiên làm tên người gửi (vd: "Vinh Test thu donate lan 13" -> "Vinh")
  const spaceIndex = cleaned.indexOf(" ");
  if (spaceIndex > 0) {
    const possibleName = cleaned.slice(0, spaceIndex).trim();
    const restMessage = cleaned.slice(spaceIndex + 1).trim();

    // Chỉ lấy từ đầu làm tên nếu không phải từ khóa kỹ thuật/mã số thuần
    if (possibleName.length >= 2 && !/^(MBVCB|VCB|FT|GD|CT|ND)$/i.test(possibleName)) {
      return {
        donorName: possibleName,
        message: restMessage
      };
    }
  }

  return {
    donorName: "Một người ẩn danh",
    message: cleaned
  };
}

module.exports = async (req, res) => {
  // Chỉ nhận dữ liệu gửi tới bằng phương thức POST từ SePay
  if (req.method !== "POST") {
    return res.status(200).json({ ok: true, message: "Webhook is ready" });
  }

  try {
    const body = req.body || {};

    // SePay thường gửi tiền vào qua trường transferAmount (hoặc amount tùy phiên bản)
    const amount = Number(body.transferAmount ?? body.amount ?? 0);
    const rawContent = String(body.content ?? body.description ?? "").trim();
    const gateway = String(body.gateway ?? body.bankName ?? "").trim();
    const transactionId = String(body.id ?? body.referenceCode ?? Date.now());

    // Bỏ qua nếu không có tiền vào dương
    if (amount <= 0) {
      return res.status(200).json({ ok: true, ignored: "Non-incoming transaction" });
    }

    const { donorName, message } = parseDonationContent(rawContent);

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
