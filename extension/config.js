// Central backend configuration for the Chorus Chrome extension.
// During local development this points to localhost; update to the exact Cloud Run HTTPS URL for production/demo.
export const BACKEND_ORIGIN = 'http://localhost:8080';

export const MAX_TABS_ANALYZED = 30;
export const MAX_EVENTS_UPLOADED = 50;
export const MAX_STORED_EVENTS = 200;
export const RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours
