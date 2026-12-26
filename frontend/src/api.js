import { TOKEN_STORAGE_KEY } from './constants';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export function getStoredToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export async function apiRequest(path, { method = 'GET', body, token, onUnauthorized } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Unable to reach the Twiggy Genie backend. Make sure the FastAPI server is running.', 0);
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    let message = `Request failed (HTTP ${response.status})`;
    if (data && typeof data.detail === 'string') {
      message = data.detail;
    } else if (data && Array.isArray(data.detail)) {
      message = data.detail.map((item) => item.msg || JSON.stringify(item)).join('; ');
    }
    if (response.status === 401 && onUnauthorized) {
      onUnauthorized();
    }
    throw new ApiError(message, response.status);
  }

  return data;
}

export const authApi = {
  signup: (payload) => apiRequest('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  me: (token, onUnauthorized) => apiRequest('/api/auth/me', { token, onUnauthorized }),
};

export const agentApi = {
  status: () => apiRequest('/api/agent/status'),
  chat: (token, payload, onUnauthorized) =>
    apiRequest('/api/agent/chat', { method: 'POST', body: payload, token, onUnauthorized }),
  listConversations: (token, onUnauthorized) =>
    apiRequest('/api/agent/conversations', { token, onUnauthorized }),
  getConversation: (token, conversationId, onUnauthorized) =>
    apiRequest(`/api/agent/conversations/${encodeURIComponent(conversationId)}`, { token, onUnauthorized }),
  approveOrder: (token, conversationId, payload, onUnauthorized) =>
    apiRequest(`/api/agent/conversations/${encodeURIComponent(conversationId)}/approve`, {
      method: 'POST',
      body: payload,
      token,
      onUnauthorized,
    }),
};

export const commerceApi = {
  getCart: (token, onUnauthorized) => apiRequest('/api/cart', { token, onUnauthorized }),
  updateCartItem: (token, dishId, quantity, onUnauthorized) =>
    apiRequest(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: { quantity },
      token,
      onUnauthorized,
    }),
  removeCartItem: (token, dishId, onUnauthorized) =>
    apiRequest(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'DELETE',
      token,
      onUnauthorized,
    }),
  clearCart: (token, onUnauthorized) =>
    apiRequest('/api/cart', { method: 'DELETE', token, onUnauthorized }),
  listOrders: (token, onUnauthorized) => apiRequest('/api/orders', { token, onUnauthorized }),
  cancelOrder: (token, orderId, onUnauthorized) =>
    apiRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST', token, onUnauthorized }),
  advanceOrder: (token, orderId, onUnauthorized) =>
    apiRequest(`/api/orders/${encodeURIComponent(orderId)}/advance`, { method: 'POST', token, onUnauthorized }),
};
