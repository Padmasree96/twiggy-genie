import React, { useState } from 'react';
import { AlertIcon, CheckCircleIcon, ClockIcon, ShieldIcon } from './Icons';

/**
 * Artisanal dining-ticket styled order confirmation card.
 * Enforces explicit human approval, plus a mandatory unchecked confirmation
 * box for high-value orders strictly above ₹2,000.
 */
export default function ApprovalCard({ approval, onApprove, busy }) {
  const [highValueChecked, setHighValueChecked] = useState(false);

  if (!approval || approval.status !== 'pending') {
    return null;
  }

  const requiresHV = Boolean(approval.requires_high_value_confirmation);
  const canApprove = !busy && (!requiresHV || highValueChecked);

  return (
    <div className={`ticket-card ${requiresHV ? 'ticket-high-value' : ''}`}>
      <div className="ticket-top">
        <div className="ticket-top-left">
          <span className="ticket-eyebrow">
            {requiresHV ? (
              <>
                <AlertIcon size={13} /> High-value approval required
              </>
            ) : (
              <>
                <ShieldIcon size={13} /> Order preview · awaiting approval
              </>
            )}
          </span>
          <h3>{approval.restaurant_name}</h3>
          {approval.eta && (
            <div className="ticket-eta">
              <ClockIcon size={13} />
              <span>
                Est. {approval.eta.eta_minutes} min · {approval.eta.distance_km} km
              </span>
            </div>
          )}
        </div>
        <div className="ticket-total-badge">
          <span className="ticket-total-label">Total</span>
          <strong>₹{approval.total_amount}</strong>
        </div>
      </div>

      <div className="ticket-perforation" aria-hidden="true">
        <span className="notch left" />
        <span className="perf-line" />
        <span className="notch right" />
      </div>

      <div className="ticket-body">
        {requiresHV && (
          <div className="ticket-hv-alert">
            <AlertIcon size={16} />
            <span>
              {approval.confirmation_notice ||
                `Order total exceeds ₹${approval.high_value_threshold || 2000}. Confirm explicitly below before placing.`}
            </span>
          </div>
        )}

        <ul className="ticket-items">
          {(approval.items || []).map((item) => (
            <li key={item.dish_id}>
              <span className="ticket-item-name">
                <span className="ticket-qty">{item.quantity}×</span>
                {item.dish_name}
              </span>
              <span className="ticket-item-price">₹{item.line_total}</span>
            </li>
          ))}
        </ul>

        <div className="ticket-breakdown">
          <div>
            <span>Subtotal</span>
            <span>₹{approval.subtotal}</span>
          </div>
          <div>
            <span>Delivery fee</span>
            <span className={approval.delivery_fee === 0 ? 'free-tag' : ''}>
              {approval.delivery_fee === 0 ? 'Complimentary' : `₹${approval.delivery_fee}`}
            </span>
          </div>
          <div className="ticket-grand">
            <span>Amount due</span>
            <span>₹{approval.total_amount}</span>
          </div>
        </div>

        {requiresHV && (
          <label className="hv-confirm-box">
            <input
              type="checkbox"
              checked={highValueChecked}
              onChange={(e) => setHighValueChecked(e.target.checked)}
              disabled={busy}
            />
            <span>
              I explicitly approve placing this high-value order of{' '}
              <strong>₹{approval.total_amount}</strong> (above ₹
              {approval.high_value_threshold || 2000}).
            </span>
          </label>
        )}

        <div className="ticket-actions">
          <button
            type="button"
            className="btn btn-cta"
            disabled={!canApprove}
            onClick={() => onApprove(true, highValueChecked)}
          >
            <CheckCircleIcon size={16} />
            <span>{busy ? 'Placing order...' : 'Approve & place order'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => onApprove(false, false)}
          >
            Decline
          </button>
        </div>
      </div>
    </div>
  );
}
