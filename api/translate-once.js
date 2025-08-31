// Vercel Serverless Function: POST /api/translate-once
import OpenAI from "openai";

export const config = {
  api: { bodyParser: { sizeLimit: "10mb" } } // 最大10MBの音声Base64に対応（※長尺は避ける）
};

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export default async function handler(req, res) {
  // CORS（FlutterFlow Web でも使えるように）
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method !== "POST") return res.status(405).json({ error: "Method Not Allowed" });

    const { audioBase64, sourceLang = "ja", targetLang = "en", voice = "alloy" } = req.body || {};
    if (!audioBase64) return res.status(400).json({ error: "audioBase64 is required" });

    // 1) STT
    const audioBuffer = Buffer.from(audioBase64, "base64");
    const stt = await client.audio.transcriptions.create({
      file: new File([audioBuffer], "input.wav", { type: "audio/wav" }),
      model: "gpt-4o-mini-transcribe",
      language: sourceLang
    });
    const transcript = stt.text?.trim() || "";

    // 2) 翻訳
    let translated = transcript;
    if (sourceLang !== targetLang && transcript) {
      const rsp = await client.responses.create({
        model: "gpt-4o-mini",
        input: [
          { role: "system", content: `Translate from ${sourceLang} to ${targetLang}. Return only the translation.` },
          { role: "user", content: transcript }
        ]
      });
      translated = rsp.output_text?.trim() || "";
    }

    // 3) TTS（任意）
    let ttsBase64 = null;
    if (translated) {
      const speech = await client.audio.speech.create({
        model: "gpt-4o-mini-tts",
        voice,
        input: translated,
        format: "mp3"
      });
      const bytes = Buffer.from(await speech.arrayBuffer());
      ttsBase64 = bytes.toString("base64");
    }

    return res.status(200).json({ ok: true, sourceLang, targetLang, transcript, translated, ttsBase64 });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: String(err?.message || err) });
  }
}
