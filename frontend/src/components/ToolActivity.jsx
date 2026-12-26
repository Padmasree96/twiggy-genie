import React, { useState } from 'react';
import { ChevronIcon, LayersIcon, ToolIcon } from './Icons';

/**
 * Compact, clearly separated expandable MCP tool trace attached to an
 * assistant message so users can inspect every tool call without clutter.
 */
export default function ToolCallList({ toolCalls }) {
  const [sectionOpen, setSectionOpen] = useState(false);
  const [expandedIndex, setExpandedIndex] = useState(null);

  if (!toolCalls || toolCalls.length === 0) {
    return null;
  }

  const errorCount = toolCalls.filter((c) => c.is_error).length;

  return (
    <div className="tool-trace">
      <button
        type="button"
        className={`tool-trace-toggle ${errorCount > 0 ? 'has-error' : ''}`}
        onClick={() => setSectionOpen((prev) => !prev)}
        aria-expanded={sectionOpen}
      >
        <span className="tool-trace-meta">
          <LayersIcon size={14} />
          <span>
            {toolCalls.length} MCP {toolCalls.length === 1 ? 'tool call' : 'tool calls'}
          </span>
          {errorCount > 0 && <span className="trace-err-count">{errorCount} blocked</span>}
        </span>
        <ChevronIcon open={sectionOpen} size={14} />
      </button>

      {!sectionOpen && (
        <div className="tool-trace-preview">
          {toolCalls.map((call, idx) => (
            <span
              key={`${call.name}-chip-${idx}`}
              className={`trace-chip ${call.is_error ? 'err' : 'ok'}`}
            >
              <ToolIcon name={call.name} size={11} />
              <code>{call.name}</code>
            </span>
          ))}
        </div>
      )}

      {sectionOpen && (
        <div className="tool-trace-list">
          {toolCalls.map((call, idx) => {
            const isOpen = expandedIndex === idx;
            return (
              <div key={`${call.name}-${idx}`} className={`trace-row ${call.is_error ? 'err' : 'ok'}`}>
                <button
                  type="button"
                  className="trace-row-head"
                  onClick={() => setExpandedIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                >
                  <span className="trace-row-title">
                    <ToolIcon name={call.name} size={14} />
                    <code>{call.name}</code>
                  </span>
                  <span className="trace-row-summary">{call.summary}</span>
                  <ChevronIcon open={isOpen} size={13} />
                </button>
                {isOpen && (
                  <div className="trace-row-detail">
                    <div className="trace-detail-line">
                      <strong>Outcome:</strong> {call.is_error ? 'Blocked / Error' : 'Completed'}
                    </div>
                    <div className="trace-detail-line">
                      <strong>Summary:</strong> {call.summary}
                    </div>
                    <div className="trace-detail-line">
                      <strong>Arguments:</strong>
                      <pre>{JSON.stringify(call.input || {}, null, 2)}</pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
