import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  agentApi,
  authApi,
  commerceApi,
  getStoredToken,
  setStoredToken,
} from './api';
import { STARTER_PROMPTS, SUPPORTED_CITIES } from './constants';
import ApprovalCard from './components/ApprovalCard';
import AuthScreen from './components/AuthScreen';
import { BrandMark, BrandWordmark } from './components/BrandLogo';
import {
  BagIcon,
  LeafIcon,
  LogOutIcon,
  MapPinIcon,
  MenuIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  SendIcon,
  ShieldIcon,
  SparkIcon,
  XIcon,
} from './components/Icons';
import SidePanel from './components/SidePanel';
import StreamingText from './components/StreamingText';
import ToolCallList from './components/ToolActivity';

function PromptIcon({ type }) {
  switch (type) {
    case 'search':
      return <SearchIcon size={17} />;
    case 'leaf':
      return <LeafIcon size={17} />;
    case 'bag':
      return <BagIcon size={17} />;
    case 'receipt':
      return <ReceiptIcon size={17} />;
    default:
      return <SparkIcon size={17} />;
  }
}

export default function App() {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(() => Boolean(getStoredToken()));

  const [agentStatus, setAgentStatus] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [pendingApproval, setPendingApproval] = useState(null);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [error, setError] = useState('');

  const [cart, setCart] = useState(null);
  const [orders, setOrders] = useState([]);
  const [commerceBusy, setCommerceBusy] = useState(false);

  const [rightTab, setRightTab] = useState('cart');
  const [leftOpenMobile, setLeftOpenMobile] = useState(false);
  const [rightOpenMobile, setRightOpenMobile] = useState(false);

  const chatEndRef = useRef(null);
  const approvalRef = useRef(null);
  const composerRef = useRef(null);

  const handleLogout = useCallback(() => {
    setStoredToken('');
    setToken('');
    setUser(null);
    setConversations([]);
    setConversationId(null);
    setMessages([]);
    setPendingApproval(null);
    setCart(null);
    setOrders([]);
    setError('');
  }, []);

  const refreshCommerce = useCallback(
    async (activeToken) => {
      const tok = activeToken || token;
      if (!tok) return;
      try {
        const [cartData, orderData] = await Promise.all([
          commerceApi.getCart(tok, handleLogout),
          commerceApi.listOrders(tok, handleLogout),
        ]);
        setCart(cartData);
        setOrders(orderData || []);
      } catch (err) {
        if (err.status !== 401) {
          setError(err.message);
        }
      }
    },
    [token, handleLogout]
  );

  const refreshConversations = useCallback(
    async (activeToken) => {
      const tok = activeToken || token;
      if (!tok) return;
      try {
        const list = await agentApi.listConversations(tok, handleLogout);
        setConversations(list || []);
      } catch {
        // Ignore transient sidebar refresh errors.
      }
    },
    [token, handleLogout]
  );

  useEffect(() => {
    agentApi.status().then(setAgentStatus).catch(() => setAgentStatus(null));
  }, []);

  useEffect(() => {
    if (!token) {
      setBooting(false);
      return;
    }
    let cancelled = false;
    setBooting(true);
    authApi
      .me(token, handleLogout)
      .then((me) => {
        if (cancelled) return;
        setUser(me);
        return Promise.all([refreshConversations(token), refreshCommerce(token)]);
      })
      .catch(() => {
        if (!cancelled) {
          handleLogout();
        }
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleLogout, refreshConversations, refreshCommerce]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, pendingApproval]);

  function handleAuthenticated(nextToken, nextUser) {
    setStoredToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setError('');
  }

  function startNewConversation() {
    setConversationId(null);
    setMessages([]);
    setPendingApproval(null);
    setError('');
    setLeftOpenMobile(false);
    composerRef.current?.focus();
  }

  function triggerQuickSearch() {
    const cityHint = SUPPORTED_CITIES.includes(user?.city) ? user.city : 'Bengaluru';
    setInput(`Find open restaurants in ${cityHint}`);
    composerRef.current?.focus();
  }

  function focusApprovalCard() {
    setRightOpenMobile(false);
    approvalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function selectConversation(targetId) {
    if (!token || sending) return;
    setError('');
    try {
      const detail = await agentApi.getConversation(token, targetId, handleLogout);
      setConversationId(detail.conversation_id);
      setMessages(
        (detail.messages || []).map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          toolCalls: [],
          animate: false,
        }))
      );
      setPendingApproval(detail.pending_approval || null);
      setLeftOpenMobile(false);
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendMessage(textOverride) {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending || !token) return;

    setError('');
    if (textOverride === undefined) {
      setInput('');
    }
    const tempUserId = `user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', text: trimmed, toolCalls: [], animate: false },
    ]);
    setSending(true);

    try {
      const payload = { message: trimmed };
      if (conversationId) {
        payload.conversation_id = conversationId;
      }
      const res = await agentApi.chat(token, payload, handleLogout);
      setConversationId(res.conversation_id);
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          toolCalls: res.tool_calls || [],
          model: res.model,
          animate: true,
        },
      ]);
      setPendingApproval(res.pending_approval || null);
      await Promise.all([refreshConversations(token), refreshCommerce(token)]);
      if (res.pending_approval) {
        setRightTab('cart');
      }
    } catch (err) {
      setError(err.message || 'Failed to get response from Twiggy Genie.');
      setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
      if (textOverride === undefined) {
        setInput(trimmed);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleApprovalDecision(approved, highValueConfirmed) {
    if (!conversationId || !token || approvalBusy) return;
    setError('');
    setApprovalBusy(true);
    try {
      const res = await agentApi.approveOrder(
        token,
        conversationId,
        {
          approved,
          high_value_confirmed: Boolean(highValueConfirmed),
        },
        handleLogout
      );
      setPendingApproval(null);
      setMessages((prev) => [
        ...prev,
        {
          id: `approval-${Date.now()}`,
          role: 'assistant',
          text: res.message,
          animate: true,
          toolCalls:
            res.status === 'PLACED' && res.order
              ? [
                  {
                    name: 'place_order',
                    input: { approved: true, high_value_confirmed: Boolean(highValueConfirmed) },
                    is_error: false,
                    summary: `Order ${res.order.id} status=${res.order.status}`,
                  },
                ]
              : [],
        },
      ]);
      await Promise.all([refreshConversations(token), refreshCommerce(token)]);
      if (res.status === 'PLACED') {
        setRightTab('orders');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setApprovalBusy(false);
    }
  }

  async function handleUpdateCartItem(dishId, nextQty) {
    if (!token) return;
    setCommerceBusy(true);
    setError('');
    try {
      const updated = await commerceApi.updateCartItem(token, dishId, Math.max(0, nextQty), handleLogout);
      setCart(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setCommerceBusy(false);
    }
  }

  async function handleRemoveCartItem(dishId) {
    if (!token) return;
    setCommerceBusy(true);
    setError('');
    try {
      const updated = await commerceApi.removeCartItem(token, dishId, handleLogout);
      setCart(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setCommerceBusy(false);
    }
  }

  async function handleClearCart() {
    if (!token) return;
    setCommerceBusy(true);
    setError('');
    try {
      const updated = await commerceApi.clearCart(token, handleLogout);
      setCart(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setCommerceBusy(false);
    }
  }

  async function handleCancelOrder(orderId) {
    if (!token) return;
    setCommerceBusy(true);
    setError('');
    try {
      await commerceApi.cancelOrder(token, orderId, handleLogout);
      await refreshCommerce(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setCommerceBusy(false);
    }
  }

  async function handleAdvanceOrder(orderId) {
    if (!token) return;
    setCommerceBusy(true);
    setError('');
    try {
      await commerceApi.advanceOrder(token, orderId, handleLogout);
      await refreshCommerce(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setCommerceBusy(false);
    }
  }

  const latestToolCalls = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].toolCalls && messages[i].toolCalls.length > 0) {
        return messages[i].toolCalls;
      }
    }
    return [];
  }, [messages]);

  const usedToolNames = useMemo(() => {
    const names = new Set();
    messages.forEach((m) => (m.toolCalls || []).forEach((c) => names.add(c.name)));
    return names;
  }, [messages]);

  const cartItemCount = (cart?.items || []).reduce((sum, item) => sum + item.quantity, 0);
  const firstName = (user?.name || 'Guest').split(' ')[0];
  const userInitial = firstName.charAt(0).toUpperCase();

  if (booting) {
    return (
      <div className="boot-screen">
        <BrandMark size={58} variant="forest" />
        <div className="boot-loader">
          <span className="spinner" />
          <span>Setting your table...</span>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const rawProvider = (agentStatus?.provider || '').toLowerCase();
  const providerLabel =
    rawProvider === 'openrouter'
      ? 'OpenRouter'
      : rawProvider === 'ollama'
        ? 'Ollama'
        : agentStatus?.provider || 'AI';

  return (
    <div className="app-shell">
      <div className={`sidebar-wrap ${leftOpenMobile ? 'open' : ''}`}>
        <aside className="sidebar">
          <div className="sidebar-head">
            <BrandWordmark size={34} variant="forest" subtitle={agentStatus?.model || providerLabel} />
            <button
              type="button"
              className="icon-btn panel-close-mobile"
              onClick={() => setLeftOpenMobile(false)}
              aria-label="Close sidebar"
            >
              <XIcon size={17} />
            </button>
          </div>

          <button type="button" className="btn btn-cta btn-block" onClick={startNewConversation}>
            <PlusIcon size={16} />
            <span>New conversation</span>
          </button>

          <div className="sidebar-label">Recent chats</div>
          <ul className="conv-list">
            {conversations.length === 0 ? (
              <li className="conv-empty">Your conversation history appears here.</li>
            ) : (
              conversations.map((conv) => (
                <li key={conv.conversation_id}>
                  <button
                    type="button"
                    className={`conv-item ${conv.conversation_id === conversationId ? 'active' : ''}`}
                    onClick={() => selectConversation(conv.conversation_id)}
                  >
                    <span className="conv-title">{conv.title}</span>
                    {conv.has_pending_approval && (
                      <span className="conv-pending-dot" title="Order approval pending" />
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>

          <div className="profile-card">
            <div className="profile-card-top">
              <div className="avatar-circle">{userInitial}</div>
              <div className="profile-meta">
                <strong>{user.name}</strong>
                <span>
                  {user.diet} · {user.city}
                  {user.budget ? ` · ₹${user.budget}` : ''}
                </span>
              </div>
            </div>
            {user.allergens?.length > 0 && (
              <div className="profile-allergens">
                <ShieldIcon size={13} />
                <span>Blocking: {user.allergens.join(', ')}</span>
              </div>
            )}
            <button type="button" className="btn btn-secondary btn-small btn-block" onClick={handleLogout}>
              <LogOutIcon size={14} />
              <span>Log out</span>
            </button>
          </div>
        </aside>
      </div>

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setLeftOpenMobile(true)}
              aria-label="Open conversations"
            >
              <MenuIcon size={18} />
            </button>
            <div className="topbar-mobile-logo">
              <BrandMark size={30} variant="forest" />
            </div>
            <div className="topbar-titles">
              <span className="topbar-title">Twiggy Genie</span>
              <div className="topbar-meta">
                {conversationId ? (
                  <code className="id-chip">{conversationId}</code>
                ) : (
                  <span className="muted-tiny">Fresh session</span>
                )}
                {agentStatus && (
                  <span className={`live-pill ${agentStatus.configured ? 'ok' : 'warn'}`}>
                    <span className="live-dot" />
                    {agentStatus.configured ? `${providerLabel} ready` : `${providerLabel} unavailable`}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="btn btn-ghost btn-small desktop-only"
              onClick={triggerQuickSearch}
            >
              <SearchIcon size={15} />
              <span>Quick search</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small desktop-only"
              onClick={startNewConversation}
            >
              <PlusIcon size={15} />
              <span>New chat</span>
            </button>
            <button
              type="button"
              className="icon-btn mobile-bag-btn mobile-only"
              onClick={() => setRightOpenMobile(true)}
              aria-label="Open bag and orders"
            >
              <BagIcon size={18} />
              {cartItemCount > 0 && <span className="badge-dot">{cartItemCount}</span>}
            </button>
          </div>
        </header>

        {agentStatus && !agentStatus.configured && (
          <div className="banner banner-warning">
            <span>
              {rawProvider === 'ollama' ? (
                <>
                  Local Ollama is not configured. Set <code>OLLAMA_BASE_URL</code> and{' '}
                  <code>OLLAMA_MODEL</code> and ensure <code>ollama serve</code> is running.
                </>
              ) : (
                <>
                  {providerLabel} is not configured. Set <code>OPENROUTER_API_KEY</code> and{' '}
                  <code>OPENROUTER_MODEL</code> on the backend server.
                </>
              )}
            </span>
          </div>
        )}

        {error && (
          <div className="banner banner-error">
            <span>{error}</span>
            <button type="button" className="btn-link" onClick={() => setError('')}>
              Dismiss
            </button>
          </div>
        )}

        <div className="chat-scroll">
          {messages.length === 0 ? (
            <div className="welcome-wrap">
              <section className="hero-card">
                <div className="hero-copy">
                  <div className="hero-brand-row">
                    <BrandMark size={44} variant="light" />
                    <span className="hero-kicker">Curated for {firstName}</span>
                  </div>
                  <h1>What shall the Genie conjure tonight?</h1>
                  <p>
                    Every suggestion honors your <strong>{user.diet}</strong> profile
                    {user.allergens?.length > 0 ? (
                      <>
                        {' '}and keeps <strong>{user.allergens.join(', ')}</strong> off your plate
                      </>
                    ) : null}
                    . No order is placed without your explicit sign-off.
                  </p>
                  <div className="hero-pills">
                    <span className="hero-pill">
                      <MapPinIcon size={13} /> {user.city}
                    </span>
                    <span className="hero-pill">
                      <LeafIcon size={13} /> {user.diet}
                    </span>
                    {user.budget && (
                      <span className="hero-pill">Budget ₹{user.budget}</span>
                    )}
                    <span className="hero-pill accent">
                      <ShieldIcon size={13} /> Approval locked
                    </span>
                  </div>
                </div>
                <div className="hero-media">
                  <img
                    src="/images/welcome-dish.jpg"
                    alt="Plated artisanal vegetarian bowl with herbs and spices"
                  />
                </div>
              </section>

              <div className="prompts-section">
                <div className="prompts-label">Suggested prompts</div>
                <div className="prompt-grid">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      className="prompt-card"
                      onClick={() => sendMessage(item.prompt)}
                      disabled={sending}
                    >
                      <span className="prompt-icon">
                        <PromptIcon type={item.icon} />
                      </span>
                      <span className="prompt-meta">{item.category}</span>
                      <strong>{item.title}</strong>
                      <span className="prompt-text">{item.prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="message-stream">
              {messages.map((msg) => (
                <article key={msg.id} className={`msg-row ${msg.role}`}>
                  {msg.role === 'assistant' && (
                    <div className="msg-avatar">
                      <BrandMark size={30} variant="forest" />
                    </div>
                  )}
                  <div className="msg-stack">
                    <div className={`msg-bubble ${msg.role}`}>
                      {msg.role === 'assistant' ? (
                        <StreamingText text={msg.text} animate={Boolean(msg.animate)} />
                      ) : (
                        <div className="message-text">{msg.text}</div>
                      )}
                    </div>
                    {msg.role === 'assistant' && msg.toolCalls?.length > 0 && (
                      <ToolCallList toolCalls={msg.toolCalls} />
                    )}
                  </div>
                </article>
              ))}

              {sending && (
                <article className="msg-row assistant">
                  <div className="msg-avatar">
                    <BrandMark size={30} variant="forest" />
                  </div>
                  <div className="msg-bubble assistant typing-card">
                    <span className="typing-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span>Consulting MCP tools &amp; crafting your reply…</span>
                  </div>
                </article>
              )}

              {pendingApproval && (
                <div ref={approvalRef} className="approval-row">
                  <ApprovalCard
                    approval={pendingApproval}
                    onApprove={handleApprovalDecision}
                    busy={approvalBusy}
                  />
                </div>
              )}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        <div className="composer-wrap">
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              ref={composerRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask for restaurants, spice levels, dietary options, or checkout…"
              disabled={sending}
            />
            <button type="submit" className="btn btn-cta composer-send" disabled={sending || !input.trim()}>
              <SendIcon size={16} />
              <span>{sending ? 'Sending' : 'Send'}</span>
            </button>
          </form>
        </div>
      </main>

      <div className={`right-wrap ${rightOpenMobile ? 'open' : ''}`}>
        <SidePanel
          activeTab={rightTab}
          onTabChange={setRightTab}
          latestToolCalls={latestToolCalls}
          usedToolNames={usedToolNames}
          cart={cart}
          orders={orders}
          pendingApproval={pendingApproval}
          onUpdateCartItem={handleUpdateCartItem}
          onRemoveCartItem={handleRemoveCartItem}
          onClearCart={handleClearCart}
          onCancelOrder={handleCancelOrder}
          onAdvanceOrder={handleAdvanceOrder}
          onRefreshCommerce={() => refreshCommerce(token)}
          onFocusApproval={focusApprovalCard}
          commerceBusy={commerceBusy}
          onCloseMobile={() => setRightOpenMobile(false)}
        />
      </div>

      {(leftOpenMobile || rightOpenMobile) && (
        <div
          className="backdrop"
          onClick={() => {
            setLeftOpenMobile(false);
            setRightOpenMobile(false);
          }}
        />
      )}
    </div>
  );
}
