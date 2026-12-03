import { parseFilename } from '../lib/download.js';

const TOKEN_KEY = 'hp_token';

let unauthorizedHandler = null;
let unauthorizedTriggered = false;

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details ?? null;
  }
}

export function getToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  unauthorizedTriggered = false;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore restricted storage environments */
  }
}

export function clearToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore restricted storage environments */
  }
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
  unauthorizedTriggered = false;
}

export function resolveApiBaseUrl({ VITE_API_URL, DEV } = import.meta.env) {
  if (VITE_API_URL && String(VITE_API_URL).trim()) {
    return String(VITE_API_URL).trim().replace(/\/+$/, '');
  }
  if (DEV) {
    return 'http://localhost:5000';
  }
  throw new ApiError(0, 'CONFIG', 'Application configuration error: VITE_API_URL is missing.');
}

export function buildUrl(base, path, query) {
  const cleanBase = String(base || '').replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  let url = `${cleanBase}${cleanPath}`;

  if (query && typeof query === 'object') {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      params.set(key, String(value));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  return url;
}

function handleUnauthorized(path) {
  if (path === '/api/auth/login' || path === '/api/health') return;
  clearToken();
  if (!unauthorizedTriggered && typeof unauthorizedHandler === 'function') {
    unauthorizedTriggered = true;
    unauthorizedHandler();
  }
}

async function parseErrorResponse(res) {
  let text = '';
  try {
    text = await res.text();
  } catch {
    return new ApiError(res.status, 'HTTP_ERROR', `Server error (${res.status})`, null);
  }

  try {
    const data = JSON.parse(text);
    if (data && typeof data === 'object' && data.error && typeof data.error.message === 'string') {
      return new ApiError(
        res.status,
        data.error.code || 'API_ERROR',
        data.error.message,
        data.error.details ?? null,
      );
    }
  } catch {
    /* non-JSON body such as a proxy 502 HTML page */
  }

  return new ApiError(res.status, 'HTTP_ERROR', `Server error (${res.status})`, null);
}

async function executeRequest(path, { method = 'GET', body, query, signal } = {}) {
  const url = buildUrl(resolveApiBaseUrl(), path, query);
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(
      0,
      'NETWORK',
      'Cannot reach the server. Check your connection and try again.',
      null,
    );
  }

  if (!res.ok) {
    if (res.status === 401) handleUnauthorized(path);
    throw await parseErrorResponse(res);
  }

  return res;
}

export async function apiFetch(path, options = {}) {
  const res = await executeRequest(path, options);
  if (res.status === 204) return null;
  try {
    return await res.json();
  } catch {
    throw new ApiError(res.status, 'INVALID_JSON', `Server error (${res.status})`, null);
  }
}

export async function apiBlob(path, { signal } = {}) {
  const res = await executeRequest(path, { method: 'GET', signal });
  const blob = await res.blob();
  const filename = parseFilename(res.headers.get('content-disposition'), 'pipeline.csv');
  return { blob, filename };
}