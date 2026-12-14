import { NextResponse } from "next/server";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const MAX_MESSAGES = 40;
const MAX_MESSAGE_LENGTH = 40_000;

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
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "المساعد غير مربوط بمزوّد الذكاء الاصطناعي بعد. أضف OPENAI_API_KEY إلى ملف .env.local ثم أعد تشغيل التطبيق." },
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

  try {
    const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "أنت مساعد ذكي ودود. أجب بلغة المستخدم، وبالعربية الواضحة عند استخدام العربية. كن دقيقاً وصريحاً إذا لم تعرف الإجابة.",
          },
          ...messages,
        ],
        temperature: 0.7,
      }),
    });

    const data: {
      choices?: Array<{ message?: { content?: string | null } }>;
      error?: { message?: string };
    } = await upstream.json();

    if (!upstream.ok) {
      return NextResponse.json(
        { error: data.error?.message || "تعذر التواصل مع مزوّد الذكاء الاصطناعي." },
        { status: upstream.status === 429 ? 429 : 502 },
      );
    }

    const reply = data.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      return NextResponse.json({ error: "وصل رد فارغ من مزوّد الذكاء الاصطناعي." }, { status: 502 });
    }
    return NextResponse.json({ reply });
  } catch {
    return NextResponse.json({ error: "تعذر الاتصال بمزوّد الذكاء الاصطناعي. تحقق من اتصال الخادم بالإنترنت." }, { status: 502 });
  }
}
