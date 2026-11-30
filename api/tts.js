const axios = require("axios");

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  try {
    const text = String(req.query.q || "").trim().slice(0, 220);
    if (!text) {
      return res.status(400).json({ ok: false, error: "Missing text query" });
    }

    const ttsUrl =
      `https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=${encodeURIComponent(text)}`;

    const response = await axios.get(ttsUrl, {
      responseType: "arraybuffer",
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Referer": "https://translate.google.com/"
      },
      timeout: 8000
    });

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).send(Buffer.from(response.data));
  } catch (err) {
    console.error("TTS error:", err.message);
    return res.status(500).json({ ok: false, error: "Failed to synthesize Vietnamese speech" });
  }
};