import React, { useEffect, useState } from 'react';

const INLINE_FORMAT_RE = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;

/**
 * Safely render minimal inline Markdown (**bold** and `code`) as React elements
 * without dangerouslySetInnerHTML so literal asterisks do not leak into chat.
 */
function renderInlineMarkdown(input) {
  const parts = input.split(INLINE_FORMAT_RE);
  return parts.map((part, idx) => {
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Smooth client-side reveal for newly arrived assistant replies while keeping
 * the backend /api/agent/chat contract completely unchanged.
 * Clicking the text completes the reveal immediately.
 */
export default function StreamingText({ text, animate = false }) {
  const [visibleCount, setVisibleCount] = useState(animate ? 0 : text.length);

  useEffect(() => {
    if (!animate) {
      setVisibleCount(text.length);
      return undefined;
    }
    setVisibleCount(0);
    const step = Math.max(2, Math.ceil(text.length / 55));
    const timer = window.setInterval(() => {
      setVisibleCount((prev) => {
        if (prev + step >= text.length) {
          window.clearInterval(timer);
          return text.length;
        }
        return prev + step;
      });
    }, 18);
    return () => window.clearInterval(timer);
  }, [text, animate]);

  const isStreaming = animate && visibleCount < text.length;
  const visibleText = text.slice(0, visibleCount);

  return (
    <div
      className="message-text"
      onClick={() => isStreaming && setVisibleCount(text.length)}
      title={isStreaming ? 'Click to show full message' : undefined}
    >
      {renderInlineMarkdown(visibleText)}
      {isStreaming && <span className="stream-cursor" aria-hidden="true" />}
    </div>
  );
}
