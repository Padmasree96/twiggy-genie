import React from 'react';
import { MCP_TOOLS, ORDER_TIMELINE_STEPS } from '../constants';
import {
  AlertIcon,
  BagIcon,
  CheckCircleIcon,
  ClockIcon,
  CloseCircleIcon,
  ReceiptIcon,
  ToolIcon,
  XIcon,
} from './Icons';

function OrderTimeline({ status }) {
  if (status === 'CANCELLED') {
    return (
      <div className="timeline-cancelled">
        <CloseCircleIcon size={15} />
        <span>Order cancelled</span>
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    ORDER_TIMELINE_STEPS.findIndex((s) => s.key === status)
  );

  return (
    <div className="order-timeline" aria-label={`Order status: ${status}`}>
      {ORDER_TIMELINE_STEPS.map((step, idx) => {
        const done = idx < activeIdx || status === 'DELIVERED';
        const current = idx === activeIdx && status !== 'DELIVERED';
        return (
          <div
            key={step.key}
            className={`timeline-step ${done ? 'done' : ''} ${current ? 'current' : ''}`}
          >
            <div className="timeline-track">
              <span className="timeline-dot">
                {done ? <CheckCircleIcon size={12} /> : <span className="timeline-inner-dot" />}
              </span>
              {idx < ORDER_TIMELINE_STEPS.length - 1 && <span className="timeline-line" />}
            </div>
            <span className="timeline-label">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function SidePanel({
  activeTab,
  onTabChange,
  latestToolCalls,
  usedToolNames,
  cart,
  orders,
  pendingApproval,
  onUpdateCartItem,
  onRemoveCartItem,
  onClearCart,
  onCancelOrder,
  onAdvanceOrder,
  onRefreshCommerce,
  onFocusApproval,
  commerceBusy,
  onCloseMobile,
}) {
  const latestMap = {};
  (latestToolCalls || []).forEach((call) => {
    latestMap[call.name] = call;
  });

  const cartItemCount = (cart?.items || []).reduce((sum, item) => sum + item.quantity, 0);

  return (
    <aside className="side-panel">
      <div className="panel-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cart'}
          className={`panel-tab ${activeTab === 'cart' ? 'active' : ''}`}
          onClick={() => onTabChange('cart')}
        >
          <span>Bag</span>
          {cartItemCount > 0 && <span className="tab-count">{cartItemCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'orders'}
          className={`panel-tab ${activeTab === 'orders' ? 'active' : ''}`}
          onClick={() => onTabChange('orders')}
        >
          <span>Orders</span>
          {orders?.length > 0 && <span className="tab-count">{orders.length}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tools'}
          className={`panel-tab ${activeTab === 'tools' ? 'active' : ''}`}
          onClick={() => onTabChange('tools')}
        >
          <span>MCP</span>
        </button>
        {onCloseMobile && (
          <button
            type="button"
            className="icon-btn panel-close-mobile"
            onClick={onCloseMobile}
            aria-label="Close panel"
          >
            <XIcon size={17} />
          </button>
        )}
      </div>

      <div className="panel-body">
        {activeTab === 'cart' && (
          <div className="cart-panel">
            {pendingApproval && pendingApproval.status === 'pending' && (
              <button
                type="button"
                className={`pending-strip ${pendingApproval.requires_high_value_confirmation ? 'hv' : ''}`}
                onClick={onFocusApproval}
              >
                <AlertIcon size={15} />
                <span>
                  {pendingApproval.requires_high_value_confirmation
                    ? `High-value approval pending · ₹${pendingApproval.total_amount}`
                    : `Approval pending · ₹${pendingApproval.total_amount}`}
                </span>
              </button>
            )}

            <div className="panel-head-row">
              <div>
                <span className="panel-kicker">Your Bag</span>
                <h3>{cart?.restaurant_name || 'No restaurant selected'}</h3>
              </div>
              <button
                type="button"
                className="btn-link"
                onClick={onRefreshCommerce}
                disabled={commerceBusy}
              >
                Refresh
              </button>
            </div>

            {!cart || cart.items.length === 0 ? (
              <div className="empty-card">
                <div className="empty-icon">
                  <BagIcon size={24} />
                </div>
                <h4>Your bag is waiting</h4>
                <p>Ask Twiggy Genie to discover dishes tailored to your diet and budget.</p>
              </div>
            ) : (
              <>
                <ul className="cart-list">
                  {cart.items.map((item) => (
                    <li key={item.dish_id} className="cart-row">
                      <div className="cart-row-top">
                        <div>
                          <strong>{item.dish_name}</strong>
                          <div className="cart-row-meta">
                            <span className={`diet-dot ${item.veg_type}`} />
                            <span>
                              {item.veg_type}
                              {item.jain_friendly ? ' · jain' : ''}
                            </span>
                            <span>· ₹{item.unit_price}</span>
                          </div>
                        </div>
                        <strong className="cart-row-price">₹{item.line_total}</strong>
                      </div>
                      <div className="cart-row-bottom">
                        <div className="qty-stepper">
                          <button
                            type="button"
                            disabled={commerceBusy}
                            onClick={() => onUpdateCartItem(item.dish_id, item.quantity - 1)}
                            aria-label="Decrease quantity"
                          >
                            −
                          </button>
                          <span>{item.quantity}</span>
                          <button
                            type="button"
                            disabled={commerceBusy}
                            onClick={() => onUpdateCartItem(item.dish_id, item.quantity + 1)}
                            aria-label="Increase quantity"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          className="btn-link danger"
                          disabled={commerceBusy}
                          onClick={() => onRemoveCartItem(item.dish_id)}
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="bag-totals">
                  <div>
                    <span>Subtotal</span>
                    <span>₹{cart.subtotal}</span>
                  </div>
                  <div>
                    <span>Delivery fee</span>
                    <span className={cart.delivery_fee === 0 ? 'free-tag' : ''}>
                      {cart.delivery_fee === 0 ? 'Complimentary' : `₹${cart.delivery_fee}`}
                    </span>
                  </div>
                  <div className="bag-grand-total">
                    <span>Grand total</span>
                    <span>₹{cart.grand_total}</span>
                  </div>
                </div>

                {cart.grand_total > 2000 && (
                  <div className="alert alert-warning">
                    Total exceeds ₹2,000. Explicit high-value confirmation will be required at checkout.
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  disabled={commerceBusy}
                  onClick={onClearCart}
                >
                  Clear bag
                </button>
              </>
            )}
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="orders-panel">
            <div className="panel-head-row">
              <div>
                <span className="panel-kicker">Tracking</span>
                <h3>Order Timeline</h3>
              </div>
              <button
                type="button"
                className="btn-link"
                onClick={onRefreshCommerce}
                disabled={commerceBusy}
              >
                Refresh
              </button>
            </div>

            {!orders || orders.length === 0 ? (
              <div className="empty-card">
                <div className="empty-icon">
                  <ReceiptIcon size={24} />
                </div>
                <h4>No orders yet</h4>
                <p>Once you approve a preview, live tracking appears right here.</p>
              </div>
            ) : (
              <ul className="orders-stack">
                {orders.map((order) => {
                  const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';
                  const canAdvance = order.status !== 'DELIVERED' && order.status !== 'CANCELLED';
                  return (
                    <li key={order.id} className="order-ticket">
                      <div className="order-ticket-head">
                        <div>
                          <code>{order.id}</code>
                          <h4>{order.restaurant_name || order.restaurant_id}</h4>
                        </div>
                        <span className="order-price">₹{order.total_amount}</span>
                      </div>

                      <p className="order-items-line">
                        {order.items.map((it) => `${it.quantity}× ${it.dish_name}`).join(' · ')}
                      </p>

                      {order.eta_minutes != null && order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && (
                        <div className="order-eta-line">
                          <ClockIcon size={13} />
                          <span>ETA {order.eta_minutes} min</span>
                        </div>
                      )}

                      <OrderTimeline status={order.status} />

                      {(canCancel || canAdvance) && (
                        <div className="order-ticket-actions">
                          {canAdvance && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              disabled={commerceBusy}
                              onClick={() => onAdvanceOrder(order.id)}
                            >
                              Advance status
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-small"
                              disabled={commerceBusy}
                              onClick={() => onCancelOrder(order.id)}
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'tools' && (
          <div className="tools-panel">
            <div className="panel-head-row">
              <div>
                <span className="panel-kicker">Guardrails</span>
                <h3>8 MCP Tools</h3>
              </div>
            </div>
            <p className="panel-lead">
              Every action flows exclusively through these authenticated MCP tools.
            </p>
            <ul className="mcp-grid">
              {MCP_TOOLS.map((tool) => {
                const latest = latestMap[tool.name];
                const everUsed = usedToolNames.has(tool.name);
                const state = latest
                  ? latest.is_error
                    ? 'error'
                    : 'active'
                  : everUsed
                    ? 'used'
                    : 'idle';
                return (
                  <li key={tool.name} className={`mcp-tile ${state}`}>
                    <div className="mcp-tile-top">
                      <span className="mcp-tile-icon">
                        <ToolIcon name={tool.name} size={14} />
                      </span>
                      <span className={`mcp-badge ${state}`}>
                        {latest ? (latest.is_error ? 'Blocked' : 'Active') : everUsed ? 'Used' : 'Ready'}
                      </span>
                    </div>
                    <code className="mcp-tile-name">{tool.name}</code>
                    <p className="mcp-tile-desc">{tool.desc}</p>
                    {latest && <div className="mcp-tile-summary">{latest.summary}</div>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}
