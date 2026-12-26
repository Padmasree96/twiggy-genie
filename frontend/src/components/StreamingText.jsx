import React, { useEffect, useState } from 'react';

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

  return (
    <div
      className="message-text"
      onClick={() => isStreaming && setVisibleCount(text.length)}
      title={isStreaming ? 'Click to show full message' : undefined}
    >
      {text.slice(0, visibleCount)}
      {isStreaming && <span className="stream-cursor" aria-hidden="true" />}
    </div>
  );
}
