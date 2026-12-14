"use client";

import { ChangeEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type Conversation = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};

const STORAGE_KEY = "faraon-ai-conversations";

function Icon({
  name,
  size = 20,
}: {
  name: "plus" | "search" | "paperclip" | "send" | "menu" | "trash" | "sparkles" | "close";
  size?: number;
}) {
  const paths = {
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    paperclip: <><path d="m21.4 11.1-8.5 8.5a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7L10 16.9a2 2 0 0 1-2.8-2.8l8.5-8.5" /></>,
    send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
    menu: <><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></>,
    trash: <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="m19 6-1 14H6L5 6" /><path d="M10 11v5" /><path d="M14 11v5" /></>,
    sparkles: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 14 1 2.5 2.5 1-2.5 1L19 21l-1-2.5-2.5-1 2.5-1 1-2.5Z" /></>,
    close: <><path d="m18 6-12 12" /><path d="m6 6 12 12" /></>,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

function makeTitle(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > 34 ? `${normalized.slice(0, 34)}...` : normalized;
}

function getTimestamp() {
  return Date.now();
}

export default function Home() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [historySearchOpen, setHistorySearchOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const endOfMessages = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: Conversation[] = JSON.parse(saved);
        // Load browser-persisted conversations after server rendering.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (Array.isArray(parsed)) setConversations(parsed);
      }
    } catch {
      setError("تعذر تحميل سجل المحادثات من هذا المتصفح.");
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch {
      // Surface quota and browser-storage failures to the user.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("تعذر حفظ سجل المحادثات في مساحة التخزين المحلية.");
    }
  }, [conversations, hydrated]);

  const activeConversation = conversations.find((conversation) => conversation.id === activeId);
  const visibleConversations = conversations.filter((conversation) => {
    const query = historyQuery.trim().toLocaleLowerCase();
    return (
      !query ||
      conversation.title.toLocaleLowerCase().includes(query) ||
      conversation.messages.some((message) => message.content.toLocaleLowerCase().includes(query))
    );
  });

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConversation?.messages.length, loading]);

  function startNewChat() {
    setActiveId(null);
    setInput("");
    setError("");
    setSidebarOpen(false);
  }

  async function askAssistant(conversationId: string, messages: Message[]) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
      });
      const data: { reply?: string; error?: string } = await response.json();
      if (!response.ok || !data.reply) {
        throw new Error(data.error || "لم نتمكن من الحصول على رد.");
      }
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                updatedAt: Date.now(),
                messages: [...conversation.messages, { role: "assistant", content: data.reply! }],
              }
            : conversation,
        ),
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "حدث خطأ غير متوقع.");
    } finally {
      setLoading(false);
    }
  }

  async function submitMessage(text: string, timestamp: number) {
    const content = text.trim();
    if (!content || loading) return;

    const conversationId = activeConversation?.id ?? crypto.randomUUID();
    const nextMessage: Message = { role: "user", content };
    const existing = conversations.find((conversation) => conversation.id === conversationId);
    const nextMessages = [...(existing?.messages ?? []), nextMessage];
    const updatedConversation: Conversation = existing
      ? { ...existing, updatedAt: timestamp, messages: nextMessages }
      : {
          id: conversationId,
          title: makeTitle(content),
          updatedAt: timestamp,
          messages: nextMessages,
        };

    setConversations((current) => [
      updatedConversation,
      ...current.filter((conversation) => conversation.id !== conversationId),
    ]);
    setActiveId(conversationId);
    setInput("");
    setSidebarOpen(false);
    await askAssistant(conversationId, nextMessages);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitMessage(input, getTimestamp());
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submitMessage(input, getTimestamp());
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 100_000) {
      setError("حجم الملف النصي يجب ألا يتجاوز 100 كيلوبايت.");
      return;
    }
    try {
      const text = await file.text();
      setInput((current) => `${current}${current ? "\n\n" : ""}محتوى الملف "${file.name}":\n${text}`);
      setError("");
    } catch {
      setError("تعذر قراءة هذا الملف.");
    }
  }

  function deleteConversation(id: string) {
    setConversations((current) => current.filter((conversation) => conversation.id !== id));
    if (activeId === id) startNewChat();
  }

  return (
    <main className="app-shell" dir="rtl">
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="إغلاق القائمة" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <a className="brand" href="#" onClick={(event) => event.preventDefault()} aria-label="فراعنة AI">
            <span className="brand-mark"><Icon name="sparkles" size={19} /></span>
            <span>فراعنة <b>AI</b></span>
          </a>
          <button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="إغلاق القائمة">
            <Icon name="close" />
          </button>
        </div>
        <button className="new-chat-button" onClick={startNewChat}>
          <Icon name="plus" size={18} />
          <span>محادثة جديدة</span>
          <span className="shortcut">⌘ K</span>
        </button>
        {historySearchOpen ? (
          <div className="sidebar-search-field">
            <Icon name="search" size={17} />
            <input
              autoFocus
              aria-label="ابحث في محادثاتك"
              placeholder="ابحث في محادثاتك"
              value={historyQuery}
              onChange={(event) => setHistoryQuery(event.target.value)}
            />
            <button
              className="search-close"
              aria-label="إغلاق البحث"
              onClick={() => {
                setHistorySearchOpen(false);
                setHistoryQuery("");
              }}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        ) : (
          <button className="sidebar-search" onClick={() => setHistorySearchOpen(true)}>
            <Icon name="search" size={17} />
            <span>ابحث في محادثاتك</span>
            <span className="shortcut">⌘ F</span>
          </button>
        )}

        <div className="history-heading">محادثاتك</div>
        <nav className="conversation-list" aria-label="سجل المحادثات">
          {visibleConversations.length > 0 && (
            <div className="history-group">
              <div className="history-label">الأحدث</div>
              {visibleConversations.map((conversation) => (
                <div className={`conversation-row ${activeId === conversation.id ? "conversation-active" : ""}`} key={conversation.id}>
                  <button
                    className="conversation-link"
                    onClick={() => {
                      setActiveId(conversation.id);
                      setError("");
                      setSidebarOpen(false);
                    }}
                    title={conversation.title}
                  >
                    {conversation.title}
                  </button>
                  <button className="delete-chat" aria-label={`حذف ${conversation.title}`} onClick={() => deleteConversation(conversation.id)}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {hydrated && conversations.length === 0 && <p className="empty-history">ستظهر محادثاتك هنا</p>}
          {historyQuery.trim() && visibleConversations.length === 0 && <p className="empty-history">لا توجد محادثة تطابق بحثك</p>}
        </nav>

        <div className="sidebar-footer">
          <div className="profile-avatar">ف</div>
          <div className="profile-copy">
            <strong>حساب تجريبي</strong>
            <span>المحادثات محفوظة على جهازك</span>
          </div>
          <button className="icon-button profile-menu" aria-label="خيارات الحساب">···</button>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setSidebarOpen(true)} aria-label="فتح القائمة">
            <Icon name="menu" />
          </button>
          <div className="model-selector">فراعنة AI <span className="model-badge">مساعد</span></div>
        </header>

        {activeConversation ? (
          <div className="chat-scroll">
            <div className="message-list">
              {activeConversation.messages.map((message, index) => (
                <article className={`message message-${message.role}`} key={`${activeConversation.id}-${index}`}>
                  {message.role === "assistant" && <div className="assistant-avatar"><Icon name="sparkles" size={17} /></div>}
                  <div className="message-content">
                    {message.role === "user" && <div className="message-author">أنت</div>}
                    <p>{message.content}</p>
                  </div>
                </article>
              ))}
              {loading && (
                <article className="message message-assistant">
                  <div className="assistant-avatar"><Icon name="sparkles" size={17} /></div>
                  <div className="typing-indicator" aria-label="المساعد يكتب"><i /><i /><i /></div>
                </article>
              )}
              <div ref={endOfMessages} />
            </div>
          </div>
        ) : (
          <div className="welcome-area">
            <div className="welcome-mark"><Icon name="sparkles" size={25} /></div>
            <p className="eyebrow">مساحة تفكيرك تبدأ من هنا</p>
            <h1>أهلاً بك،<br /><span>كيف أقدر أساعدك؟</span></h1>
            <p className="welcome-description">اسأل، استكشف، أو ابدأ بفكرة جديدة. أنا هنا لأساعدك خطوة بخطوة.</p>
            <div className="suggestion-grid">
              <button onClick={() => void submitMessage("ساعدني أرتب أفكاري وأضع خطة واضحة لمشروعي.", Date.now())}>
                <span className="suggestion-icon violet">✦</span>
                <span><b>خطط لمشروعك</b><small>حوّل الفكرة إلى خطوات عملية</small></span>
              </button>
              <button onClick={() => void submitMessage("اشرح لي موضوعاً صعباً بطريقة بسيطة مع مثال.", Date.now())}>
                <span className="suggestion-icon blue">◈</span>
                <span><b>تعلّم شيئاً جديداً</b><small>شرح مبسط مع أمثلة واضحة</small></span>
              </button>
              <button onClick={() => void submitMessage("اكتب لي رسالة مهنية قصيرة للتواصل مع عميل جديد.", Date.now())}>
                <span className="suggestion-icon orange">✎</span>
                <span><b>اكتب بثقة</b><small>رسائل وأفكار بصوتك الخاص</small></span>
              </button>
              <button onClick={() => void submitMessage("اقترح عليّ أفكاراً إبداعية لمحتوى على وسائل التواصل.", Date.now())}>
                <span className="suggestion-icon green">⌁</span>
                <span><b>اكتشف أفكاراً</b><small>ابدأ من زاوية مختلفة</small></span>
              </button>
            </div>
          </div>
        )}

        <div className={`composer-wrap ${activeConversation ? "composer-in-chat" : ""}`}>
          <form className="composer" onSubmit={handleSubmit}>
            <textarea
              id="chat-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="اكتب رسالتك هنا..."
              rows={1}
              aria-label="رسالتك"
            />
            <div className="composer-toolbar">
              <div className="composer-tools">
                <input ref={fileInput} className="visually-hidden" type="file" accept=".txt,.md,.csv,.json,.log" onChange={handleFileChange} />
                <button type="button" className="tool-button" onClick={() => fileInput.current?.click()} aria-label="إرفاق ملف نصي">
                  <Icon name="paperclip" size={18} /><span>إرفاق ملف</span>
                </button>
                <span className="file-hint">TXT · MD · CSV</span>
              </div>
              <button className="send-button" type="submit" disabled={!input.trim() || loading} aria-label="إرسال الرسالة">
                <Icon name="send" size={17} />
              </button>
            </div>
          </form>
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              {activeConversation && !loading && (
                <button onClick={() => {
                  const lastUserMessage = [...activeConversation.messages].reverse().find((message) => message.role === "user");
                  if (lastUserMessage) void askAssistant(activeConversation.id, activeConversation.messages);
                }}>إعادة المحاولة</button>
              )}
            </div>
          )}
          <p className="disclaimer">قد يخطئ المساعد أحياناً. راجع المعلومات المهمة قبل الاعتماد عليها.</p>
        </div>
      </section>
    </main>
  );
}
