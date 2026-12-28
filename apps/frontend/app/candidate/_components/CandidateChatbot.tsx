"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../../_components/Icon";
import { useCandidatePortal } from "./CandidateContext";
import { buildAssistantReply, buildGreeting, CHAT_SUGGESTIONS } from "./chat";

interface ChatMessage {
  id: number;
  role: "assistant" | "user";
  text: string;
}

interface CandidateChatbotProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CandidateChatbot({ open, onOpenChange }: CandidateChatbotProps) {
  const portal = useCandidatePortal();
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    { id: 1, role: "assistant", text: buildGreeting(portal) },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const nextId = useRef(2);
  const timeoutRef = useRef<number | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    messagesRef.current?.scrollTo({ top: messagesRef.current.scrollHeight, behavior: "smooth" });
    inputRef.current?.focus();
  }, [open, messages, thinking]);

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || thinking) return;

    const userMessage: ChatMessage = { id: nextId.current++, role: "user", text };
    setMessages((previous) => [...previous, userMessage]);
    setInput("");
    setThinking(true);

    const contextSnapshot = {
      candidate: portal.candidate,
      profile: portal.profile,
      documents: portal.documents,
      approvals: portal.approvals,
      settings: portal.settings,
    };

    timeoutRef.current = window.setTimeout(() => {
      const reply = buildAssistantReply(text, contextSnapshot);
      setMessages((previous) => [
        ...previous,
        { id: nextId.current++, role: "assistant", text: reply },
      ]);
      setThinking(false);
      timeoutRef.current = null;
    }, 600);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          className="cp-chat-launcher"
          onClick={() => onOpenChange(true)}
          aria-label="Open TechStar AI Assistant"
          title="AI Assistant — ask about your preboarding"
        >
          <span className="cp-chat-launcher-icon">
            <Icon name="bot" size={24} />
          </span>
          <span className="cp-chat-launcher-dot" aria-hidden="true" />
        </button>
      )}

      {open && (
        <section className="cp-chat-panel" role="dialog" aria-label="TechStar AI Assistant">
          <header className="cp-chat-head">
            <span className="cp-chat-avatar">
              <Icon name="bot" size={20} />
            </span>
            <div className="cp-chat-title">
              <strong>TechStar Assistant</strong>
              <small>
                <i aria-hidden="true" />
                AI Assistant · UI preview
              </small>
            </div>
            <button
              type="button"
              className="cp-chat-close"
              onClick={() => onOpenChange(false)}
              aria-label="Close AI Assistant"
            >
              <Icon name="x" size={18} />
            </button>
          </header>

          <div className="cp-chat-messages" ref={messagesRef}>
            <div className="cp-chat-preview-note">
              <span className="cp-chat-badge">
                <Icon name="sparkles" size={12} />
                Preview
              </span>
              <p>
                Answers use your live preboarding data. Backend AI connection comes later.
              </p>
            </div>

            {messages.map((message) => (
              <div key={message.id} className={`cp-chat-msg is-${message.role}`}>
                {message.role === "assistant" && (
                  <span className="cp-chat-msg-avatar">
                    <Icon name="bot" size={14} />
                  </span>
                )}
                <div className="cp-chat-bubble">{message.text}</div>
              </div>
            ))}

            {thinking && (
              <div className="cp-chat-msg is-assistant">
                <span className="cp-chat-msg-avatar">
                  <Icon name="bot" size={14} />
                </span>
                <div className="cp-chat-bubble cp-chat-typing" aria-label="Assistant is typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
          </div>

          <div className="cp-chat-suggestions" aria-label="Suggested questions">
            {CHAT_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={thinking}
                onClick={() => send(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <form
            className="cp-chat-form"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about documents, profile or progress..."
              aria-label="Message the AI Assistant"
            />
            <button
              type="submit"
              disabled={!input.trim() || thinking}
              aria-label="Send message"
            >
              <Icon name="send-horizontal" size={18} />
            </button>
          </form>
          <p className="cp-chat-foot">Preview mode · Not connected to an AI backend yet</p>
        </section>
      )}
    </>
  );
}
