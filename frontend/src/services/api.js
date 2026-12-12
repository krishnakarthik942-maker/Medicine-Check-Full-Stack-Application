const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

export function getUserToken() {
  try {
    return sessionStorage.getItem('user_token') || '';
  } catch {
    return '';
  }
}

export function getStoredUser() {
  try {
    const raw = sessionStorage.getItem('user_profile');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setUserSession(token, user) {
  try {
    if (token) sessionStorage.setItem('user_token', token);
    if (user) sessionStorage.setItem('user_profile', JSON.stringify(user));
  } catch {
    // ignore storage limits
  }
}

export function clearUserSession() {
  try {
    sessionStorage.removeItem('user_token');
    sessionStorage.removeItem('user_profile');
  } catch {
    // ignore
  }
}

export async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  // Render free instances may need time to wake from sleep on the first request.
  const timeoutMs = options.timeoutMs || (options.body instanceof FormData ? 180000 : 120000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const customHeaders = { ...options.headers };
  const isAdminRoute = endpoint.startsWith('/api/admin');
  if (!isAdminRoute && !customHeaders.Authorization && !customHeaders.authorization) {
    const userToken = getUserToken();
    if (userToken) {
      customHeaders.Authorization = `Bearer ${userToken}`;
    }
  }

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...customHeaders,
      },
    });

    if (!response.ok) {
      let errorDetail = `Server error (${response.status})`;
      try {
        const data = await response.json();
        errorDetail = data.detail || errorDetail;
      } catch {
        // non-JSON response
      }
      if (response.status === 401 && !isAdminRoute) {
        clearUserSession();
      }
      throw new Error(errorDetail);
    }

    return await response.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out. The server took too long to respond. Please try again.');
    }
    if (err instanceof TypeError || (err.message && err.message.toLowerCase().includes('failed to fetch'))) {
      throw new Error(
        `Backend unavailable: Could not connect to ${API_BASE_URL}. Please ensure the backend server is running.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export { API_BASE_URL };
