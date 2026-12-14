import { NextResponse } from "next/server";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { message?: string };
};

type OpenAIResponse = {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
};

const MAX_MESSAGES = 40;
const MAX_MESSAGE_LENGTH = 40_000;
const SYSTEM_PROMPT =
  "أنت مساعد ذكي ودود. أجب بلغة المستخدم، وبالعربية الواضحة عند استخدام العربية. كن دقيقاً وصريحاً إذا لم تعرف الإجابة.";

function isChatMessage(value: unknown): value is ChatMessage {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return (
    (message.role === "user" || message.role === "assistant") &&
    typeof message.content === "string" &&
    message.content.length > 0 &&
    message.content.length <= MAX_MESSAGE_LENGTH
  );
}

export async function POST(request: Request) {
  const provider = process.env.AI_PROVIDER || "gemini";
  if (provider !== "gemini" && provider !== "openai") {
    return NextResponse.json({ error: "قيمة AI_PROVIDER غير مدعومة. استخدم gemini أو openai." }, { status: 500 });
  }

  const apiKey = provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          provider === "gemini"
            ? "المساعد يحتاج إلى مفتاح Gemini مجاني. أضف GEMINI_API_KEY إلى إعدادات البيئة ثم أعد تشغيل التطبيق."
            : "المساعد يحتاج إلى مفتاح OpenAI. أضف OPENAI_API_KEY إلى إعدادات البيئة ثم أعد تشغيل التطبيق.",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "تعذر قراءة الطلب المرسل." }, { status: 400 });
  }

  const messages = (body as { messages?: unknown } | null)?.messages;
  if (
    !Array.isArray(messages) ||
    messages.length === 0 ||
    messages.length > MAX_MESSAGES ||
    !messages.every(isChatMessage) ||
    messages[messages.length - 1]?.role !== "user"
  ) {
    return NextResponse.json({ error: "صيغة المحادثة غير صالحة." }, { status: 400 });
  }

  const isGemini = provider === "gemini";
  const endpoint = isGemini
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || "gemini-3.1-flash-lite")}:generateContent`
    : "https://api.openai.com/v1/chat/completions";
  const headers: Record<string, string> = isGemini
    ? { "x-goog-api-key": apiKey, "Content-Type": "application/json" }
    : { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  const requestBody = isGemini
    ? {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: messages.map((message) => ({
          role: message.role === "assistant" ? "model" : "user",
          parts: [{ text: message.content }],
        })),
        generationConfig: { temperature: 0.7 },
      }
    : {
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        temperature: 0.7,
      };

  let upstream: Response;
  try {
    upstream = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
    });
  } catch {
    return NextResponse.json({ error: "تعذر الاتصال بمزوّد الذكاء الاصطناعي. تحقق من اتصال الخادم بالإنترنت." }, { status: 502 });
  }

  let data: GeminiResponse | OpenAIResponse;
  try {
    data = await upstream.json();
  } catch {
    return NextResponse.json({ error: "وصل رد غير صالح من مزوّد الذكاء الاصطناعي." }, { status: 502 });
  }

  if (!upstream.ok) {
    return NextResponse.json(
      { error: data.error?.message || "تعذر التواصل مع مزوّد الذكاء الاصطناعي." },
      { status: upstream.status === 429 ? 429 : 502 },
    );
  }

  const reply = isGemini
    ? (data as GeminiResponse).candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("")
    : (data as OpenAIResponse).choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) {
    return NextResponse.json({ error: "وصل رد فارغ من مزوّد الذكاء الاصطناعي." }, { status: 502 });
  }
  return NextResponse.json({ reply });
}
