import { apiBlob, apiFetch } from './client.js';

/** @returns {Promise<{status: string}>} */
export function pingHealth({ signal } = {}) {
  return apiFetch('/api/health', { signal });
}

/** @returns {Promise<{token: string, user: {id: string, email: string, name: string, role: string}}>} */
export function login(email, password) {
  return apiFetch('/api/auth/login', { method: 'POST', body: { email, password } });
}

/** @returns {Promise<{user: {id: string, email: string, name: string, role: string, isActive: boolean}}>} */
export function getMe({ signal } = {}) {
  return apiFetch('/api/auth/me', { signal });
}

/** @returns {Promise<{data: Array}>} */
export function listOpenings(query = {}, { signal } = {}) {
  return apiFetch('/api/openings', { query, signal });
}

/** @returns {Promise<{opening: Object}>} */
export function getOpening(id, { signal } = {}) {
  return apiFetch(`/api/openings/${id}`, { signal });
}

/** @returns {Promise<{opening: Object}>} */
export function createOpening(payload) {
  return apiFetch('/api/openings', { method: 'POST', body: payload });
}

/** @returns {Promise<{opening: Object}>} */
export function updateOpening(id, payload) {
  return apiFetch(`/api/openings/${id}`, { method: 'PATCH', body: payload });
}

/** @returns {Promise<{opening: Object}>} */
export function archiveOpening(id) {
  return apiFetch(`/api/openings/${id}/archive`, { method: 'POST' });
}

/** @returns {Promise<{opening: Object}>} */
export function restoreOpening(id) {
  return apiFetch(`/api/openings/${id}/restore`, { method: 'POST' });
}

/** @returns {Promise<{data: Array, page: number, pageSize: number, total: number, totalPages: number}>} */
export function listOpeningApplications(id, query = {}, { signal } = {}) {
  return apiFetch(`/api/openings/${id}/applications`, { query, signal });
}

/** @returns {Promise<{data: Array, page: number, pageSize: number, total: number, totalPages: number}>} */
export function listApplications(query = {}, { signal } = {}) {
  return apiFetch('/api/applications', { query, signal });
}

/** @returns {Promise<{data: string[]}>} */
export function listSources(query = {}, { signal } = {}) {
  return apiFetch('/api/applications/sources', { query, signal });
}

/** @returns {Promise<{application: Object}>} */
export function getApplication(id, { signal } = {}) {
  return apiFetch(`/api/applications/${id}`, { signal });
}

/** @returns {Promise<{application: Object, otherApplications: Array}>} */
export function createApplication(payload) {
  return apiFetch('/api/applications', { method: 'POST', body: payload });
}

/** @returns {Promise<{application: Object}>} */
export function updateApplication(id, payload) {
  return apiFetch(`/api/applications/${id}`, { method: 'PATCH', body: payload });
}

/** @returns {Promise<{application: Object}>} */
export function advanceApplication(id) {
  return apiFetch(`/api/applications/${id}/advance`, { method: 'POST' });
}

/** @returns {Promise<{application: Object}>} */
export function moveApplication(id, toStage) {
  return apiFetch(`/api/applications/${id}/move`, { method: 'POST', body: { toStage } });
}

/** @returns {Promise<{application: Object}>} */
export function rejectApplication(id, reason) {
  const body = reason && reason.trim() ? { reason: reason.trim() } : {};
  return apiFetch(`/api/applications/${id}/reject`, { method: 'POST', body });
}

/** @returns {Promise<{application: Object}>} */
export function reinstateApplication(id) {
  return apiFetch(`/api/applications/${id}/reinstate`, { method: 'POST' });
}

/** @returns {Promise<{events: Array}>} */
export function getTimeline(id, { signal } = {}) {
  return apiFetch(`/api/applications/${id}/timeline`, { signal });
}

/** @returns {Promise<{event: Object}>} */
export function addFeedback(id, text) {
  return apiFetch(`/api/applications/${id}/feedback`, { method: 'POST', body: { text } });
}

/** @returns {Promise<{panel: Array}>} */
export function assignInterviewer(id, userId) {
  return apiFetch(`/api/applications/${id}/interviewers`, { method: 'POST', body: { userId } });
}

/** @returns {Promise<{panel: Array}>} */
export function removeInterviewer(id, userId) {
  return apiFetch(`/api/applications/${id}/interviewers/${userId}`, { method: 'DELETE' });
}

/** @returns {Promise<{data: Array}>} */
export function listInterviewers(query = {}, { signal } = {}) {
  return apiFetch('/api/interviewers', { query, signal });
}

/** @returns {Promise<{action: string, requested: number, duplicatesIgnored: number, succeeded: number, refused: number, results: Array}>} */
export function bulkAdvance(ids) {
  return apiFetch('/api/applications/bulk/advance', { method: 'POST', body: { ids } });
}

/** @returns {Promise<{action: string, requested: number, duplicatesIgnored: number, succeeded: number, refused: number, results: Array}>} */
export function bulkReject(ids, reason) {
  const body = reason && reason.trim() ? { ids, reason: reason.trim() } : { ids };
  return apiFetch('/api/applications/bulk/reject', { method: 'POST', body });
}

/** @returns {Promise<{blob: Blob, filename: string}>} */
export function downloadPipelineCsv({ signal } = {}) {
  return apiBlob('/api/exports/pipeline.csv', { signal });
}

/** @returns {Promise<{thresholdDays: number, total: number, truncated: boolean, data: Array}>} */
export function listAlerts({ signal } = {}) {
  return apiFetch('/api/alerts', { signal });
}

/** @returns {Promise<{count: number, thresholdDays: number}>} */
export function getAlertCount({ signal } = {}) {
  return apiFetch('/api/alerts/count', { signal });
}

/** @returns {Promise<Object>} */
export function dismissAlert(applicationId) {
  return apiFetch(`/api/alerts/${applicationId}/dismiss`, { method: 'POST' });
}

/** @returns {Promise<{generatedAt: string, headline: Object, byStage: Object, byOpening: Array, weekly: Array}>} */
export function getDashboard({ signal } = {}) {
  return apiFetch('/api/dashboard', { signal });
}