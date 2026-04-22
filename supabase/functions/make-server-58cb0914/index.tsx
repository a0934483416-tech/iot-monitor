import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";
import { createClient } from "npm:@supabase/supabase-js";
import { z } from "npm:zod";

const app = new Hono();
const ENABLE_DEVICE_STATUS_EVENT_LOG = true;
const OFFLINE_NOTIFICATION_COOLDOWN_SECONDS = 300;
const RECOVERY_NOTIFICATION_COOLDOWN_SECONDS = 300;
const ALERT_MIN_NOTIFICATION_INTERVAL_SECONDS = 30;
const rawDeviceStatusCheckIntervalSeconds = Number(
  Deno.env.get('DEVICE_STATUS_CHECK_INTERVAL_SECONDS') ?? '30'
);
const DEVICE_STATUS_CHECK_INTERVAL_SECONDS = Number.isFinite(rawDeviceStatusCheckIntervalSeconds)
  ? Math.min(300, Math.max(10, Math.floor(rawDeviceStatusCheckIntervalSeconds)))
  : 30;
const DEVICE_STATUS_CHECK_LOCK_TTL_SECONDS = Math.max(90, DEVICE_STATUS_CHECK_INTERVAL_SECONDS + 30);
const DEVICE_STATUS_CHECK_LOCK_KEY = 'device-status-checker-lock:v1';
const RETENTION_AUTO_CLEANUP_INTERVAL_MS = 30 * 60 * 1000; // every 30 minutes
const RETENTION_AUTO_CLEANUP_LOCK_TTL_SECONDS = 10 * 60; // 10 minutes
const RETENTION_AUTO_CLEANUP_LOCK_KEY = 'retention:auto-cleanup:lock:v1';
const RETENTION_AUTO_CLEANUP_STATE_KEY = 'retention:auto-cleanup:state:v1';
const DEVICE_STATUS_RETENTION_DAYS = 60;
const DEVICE_LOOKUP_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEVICE_LOOKUP_CACHE_KEY_PREFIX = 'device-sn-lookup:v1:';

let isDeviceStatusCheckRunning = false;

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Middleware to check auth and get user ID
const authMiddleware = async (c: any, next: any) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  
  const token = authHeader.split(' ')[1];
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? "",
    Deno.env.get('SUPABASE_ANON_KEY') ?? ""
  );

  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  c.set('user', user);
  await next();
};

// Helper function to get key-value pairs by prefix (including keys)
async function getByPrefixWithKeys(prefix: string): Promise<Array<{key: string, value: any}>> {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? "",
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
  );
  const { data, error } = await supabase
    .from("kv_store_58cb0914")
    .select("key, value")
    .like("key", prefix + "%");
  
  if (error) {
    throw new Error(error.message);
  }
  
  return data || [];
}

// Helper function to get the effective username for data access
// If user is a sub account, return the parent username; otherwise return the user's own username
function getEffectiveUsername(user: any): string {
  const isSubAccount = user.user_metadata?.isSubAccount === true;
  if (isSubAccount) {
    const parentUsername = user.user_metadata?.parentUsername;
    console.log(`[Auth] Sub account detected. Using parent username: ${parentUsername}`);
    return parentUsername || user.user_metadata?.username || user.email?.split('@')[0] || user.id;
  }
  return user.user_metadata?.username || user.email?.split('@')[0] || user.id;
}

function setDeviceIngestionDeprecationHeaders(c: any): void {
  c.header('Deprecation', 'true');
  c.header('Sunset', 'Thu, 31 Dec 2026 00:00:00 GMT');
  c.header('Link', '</make-server-58cb0914/mqtt/webhook>; rel="successor-version"');
}

// Helper function to retry KV operations with exponential backoff
async function retryKVOperation<T>(
  operation: () => Promise<T>,
  operationName: string,
  maxRetries: number = 3,
  baseDelay: number = 1000
): Promise<T | null> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error: any) {
      // Enhanced error message extraction
      let errorMsg = 'Unknown error';
      if (error?.message) {
        errorMsg = error.message;
      } else if (typeof error === 'string') {
        errorMsg = error;
      } else if (error) {
        try {
          errorMsg = JSON.stringify(error);
        } catch {
          errorMsg = String(error);
        }
      }
      
      // Check for various error types that should trigger retry
      const is502Error = errorMsg.includes('502') || errorMsg.includes('Bad gateway');
      const isConnectionError = errorMsg.includes('connection reset') || 
                               errorMsg.includes('connection error') ||
                               errorMsg.includes('ECONNRESET') ||
                               errorMsg.includes('network error');
      const isHTMLError = errorMsg.includes('<html>') || errorMsg.includes('<!DOCTYPE');
      const shouldRetry = (is502Error || isConnectionError) && attempt < maxRetries - 1;
      
      if (shouldRetry) {
        const delay = baseDelay * Math.pow(2, attempt);
        console.log(`[KV Retry] ${operationName} failed with ${is502Error ? '502' : 'connection'} error, retrying in ${delay}ms (attempt ${attempt + 1}/${maxRetries})...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        // Last attempt or non-retryable error
        // Format error message for cleaner logging
        let logMsg = errorMsg;
        if (isHTMLError) {
          logMsg = is502Error ? '502 Bad Gateway (Cloudflare)' : 'HTML Error Response';
        } else {
          logMsg = errorMsg.substring(0, 200);
        }
        
        if (is502Error || isConnectionError) {
          console.error(`[KV Retry] ${operationName} failed after ${maxRetries} attempts: ${logMsg}`);
        } else {
          console.error(`[KV Retry] ${operationName} failed: ${logMsg}`);
        }
        throw error;
      }
    }
  }
  return null;
}

function buildDeviceLookupCacheKey(deviceSn: string): string {
  return `${DEVICE_LOOKUP_CACHE_KEY_PREFIX}${deviceSn}`;
}

function parseDeviceLookupCache(rawValue: any): { username: string; deviceKey: string } | null {
  if (!rawValue || typeof rawValue !== 'object') {
    return null;
  }

  const username = typeof rawValue.username === 'string' ? rawValue.username.trim() : '';
  const deviceKey = typeof rawValue.deviceKey === 'string' ? rawValue.deviceKey.trim() : '';

  if (!username || !deviceKey) {
    return null;
  }

  return { username, deviceKey };
}

async function resolveDeviceContextBySn(params: {
  deviceSn: string;
  incomingUsername?: string | null;
  supabaseAdmin: any;
}): Promise<{ deviceInfo: any; realUsername: string; deviceKey: string; lookupSource: string } | null> {
  const { deviceSn, incomingUsername, supabaseAdmin } = params;
  const normalizedSn = String(deviceSn || '').trim();

  if (!normalizedSn) {
    return null;
  }

  // Fast path: when MQTT username is available, try direct key lookup first.
  const normalizedIncomingUsername = typeof incomingUsername === 'string'
    ? incomingUsername.trim()
    : '';
  if (normalizedIncomingUsername) {
    const directDeviceKey = `device:${normalizedIncomingUsername}:${normalizedSn}`;
    const directDeviceInfo: any = await retryKVOperation(
      () => kv.get(directDeviceKey),
      `Lookup device ${normalizedSn} by incoming username`,
      2,
      200
    );
    if (directDeviceInfo) {
      // Best-effort warm cache for future packets.
      await kv.set(buildDeviceLookupCacheKey(normalizedSn), {
        username: normalizedIncomingUsername,
        deviceKey: directDeviceKey,
        cachedAt: new Date().toISOString(),
        ttlSeconds: DEVICE_LOOKUP_CACHE_TTL_SECONDS
      }).catch(() => {});

      return {
        deviceInfo: directDeviceInfo,
        realUsername: normalizedIncomingUsername,
        deviceKey: directDeviceKey,
        lookupSource: 'incoming-username'
      };
    }
  }

  // Next: KV-based SN lookup cache, then hydrate latest device row by primary key.
  const lookupCacheKey = buildDeviceLookupCacheKey(normalizedSn);
  const cachedLookupRaw: any = await retryKVOperation(
    () => kv.get(lookupCacheKey),
    `Lookup device cache for ${normalizedSn}`,
    2,
    200
  );
  const cachedLookup = parseDeviceLookupCache(cachedLookupRaw);

  if (cachedLookup) {
    const cachedDeviceInfo: any = await retryKVOperation(
      () => kv.get(cachedLookup.deviceKey),
      `Hydrate cached device row for ${normalizedSn}`,
      2,
      200
    );
    if (cachedDeviceInfo && String(cachedDeviceInfo.sn || '').trim() === normalizedSn) {
      return {
        deviceInfo: cachedDeviceInfo,
        realUsername: cachedLookup.username,
        deviceKey: cachedLookup.deviceKey,
        lookupSource: 'sn-cache'
      };
    }

    // Cache stale (device deleted/renamed), clear it.
    await kv.del(lookupCacheKey).catch(() => {});
  }

  // Fallback: indexed LIKE lookup (slower), then repopulate cache.
  const { data: matchingDevices, error: queryError } = await supabaseAdmin
    .from('kv_store_58cb0914')
    .select('key, value')
    .like('key', `device:%:${normalizedSn}`)
    .limit(1);

  if (queryError || !matchingDevices || matchingDevices.length === 0) {
    return null;
  }

  const matched = matchingDevices[0];
  if (!matched?.key || typeof matched.key !== 'string') {
    return null;
  }

  const keyParts = matched.key.split(':');
  if (keyParts.length !== 3 || keyParts[2] !== normalizedSn) {
    return null;
  }

  const realUsername = keyParts[1];
  const deviceKey = matched.key;
  const deviceInfo = matched.value;

  if (!realUsername || !deviceInfo) {
    return null;
  }

  await kv.set(lookupCacheKey, {
    username: realUsername,
    deviceKey,
    cachedAt: new Date().toISOString(),
    ttlSeconds: DEVICE_LOOKUP_CACHE_TTL_SECONDS
  }).catch(() => {});

  return {
    deviceInfo,
    realUsername,
    deviceKey,
    lookupSource: 'db-like'
  };
}

// Event-level dedupe helper for status change notifications.
// Use a persisted event lock key so concurrent edge instances only notify once per transition.
async function acquireNotificationEventLock(
  eventType: 'offline' | 'online',
  username: string,
  deviceSn: string,
  pendingTime: string
): Promise<boolean> {
  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const pendingMs = new Date(pendingTime).getTime();
    const normalizedMs = Number.isNaN(pendingMs)
      ? Math.floor(Date.now() / 1000) * 1000
      : Math.floor(pendingMs / 1000) * 1000;
    const normalizedPendingTime = new Date(normalizedMs).toISOString();
    const lockKey = `notif-event-lock:${eventType}:${username}:${deviceSn}:${normalizedPendingTime}`;

    const { error } = await supabaseAdmin
      .from('kv_store_58cb0914')
      .insert({
        key: lockKey,
        value: {
          at: new Date().toISOString(),
          eventType,
          username,
          deviceSn,
          pendingTime: normalizedPendingTime
        }
      });

    if (error) {
      // Duplicate key => event already processed
      return false;
    }

    return true;
  } catch (e: any) {
    console.error(`[Notification Event Lock] Unexpected error for ${deviceSn} ${eventType}:`, e?.message || e);
    return false;
  }
}

async function acquireStatusCheckRunLock(): Promise<boolean> {
  try {
    const nowMs = Date.now();
    const existing: any = await kv.get(DEVICE_STATUS_CHECK_LOCK_KEY);
    let isStaleLock = false;

    if (existing?.expiresAt) {
      const expiresAtMs = new Date(existing.expiresAt).getTime();
      if (!Number.isNaN(expiresAtMs) && expiresAtMs > nowMs) {
        return false;
      }
      if (!Number.isNaN(expiresAtMs) && expiresAtMs <= nowMs) {
        isStaleLock = true;
      }
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // Best effort cleanup of stale lock before insert
    if (isStaleLock) {
      await kv.del(DEVICE_STATUS_CHECK_LOCK_KEY).catch(() => {});
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + DEVICE_STATUS_CHECK_LOCK_TTL_SECONDS * 1000);
    const { error } = await supabaseAdmin
      .from('kv_store_58cb0914')
      .insert({
        key: DEVICE_STATUS_CHECK_LOCK_KEY,
        value: {
          at: now.toISOString(),
          expiresAt: expiresAt.toISOString()
        }
      });

    return !error;
  } catch (e: any) {
    console.error('[Device Status Check] Failed to acquire global run lock:', e?.message || e);
    return false;
  }
}

// Status-event dedupe lock (separate from notification locks)
async function acquireStatusEventLock(
  username: string,
  deviceSn: string,
  status: 'online' | 'offline',
  eventMarker: string
): Promise<boolean> {
  if (!ENABLE_DEVICE_STATUS_EVENT_LOG) {
    return false;
  }
  try {
    const normalizedMarker = new Date(eventMarker).toISOString();
    // Use a fixed lock key (overwrite) to avoid creating unlimited rows in kv_store.
    // Old implementation used marker in key and created one row per event.
    const lockKey = `status-event-lock:${username}:${deviceSn}:${status}`;
    const existing: any = await kv.get(lockKey);

    // Same marker means same event already processed
    if (existing?.eventMarker === normalizedMarker) {
      return false;
    }

    await kv.set(lockKey, {
      at: new Date().toISOString(),
      username,
      deviceSn,
      status,
      eventMarker: normalizedMarker
    });
    return true;
  } catch (e: any) {
    console.error(`[Status Event] Unexpected lock error for ${deviceSn} ${status}:`, e?.message || e);
    return false;
  }
}

function toUtc8DateString(input: string): string {
  const parsed = new Date(input);
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const utc8 = new Date(base.getTime() + (8 * 60 * 60 * 1000));
  const year = utc8.getUTCFullYear();
  const month = String(utc8.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc8.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDailyDeviceStatusEventKey(
  username: string,
  deviceSn: string,
  changedAt: string
): string {
  // Daily bucket format to reduce row count in kv_store:
  // device-status-event:{username}:{deviceSn}:{YYYY-MM-DD}
  const datePart = toUtc8DateString(changedAt);
  return `device-status-event:${username}:${deviceSn}:${datePart}`;
}

function normalizeStatusEventList(raw: any): any[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item: any) => item && typeof item === 'object');
  }
  if (Array.isArray(raw?.events)) {
    return raw.events.filter((item: any) => item && typeof item === 'object');
  }
  if (raw && typeof raw === 'object' && raw.changedAt) {
    // Backward compatibility: old single-event record value
    return [raw];
  }
  return [];
}

function normalizeEmqxApiBaseUrl(rawBaseUrl: string): string {
  const trimmed = rawBaseUrl.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/api/v5')) {
    return trimmed;
  }
  if (trimmed.endsWith('/api/v5/publish')) {
    return trimmed.slice(0, -'/publish'.length);
  }
  return `${trimmed}/api/v5`;
}

function getEmqxPublishApiUrl(): string | null {
  const emqxApiBaseUrl = Deno.env.get('EMQX_API_BASE_URL');
  const emqxBroker = Deno.env.get('EMQX_BROKER');

  if (emqxApiBaseUrl && emqxApiBaseUrl.trim()) {
    return `${normalizeEmqxApiBaseUrl(emqxApiBaseUrl)}/publish`;
  }

  if (emqxBroker && emqxBroker.trim()) {
    return `https://${emqxBroker.trim()}:8443/api/v5/publish`;
  }

  return null;
}

function getEmqxPublishTargetInfo() {
  const emqxApiBaseUrl = Deno.env.get('EMQX_API_BASE_URL');
  const emqxBroker = Deno.env.get('EMQX_BROKER');
  const publishApiUrl = getEmqxPublishApiUrl();

  return {
    source: emqxApiBaseUrl && emqxApiBaseUrl.trim() ? 'EMQX_API_BASE_URL' : (emqxBroker && emqxBroker.trim() ? 'EMQX_BROKER' : 'unset'),
    emqxApiBaseUrl: emqxApiBaseUrl || null,
    emqxBroker: emqxBroker || null,
    publishApiUrl
  };
}

function getEmqxApiAuthHeader(): string | null {
  const emqxApiKey = Deno.env.get('EMQX_API_KEY');
  const emqxApiSecret = Deno.env.get('EMQX_API_SECRET');
  if (emqxApiKey && emqxApiSecret) {
    return 'Basic ' + btoa(`${emqxApiKey}:${emqxApiSecret}`);
  }

  const emqxApiUsername = Deno.env.get('EMQX_API_USERNAME');
  const emqxApiPassword = Deno.env.get('EMQX_API_PASSWORD');
  if (emqxApiUsername && emqxApiPassword) {
    return 'Basic ' + btoa(`${emqxApiUsername}:${emqxApiPassword}`);
  }

  const emqxUsername = Deno.env.get('EMQX_USERNAME');
  const emqxPassword = Deno.env.get('EMQX_PASSWORD');
  if (emqxUsername && emqxPassword) {
    return 'Basic ' + btoa(`${emqxUsername}:${emqxPassword}`);
  }

  return null;
}

function buildMqttMessageDedupeKey(deviceSn: string, msgId: string): string {
  return `mqtt-msg-processed:v1:${deviceSn}:${msgId}`;
}

function getHistoryRecordTimestamp(record: any): string {
  if (Array.isArray(record)) {
    return String(record[0] ?? '');
  }

  return String(record?.timestamp ?? '');
}

function getHistoryRecordValue(record: any): any {
  if (Array.isArray(record)) {
    return record[1];
  }

  return record?.value;
}

function isSameHistoryTimestamp(leftTimestamp: string, rightTimestamp: string): boolean {
  const left = String(leftTimestamp || '').trim();
  const right = String(rightTimestamp || '').trim();

  if (!left || !right) {
    return false;
  }

  if (left === right) {
    return true;
  }

  const leftMs = new Date(left).getTime();
  const rightMs = new Date(right).getTime();

  if (!Number.isNaN(leftMs) && !Number.isNaN(rightMs)) {
    return leftMs === rightMs;
  }

  return false;
}

function parseHistoryKey(key: string): { sn: string; date: string; username: string } | null {
  if (!key || typeof key !== 'string') {
    return null;
  }

  const parts = key.split(':');
  if (parts.length < 4 || parts[0] !== 'history') {
    return null;
  }

  const sn = parts[1];
  const date = parts[2];
  const username = parts.slice(3).join(':');

  if (!sn || !date || !username) {
    return null;
  }

  return { sn, date, username };
}

async function findLatestHistoryRecordForDevice(deviceSn: string, username: string): Promise<{ timestamp: string; value: any } | null> {
  const historyRecords = await getByPrefixWithKeys(`history:${deviceSn}:`);
  let latestRecord: { timestamp: string; value: any; ms: number } | null = null;

  for (const entry of historyRecords) {
    const parsedKey = parseHistoryKey(entry?.key);
    if (!parsedKey || parsedKey.username !== username || parsedKey.sn !== deviceSn) {
      continue;
    }

    const records = Array.isArray(entry?.value) ? entry.value : [];
    for (const record of records) {
      const recordTimestamp = getHistoryRecordTimestamp(record);
      const timestampMs = new Date(recordTimestamp).getTime();
      if (!recordTimestamp || Number.isNaN(timestampMs)) {
        continue;
      }

      if (!latestRecord || timestampMs > latestRecord.ms) {
        latestRecord = {
          timestamp: recordTimestamp,
          value: getHistoryRecordValue(record),
          ms: timestampMs
        };
      }
    }
  }

  if (!latestRecord) {
    return null;
  }

  return {
    timestamp: latestRecord.timestamp,
    value: latestRecord.value
  };
}

function sortHistoryRecords(records: any[]): any[] {
  return [...records].sort((a, b) => {
    const timestampA = new Date(getHistoryRecordTimestamp(a)).getTime();
    const timestampB = new Date(getHistoryRecordTimestamp(b)).getTime();
    const safeTimestampA = Number.isNaN(timestampA) ? Number.MAX_SAFE_INTEGER : timestampA;
    const safeTimestampB = Number.isNaN(timestampB) ? Number.MAX_SAFE_INTEGER : timestampB;

    return safeTimestampA - safeTimestampB;
  });
}

function mergeHistoryRecords(existingRecords: any[] = [], incomingRecords: any[] = []): any[] {
  const mergedRecords = sortHistoryRecords([...existingRecords, ...incomingRecords]);
  const uniqueRecords: any[] = [];
  const seenTimestamps = new Set<string>();

  for (const record of mergedRecords) {
    const recordTimestamp = getHistoryRecordTimestamp(record);
    if (!recordTimestamp || seenTimestamps.has(recordTimestamp)) {
      continue;
    }

    seenTimestamps.add(recordTimestamp);
    uniqueRecords.push(record);
  }

  return uniqueRecords;
}

function isIncomingReadingNewer(existingTimestamp: any, incomingTimestamp: string): boolean {
  const incomingMs = new Date(incomingTimestamp).getTime();
  if (Number.isNaN(incomingMs)) {
    return false;
  }

  const existingMs = new Date(existingTimestamp || '').getTime();
  if (Number.isNaN(existingMs)) {
    return true;
  }

  return incomingMs >= existingMs;
}

function parseLegacySnValueTimePayload(rawPayload: string): any | null {
  const trimmedPayload = rawPayload.trim();
  if (!trimmedPayload) {
    return null;
  }

  const firstColonIndex = trimmedPayload.indexOf(':');
  const secondColonIndex = trimmedPayload.indexOf(':', firstColonIndex + 1);

  if (firstColonIndex <= 0 || secondColonIndex <= firstColonIndex + 1) {
    return null;
  }

  const sn = trimmedPayload.slice(0, firstColonIndex).trim();
  const valueRaw = trimmedPayload.slice(firstColonIndex + 1, secondColonIndex).trim();
  const time = trimmedPayload.slice(secondColonIndex + 1).trim();

  if (!sn || !time) {
    return null;
  }

  const numericValue = Number(valueRaw);

  return {
    sn,
    value: Number.isNaN(numericValue) ? valueRaw : numericValue,
    time,
    source_format: 'legacy_sn_value_time'
  };
}

function hasExplicitTimezoneInfo(rawValue: string): boolean {
  return /(?:[zZ]|[+-]\d{2}:\d{2}|[+-]\d{4})$/.test(rawValue.trim());
}

function parseNaiveTaiwanTime(rawValue: string): Date | null {
  const trimmedValue = rawValue.trim();
  const matched = trimmedValue.match(
    /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[T\s](\d{1,2})(?::(\d{1,2})(?::(\d{1,2}))?)?)?$/
  );

  if (!matched) {
    return null;
  }

  const [
    ,
    year,
    month,
    day,
    hour = '0',
    minute = '0',
    second = '0'
  ] = matched;

  const parsed = new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour) - 8,
      Number(minute),
      Number(second)
    )
  );

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseIncomingEventTimestamp(rawTimestamp: unknown, fallback: Date = new Date()): Date {
  const fallbackDate = new Date(fallback);

  if (rawTimestamp === null || rawTimestamp === undefined || rawTimestamp === '') {
    return fallbackDate;
  }

  if (rawTimestamp instanceof Date) {
    return Number.isNaN(rawTimestamp.getTime()) ? fallbackDate : new Date(rawTimestamp);
  }

  if (typeof rawTimestamp === 'number') {
    const epochMs = rawTimestamp > 1e12 ? rawTimestamp : rawTimestamp * 1000;
    const parsed = new Date(epochMs);
    return Number.isNaN(parsed.getTime()) ? fallbackDate : parsed;
  }

  if (typeof rawTimestamp === 'string') {
    const trimmedValue = rawTimestamp.trim();
    if (!trimmedValue) {
      return fallbackDate;
    }

    const numericTimestamp = Number(trimmedValue);
    if (!Number.isNaN(numericTimestamp)) {
      const epochMs = numericTimestamp > 1e12 ? numericTimestamp : numericTimestamp * 1000;
      const parsed = new Date(epochMs);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }

    if (hasExplicitTimezoneInfo(trimmedValue)) {
      const parsed = new Date(trimmedValue);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }

    const taiwanParsed = parseNaiveTaiwanTime(trimmedValue);
    if (taiwanParsed) {
      return taiwanParsed;
    }

    const parsed = new Date(trimmedValue);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return fallbackDate;
}

function toFiniteNumber(rawValue: unknown): number | null {
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : null;
  }

  if (typeof rawValue === 'string') {
    const trimmedValue = rawValue.trim();
    if (!trimmedValue) {
      return null;
    }

    const parsedNumber = Number(trimmedValue);
    return Number.isFinite(parsedNumber) ? parsedNumber : null;
  }

  return null;
}

function hasDeviceMeasurementFields(payload: Record<string, unknown>): boolean {
  const measurementKeys = ['value', 'v', 'data', 'temperature', 'temp', 'humidity', 'hum', 't', 'h'];
  return measurementKeys.some((key) => key in payload);
}

function extractSensorPayloadValue(dataItem: Record<string, any>): any {
  const explicitValue = dataItem.value ?? dataItem.v ?? dataItem.data;
  if (explicitValue !== undefined) {
    return explicitValue;
  }

  const temperatureRaw = dataItem.temperature ?? dataItem.temp ?? dataItem.t;
  const humidityRaw = dataItem.humidity ?? dataItem.hum ?? dataItem.h;

  if (temperatureRaw === undefined && humidityRaw === undefined) {
    return undefined;
  }

  const temperatureNumber = toFiniteNumber(temperatureRaw);
  const humidityNumber = toFiniteNumber(humidityRaw);

  if (temperatureRaw !== undefined && humidityRaw !== undefined) {
    return {
      temperature: temperatureNumber ?? temperatureRaw,
      humidity: humidityNumber ?? humidityRaw
    };
  }

  if (temperatureRaw !== undefined) {
    return temperatureNumber ?? temperatureRaw;
  }

  return {
    humidity: humidityNumber ?? humidityRaw
  };
}

function getEmqxAuthSource(): string {
  const emqxApiKey = Deno.env.get('EMQX_API_KEY');
  const emqxApiSecret = Deno.env.get('EMQX_API_SECRET');
  if (emqxApiKey && emqxApiSecret) {
    return 'EMQX_API_KEY/EMQX_API_SECRET';
  }

  const emqxApiUsername = Deno.env.get('EMQX_API_USERNAME');
  const emqxApiPassword = Deno.env.get('EMQX_API_PASSWORD');
  if (emqxApiUsername && emqxApiPassword) {
    return 'EMQX_API_USERNAME/EMQX_API_PASSWORD';
  }

  const emqxUsername = Deno.env.get('EMQX_USERNAME');
  const emqxPassword = Deno.env.get('EMQX_PASSWORD');
  if (emqxUsername && emqxPassword) {
    return 'EMQX_USERNAME/EMQX_PASSWORD';
  }

  return 'unset';
}

async function publishDeviceAck(params: {
  deviceSn: string;
  msgId?: string | null;
  status?: string;
  savedRecords?: number;
  duplicate?: boolean;
}) {
  const {
    deviceSn,
    msgId = null,
    status = 'ok',
    savedRecords = 1,
    duplicate = false,
  } = params;

  const publishTarget = getEmqxPublishTargetInfo();
  const emqxBroker = publishTarget.emqxBroker;
  const emqxApiBaseUrl = publishTarget.emqxApiBaseUrl;
  const emqxApiUrl = publishTarget.publishApiUrl;
  const authHeader = getEmqxApiAuthHeader();
  const authSource = getEmqxAuthSource();

  if ((!emqxBroker && !emqxApiBaseUrl) || !emqxApiUrl || !authHeader) {
    console.error('[MQTT ACK] ❌ 無法發送 ACK，EMQX 設定不完整');
    console.error('[MQTT ACK] ❌ EMQX_BROKER:', emqxBroker || '未設定');
    console.error('[MQTT ACK] ❌ EMQX_API_BASE_URL:', emqxApiBaseUrl || '未設定');
    console.error('[MQTT ACK] ❌ Auth Header:', authHeader ? '已設定' : '未設定');
    return {
      success: false,
      error: 'EMQX configuration not set'
    };
  }

  const ackTopic = `devices/${deviceSn}/ack`;
  const ackPayload: Record<string, any> = {
    device_sn: deviceSn,
    status,
    timestamp: new Date().toISOString(),
    saved_records: savedRecords,
    duplicate
  };

  if (msgId) {
    ackPayload.msg_id = msgId;
  }

  console.log('[MQTT ACK] 📤 發送 ACK');
  console.log('[MQTT ACK] 📤 Publish Target Source:', publishTarget.source);
  console.log('[MQTT ACK] 📤 Publish API URL:', emqxApiUrl);
  console.log('[MQTT ACK] 📤 Auth Source:', authSource);
  console.log('[MQTT ACK] 📤 Topic:', ackTopic);
  console.log('[MQTT ACK] 📤 Payload:', JSON.stringify(ackPayload));

  const requestStartedAt = Date.now();
  let emqxResponse: Response;
  try {
    emqxResponse = await fetch(emqxApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify({
        topic: ackTopic,
        payload: JSON.stringify(ackPayload),
        qos: 1,
        retain: false
      }),
      signal: AbortSignal.timeout(15000)
    });
  } catch (fetchError: any) {
    console.error('[MQTT ACK] ❌ EMQX fetch 失敗（尚未收到 HTTP 回應）');
    console.error('[MQTT ACK] ❌ Error:', fetchError?.message || fetchError);
    console.error('[MQTT ACK] ❌ Elapsed ms:', Date.now() - requestStartedAt);
    return {
      success: false,
      topic: ackTopic,
      payload: ackPayload,
      error: fetchError?.message || String(fetchError)
    };
  }

  console.log('[MQTT ACK] 📥 HTTP Status:', emqxResponse.status);
  console.log('[MQTT ACK] 📥 Elapsed ms:', Date.now() - requestStartedAt);

  const emqxResult = await emqxResponse.text();

  if (emqxResponse.ok) {
    console.log('[MQTT ACK] ✅ ACK 成功發送');
    console.log('[MQTT ACK] ✅ EMQX 響應:', emqxResult);
    return {
      success: true,
      topic: ackTopic,
      payload: ackPayload,
      response: emqxResult
    };
  }

  console.error('[MQTT ACK] ❌ EMQX API 調用失敗');
  console.error('[MQTT ACK] ❌ Status:', emqxResponse.status);
  console.error('[MQTT ACK] ❌ 響應:', emqxResult);
  return {
    success: false,
    topic: ackTopic,
    payload: ackPayload,
    statusCode: emqxResponse.status,
    error: emqxResult
  };
}

async function recordDeviceStatusEvent(
  username: string,
  deviceSn: string,
  deviceName: string | undefined,
  status: 'online' | 'offline',
  changedAt: string,
  source: string
): Promise<void> {
  if (!ENABLE_DEVICE_STATUS_EVENT_LOG) {
    return;
  }
  const normalizedChangedAt = new Date(changedAt);
  const changedAtISO = Number.isNaN(normalizedChangedAt.getTime())
    ? new Date().toISOString()
    : normalizedChangedAt.toISOString();
  const eventId = `${changedAtISO}-${Math.random().toString(36).slice(2, 8)}`;
  const eventRecord = {
    id: eventId,
    username,
    deviceSn,
    deviceName: deviceName || deviceSn,
    status,
    changedAt: changedAtISO,
    source,
    createdAt: new Date().toISOString()
  };

  const dailyKey = getDailyDeviceStatusEventKey(username, deviceSn, changedAtISO);
  const existingRaw: any = await kv.get(dailyKey);
  const existingEvents = normalizeStatusEventList(existingRaw);

  // Best-effort dedupe for same transition marker in the same daily bucket.
  const duplicate = existingEvents.some((e: any) => e?.status === status && e?.changedAt === changedAtISO);
  if (duplicate) {
    return;
  }

  existingEvents.push(eventRecord);
  existingEvents.sort((a: any, b: any) => {
    const ta = new Date(a?.changedAt || 0).getTime();
    const tb = new Date(b?.changedAt || 0).getTime();
    return ta - tb;
  });

  await kv.set(dailyKey, existingEvents);
}

// Prevent noisy status-event writes when multiple instances race.
// If the same status was recorded very recently, skip writing a new row.
async function shouldRecordStatusEvent(
  username: string,
  deviceSn: string,
  status: 'online' | 'offline',
  changedAt: string,
  minIntervalSeconds: number = 30
): Promise<boolean> {
  if (!ENABLE_DEVICE_STATUS_EVENT_LOG) {
    return false;
  }
  try {
    const key = `device-status-last:${username}:${deviceSn}`;
    const last: any = await kv.get(key);
    const changedAtMs = new Date(changedAt).getTime();

    if (last?.status === status && last?.changedAt) {
      const lastMs = new Date(last.changedAt).getTime();
      if (!Number.isNaN(lastMs) && !Number.isNaN(changedAtMs)) {
        const diffSeconds = (changedAtMs - lastMs) / 1000;
        if (diffSeconds >= 0 && diffSeconds < minIntervalSeconds) {
          return false;
        }
      }
    }

    await kv.set(key, {
      status,
      changedAt,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch (e: any) {
    console.error(`[Status Event] shouldRecordStatusEvent error for ${deviceSn}:`, e?.message || e);
    return false;
  }
}

// Helper function to send email using SMTP
interface EmailOptions {
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPassword: string;
  senderEmail: string;
  senderName: string;
  to: string;
  subject: string;
  html: string;
}

async function sendEmail(options: EmailOptions): Promise<boolean> {
  try {
    const { smtpHost, smtpPort, smtpUser, smtpPassword, senderEmail, senderName, to, subject, html } = options;
    
    // Use nodemailer via npm for SMTP
    const nodemailer = await import("npm:nodemailer@6.9.7");
    
    // Create transporter
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465, // true for 465, false for other ports
      auth: {
        user: smtpUser,
        pass: smtpPassword,
      },
    });
    
    // Send email
    await transporter.sendMail({
      from: `"${senderName}" <${senderEmail}>`,
      to: to,
      subject: subject,
      html: html,
    });
    
    console.log(`[Email] Sent to ${to}`);
    return true;
  } catch (error: any) {
    console.error('[Email] Failed to send:', error?.message || error);
    return false;
  }
}

// Health check endpoint
app.get("/make-server-58cb0914/health", (c) => {
  return c.json({ status: "ok" });
});

app.post("/make-server-58cb0914/signup", async (c) => {
  try {
    const { email, password, name, username } = await c.req.json();
    
    if (!email || !password) {
      return c.json({ error: "Email and password are required" }, 400);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // Extract username from email if not provided (format: username@domain)
    const extractedUsername = username || email.split('@')[0];

    // Automatically confirm the user's email since an email server hasn't been configured.
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      user_metadata: { name, username: extractedUsername, role: '超級管理員' },
      email_confirm: true
    });

    if (error) {
      // If user already exists, that's okay - return success
      if (error.message.includes('already registered')) {
        return c.json({ message: 'User already exists' }, 200);
      }
      return c.json({ error: error.message }, 400);
    }

    // Save user profile to KV store
    if (data.user) {
      const userProfile = {
        note: '',
        role: '超級管理員',
        password,
        username: extractedUsername,
        createdAt: new Date().toISOString()
      };
      await kv.set(`user:${extractedUsername}`, userProfile);
    }

    return c.json(data);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// IoT Data Routes

// GET /iot-data: List all items for the authenticated user
app.get("/make-server-58cb0914/iot-data", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    // Fetch all items that start with "userID:"
    const items = await kv.getByPrefix(`${user.id}:`);
    return c.json(items);
  } catch (e: any) {
    console.error("Error fetching data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /mqtt/webhook: EMQX Webhook endpoint (無需認證)
// EMQX 會發送以下格式的數據：
// {
//   "clientid": "device_001",
//   "username": "admin",
//   "topic": "devices/111/data",
//   "payload": "{\"value\":25.6}" 或 "{\"sn\":\"111\",\"value\":25.6}" 或 "{\"t\":25.6,\"h\":61.2}" 或 "{\"t\":25.6,\"h\":61.2,\"ts\":\"2026-04-12 09:19:00\"}" 或 "[{\"sn\":\"111\",\"value\":25.6},{\"sn\":\"222\",\"value\":30}]",
//   "qos": 1,
//   "timestamp": 1647856123456
// }

// OPTIONS 請求處理
app.options("/make-server-58cb0914/mqtt/webhook", async (c) => {
  return c.json({ status: 'ok' }, 200);
});

app.post("/make-server-58cb0914/mqtt/webhook", async (c) => {
  try {
    console.log('[MQTT Webhook] ========== 開始處理 EMQX 請求 ==========');
    
    // 打印所有 Headers 用於調試
    const allHeaders: Record<string, string> = {};
    c.req.raw.headers.forEach((value, key) => {
      allHeaders[key] = value;
    });
    console.log('[MQTT Webhook] 所有 Headers:', JSON.stringify(allHeaders, null, 2));
    
    const body = await c.req.json();
    console.log('[MQTT Webhook] 請求內容:', JSON.stringify(body, null, 2));

    // 解析 EMQX 發送的數據
    const { clientid, username, topic, payload, timestamp } = body;
    const incomingUsername =
      username ||
      body?.from_username ||
      body?.clientinfo?.username ||
      body?.client_attrs?.username ||
      body?.peername ||
      null;

    if (!incomingUsername) {
      console.warn('[MQTT Webhook] 未提供 username，將改以 device SN 對應資料庫中的設備。');
    } else {
      console.log('[MQTT Webhook] MQTT 用戶名:', incomingUsername);
    }

    // 解析 payload
    let parsedPayload: any = {};
    try {
      if (typeof payload === 'string') {
        parsedPayload = JSON.parse(payload);
      } else {
        parsedPayload = payload;
      }
    } catch (error) {
      if (typeof payload === 'string') {
        const legacyPayload = parseLegacySnValueTimePayload(payload);
        if (legacyPayload) {
          parsedPayload = legacyPayload;
          console.log('[MQTT Webhook] 偵測到 legacy SN:value:time 格式，已轉換為 JSON 物件');
        } else {
          console.error('[MQTT Webhook] Payload 解析失敗:', error);
          return c.json({ error: 'Invalid payload format' }, 400);
        }
      } else {
        console.error('[MQTT Webhook] Payload 解析失敗:', error);
        return c.json({ error: 'Invalid payload format' }, 400);
      }
    }

    console.log('[MQTT Webhook] 解析後的 Payload:', parsedPayload);

    // 🆕 提取 root msg_id（用於 ACK / 去重；單筆資料可覆蓋）
    const rootMsgId = parsedPayload.msg_id || parsedPayload.message_id || parsedPayload.m || null;
    if (rootMsgId) {
      console.log('[MQTT Webhook] 📌 Root 訊息 ID:', rootMsgId);
    }

    // ⭐ 支持两种批量数据格式
    let dataArray: any[] = [];
    
    if (Array.isArray(parsedPayload)) {
      // 格式 1: 数组格式 [{"sn":"111","value":20.5}, {"sn":"222","value":30.2}]
      dataArray = parsedPayload;
    } else if (typeof parsedPayload === 'object' && parsedPayload !== null) {
      // 检查是否为键值对格式 {"111":20.5, "222":30.2}
      // 如果对象有 sn 或测量字段，则为单个设备数据
      const hasSn = 'sn' in parsedPayload || 'deviceSn' in parsedPayload || 'device_sn' in parsedPayload || 's' in parsedPayload;
      const hasMeasurement = hasDeviceMeasurementFields(parsedPayload as Record<string, unknown>);
      
      if (hasSn || hasMeasurement) {
        // 格式 2: 单个設備物件 {"sn":"111","value":20.5} 或 {"value":25.6}
        dataArray = [parsedPayload];
      } else {
        // 格式 3: 键值对格式 {"111":20.5, "222":30.2, "333":25.8}
        // 转换为数组格式
        dataArray = Object.entries(parsedPayload).map(([sn, value]) => ({
          sn,
          value
        }));
        console.log('[MQTT Webhook] 检测到键值对格式，已转换为数组:', dataArray);
      }
    } else {
      console.error('[MQTT Webhook] 不��持的 Payload 格式');
      return c.json({ error: 'Unsupported payload format' }, 400);
    }
    
    const results = [];
    const errors = [];
    const ackTargets = new Map<string, { msgId: string | null; duplicate: boolean }>();
    const resolvedDeviceContextCache = new Map<string, { deviceInfo: any; realUsername: string; deviceKey: string }>();
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    for (const dataItem of dataArray) {
      try {
        // 1. 優先從 payload 中��取 SN
        let deviceSn = dataItem.sn || dataItem.deviceSn || dataItem.device_sn || dataItem.s;
        
        // 2. 如果 payload 沒有 SN，從 topic 提取 (向後兼容)
        if (!deviceSn) {
          if (topic && topic.includes('/')) {
            const topicParts = topic.split('/');
            if (topicParts.length >= 2) {
              deviceSn = topicParts[1];
            }
          }
        }
        
        // 3. 如果還是沒有 SN，從 clientid 提取
        if (!deviceSn && clientid) {
          deviceSn = clientid;
          if (clientid.includes('_')) {
            const parts = clientid.split('_');
            deviceSn = parts[parts.length - 1];
          }
        }

        if (!deviceSn) {
          errors.push({ error: 'Cannot extract device SN from payload, topic or clientid', dataItem });
          continue;
        }
        deviceSn = String(deviceSn).trim();

        const itemMsgId = dataItem.msg_id || dataItem.message_id || dataItem.m || rootMsgId || null;
        if (itemMsgId) {
          console.log('[MQTT Webhook] 📌 本筆訊息 ID:', itemMsgId, '設備 SN:', deviceSn);
        } else {
          console.log('[MQTT Webhook] ⚠️  本筆資料未提供 msg_id，將無法做去重保護，設備 SN:', deviceSn);
        }

        const dedupeKey = itemMsgId ? buildMqttMessageDedupeKey(deviceSn, itemMsgId) : null;
        if (dedupeKey) {
          const existingProcessedRecord = await kv.get(dedupeKey);
          if (existingProcessedRecord) {
            console.log('[MQTT Webhook] ♻️ 偵測到重複訊息，跳過重複入庫:', dedupeKey);

            results.push({
              success: true,
              deviceSn,
              duplicate: true,
              skipped_storage: true,
              timestamp: existingProcessedRecord.timestamp || new Date().toISOString(),
              receivedAt: new Date().toISOString(),
              msg_id: itemMsgId
            });

            ackTargets.set(deviceSn, {
              msgId: itemMsgId,
              duplicate: true
            });
            continue;
          }
        }

        console.log('[MQTT Webhook] 處理設備 SN:', deviceSn, 'MQTT用戶:', incomingUsername || 'N/A');

        let deviceInfo: any = null;
        let realUsername: string | null = null;
        let deviceKey: string | null = null;

        // Request-level cache: if same SN appears multiple times in one batch, avoid repeated lookups.
        const cachedContext = resolvedDeviceContextCache.get(deviceSn);
        if (cachedContext) {
          deviceInfo = cachedContext.deviceInfo;
          realUsername = cachedContext.realUsername;
          deviceKey = cachedContext.deviceKey;
        } else {
          const resolvedContext = await resolveDeviceContextBySn({
            deviceSn,
            incomingUsername,
            supabaseAdmin
          });

          if (resolvedContext) {
            deviceInfo = resolvedContext.deviceInfo;
            realUsername = resolvedContext.realUsername;
            deviceKey = resolvedContext.deviceKey;
            resolvedDeviceContextCache.set(deviceSn, {
              deviceInfo,
              realUsername,
              deviceKey
            });
            console.log(
              `[MQTT Webhook] ✅ 設備對應成功 (${resolvedContext.lookupSource}) SN=${deviceSn}, username=${realUsername}`
            );
          }
        }

        if (!realUsername) {
          console.error('[MQTT Webhook] ❌ 數據庫中找不到 SN:', deviceSn, '的設備');
          errors.push({ error: `Device with SN ${deviceSn} not found in database`, deviceSn });
          continue;
        }
        
        const isBackfillPacket = Boolean(
          dataItem.backfill ??
          dataItem.historical ??
          dataItem.b ??
          parsedPayload?.backfill ??
          parsedPayload?.historical ??
          parsedPayload?.b
        );

        // 提取數值：支援 value/v/data 與 t/h（溫濕度）格式
        const value = extractSensorPayloadValue(dataItem);

        if (value === undefined) {
          console.error('[MQTT Webhook] 無法從 payload 中提取數值');
          errors.push({ error: 'Value not found in payload', deviceSn, dataItem });
          continue;
        }

        console.log('[MQTT Webhook] ✅ 提取的數值:', value);
        if (isBackfillPacket) {
          console.log('[MQTT Webhook] 📦 本筆資料標記為補傳資料，將寫入歷史但不觸發即時告警');
        }

        // 時間來源優先序：
        // 1) 裝置 payload 內 timestamp/ts/time
        // 2) EMQX webhook body.timestamp（broker 接收時間）
        // 3) Supabase server 接收時間
        const serverNow = new Date();

        const rawEventTimestamp =
          dataItem.timestamp ??
          dataItem.ts ??
          dataItem.time ??
          parsedPayload?.timestamp ??
          parsedPayload?.ts ??
          parsedPayload?.time ??
          timestamp;

        const eventTime = parseIncomingEventTimestamp(rawEventTimestamp, serverNow);

        const timestampISO = eventTime.toISOString();
        const receivedAtISO = serverNow.toISOString();

        // 使用事件時間做日期分組（UTC+8）
        const utc8Date = new Date(eventTime.getTime() + (8 * 60 * 60 * 1000));
        const date = utc8Date.toISOString().split('T')[0];
        
        // 使用真实用户名保存历史记录
        const historyKey = `history:${deviceSn}:${date}:${realUsername}`;
        console.log('[MQTT Webhook] 📝 歷史記錄 Key:', historyKey);

        // 獲取今日歷史記錄
        const existingHistory: any = await kv.get(historyKey);
        let historyArray: any[] = Array.isArray(existingHistory) ? existingHistory : [];

        const parsedNumericValue = typeof value === 'number' ? value : parseFloat(String(value));
        const normalizedValue = Number.isNaN(parsedNumericValue) ? value : parsedNumericValue;

        const requestedSource =
          typeof (dataItem.source ?? dataItem.src) === 'string'
            ? String(dataItem.source ?? dataItem.src).trim()
            : '';
        const historySource = requestedSource || (isBackfillPacket ? 'mqtt_backfill' : 'mqtt');

        // 添加新記錄
        const historyRecord = {
          value: normalizedValue,
          timestamp: timestampISO,
          receivedAt: receivedAtISO,
          source: historySource,
          backfill: isBackfillPacket
        };

        const mergedHistoryArray = mergeHistoryRecords(historyArray, [historyRecord]);
        const insertedNewRecord = mergedHistoryArray.length > historyArray.length;
        historyArray = mergedHistoryArray;

        await kv.set(historyKey, historyArray);

        console.log(
          '[MQTT Webhook] ✅ 已保存歷史記錄，當前共',
          historyArray.length,
          '筆',
          insertedNewRecord ? '(新增)' : '(時間重複，已去重/重排)'
        );

        // 更新設備狀態
        if (deviceInfo && deviceKey) {
          const isNewestReading = isIncomingReadingNewer(deviceInfo.lastDataTime, timestampISO);
          const updatedDevice = {
            ...deviceInfo,
            lastValue: isNewestReading ? normalizedValue : deviceInfo.lastValue,
            // Keep current online/offline flags here; checker is authoritative for transitions.
            // If we force `isOnline=true` on first packet after offline, checker cannot detect
            // OFFLINE -> ONLINE transition, so recovery notification/event would be skipped.
            isOnline: deviceInfo.isOnline !== undefined ? deviceInfo.isOnline : true,
            lastDataTime: isNewestReading ? timestampISO : (deviceInfo.lastDataTime || timestampISO),
            lastStatusCheck: receivedAtISO,
            offlineDetectedAt: deviceInfo.offlineDetectedAt || null,
            offlineNotificationSent: deviceInfo.offlineNotificationSent || false,
            recoveryNotificationSent: deviceInfo.recoveryNotificationSent || false
          };
          await kv.set(deviceKey, updatedDevice);
          resolvedDeviceContextCache.set(deviceSn, {
            deviceInfo: updatedDevice,
            realUsername,
            deviceKey
          });
          console.log('[MQTT Webhook] ✅ 已更新設備狀態');

          if (!isNewestReading) {
            console.log('[MQTT Webhook] ⏪ 本筆為舊資料，已跳過最新值覆蓋與即時告警');
          } else if (isBackfillPacket) {
            console.log('[MQTT Webhook] 📦 補傳資料已更新最新時間，但不觸發即時告警');
          } else {
            // 檢查告警規則
            try {
              await checkAlertRules(realUsername, deviceSn, normalizedValue as any, updatedDevice);
              console.log('[MQTT Webhook] ✅ 已檢查告警規則');
            } catch (error) {
              console.error('[MQTT Webhook] 告警檢查失敗:', error);
            }
          }
        }

        results.push({
          success: true,
          deviceSn,
          value: normalizedValue,
          timestamp: timestampISO,
          receivedAt: receivedAtISO,
          msg_id: itemMsgId,
          backfill: isBackfillPacket
        });

        if (dedupeKey) {
          await kv.set(dedupeKey, {
            deviceSn,
            msg_id: itemMsgId,
            timestamp: timestampISO,
            receivedAt: receivedAtISO,
            processedAt: new Date().toISOString(),
            status: 'stored'
          });
          console.log('[MQTT Webhook] ✅ 已寫入去重標記:', dedupeKey);
        }

        ackTargets.set(deviceSn, {
          msgId: itemMsgId,
          duplicate: false
        });

      } catch (itemError: any) {
        console.error('[MQTT Webhook] 處理單筆數據錯誤:', itemError);
        errors.push({ error: itemError.message, dataItem });
      }
    }

    console.log('[MQTT Webhook] ========== 處理完成 ==========');
    console.log('[MQTT Webhook] ✅ 成功:', results.length, '筆');
    console.log('[MQTT Webhook] ❌ 錯誤:', errors.length, '筆');
    if (errors.length > 0) {
      console.error('[MQTT Webhook] 錯誤詳情:', JSON.stringify(errors, null, 2));
    }

    // 🆕 只要該設備資料已成功處理或被判定為重複已處理，就回 ACK
    if (ackTargets.size > 0) {
      try {
        console.log('[MQTT Webhook] 📤 準備發送 ACK 確認...');
        for (const [deviceSn, ackInfo] of ackTargets.entries()) {
          const savedRecords = results.filter((item: any) => item.deviceSn === deviceSn && !item.duplicate).length;
          await publishDeviceAck({
            deviceSn,
            msgId: ackInfo.msgId,
            status: 'ok',
            savedRecords,
            duplicate: ackInfo.duplicate
          });
        }
      } catch (ackError: any) {
        console.error('[MQTT Webhook] ❌ ACK 發送錯誤:', ackError.message);
        console.error('[MQTT Webhook] ❌ 錯誤堆疊:', ackError.stack);
      }
    } else {
      console.log('[MQTT Webhook] ⚠️  沒有成功的數據，跳過 ACK 發送');
    }

    return c.json({ 
      success: results.length > 0,
      message: `Processed ${results.length} device(s) from EMQX`,
      msg_id: rootMsgId,
      results,
      errors: errors.length > 0 ? errors : undefined
    });

  } catch (e: any) {
    console.error('[MQTT Webhook] ��理錯誤:', e);
    return c.json({ error: e.message || 'Internal server error' }, 500);
  }
});

// POST /iot-data: Create or update an item
app.post("/make-server-58cb0914/iot-data", authMiddleware, async (c) => {
  try {
    setDeviceIngestionDeprecationHeaders(c);
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json();
    const key =
      (typeof body?.key === 'string' && body.key.trim()) ||
      (typeof body?.k === 'string' && body.k.trim()) ||
      null;
    const value = extractSensorPayloadValue(body);
    const sn =
      (typeof body?.sn === 'string' && body.sn.trim()) ||
      (typeof body?.s === 'string' && body.s.trim()) ||
      null;
    const rawEventTimestamp =
      body?.timestamp ??
      body?.ts ??
      body?.time;
    const isBackfillPacket = Boolean(body?.backfill ?? body?.historical ?? body?.b);
    const requestedSource =
      typeof (body?.source ?? body?.src) === 'string'
        ? String(body.source ?? body.src).trim()
        : '';
    const historySource = requestedSource || (isBackfillPacket ? 'http_backfill' : 'http');

    if (value === undefined) {
      return c.json({ error: "Value is required" }, 400);
    }

    if (!sn) {
      return c.json({ error: "SN is required" }, 400);
    }

    const serverNow = new Date();
    const eventTime = parseIncomingEventTimestamp(rawEventTimestamp, serverNow);
    const timestamp = eventTime.toISOString();
    const receivedAt = serverNow.toISOString();
    const parsedNumericValue = typeof value === 'number' ? value : parseFloat(String(value));
    const normalizedValue = Number.isNaN(parsedNumericValue) ? value : parsedNumericValue;
    
    // Get current date in YYYY-MM-DD format (UTC+8 for history key grouping)
    // Note: We convert to UTC+8 ONLY for the date part of the history key
    // The timestamp itself remains in UTC for accurate time calculations
    const utc8Date = new Date(eventTime.getTime() + (8 * 60 * 60 * 1000));
    const date = utc8Date.toISOString().split('T')[0];
    const historyKey = `history:${sn}:${date}:${username}`;
    
    // Get existing history for today
    const existingHistory: any = await kv.get(historyKey);
    let historyArray: any[] = Array.isArray(existingHistory) ? existingHistory : [];
    
    // Store timestamp in ISO format (UTC) for accurate time calculations
    // This ensures consistent parsing across all environments
    const historyRecord = {
      value: normalizedValue,
      timestamp,
      receivedAt,
      source: historySource,
      backfill: isBackfillPacket
    };

    const mergedHistoryArray = mergeHistoryRecords(historyArray, [historyRecord]);
    const insertedNewRecord = mergedHistoryArray.length > historyArray.length;
    historyArray = mergedHistoryArray;
    
    // Save updated history
    await kv.set(historyKey, historyArray);

    // Update device latest value/time.
    // Keep online/offline transition fields unchanged; checker will flip status and trigger notifications.
    const deviceInfo: any = await kv.get(`device:${username}:${sn}`);
    if (deviceInfo) {
      const isNewestReading = isIncomingReadingNewer(deviceInfo.lastDataTime, timestamp);
      const updatedDevice = {
        ...deviceInfo,
        lastValue: isNewestReading ? normalizedValue : deviceInfo.lastValue,
        isOnline: deviceInfo.isOnline !== undefined ? deviceInfo.isOnline : true,
        lastDataTime: isNewestReading ? timestamp : (deviceInfo.lastDataTime || timestamp),
        lastStatusCheck: receivedAt,
        offlineDetectedAt: deviceInfo.offlineDetectedAt || null,
        offlineNotificationSent: deviceInfo.offlineNotificationSent || false,
        recoveryNotificationSent: deviceInfo.recoveryNotificationSent || false
      };
      await kv.set(`device:${username}:${sn}`, updatedDevice);
      
      // Check alert rules and send notifications
      if (!isNewestReading) {
        console.log('[IOT Data] ⏪ 本筆為舊資料，已跳過最新值覆蓋與即時告警');
      } else if (isBackfillPacket) {
        console.log('[IOT Data] 📦 補傳資料已更新最新時間，但不觸發即時告警');
      } else {
        await checkAlertRules(username, sn, normalizedValue as any, updatedDevice);
      }
    }

    return c.json({
      success: true,
      key: key || sn,
      insertedNewRecord,
      record: historyRecord
    });
  } catch (e: any) {
    console.error("Error creating data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /iot-data/:key: Delete an item
app.delete("/make-server-58cb0914/iot-data/:key", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const key = c.req.param('key');
    const decodedKey = decodeURIComponent(key);

    await kv.del(`${user.id}:${decodedKey}`);

    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /history/:sn/:date: Get historical data for a specific device and date
app.get("/make-server-58cb0914/history/:sn/:date", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const sn = c.req.param('sn');
    const date = c.req.param('date'); // Format: YYYY-MM-DD
    const ownerUsernameParam = (c.req.query('ownerUsername') || '').trim().toLowerCase();
    const shouldUseAllOwners = ownerUsernameParam === 'all';
    
    try {
      const mapRecord = (record: any, ownerUsername: string) => {
        if (Array.isArray(record)) {
          return {
            timestamp: record[0],
            value: record[1],
            sn,
            username: ownerUsername
          };
        }

        return {
          ...record,
          sn,
          username: ownerUsername
        };
      };

      if (shouldUseAllOwners) {
        const historyPrefix = `history:${sn}:${date}:`;
        const allOwnerHistory = await getByPrefixWithKeys(historyPrefix);
        const enrichedData = allOwnerHistory.flatMap((entry: any) => {
          const parsedKey = parseHistoryKey(entry?.key);
          if (!parsedKey || parsedKey.sn !== sn || parsedKey.date !== date) {
            return [];
          }

          const records = Array.isArray(entry?.value) ? entry.value : [];
          return records.map((record: any) => mapRecord(record, parsedKey.username));
        });

        return c.json(enrichedData);
      }

      const historyKey = `history:${sn}:${date}:${username}`;
      const historyData = await kv.get(historyKey);

      if (!historyData || !Array.isArray(historyData)) {
        // Return empty array if no data found (not an error)
        return c.json([]);
      }

      // Convert data format and enrich with sn and username
      // Data is stored as [timestamp, value] arrays, need to convert to objects
      const enrichedData = historyData.map((record: any) => {
        return mapRecord(record, username);
      });
      
      return c.json(enrichedData);
    } catch (kvError: any) {
      // Log KV errors but return empty array to avoid breaking the frontend
      if (shouldUseAllOwners) {
        console.error(`[History API] KV error for prefix history:${sn}:${date}:`, kvError?.message || kvError);
      } else {
        console.error(`[History API] KV error for key history:${sn}:${date}:${username}:`, kvError?.message || kvError);
      }
      return c.json([]);
    }
  } catch (e: any) {
    console.error("[History API] Unexpected error:", e?.message || e);
    return c.json({ error: e.message || 'Internal server error' }, 500);
  }
});

// POST /history/delete-record: Delete one history record by SN and timestamp
app.post("/make-server-58cb0914/history/delete-record", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json();

    const sn =
      (typeof body?.sn === 'string' && body.sn.trim()) ||
      (typeof body?.deviceSn === 'string' && body.deviceSn.trim()) ||
      null;
    const targetTimestamp = typeof body?.timestamp === 'string' ? body.timestamp.trim() : '';
    const requestedDate = typeof body?.date === 'string' ? body.date.trim() : '';

    if (!sn) {
      return c.json({ error: 'SN is required' }, 400);
    }

    if (!targetTimestamp) {
      return c.json({ error: 'timestamp is required' }, 400);
    }

    const date = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
      ? requestedDate
      : toUtc8DateString(targetTimestamp);
    const historyKey = `history:${sn}:${date}:${username}`;

    const historyData = await kv.get(historyKey);
    if (!Array.isArray(historyData) || historyData.length === 0) {
      return c.json({ error: 'History data not found' }, 404);
    }

    const remainingRecords = historyData.filter((record: any) => {
      const recordTimestamp = getHistoryRecordTimestamp(record);
      return !isSameHistoryTimestamp(recordTimestamp, targetTimestamp);
    });

    if (remainingRecords.length === historyData.length) {
      return c.json({ error: 'Record not found in history' }, 404);
    }

    if (remainingRecords.length === 0) {
      await kv.del(historyKey);
    } else {
      await kv.set(historyKey, sortHistoryRecords(remainingRecords));
    }

    // Keep device snapshot in sync after deletion.
    const deviceKey = `device:${username}:${sn}`;
    const deviceInfo: any = await kv.get(deviceKey);
    if (deviceInfo) {
      const latestRecord = await findLatestHistoryRecordForDevice(sn, username);
      const updatedDevice = {
        ...deviceInfo,
        lastValue: latestRecord ? latestRecord.value : null,
        lastDataTime: latestRecord ? latestRecord.timestamp : null,
        lastStatusCheck: new Date().toISOString(),
      };
      await kv.set(deviceKey, updatedDevice);
    }

    return c.json({
      success: true,
      sn,
      date,
      deletedTimestamp: targetTimestamp,
      deletedCount: historyData.length - remainingRecords.length,
      remainingCount: remainingRecords.length
    });
  } catch (e: any) {
    console.error("[History Delete] Error deleting history record:", e);
    return c.json({ error: e.message || 'Delete history record failed' }, 500);
  }
});

// GET /history/:sn: Get all available dates for a device's historical data
app.get("/make-server-58cb0914/history/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const sn = c.req.param('sn');
    
    // Get all history keys for this device
    const historyPrefix = `history:${sn}:`;
    const allHistory = await kv.getByPrefix(historyPrefix);
    
    // Filter by username and extract dates
    const dates = allHistory
      .map((item: any) => {
        // Parse the key to extract date and username
        // Key format: history:sn:date:username
        const keyParts = item.key?.split(':');
        if (keyParts && keyParts.length >= 4) {
          const itemUsername = keyParts[3];
          const date = keyParts[2];
          if (itemUsername === username) {
            return { date, count: Array.isArray(item) ? item.length : 0 };
          }
        }
        return null;
      })
      .filter((item: any) => item !== null);
    
    return c.json(dates);
  } catch (e: any) {
    console.error("Error fetching history dates:", e);
    return c.json({ error: e.message }, 500);
  }
});

// User Management Routes

// GET /users: List all users
app.get("/make-server-58cb0914/users", authMiddleware, async (c) => {
  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    const { data, error } = await supabase.auth.admin.listUsers();

    if (error) {
      return c.json({ error: error.message }, 400);
    }

    // Sync Check: Ensure all users exist in KV store
    // This runs on every fetch to "repair" missing KV entries (e.g. admin created before KV logic)
    for (const user of data.users) {
      const username = user.user_metadata?.username;
      if (username) {
        try {
          const key = `user:${username}`;
          const existingProfile = await kv.get(key);
          
          if (!existingProfile) {
            // KV entry missing, create it
            // Note: We cannot recover the password hash, so we store a placeholder
            // The user must "Edit" the user and re-enter password to update it in KV if they want to see it.
            const userProfile = {
              note: user.user_metadata.note || "",
              role: user.user_metadata.role || "一般使用者",
              password: "******", // Placeholder
              username: username,
              createdAt: user.created_at
            };
            await kv.set(key, userProfile);
          }
        } catch (err) {
          console.error(`Failed to sync user ${username} to KV:`, err);
        }
      }
    }

    // Merge KV store data (including password) with Auth users
    const usersWithPasswords = await Promise.all(
      data.users.map(async (user) => {
        const username = user.user_metadata?.username;
        if (username) {
          try {
            const kvProfile = await kv.get(`user:${username}`);
            if (kvProfile) {
              // Add password from KV store to user object
              return {
                ...user,
                kv_password: kvProfile.password || "******"
              };
            }
          } catch (err) {
            console.error(`Failed to get KV password for ${username}:`, err);
          }
        }
        return {
          ...user,
          kv_password: "******" // Default placeholder
        };
      })
    );

    return c.json(usersWithPasswords);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// POST /users: Create a new user
app.post("/make-server-58cb0914/users", async (c) => {
  try {
    const { email, password, role, note, username, permissions } = await c.req.json();

    // Manual Auth Check
    const authHeader = c.req.header('Authorization');
    let isAuthenticated = false;

    if (authHeader) {
      const token = authHeader.split(' ')[1];
      const supabaseAnon = createClient(
        Deno.env.get('SUPABASE_URL') ?? "",
        Deno.env.get('SUPABASE_ANON_KEY') ?? ""
      );
      const { data: { user }, error } = await supabaseAnon.auth.getUser(token);
      if (!error && user) {
        isAuthenticated = true;
      }
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // If not authenticated, check if system is empty (Bootstrap mode)
    if (!isAuthenticated) {
      const { data: { users }, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
      // If there are no users, allow creating the first one (Admin Bootstrap)
      const isSystemEmpty = !error && users && users.length === 0;

      if (!isSystemEmpty) {
        return c.json({ error: 'Unauthorized' }, 401);
      }
    }

    if (!email || !password) {
      return c.json({ error: "Email and password are required" }, 400);
    }

    // 構建 user_metadata，包含權限數組
    const userMetadata: any = { role, note, username };
    
    // 如果提供了權限數組，保存到 metadata 中
    if (permissions && Array.isArray(permissions)) {
      userMetadata.permissions = permissions;
      console.log(`[Users API] Creating user with permissions:`, permissions);
    }

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      user_metadata: userMetadata,
      email_confirm: true
    });

    if (error) {
      return c.json({ error: error.message }, 400);
    }

    // Save user profile to KV store for visibility in Supabase Table Editor
    if (data.user) {
      const userProfile = {
        note,
        role,
        password,
        username,
        permissions: permissions || [],
        createdAt: new Date().toISOString()
      };
      // Use simpler key format as requested: user:{username}
      await kv.set(`user:${username}`, userProfile);
    }

    return c.json(data);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// PUT /users/:id: Update a user
app.put("/make-server-58cb0914/users/:id", authMiddleware, async (c) => {
  try {
    const id = c.req.param('id');
    const { email, password, role, note, username, permissions } = await c.req.json();
    
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // Get current user to check if username changed
    const { data: { user: currentUser }, error: getUserError } = await supabase.auth.admin.getUserById(id);
    if (getUserError || !currentUser) {
      return c.json({ error: "User not found" }, 404);
    }

    const oldUsername = currentUser.user_metadata?.username;

    // 構建 user_metadata，包含權限數組
    const userMetadata: any = { role, note, username };
    
    // 如果提供了權限數組，保存到 metadata 中
    if (permissions && Array.isArray(permissions)) {
      userMetadata.permissions = permissions;
      console.log(`[Users API] Updating user with permissions:`, permissions);
    }

    // Prepare update object
    const updateData: any = {
      user_metadata: userMetadata,
      email_confirm: true
    };
    
    if (email) updateData.email = email;
    if (password) updateData.password = password;

    const { data, error } = await supabase.auth.admin.updateUserById(id, updateData);

    if (error) {
      return c.json({ error: error.message }, 400);
    }

    // Update KV Store
    // 1. Delete old key if username changed
    if (oldUsername && oldUsername !== username) {
      await kv.del(`user:${oldUsername}`);
    }
    
    // 2. Set new data
    const userProfile: any = {
      note,
      role,
      password: password || "******", // Keep old password or mask it if not provided in update? Actually for admin display we might want it.
      // Ideally we shouldn't store passwords in plain text, but based on user requirement to see it in KV...
      // If password is not updated, we might lose it if we don't fetch it from old KV record.
      // Let's try to fetch old KV record to preserve password if not changing.
      username,
      permissions: permissions || [],
      updatedAt: new Date().toISOString()
    };

    // Try to get old profile to preserve password if not provided
    try {
       const oldKey = oldUsername ? `user:${oldUsername}` : `user:${username}`;
       const oldProfile: any = await kv.get(oldKey);
       if (oldProfile && !password) {
         userProfile.password = oldProfile.password;
       }
       if (oldProfile && oldProfile.createdAt) {
         userProfile.createdAt = oldProfile.createdAt;
       }
    } catch (e) {
      // Ignore
    }

    await kv.set(`user:${username}`, userProfile);

    return c.json(data);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /users/:id: Delete a user
app.delete("/make-server-58cb0914/users/:id", authMiddleware, async (c) => {
  try {
    const id = c.req.param('id');
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ""
    );

    // Get user to find username for KV deletion before deleting the user
    const { data: { user }, error: getError } = await supabase.auth.admin.getUserById(id);
    
    // If user doesn't exist, just return success (already deleted)
    if (getError || !user) {
      console.log(`[Users] User ${id} not found, assuming already deleted`);
      // Try to clean up KV store anyway
      await kv.del(`user_profile:${id}`);
      return c.json({ success: true, message: 'User already deleted' });
    }

    const { error } = await supabase.auth.admin.deleteUser(id);

    if (error) {
      console.error('[Users] Error deleting user:', error);
      // Still try to clean up KV store
      if (user && user.user_metadata && user.user_metadata.username) {
        await kv.del(`user:${user.user_metadata.username}`);
      }
      await kv.del(`user_profile:${id}`);
      return c.json({ error: error.message }, 400);
    }

    // Also delete from KV store if user and username existed
    if (user && user.user_metadata && user.user_metadata.username) {
      await kv.del(`user:${user.user_metadata.username}`);
      // Also try to delete old format just in case
      await kv.del(`user_profile:${id}`);
    } else {
       // Fallback for old format
       await kv.del(`user_profile:${id}`);
    }

    return c.json({ success: true });
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
});

// Device Management Routes

// GET /devices: List all devices for the authenticated user
app.get("/make-server-58cb0914/devices", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[Devices List] Fetching devices for user: ${username}`);
    
    // Fetch all devices that start with "device:username:"
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    console.log(`[Devices List] Found ${devices.length} devices for user ${username}`);
    
    if (devices.length > 0) {
      console.log(`[Devices List] First device sample:`, JSON.stringify(devices[0]));
    }
    
    // Transform the data to include the full key structure
    const transformedDevices = devices.map((device: any) => ({
      ...device,
      id: device.sn, // Use SN as ID for frontend
      username: username
    }));
    
    // 🎯 Sort by sortOrder (ascending), devices without sortOrder go to the end
    transformedDevices.sort((a: any, b: any) => {
      const orderA = a.sortOrder !== undefined ? a.sortOrder : Number.MAX_SAFE_INTEGER;
      const orderB = b.sortOrder !== undefined ? b.sortOrder : Number.MAX_SAFE_INTEGER;
      return orderA - orderB;
    });
    
    return c.json(transformedDevices);
  } catch (e: any) {
    console.error("[Devices List] Error fetching devices:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /devices: Create a new device
app.post("/make-server-58cb0914/devices", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json();

    const parseMultiCardFieldList = (rawPrimaryValue: unknown, rawListValue: unknown): string[] => {
      if (Array.isArray(rawListValue)) {
        const fromArray = rawListValue
          .map((item: any) => String(item ?? '').trim())
          .filter((item: string) => !!item);
        if (fromArray.length > 0) {
          return fromArray;
        }
      }

      if (typeof rawPrimaryValue === 'string') {
        return rawPrimaryValue
          .split(/[,，]/)
          .map((item) => item.trim())
          .filter(Boolean);
      }

      return [];
    };

    const nameList = parseMultiCardFieldList(body?.name, body?.nameList);
    const unitList = parseMultiCardFieldList(body?.unit, body?.unitList);
    const name = nameList[0] || '';
    const sn = typeof body?.sn === 'string' ? body.sn.trim() : '';
    const unit = unitList[0] || '';
    const group = typeof body?.group === 'string' ? body.group.trim() : '';
    const uploadCycle = Number(body?.uploadCycle);
    const sortOrder = Number(body?.sortOrder);
    const cardCount = Number.parseInt(String(body?.cardCount ?? 1), 10);
    const normalizedCardCount = Number.isFinite(cardCount) ? cardCount : 1;

    if (!name || !sn || !unit) {
      return c.json({ error: "Name, SN, and unit are required" }, 400);
    }
    if (normalizedCardCount < 1 || normalizedCardCount > 20) {
      return c.json({ error: "Card count must be between 1 and 20" }, 400);
    }
    if (nameList.length !== 1 && nameList.length !== normalizedCardCount) {
      return c.json({
        error: `設備名稱請填 1 個，或剛好 ${normalizedCardCount} 個（以逗號分隔）`
      }, 400);
    }
    if (unitList.length !== 1 && unitList.length !== normalizedCardCount) {
      return c.json({
        error: `單位請填 1 個，或剛好 ${normalizedCardCount} 個（以逗號分隔）`
      }, 400);
    }

    // Check if device with this SN already exists across ALL users (global uniqueness)
    const allDevicesWithSN = await kv.getByPrefix(`device:`);
    const existingSnSet = new Set(
      allDevicesWithSN
        .map((device: any) => typeof device?.sn === 'string' ? device.sn.trim() : '')
        .filter((existingSn: string) => !!existingSn)
    );
    const generatedSns = Array.from({ length: normalizedCardCount }, (_, index) =>
      index === 0 ? sn : `${sn}_${index + 1}`
    );
    const duplicatedSns = generatedSns.filter((generatedSn) => existingSnSet.has(generatedSn));

    if (duplicatedSns.length > 0) {
      return c.json({
        error: `設備號(SN)已存在於系統中：${duplicatedSns.join(', ')}`
      }, 400);
    }

    const baseSortOrder = Number.isFinite(sortOrder) ? sortOrder : 0;
    const normalizedUploadCycle = Number.isFinite(uploadCycle) && uploadCycle > 0 ? uploadCycle : 60;
    const normalizedIsActive = body?.isActive !== undefined ? body.isActive : true;
    const createdDevices: any[] = [];

    for (let index = 0; index < generatedSns.length; index += 1) {
      const generatedSn = generatedSns[index];
      const resolvedName = nameList.length === 1 ? nameList[0] : nameList[index];
      const resolvedUnit = unitList.length === 1 ? unitList[0] : unitList[index];
      const deviceData = {
        sn: generatedSn,
        name: resolvedName,
        unit: resolvedUnit,
        group,
        username, // Store username in device object
        parentDeviceSn: sn,
        cardIndex: index + 1,
        cardTotal: normalizedCardCount,
        isActive: normalizedIsActive,
        sortOrder: baseSortOrder + index,
        uploadCycle: normalizedUploadCycle,
        isOnline: true, // Initially set as waiting (not offline)
        offlineNotificationSent: false,
        offlineDetectedAt: null
      };

      // Store with key format: device:username:sn
      // No need to create IoT data here - it will be created when actual data is uploaded
      await kv.set(`device:${username}:${generatedSn}`, deviceData);
      createdDevices.push({ ...deviceData, id: generatedSn });
    }

    return c.json({
      ...createdDevices[0],
      createdCount: createdDevices.length,
      createdDevices
    });
  } catch (e: any) {
    console.error("Error creating device:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /devices/:sn: Update a device
app.put("/make-server-58cb0914/devices/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('sn');
    const { name, unit, uploadCycle, isActive, sortOrder, group } = await c.req.json();

    // Get existing device
    const existingDevice: any = await kv.get(`device:${username}:${deviceSn}`);
    if (!existingDevice) {
      return c.json({ error: "Device not found" }, 404);
    }

    // Use existing values if not provided, preserve status fields
    const updatedDeviceData = {
      ...existingDevice,
      sn: deviceSn, // SN cannot be changed
      name: name || existingDevice.name,
      unit: unit || existingDevice.unit,
      group: group !== undefined ? group : (existingDevice.group || ''),
      username: existingDevice.username || username, // Preserve or set username
      isActive: isActive !== undefined ? isActive : existingDevice.isActive,
      sortOrder: sortOrder !== undefined ? sortOrder : existingDevice.sortOrder,
      uploadCycle: uploadCycle || existingDevice.uploadCycle || 60,
      parentDeviceSn: existingDevice.parentDeviceSn || deviceSn,
      cardIndex: existingDevice.cardIndex || 1,
      cardTotal: existingDevice.cardTotal || 1,
      // Preserve online status and notification fields
      isOnline: existingDevice.isOnline !== undefined ? existingDevice.isOnline : true,
      lastValue: existingDevice.lastValue,
      lastDataTime: existingDevice.lastDataTime,
      offlineNotificationSent: existingDevice.offlineNotificationSent || false,
      offlineDetectedAt: existingDevice.offlineDetectedAt || null,
      lastStatusCheck: existingDevice.lastStatusCheck
    };

    await kv.set(`device:${username}:${deviceSn}`, updatedDeviceData);

    // Update IoT data key if name changed
    if (name && existingDevice.name !== name) {
      // Get existing IoT data
      const oldIotData: any = await kv.get(`${user.id}:${existingDevice.name}`);
      if (oldIotData) {
        // Delete old key
        await kv.del(`${user.id}:${existingDevice.name}`);
        // Create new key with updated name
        const newIotData = {
          ...oldIotData,
          key: name,
          device_sn: deviceSn
        };
        await kv.set(`${user.id}:${name}`, newIotData);
      }
    }

    return c.json({ ...updatedDeviceData, id: deviceSn, username });
  } catch (e: any) {
    console.error("Error updating device:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PATCH /devices/:sn: Update device name only (for quick inline editing)
app.patch("/make-server-58cb0914/devices/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('sn');
    const { name } = await c.req.json();

    if (!name || !name.trim()) {
      return c.json({ error: "Device name cannot be empty" }, 400);
    }

    // Get existing device
    const existingDevice: any = await kv.get(`device:${username}:${deviceSn}`);
    if (!existingDevice) {
      return c.json({ error: "Device not found" }, 404);
    }

    // Update only the name
    const updatedDeviceData = {
      ...existingDevice,
      name: name.trim()
    };

    await kv.set(`device:${username}:${deviceSn}`, updatedDeviceData);

    console.log(`[Device Update] Device ${deviceSn} name updated to: ${name}`);

    return c.json({ success: true, device: updatedDeviceData });
  } catch (e: any) {
    console.error("Error updating device name:", e);
    return c.json({ error: e.message }, 500);
  }
});

function parseBooleanQueryFlag(rawValue: string | undefined): boolean {
  if (!rawValue) {
    return false;
  }

  const normalized = rawValue.trim().toLowerCase();
  return normalized === '1' ||
    normalized === 'true' ||
    normalized === 'yes' ||
    normalized === 'y' ||
    normalized === 'on';
}

async function cleanupSupabaseDataForDeletedDevices(params: {
  username: string;
  deviceSns: string[];
}): Promise<{
  success: boolean;
  deletedKeyCount: number;
  totalCandidateKeyCount: number;
  historyKeyCount: number;
  alertRuleKeyCount: number;
  alertHistoryKeyCount: number;
  alertStateKeyCount: number;
  statusKeyCount: number;
  failedKeyCount: number;
  failedKeys: string[];
}> {
  const normalizedSnList = Array.from(
    new Set(
      params.deviceSns
        .map((sn) => String(sn || '').trim())
        .filter(Boolean)
    )
  );
  const normalizedSnSet = new Set(normalizedSnList);

  if (normalizedSnList.length === 0) {
    return {
      success: true,
      deletedKeyCount: 0,
      totalCandidateKeyCount: 0,
      historyKeyCount: 0,
      alertRuleKeyCount: 0,
      alertHistoryKeyCount: 0,
      alertStateKeyCount: 0,
      statusKeyCount: 0,
      failedKeyCount: 0,
      failedKeys: []
    };
  }

  const { username } = params;
  const historyKeys = new Set<string>();
  const alertRuleKeys = new Set<string>();
  const alertHistoryKeys = new Set<string>();
  const alertStateKeys = new Set<string>();
  const statusKeys = new Set<string>();

  for (const sn of normalizedSnList) {
    const historyEntries = await getByPrefixWithKeys(`history:${sn}:`);
    for (const entry of historyEntries) {
      if (!entry?.key || typeof entry.key !== 'string') {
        continue;
      }

      const parsedHistory = parseHistoryKey(entry.key);
      if (!parsedHistory || parsedHistory.sn !== sn || parsedHistory.username !== username) {
        continue;
      }

      historyKeys.add(entry.key);
    }

    const dailyStatusEventEntries = await getByPrefixWithKeys(`device-status-event:${username}:${sn}:`);
    for (const entry of dailyStatusEventEntries) {
      if (entry?.key && typeof entry.key === 'string') {
        statusKeys.add(entry.key);
      }
    }

    const mqttDedupeEntries = await getByPrefixWithKeys(`mqtt-msg-processed:v1:${sn}:`);
    for (const entry of mqttDedupeEntries) {
      if (entry?.key && typeof entry.key === 'string') {
        statusKeys.add(entry.key);
      }
    }

    const notifEventOfflineEntries = await getByPrefixWithKeys(`notif-event-lock:offline:${username}:${sn}:`);
    for (const entry of notifEventOfflineEntries) {
      if (entry?.key && typeof entry.key === 'string') {
        statusKeys.add(entry.key);
      }
    }

    const notifEventOnlineEntries = await getByPrefixWithKeys(`notif-event-lock:online:${username}:${sn}:`);
    for (const entry of notifEventOnlineEntries) {
      if (entry?.key && typeof entry.key === 'string') {
        statusKeys.add(entry.key);
      }
    }

    statusKeys.add(buildDeviceLookupCacheKey(sn));
    statusKeys.add(`device-status-last:${username}:${sn}`);
    statusKeys.add(`status-event-lock:${username}:${sn}:online`);
    statusKeys.add(`status-event-lock:${username}:${sn}:offline`);
    statusKeys.add(`offline-notif-lock:${username}:${sn}`);
    statusKeys.add(`recovery-notif-lock:${username}:${sn}`);
  }

  const alertPrefix = `alert:${username}:`;
  const alertEntries = await getByPrefixWithKeys(alertPrefix);
  for (const entry of alertEntries) {
    const alertDeviceSn = String(entry?.value?.deviceSn || '').trim();
    if (!alertDeviceSn || !normalizedSnSet.has(alertDeviceSn)) {
      continue;
    }

    if (entry?.key && typeof entry.key === 'string') {
      alertRuleKeys.add(entry.key);
    }

    let alertId = typeof entry?.value?.id === 'string'
      ? entry.value.id.trim()
      : '';
    if (!alertId && entry?.key && typeof entry.key === 'string' && entry.key.startsWith(alertPrefix)) {
      alertId = entry.key.slice(alertPrefix.length).trim();
    }

    if (alertId) {
      alertStateKeys.add(`alert-state:${username}:${alertId}`);
    }
  }

  const alertStateEntries = await getByPrefixWithKeys(`alert-state:${username}:`);
  for (const entry of alertStateEntries) {
    const alertDeviceSn = String(entry?.value?.deviceSn || '').trim();
    if (!alertDeviceSn || !normalizedSnSet.has(alertDeviceSn)) {
      continue;
    }
    if (entry?.key && typeof entry.key === 'string') {
      alertStateKeys.add(entry.key);
    }
  }

  const alertHistoryEntries = await getByPrefixWithKeys(`alert-history:${username}:`);
  for (const entry of alertHistoryEntries) {
    const alertDeviceSn = String(entry?.value?.deviceSn || '').trim();
    if (!alertDeviceSn || !normalizedSnSet.has(alertDeviceSn)) {
      continue;
    }
    if (entry?.key && typeof entry.key === 'string') {
      alertHistoryKeys.add(entry.key);
    }
  }

  const candidateKeys = new Set<string>([
    ...historyKeys,
    ...alertRuleKeys,
    ...alertHistoryKeys,
    ...alertStateKeys,
    ...statusKeys
  ]);

  const failedKeys: string[] = [];
  let deletedKeyCount = 0;
  for (const key of candidateKeys) {
    try {
      await kv.del(key);
      deletedKeyCount += 1;
    } catch (deleteError: any) {
      console.error(`[Device Delete] Failed to delete Supabase key ${key}:`, deleteError?.message || deleteError);
      failedKeys.push(key);
    }
  }

  return {
    success: failedKeys.length === 0,
    deletedKeyCount,
    totalCandidateKeyCount: candidateKeys.size,
    historyKeyCount: historyKeys.size,
    alertRuleKeyCount: alertRuleKeys.size,
    alertHistoryKeyCount: alertHistoryKeys.size,
    alertStateKeyCount: alertStateKeys.size,
    statusKeyCount: statusKeys.size,
    failedKeyCount: failedKeys.length,
    failedKeys: failedKeys.slice(0, 30)
  };
}

// DELETE /devices/:sn: Delete a device
app.delete("/make-server-58cb0914/devices/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('sn');
    const shouldPurgeSupabaseData = parseBooleanQueryFlag(c.req.query('purgeSupabaseData')) ||
      parseBooleanQueryFlag(c.req.query('deleteSupabaseData'));
    const normalizedSn = String(deviceSn || '').trim();
    if (!normalizedSn) {
      return c.json({ error: "Device SN is required" }, 400);
    }

    const allDevices: any[] = await kv.getByPrefix(`device:${username}:`);
    const targetDevice = allDevices.find((device: any) => String(device?.sn || '').trim() === normalizedSn);
    if (!targetDevice) {
      return c.json({ error: "Device not found" }, 404);
    }

    const resolveParentSn = (device: any): string => {
      const explicitParent = typeof device?.parentDeviceSn === 'string' ? device.parentDeviceSn.trim() : '';
      if (explicitParent) return explicitParent;

      const currentSn = typeof device?.sn === 'string' ? device.sn.trim() : '';
      if (!currentSn) return '';

      const suffixMatch = currentSn.match(/^(.*)_(\d+)$/);
      if (!suffixMatch || !suffixMatch[1]) return currentSn;

      const inferredBase = suffixMatch[1];
      const hasBaseSn = allDevices.some((row: any) => String(row?.sn || '').trim() === inferredBase);
      if (hasBaseSn) return inferredBase;

      const siblingCount = allDevices.filter((row: any) => {
        const rowSn = String(row?.sn || '').trim();
        const rowMatch = rowSn.match(/^(.*)_(\d+)$/);
        return !!rowMatch && rowMatch[1] === inferredBase;
      }).length;

      return siblingCount > 1 ? inferredBase : currentSn;
    };

    const parentDeviceSn = resolveParentSn(targetDevice);
    const devicesToDelete = allDevices.filter((device: any) => resolveParentSn(device) === parentDeviceSn);
    const safeDeleteList = devicesToDelete.length > 0 ? devicesToDelete : [targetDevice];

    const deletedSns: string[] = [];
    for (const device of safeDeleteList) {
      const sn = String(device?.sn || '').trim();
      if (!sn) continue;
      await kv.del(`device:${username}:${sn}`);
      deletedSns.push(sn);
    }

    // Delete associated IoT data if exists (unique names only)
    const uniqueNames = Array.from(
      new Set(
        safeDeleteList
          .map((device: any) => typeof device?.name === 'string' ? device.name.trim() : '')
          .filter((name: string) => !!name)
      )
    );
    for (const name of uniqueNames) {
      await kv.del(`${user.id}:${name}`);
    }

    let supabaseCleanup: any = null;
    if (shouldPurgeSupabaseData) {
      try {
        supabaseCleanup = await cleanupSupabaseDataForDeletedDevices({
          username,
          deviceSns: deletedSns
        });
        console.log(
          `[Device Delete] Supabase cleanup finished for ${parentDeviceSn}. keys=${supabaseCleanup.deletedKeyCount}/${supabaseCleanup.totalCandidateKeyCount}`
        );
      } catch (cleanupError: any) {
        const cleanupErrorMessage = cleanupError?.message || String(cleanupError);
        console.error(`[Device Delete] Supabase cleanup failed for ${parentDeviceSn}:`, cleanupErrorMessage);
        supabaseCleanup = {
          success: false,
          error: cleanupErrorMessage,
          deletedKeyCount: 0,
          totalCandidateKeyCount: 0,
          historyKeyCount: 0,
          alertRuleKeyCount: 0,
          alertHistoryKeyCount: 0,
          alertStateKeyCount: 0,
          statusKeyCount: 0,
          failedKeyCount: 0,
          failedKeys: []
        };
      }
    }

    return c.json({
      success: true,
      parentDeviceSn,
      deletedCount: deletedSns.length,
      deletedSns,
      purgeSupabaseDataRequested: shouldPurgeSupabaseData,
      supabaseCleanup
    });
  } catch (e: any) {
    console.error("Error deleting device:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /devices/batch-update-sort-order: Batch update sortOrder for devices
app.post("/make-server-58cb0914/devices/batch-update-sort-order", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const { devices } = await c.req.json();

    if (!Array.isArray(devices) || devices.length === 0) {
      return c.json({ error: "Devices array is required" }, 400);
    }

    console.log(`[Batch Sort Order Update] Updating ${devices.length} devices for user: ${username}`);

    // Update each device's sortOrder
    const updates = devices.map(async (item: { sn: string, sortOrder: number }) => {
      const deviceKey = `device:${username}:${item.sn}`;
      const existingDevice: any = await kv.get(deviceKey);
      
      if (existingDevice) {
        const updatedDevice = {
          ...existingDevice,
          sortOrder: item.sortOrder
        };
        await kv.set(deviceKey, updatedDevice);
        console.log(`[Batch Sort Order Update] Updated device ${item.sn} sortOrder to ${item.sortOrder}`);
      }
    });

    await Promise.all(updates);

    return c.json({ success: true, updatedCount: devices.length });
  } catch (e: any) {
    console.error("[Batch Sort Order Update] Error:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Group Management Routes

// GET /groups: List all groups for the authenticated user
app.get("/make-server-58cb0914/groups", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[Groups List] Fetching groups for user: ${username}`);
    
    // Fetch all groups that start with "group:username:"
    const groups = await kv.getByPrefix(`group:${username}:`);
    
    console.log(`[Groups List] Found ${groups.length} groups for user ${username}`);
    
    return c.json({ groups });
  } catch (e: any) {
    console.error("[Groups List] Error fetching groups:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /groups: Create a new group
app.post("/make-server-58cb0914/groups", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const { name, deviceSns } = await c.req.json();

    if (!name) {
      return c.json({ error: "分組名稱是必填的" }, 400);
    }

    // Check if group name already exists
    const existingGroups = await kv.getByPrefix(`group:${username}:`);
    const nameExists = existingGroups.some((g: any) => g.name === name);
    
    if (nameExists) {
      return c.json({ error: "分組名稱已存在" }, 400);
    }

    // Generate unique ID
    const groupId = `group-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const groupData = {
      id: groupId,
      name,
      username,
      createdAt: new Date().toISOString()
    };

    // Save group
    await kv.set(`group:${username}:${groupId}`, groupData);

    // If deviceSns array is provided, assign devices to this group
    if (Array.isArray(deviceSns) && deviceSns.length > 0) {
      const devices = await kv.getByPrefix(`device:${username}:`);
      for (const device of devices) {
        if (deviceSns.includes(device.sn)) {
          device.group = name;
          await kv.set(`device:${username}:${device.sn}`, device);
        }
      }
    }

    console.log(`[Group Create] Created group ${name} for user ${username}`);

    return c.json({ success: true, group: groupData });
  } catch (e: any) {
    console.error("Error creating group:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /groups/:id: Update a group
app.put("/make-server-58cb0914/groups/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const groupId = c.req.param('id');
    const { name, deviceSns } = await c.req.json();

    if (!name) {
      return c.json({ error: "分組名稱是必填的" }, 400);
    }

    // Get existing group
    const group: any = await kv.get(`group:${username}:${groupId}`);
    
    if (!group) {
      return c.json({ error: "分組不存在" }, 404);
    }

    // Check if new name conflicts with another group
    const existingGroups = await kv.getByPrefix(`group:${username}:`);
    const nameExists = existingGroups.some((g: any) => g.name === name && g.id !== groupId);
    
    if (nameExists) {
      return c.json({ error: "分組名稱已存在" }, 400);
    }

    // Get the old group name for updating devices
    const oldGroupName = group.name;

    // Update group
    group.name = name;
    group.updatedAt = new Date().toISOString();
    await kv.set(`group:${username}:${groupId}`, group);

    // Update all devices
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    // If deviceSns array is provided, use it to update device assignments
    if (Array.isArray(deviceSns)) {
      for (const device of devices) {
        if (device.group === oldGroupName) {
          // Remove old group assignment if device is not in the new list
          if (!deviceSns.includes(device.sn)) {
            device.group = undefined;
            await kv.set(`device:${username}:${device.sn}`, device);
          } else {
            // Update to new group name if it changed
            if (name !== oldGroupName) {
              device.group = name;
              await kv.set(`device:${username}:${device.sn}`, device);
            }
          }
        } else if (deviceSns.includes(device.sn)) {
          // Add device to this group
          device.group = name;
          await kv.set(`device:${username}:${device.sn}`, device);
        }
      }
    } else {
      // Legacy behavior: just rename the group for existing devices
      for (const device of devices) {
        if (device.group === oldGroupName) {
          device.group = name;
          await kv.set(`device:${username}:${device.sn}`, device);
        }
      }
    }

    console.log(`[Group Update] Updated group ${groupId} to ${name} for user ${username}`);

    return c.json({ success: true, group });
  } catch (e: any) {
    console.error("Error updating group:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /groups/:id: Delete a group
app.delete("/make-server-58cb0914/groups/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const groupId = c.req.param('id');

    // Get group to find its name
    const group: any = await kv.get(`group:${username}:${groupId}`);
    
    if (!group) {
      return c.json({ error: "分組不存在" }, 404);
    }

    // Delete group
    await kv.del(`group:${username}:${groupId}`);

    // Remove group from all devices that belong to this group
    const devices = await kv.getByPrefix(`device:${username}:`);
    for (const device of devices) {
      if (device.group === group.name) {
        device.group = undefined;
        await kv.set(`device:${username}:${device.sn}`, device);
      }
    }

    console.log(`[Group Delete] Deleted group ${groupId} for user ${username}`);

    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting group:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /device/cards: Get device cards for monitoring (used by BackgroundMonitor and ProjectMonitoring)
app.get("/make-server-58cb0914/device/cards", authMiddleware, async (c) => {
  try {
    const username = c.req.query('username');
    
    if (!username) {
      return c.json({ error: "Username is required" }, 400);
    }
    
    console.log(`[Device Cards] Fetching device cards for user: ${username}`);
    
    // Fetch all devices for this user
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    console.log(`[Device Cards] Found ${devices.length} devices for user ${username}`);
    
    // Transform to device card format
    const deviceCards = devices
      .filter((device: any) => device.isActive !== false) // Only active devices
      .map((device: any) => ({
        sn: device.sn,
        name: device.name,
        uploadCycle: device.uploadCycle || 60,
        unit: device.unit,
        username: device.username || username,
        group: device.group,
        isOnline: device.isOnline,
        lastValue: device.lastValue,
        lastStatusCheck: device.lastStatusCheck,
        offlineDetectedAt: device.offlineDetectedAt,
        offlineNotificationSent: device.offlineNotificationSent
      }))
      .sort((a: any, b: any) => {
        // Sort by sortOrder if available
        const orderA = devices.find((d: any) => d.sn === a.sn)?.sortOrder || 0;
        const orderB = devices.find((d: any) => d.sn === b.sn)?.sortOrder || 0;
        return orderA - orderB;
      });
    
    return c.json({ data: deviceCards });
  } catch (e: any) {
    console.error("[Device Cards] Error fetching device cards:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /mqtt/data: Get latest MQTT data for all devices (used by BackgroundMonitor and ProjectMonitoring)
app.get("/make-server-58cb0914/mqtt/data", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[MQTT Data] Fetching latest MQTT data for user: ${username}`);
    
    // Get all devices for this user
    const devices = await kv.getByPrefix(`device:${username}:`);
    
    // Get current date in UTC+8 for history lookup
    const now = new Date();
    const utc8Date = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    const today = utc8Date.toISOString().split('T')[0];
    
    // Collect latest data for each device
    const mqttData = [];
    
    for (const device of devices) {
      try {
        // Try to get today's history
        const historyKey = `history:${device.sn}:${today}:${username}`;
        const historyArray: any[] = await kv.get(historyKey) || [];
        
        if (Array.isArray(historyArray) && historyArray.length > 0) {
          // Get the latest record
          const latestRecord = historyArray[historyArray.length - 1];
          
          mqttData.push({
            sn: device.sn,
            value: latestRecord.value,
            timestamp: latestRecord.timestamp
          });
        } else if (device.lastValue !== undefined && device.lastValue !== null) {
          // Fallback: use lastValue from device object if no history today
          mqttData.push({
            sn: device.sn,
            value: device.lastValue,
            timestamp: device.lastStatusCheck || new Date().toISOString()
          });
        }
      } catch (error) {
        console.error(`[MQTT Data] Error fetching data for device ${device.sn}:`, error);
      }
    }
    
    console.log(`[MQTT Data] Found ${mqttData.length} data records`);
    
    return c.json({ data: mqttData });
  } catch (e: any) {
    console.error("[MQTT Data] Error fetching MQTT data:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Notification Settings Routes

// GET /notification-settings: Get notification settings
app.get("/make-server-58cb0914/notification-settings", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get notification settings from KV store
    const settings: any = await kv.get(`notification:${username}`);
    
    if (!settings) {
      // Return default settings
      return c.json({
        slackEnabled: false,
        slackWebhookUrl: '',
        emailEnabled: false,
        smtpHost: '',
        smtpPort: '587',
        smtpUser: '',
        smtpPassword: '',
        senderEmail: '',
        senderName: 'PUYOUNG IoT 系統'
      });
    }
    
    return c.json(settings);
  } catch (e: any) {
    console.error("Error fetching notification settings:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /notification-settings: Save notification settings
app.post("/make-server-58cb0914/notification-settings", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    const { 
      slackEnabled, 
      slackWebhookUrl,
      emailEnabled,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPassword,
      senderEmail,
      senderName
    } = await c.req.json();
    
    // Save to KV store
    await kv.set(`notification:${username}`, {
      slackEnabled: slackEnabled || false,
      slackWebhookUrl: slackWebhookUrl || '',
      emailEnabled: emailEnabled || false,
      smtpHost: smtpHost || '',
      smtpPort: smtpPort || '587',
      smtpUser: smtpUser || '',
      smtpPassword: smtpPassword || '',
      senderEmail: senderEmail || '',
      senderName: senderName || 'PUYOUNG IoT �����',
      updatedAt: new Date().toISOString()
    });
    
    console.log(`[Notification Settings] Updated for user ${username}: Slack ${slackEnabled ? 'enabled' : 'disabled'}, Email ${emailEnabled ? 'enabled' : 'disabled'}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error saving notification settings:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /notification-settings/test: Send test Slack notification
app.post("/make-server-58cb0914/notification-settings/test", authMiddleware, async (c) => {
  try {
    const { slackWebhookUrl } = await c.req.json();
    
    if (!slackWebhookUrl) {
      return c.json({ error: 'Slack Webhook URL is required' }, 400);
    }
    
    // Send test message to Slack
    const testMessage = {
      text: "🧪 PUYOUNG IoT 系統測試訊息",
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "🧪 測試通知",
            emoji: true
          }
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: "*PUYOUNG IoT 管理系統*\n\n✅ Slack 通報設定��功！系統已準備好在設備離線時發���通知。"
          }
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `測試時間：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
            }
          ]
        }
      ]
    };
    
    const response = await fetch(slackWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(testMessage)
    });
    
    if (!response.ok) {
      throw new Error('Failed to send Slack notification');
    }
    
    console.log('[Notification Test] Test notification sent successfully');
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error sending test notification:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /notification-settings/test-email: Send test Email notification
app.post("/make-server-58cb0914/notification-settings/test-email", authMiddleware, async (c) => {
  try {
    const { smtpHost, smtpPort, smtpUser, smtpPassword, senderEmail, senderName, testEmailAddress } = await c.req.json();
    
    if (!smtpHost || !smtpUser || !smtpPassword || !senderEmail || !testEmailAddress) {
      return c.json({ error: '缺少必要的 Email 設定' }, 400);
    }
    
    // Send test email using SMTP
    const emailSent = await sendEmail({
      smtpHost,
      smtpPort: parseInt(smtpPort) || 587,
      smtpUser,
      smtpPassword,
      senderEmail,
      senderName: senderName || 'PUYOUNG IoT 系統',
      to: testEmailAddress,
      subject: '🧪 PUYOUNG IoT 系統���試訊息',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #14b8a6 0%, #10b981 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
            <h1 style="color: white; margin: 0; font-size: 24px;">🧪 測試通知</h1>
          </div>
          <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
            <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              <h2 style="color: #1e293b; margin-top: 0;">PUYOUNG IoT 管理系統</h2>
              <p style="color: #64748b; line-height: 1.6;">
                ✅ Email 通報設定成功！系統已準備好在設備異常時發送通知。
              </p>
              <div style="margin-top: 20px; padding-top: 20px; border-top: 1px solid #e2e8f0;">
                <p style="color: #94a3b8; font-size: 12px; margin: 0;">
                  測試時間：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                </p>
              </div>
            </div>
          </div>
        </div>
      `
    });
    
    if (!emailSent) {
      throw new Error('Failed to send email');
    }
    
    console.log('[Email Test] Test email sent successfully to', testEmailAddress);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error sending test email:", e);
    return c.json({ error: e.message || 'Email 發送失敗' }, 500);
  }
});

// Role Management Routes

// GET /roles: Get all roles (global)
app.get("/make-server-58cb0914/roles", authMiddleware, async (c) => {
  try {
    // Get all global roles from KV store
    const rolesData = await kv.getByPrefix(`role:`);
    
    // Transform to frontend format
    const roles = rolesData.map((role: any) => ({
      id: role.id,
      name: role.name,
      description: role.description || '',
      permissions: role.permissions || [],
      createdAt: role.createdAt,
      createdBy: role.createdBy || 'unknown'
    }));
    
    console.log(`[Role Management] Fetched ${roles.length} global roles`);
    
    return c.json(roles);
  } catch (e: any) {
    console.error("Error fetching roles:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /roles: Create a new role (global)
app.post("/make-server-58cb0914/roles", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    
    const { name, description, permissions } = await c.req.json();
    
    if (!name || !permissions || permissions.length === 0) {
      return c.json({ error: 'Name and permissions are required' }, 400);
    }
    
    // Check if role name already exists (global check)
    const existingRoles = await kv.getByPrefix(`role:`);
    const duplicateRole = existingRoles.find((r: any) => r.name === name);
    
    if (duplicateRole) {
      return c.json({ error: `角色名稱 "${name}" 已存在，請使用其他名稱` }, 400);
    }
    
    // Generate unique ID
    const roleId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const roleData = {
      id: roleId,
      name,
      description: description || '',
      permissions,
      createdAt: new Date().toISOString(),
      createdBy: username
    };
    
    // Save to KV store with global key
    await kv.set(`role:${roleId}`, roleData);
    
    console.log(`[Role Management] Created global role: ${name} by ${username}`);
    
    return c.json(roleData);
  } catch (e: any) {
    console.error("Error creating role:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /roles/:id: Update a role (global)
app.put("/make-server-58cb0914/roles/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const roleId = c.req.param('id');
    
    const { name, description, permissions } = await c.req.json();
    
    if (!name || !permissions || permissions.length === 0) {
      return c.json({ error: 'Name and permissions are required' }, 400);
    }
    
    // Get existing role
    const existingRole: any = await kv.get(`role:${roleId}`);
    
    if (!existingRole) {
      return c.json({ error: 'Role not found' }, 404);
    }
    
    // Check if new name conflicts with another role
    if (existingRole.name !== name) {
      const allRoles = await kv.getByPrefix(`role:`);
      const duplicateRole = allRoles.find((r: any) => r.name === name && r.id !== roleId);
      
      if (duplicateRole) {
        return c.json({ error: `角色名稱 "${name}" 已被其他角色使用，請使用其他名稱` }, 400);
      }
    }
    
    const updatedRole = {
      ...existingRole,
      name,
      description: description || '',
      permissions,
      updatedAt: new Date().toISOString(),
      updatedBy: username
    };
    
    // Save updated role
    await kv.set(`role:${roleId}`, updatedRole);
    
    console.log(`[Role Management] Updated global role: ${name} by ${username}`);
    
    return c.json(updatedRole);
  } catch (e: any) {
    console.error("Error updating role:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /roles/:id: Delete a role (global)
app.delete("/make-server-58cb0914/roles/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const roleId = c.req.param('id');
    
    // Delete role from KV store
    await kv.del(`role:${roleId}`);
    
    console.log(`[Role Management] Deleted global role ${roleId} by ${username}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting role:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Alert Rules Management Routes

// GET /alert-rules: Get all alert rules
app.get("/make-server-58cb0914/alert-rules", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all alert rules from KV store
    const alertsData = await kv.getByPrefix(`alert:${username}:`);
    
    // Transform to frontend format
    const alerts = alertsData.map((alert: any) => ({
      id: alert.id,
      deviceId: alert.deviceId,
      deviceName: alert.deviceName,
      deviceSn: alert.deviceSn,
      upperLimit: alert.upperLimit,
      lowerLimit: alert.lowerLimit,
      emailNotification: alert.emailNotification,
      emailRecipients: alert.emailRecipients || '', // 🔥 保留 email 收件者
      slackNotification: alert.slackNotification,
      description: alert.description || '',
      enabled: alert.enabled !== false,
      offlineAlert: alert.offlineAlert || false,
      recoveryAlert: alert.recoveryAlert || false,
      delayMinutes: alert.delayMinutes !== undefined && alert.delayMinutes !== null ? alert.delayMinutes : 5,
      notificationMode: alert.notificationMode || 'immediate',
      continuousAlert: alert.continuousAlert || false,
      continuousIntervalMinutes: alert.continuousIntervalMinutes || 5,
      createdAt: alert.createdAt
    }));
    
    return c.json(alerts);
  } catch (e: any) {
    console.error("Error fetching alert rules:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /alert-rules: Create a new alert rule
app.post("/make-server-58cb0914/alert-rules", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    const { 
      deviceId, deviceName, deviceSn, upperLimit, lowerLimit,
      emailNotification, emailRecipients, slackNotification, description,
      enabled, offlineAlert, recoveryAlert, delayMinutes, notificationMode,
      continuousAlert, continuousIntervalMinutes
    } = await c.req.json();
    
    if (!deviceId) {
      return c.json({ error: 'Device ID is required' }, 400);
    }
    
    if (upperLimit === null && lowerLimit === null) {
      return c.json({ error: 'At least one limit (upper or lower) is required' }, 400);
    }
    
    if (!emailNotification && !slackNotification) {
      return c.json({ error: 'At least one notification method is required' }, 400);
    }
    
    if (emailNotification && !emailRecipients) {
      return c.json({ error: 'Email recipients are required when email notification is enabled' }, 400);
    }
    
    // Generate unique ID
    const alertId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const alertData = {
      id: alertId,
      deviceId,
      deviceName,
      deviceSn,
      upperLimit,
      lowerLimit,
      emailNotification: emailNotification || false,
      emailRecipients: emailRecipients || '',
      slackNotification: slackNotification || false,
      description: description || '',
      enabled: enabled !== false,
      offlineAlert: offlineAlert || false,
      recoveryAlert: recoveryAlert || false,
      delayMinutes: delayMinutes || 5,
      notificationMode: notificationMode || 'immediate',
      continuousAlert: continuousAlert || false,
      continuousIntervalMinutes: continuousIntervalMinutes || 5,
      createdAt: new Date().toISOString(),
      username
    };
    
    // Save to KV store
    await kv.set(`alert:${username}:${alertId}`, alertData);
    
    console.log(`[Alert Rules] Created alert rule for device ${deviceName} (${deviceSn})`);
    
    return c.json(alertData);
  } catch (e: any) {
    console.error("Error creating alert rule:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /alert-rules/:id: Update an alert rule
app.put("/make-server-58cb0914/alert-rules/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const alertId = c.req.param('id');
    
    const { 
      deviceId, deviceName, deviceSn, upperLimit, lowerLimit,
      emailNotification, emailRecipients, slackNotification, description,
      enabled, offlineAlert, recoveryAlert, delayMinutes, notificationMode,
      continuousAlert, continuousIntervalMinutes
    } = await c.req.json();
    
    // Get existing alert
    const existingAlert: any = await kv.get(`alert:${username}:${alertId}`);
    
    if (!existingAlert) {
      return c.json({ error: 'Alert rule not found' }, 404);
    }
    
    const updatedAlert = {
      ...existingAlert,
      deviceId: deviceId !== undefined ? deviceId : existingAlert.deviceId,
      deviceName: deviceName !== undefined ? deviceName : existingAlert.deviceName,
      deviceSn: deviceSn !== undefined ? deviceSn : existingAlert.deviceSn,
      upperLimit: upperLimit !== undefined ? upperLimit : existingAlert.upperLimit,
      lowerLimit: lowerLimit !== undefined ? lowerLimit : existingAlert.lowerLimit,
      emailNotification: emailNotification !== undefined ? emailNotification : existingAlert.emailNotification,
      emailRecipients: emailRecipients !== undefined ? emailRecipients : (existingAlert.emailRecipients || ''),
      slackNotification: slackNotification !== undefined ? slackNotification : existingAlert.slackNotification,
      description: description !== undefined ? description : existingAlert.description,
      enabled: enabled !== undefined ? enabled : existingAlert.enabled,
      offlineAlert: offlineAlert !== undefined ? offlineAlert : existingAlert.offlineAlert,
      recoveryAlert: recoveryAlert !== undefined ? recoveryAlert : existingAlert.recoveryAlert,
      delayMinutes: delayMinutes !== undefined ? delayMinutes : existingAlert.delayMinutes,
      notificationMode: notificationMode !== undefined ? notificationMode : (existingAlert.notificationMode || 'immediate'),
      continuousAlert: continuousAlert !== undefined ? continuousAlert : (existingAlert.continuousAlert || false),
      continuousIntervalMinutes: continuousIntervalMinutes !== undefined ? continuousIntervalMinutes : (existingAlert.continuousIntervalMinutes || 5),
      updatedAt: new Date().toISOString()
    };
    
    // Save updated alert
    await kv.set(`alert:${username}:${alertId}`, updatedAlert);
    
    console.log(`[Alert Rules] Updated alert rule ${alertId}`);
    
    return c.json(updatedAlert);
  } catch (e: any) {
    console.error("Error updating alert rule:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /alert-rules/:id: Delete an alert rule
app.delete("/make-server-58cb0914/alert-rules/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const alertId = c.req.param('id');
    
    // Delete alert rule from KV store
    await kv.del(`alert:${username}:${alertId}`);
    
    console.log(`[Alert Rules] Deleted alert rule ${alertId}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting alert rule:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /alert-states: Get current abnormal states for all devices
app.get("/make-server-58cb0914/alert-states", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    console.log(`[Alert States] Fetching alert states for user: ${username}`);
    
    // Get all alert states from KV store
    const alertStates = await kv.getByPrefix(`alert-state:${username}:`);
    
    console.log(`[Alert States] Found ${alertStates?.length || 0} alert states`);
    
    // Ensure alertStates is an array
    if (!Array.isArray(alertStates)) {
      console.error('[Alert States] alertStates is not an array:', alertStates);
      return c.json([]);
    }
    
    // Filter only abnormal states and return them
    const abnormalDevices = alertStates
      .filter((state: any) => state && state.isAbnormal && state.deviceSn)
      .map((state: any) => ({
        alertId: state.alertId,
        deviceSn: state.deviceSn,
        isAbnormal: state.isAbnormal,
        abnormalStartTime: state.abnormalStartTime,
        notificationSent: state.notificationSent
      }));
    
    console.log(`[Alert States] Returning ${abnormalDevices.length} abnormal devices`);
    
    return c.json(abnormalDevices);
  } catch (e: any) {
    console.error("Error fetching alert states:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Alert History Management Routes

// GET /alert-history: Get all alert history records
app.get("/make-server-58cb0914/alert-history", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all alert history from KV store
    const historyData = await kv.getByPrefix(`alert-history:${username}:`);
    
    // Sort by occurred time (newest first)
    const sortedHistory = historyData.sort((a: any, b: any) => {
      const dateA = new Date(a.occurredAt).getTime();
      const dateB = new Date(b.occurredAt).getTime();
      return dateB - dateA;
    });
    
    return c.json(sortedHistory);
  } catch (e: any) {
    console.error("Error fetching alert history:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /alert-history/:id: Update alert history (e.g., change status, add remark)
app.put("/make-server-58cb0914/alert-history/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const historyId = c.req.param('id');
    
    const { status, remark, recoveredAt } = await c.req.json();
    
    // Get existing history record
    const existingHistory: any = await kv.get(`alert-history:${username}:${historyId}`);
    
    if (!existingHistory) {
      return c.json({ error: 'Alert history not found' }, 404);
    }
    
    const updatedHistory = {
      ...existingHistory,
      status: status !== undefined ? status : existingHistory.status,
      remark: remark !== undefined ? remark : existingHistory.remark,
      recoveredAt: recoveredAt !== undefined ? recoveredAt : existingHistory.recoveredAt,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated history
    await kv.set(`alert-history:${username}:${historyId}`, updatedHistory);
    
    console.log(`[Alert History] Updated history ${historyId}`);
    
    return c.json(updatedHistory);
  } catch (e: any) {
    console.error("Error updating alert history:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /alert-history/:id: Delete an alert history record
app.delete("/make-server-58cb0914/alert-history/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const historyId = c.req.param('id');
    
    // Delete history record from KV store
    await kv.del(`alert-history:${username}:${historyId}`);
    
    console.log(`[Alert History] Deleted history ${historyId}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting alert history:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DEBUG API: Get all data related to a specific device SN
app.get("/make-server-58cb0914/debug/device/:sn", authMiddleware, async (c) => {
  try {
    const deviceSn = c.req.param('sn');
    
    console.log(`[DEBUG] Searching for all data related to device ${deviceSn}`);
    
    // Search all devices with this SN
    const allDevices = await kv.getByPrefix('device:');
    const matchingDevices = allDevices.filter((d: any) => d.sn === deviceSn);
    
    // Search all alert rules with this SN
    const allAlerts = await kv.getByPrefix('alert:');
    const matchingAlerts = allAlerts.filter((a: any) => a.deviceSn === deviceSn);
    
    // Search all alert histories with this SN
    const allHistories = await kv.getByPrefix('alert-history:');
    const matchingHistories = allHistories.filter((h: any) => h.deviceSn === deviceSn);
    
    return c.json({
      deviceSn,
      devices: matchingDevices,
      alerts: matchingAlerts,
      histories: matchingHistories.slice(0, 10), // Limit to 10 most recent
      summary: {
        totalDevices: matchingDevices.length,
        totalAlerts: matchingAlerts.length,
        totalHistories: matchingHistories.length
      }
    });
  } catch (e: any) {
    console.error("Error in debug API:", e);
    return c.json({ error: e.message }, 500);
  }
});

// Function to send Slack notification for offline device
async function sendDeviceOfflineNotification(device: any) {
  const lockKey = `offline-notif-lock:${device.username}:${device.sn}`;
  let lockAcquired = false;
  try {
    // Distributed lock to prevent concurrent sends across multiple edge instances
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const existingLock: any = await kv.get(lockKey);
    if (existingLock) {
      const lockAge = Date.now() - new Date(existingLock.at).getTime();
      if (lockAge < 60000) {
        console.log(`[Offline Notification] Distributed lock held (${lockAge}ms), skipping ${device.sn}`);
        return;
      }
      await kv.del(lockKey).catch(() => {});
    }

    const { error: lockError } = await supabaseAdmin
      .from('kv_store_58cb0914')
      .insert({ key: lockKey, value: { at: new Date().toISOString() } });

    if (lockError) {
      console.log(`[Offline Notification] Failed to acquire distributed lock for ${device.sn}, skipping`);
      return;
    }
    lockAcquired = true;

    console.log(`[Offline Notification] === Starting offline notification check for device ${device.sn} ===`);
    console.log(`[Offline Notification] Device username: ${device.username}`);
    
    // ⚠️ 關鍵：雙重檢查機制 - 重新從 KV 讀取最新的設備狀態，防止並發請求同時觸發
    const deviceKey = `device:${device.username}:${device.sn}`;
    const latestDevice: any = await kv.get(deviceKey);
    
    if (!latestDevice) {
      console.log(`[Offline Notification] ❌ Device ${device.sn} not found in KV store`);
      return;
    }
    
    // 檢查最新設備是否仍然離線
    if (latestDevice.isOnline) {
      console.log(`[Offline Notification] ❌ Device ${device.sn} is already online (status changed), skipping notification`);
      return;
    }
    
    // Check if we already sent a notification for this offline period (雙重檢���最新狀態)
    if (latestDevice.offlineNotificationSent) {
      console.log(`[Offline Notification] ❌ Skipped for device ${device.sn}: notification already sent (double-check)`);
      return;
    }
    
    // ⚠️ 防止短時間內重複發送（檢查最後通知時間）
    if (latestDevice.lastOfflineNotificationTime) {
      const timeSinceLastNotification = Date.now() - new Date(latestDevice.lastOfflineNotificationTime).getTime();
      if (timeSinceLastNotification < OFFLINE_NOTIFICATION_COOLDOWN_SECONDS * 1000) {
        console.log(
          `[Offline Notification] ⏱️ Skipped for device ${device.sn}: last notification was ${(timeSinceLastNotification / 1000).toFixed(1)}s ago (cooldown ${OFFLINE_NOTIFICATION_COOLDOWN_SECONDS}s)`
        );
        return;
      }
    }
    
    // Get notification settings for this user
    const settings: any = await kv.get(`notification:${device.username}`);
    
    console.log(`[Offline Notification] Notification settings found: ${settings ? 'YES' : 'NO'}`);
    if (settings) {
      console.log(`[Offline Notification] Slack enabled: ${settings.slackEnabled}, Email enabled: ${settings.emailEnabled}`);
    }
    
    if (!settings || (!settings.slackEnabled && !settings.emailEnabled)) {
      console.log(`[Offline Notification] ❌ Skipped for device ${device.sn}: notifications not configured`);
      return;
    }
    
    // Check if any alert rule for this device has offline alert enabled
    const allAlerts = await kv.getByPrefix(`alert:${device.username}:`);
    console.log(`[Offline Notification] Found ${allAlerts.length} total alert rules for user ${device.username}`);
    
    const deviceAlertsWithOffline = allAlerts.filter((alert: any) => 
      alert.deviceSn === device.sn && alert.enabled && alert.offlineAlert
    );
    
    console.log(`[Offline Notification] Found ${deviceAlertsWithOffline.length} offline alert rules for device ${device.sn}`);
    
    if (deviceAlertsWithOffline.length === 0) {
      console.log(`[Offline Notification] ❌ Skipped for device ${device.sn}: no offline alerts enabled for this device`);
      return;
    }
    
    console.log(`[Offline Notification] ✅ All checks passed, sending offline notification for device ${device.sn} (${deviceAlertsWithOffline.length} alert rules)`);
    
    // ⚠️⚠️⚠️ 關鍵修復：在發送通報之前先標記設備，防止並發請求重複發送 ⚠️⚠️⚠️
    // 立即標記為已發送，並清除待確認狀態，阻止其他並發請求
    const markBeforeSend = {
      ...latestDevice,
      offlineNotificationSent: true,
      lastOfflineNotificationTime: new Date().toISOString(),
      pendingOfflineTime: null // 清除待確認狀態
    };
    await kv.set(deviceKey, markBeforeSend);
    console.log(`[Offline Notification] 🔒 Pre-marked device ${device.sn} as notification sent and cleared pending status (before actual sending)`);
    
    // ⚠️ 不記錄離線告警歷史 - 根據用戶需求，離線狀態不列入告警歷史記錄
    // Record offline alert history
    // const alertHistoryId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    // const alertHistoryData = {
    //   id: alertHistoryId,
    //   deviceSn: device.sn,
    //   deviceName: device.name,
    //   deviceUnit: device.unit || '',
    //   alertType: '設備離線',
    //   alertReason: `設備超過預期上傳週期 ${device.uploadCycle || 60} 秒未回應`,
    //   currentValue: device.lastValue || null,
    //   upperLimit: null,
    //   lowerLimit: null,
    //   occurredAt: device.offlineDetectedAt || new Date().toISOString(),
    //   recoveredAt: null,
    //   status: '處理中',
    //   remark: '',
    //   username: device.username
    // };
    
    // await kv.set(`alert-history:${device.username}:${alertHistoryId}`, alertHistoryData);
    // console.log(`[Alert History] Recorded offline alert ${alertHistoryId} for device ${device.sn}`);
    console.log(`[Alert History] 📝 離線告警不列入歷史記錄（根據用戶設定）`);
    
    // Check which alert rules have notifications enabled
    const emailAlerts = deviceAlertsWithOffline.filter((alert: any) => alert.emailNotification && alert.emailRecipients);
    const slackAlerts = deviceAlertsWithOffline.filter((alert: any) => alert.slackNotification);
    
    let notificationSent = false;
    
    // Send Slack notification if enabled
    if (settings.slackEnabled && settings.slackWebhookUrl && slackAlerts.length > 0) {
      try {
        // Prepare offline notification message
    const offlineMessage = {
      text: `🚨 設備離線通知：${device.name}`,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "🚨 設備離線通知",
            emoji: true
          }
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*設備名稱：*\n${device.name}`
            },
            {
              type: "mrkdwn",
              text: `*SN 號碼：*\n${device.sn}`
            },
            {
              type: "mrkdwn",
              text: `*離線時間：*\n${new Date(device.offlineDetectedAt || Date.now()).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
            }
          ]
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: "⚠️ 系統已偵測到設備超過預期上傳週期未回應，請儘速檢查設備狀態。"
          }
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `最後數值：${device.lastValue || '無'} ${device.unit || ''}`
            }
          ]
        }
      ]
    };
    
        const response = await fetch(settings.slackWebhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(offlineMessage)
        });
        
        if (response.ok) {
          console.log(`[Slack Notification] ✅ Offline notification sent successfully for device ${device.sn}`);
          notificationSent = true;
        } else {
          const errorText = await response.text();
          console.error(`[Slack Notification] Failed: ${response.status} - ${errorText}`);
        }
      } catch (e) {
        console.error(`[Slack Notification] Error:`, e);
      }
    }
    
    // Send Email notification if enabled
    if (settings.emailEnabled && emailAlerts.length > 0) {
      try {
        // Collect all unique email recipients from all alert rules
        const allRecipients = new Set<string>();
        emailAlerts.forEach((alert: any) => {
          const recipients = alert.emailRecipients.split(',').map((email: string) => email.trim()).filter(Boolean);
          recipients.forEach((email: string) => allRecipients.add(email));
        });
        
        if (allRecipients.size > 0) {
          const offlineTime = new Date(device.offlineDetectedAt || Date.now()).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
          
          const emailSent = await sendEmail({
            smtpHost: settings.smtpHost,
            smtpPort: parseInt(settings.smtpPort) || 587,
            smtpUser: settings.smtpUser,
            smtpPassword: settings.smtpPassword,
            senderEmail: settings.senderEmail,
            senderName: settings.senderName || 'PUYOUNG IoT 系統',
            to: Array.from(allRecipients).join(', '),
            subject: `🚨 設備離線通知：${device.name}`,
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <div style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                  <h1 style="color: white; margin: 0; font-size: 24px;">🚨 設備離線通知</h1>
                </div>
                <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
                  <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                    <h2 style="color: #1e293b; margin-top: 0;">設備資訊</h2>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">設備名稱</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${device.name}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">SN 號碼</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${device.sn}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">離線時間</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${offlineTime}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; color: #64748b; font-weight: bold;">最後數值</td>
                        <td style="padding: 10px; color: #1e293b;">${device.lastValue || '無'} ${device.unit || ''}</td>
                      </tr>
                    </table>
                    <div style="margin-top: 20px; padding: 15px; background: #fef2f2; border-left: 4px solid #ef4444; border-radius: 4px;">
                      <p style="color: #991b1b; margin: 0; line-height: 1.6;">
                        ⚠️ 系統已偵測到設備超過預期上傳週期未回應，請儘速檢查設備狀態。
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            `
          });
          
          if (emailSent) {
            console.log(`[Email Notification] ✅ Offline notification sent to ${allRecipients.size} recipient(s) for device ${device.sn}`);
            notificationSent = true;
          }
        }
      } catch (e) {
        console.error(`[Email Notification] Error:`, e);
      }
    }
    
    // ⚠️ 已在發送前標記，此處僅記錄結果
    if (notificationSent) {
      console.log(`[Offline Notification] ✅ Successfully sent notification for device ${device.sn}`);
    } else {
      console.log(`[Offline Notification] ⚠️ No notification channels were successful for device ${device.sn}, but device is already marked as notified to prevent retries`);
    }
  } catch (e) {
    console.error(`[Offline Notification] ❌ Error in notification process for device ${device.sn}:`, e);
  } finally {
    // Keep lock key for a short period; do not immediately delete.
    // This prevents near-simultaneous duplicate sends from other instances.
    if (lockAcquired) {
      console.log(`[Offline Notification] Lock retained briefly for dedupe: ${lockKey}`);
    }
  }
}

// Function to send recovery notification for device coming back online
async function sendDeviceRecoveryNotification(device: any) {
  const lockKey = `recovery-notif-lock:${device.username}:${device.sn}`;
  let lockAcquired = false;
  try {
    // Distributed lock to prevent concurrent sends across multiple edge instances
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const existingLock: any = await kv.get(lockKey);
    if (existingLock) {
      const lockAge = Date.now() - new Date(existingLock.at).getTime();
      if (lockAge < 60000) {
        console.log(`[Recovery Notification] Distributed lock held (${lockAge}ms), skipping ${device.sn}`);
        return;
      }
      await kv.del(lockKey).catch(() => {});
    }

    const { error: lockError } = await supabaseAdmin
      .from('kv_store_58cb0914')
      .insert({ key: lockKey, value: { at: new Date().toISOString() } });

    if (lockError) {
      console.log(`[Recovery Notification] Failed to acquire distributed lock for ${device.sn}, skipping`);
      return;
    }
    lockAcquired = true;

    // ⚠️ 關鍵：雙重檢查機制 - 重新從 KV 讀取最新的設備狀態，防止並發請求同時觸發
    const deviceKey = `device:${device.username}:${device.sn}`;
    const latestDevice: any = await kv.get(deviceKey);
    
    if (!latestDevice) {
      console.log(`[Recovery Notification] ❌ Device ${device.sn} not found in KV store`);
      return;
    }
    
    // 檢查最新設備是否仍然在線
    if (!latestDevice.isOnline) {
      console.log(`[Recovery Notification] ❌ Device ${device.sn} is offline (status changed), skipping notification`);
      return;
    }
    
    // Check if we already sent a recovery notification (雙重檢查最新狀態)
    if (latestDevice.recoveryNotificationSent) {
      console.log(`[Recovery Notification] ❌ Skipped for device ${device.sn}: recovery notification already sent (double-check)`);
      return;
    }
    
    // ⚠️ 防止短時間內重複發送（檢查最後通知時間）
    if (latestDevice.lastRecoveryNotificationTime) {
      const timeSinceLastNotification = Date.now() - new Date(latestDevice.lastRecoveryNotificationTime).getTime();
      if (timeSinceLastNotification < RECOVERY_NOTIFICATION_COOLDOWN_SECONDS * 1000) {
        console.log(
          `[Recovery Notification] ⏱️ Skipped for device ${device.sn}: last notification was ${(timeSinceLastNotification / 1000).toFixed(1)}s ago (cooldown ${RECOVERY_NOTIFICATION_COOLDOWN_SECONDS}s)`
        );
        return;
      }
    }
    
    const settings: any = await kv.get(`notification:${device.username}`);
    if (!settings || (!settings.slackEnabled && !settings.emailEnabled)) {
      console.log(`[Recovery Notification] ❌ Skipped for device ${device.sn}: notifications not configured`);
      return;
    }

    const allAlerts = await kv.getByPrefix(`alert:${device.username}:`);
    const deviceAlertsWithRecovery = allAlerts.filter((alert: any) =>
      alert.deviceSn === device.sn && alert.enabled && alert.recoveryAlert
    );

    if (deviceAlertsWithRecovery.length === 0) {
      console.log(`[Recovery Notification] ❌ Skipped for device ${device.sn}: no recovery alerts enabled for this device`);
      return;
    }

    const slackAlerts = deviceAlertsWithRecovery.filter((alert: any) => alert.slackNotification);
    const emailAlerts = deviceAlertsWithRecovery.filter((alert: any) => alert.emailNotification && alert.emailRecipients);

    console.log(
      `[Recovery Notification] ✅ All checks passed for ${device.sn} (rules=${deviceAlertsWithRecovery.length}, slackRules=${slackAlerts.length}, emailRules=${emailAlerts.length})`
    );
    
    // ⚠️⚠️⚠️ 關鍵修復：在發送通報之前先標記設備，防止並發請求重複發送 ⚠️⚠️⚠️
    // 立即標記為已發送，並清除待確認狀態，阻止其他並發請求（使用已存在的 deviceKey 變量）
    const markBeforeSend = {
      ...latestDevice,
      recoveryNotificationSent: true,
      lastRecoveryNotificationTime: new Date().toISOString(),
      pendingOnlineTime: null // 清除待確認狀態
    };
    await kv.set(deviceKey, markBeforeSend);
    console.log(`[Recovery Notification] 🔒 Pre-marked device ${device.sn} as recovery notification sent and cleared pending status (before actual sending)`);
    
    const recoveryMessage = {
      text: `✅ 設備上線通知：${device.name}`,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "✅ 設備已恢復上線",
            emoji: true
          }
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*設備名稱：*\n${device.name}`
            },
            {
              type: "mrkdwn",
              text: `*SN 號碼：*\n${device.sn}`
            },
            {
              type: "mrkdwn",
              text: `*上線時間：*\n${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
            }
          ]
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: "✨ 設備已恢復正常運作。"
          }
        }
      ]
    };
    
    let notificationSent = false;

    // Send Slack recovery notification
    if (settings.slackEnabled && settings.slackWebhookUrl && slackAlerts.length > 0) {
      try {
        const response = await fetch(settings.slackWebhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(recoveryMessage)
        });

        if (response.ok) {
          console.log(`[Recovery Notification] ✅ Slack notification sent successfully for device ${device.sn}`);
          notificationSent = true;
        } else {
          const errorText = await response.text();
          console.error(`[Recovery Notification] ❌ Slack notification failed for ${device.sn}: ${response.status} - ${errorText}`);
        }
      } catch (e) {
        console.error(`[Recovery Notification] ❌ Slack send error for ${device.sn}:`, e);
      }
    }

    // Send Email recovery notification
    if (settings.emailEnabled && emailAlerts.length > 0) {
      try {
        const allRecipients = new Set<string>();
        emailAlerts.forEach((alert: any) => {
          const recipients = String(alert.emailRecipients || '')
            .split(',')
            .map((email: string) => email.trim())
            .filter(Boolean);
          recipients.forEach((email: string) => allRecipients.add(email));
        });

        if (allRecipients.size > 0) {
          const recoveryTime = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
          const emailSent = await sendEmail({
            smtpHost: settings.smtpHost,
            smtpPort: parseInt(settings.smtpPort) || 587,
            smtpUser: settings.smtpUser,
            smtpPassword: settings.smtpPassword,
            senderEmail: settings.senderEmail,
            senderName: settings.senderName || 'PUYOUNG IoT 系統',
            to: Array.from(allRecipients).join(', '),
            subject: `✅ 設備上線通知：${device.name}`,
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                  <h1 style="color: white; margin: 0; font-size: 24px;">✅ 設備已恢復上線</h1>
                </div>
                <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
                  <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                    <h2 style="color: #1e293b; margin-top: 0;">設備資訊</h2>
                    <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">設備名稱</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${device.name}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">SN 號碼</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${device.sn}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">上線時間</td>
                        <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${recoveryTime}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px; color: #64748b; font-weight: bold;">最後數值</td>
                        <td style="padding: 10px; color: #1e293b;">${device.lastValue || '無'} ${device.unit || ''}</td>
                      </tr>
                    </table>
                    <div style="margin-top: 20px; padding: 15px; background: #d1fae5; border-left: 4px solid #10b981; border-radius: 4px;">
                      <p style="color: #065f46; margin: 0; line-height: 1.6;">
                        ✨ 設備已恢復正常運作。
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            `
          });

          if (emailSent) {
            console.log(`[Recovery Notification] ✅ Email recovery notification sent to ${allRecipients.size} recipient(s) for device ${device.sn}`);
            notificationSent = true;
          } else {
            console.error(`[Recovery Notification] ❌ Email notification failed for device ${device.sn}`);
          }
        } else {
          console.log(`[Recovery Notification] ⚠️ Email enabled but no valid recipients for device ${device.sn}`);
        }
      } catch (e) {
        console.error(`[Recovery Notification] ❌ Email send error for ${device.sn}:`, e);
      }
    }

    if (!notificationSent) {
      console.log(`[Recovery Notification] ⚠️ No recovery notification channel succeeded for ${device.sn}, but device is already marked as notified to prevent retries`);
    }
  } catch (e) {
    console.error(`[Recovery Notification] ❌ Error in notification process for device ${device.sn}:`, e);
  } finally {
    // Keep lock key for a short period; do not immediately delete.
    // This prevents near-simultaneous duplicate sends from other instances.
    if (lockAcquired) {
      console.log(`[Recovery Notification] Lock retained briefly for dedupe: ${lockKey}`);
    }
  }
}

// Function to check alert rules and send notifications with delay logic and recovery alerts
async function checkAlertRules(username: string, deviceSn: string, value: number, deviceInfo: any) {
  try {
    // Normalize incoming value so threshold comparisons always use a number.
    // Without this, object/string payloads can make alert comparisons silently fail.
    let numericValue: number | null = null;
    if (typeof value === 'number' && !Number.isNaN(value)) {
      numericValue = value;
    } else if (typeof value === 'string') {
      const parsed = parseFloat(value);
      if (!Number.isNaN(parsed)) {
        numericValue = parsed;
      } else {
        try {
          const parsedObj: any = JSON.parse(value);
          const candidate = parsedObj?.temperature ?? parsedObj?.temp ?? parsedObj?.value;
          const candidateNumber = parseFloat(candidate);
          if (!Number.isNaN(candidateNumber)) {
            numericValue = candidateNumber;
          }
        } catch {
          // no-op
        }
      }
    } else if (value && typeof value === 'object') {
      const candidate = (value as any).temperature ?? (value as any).temp ?? (value as any).value;
      const candidateNumber = parseFloat(candidate);
      if (!Number.isNaN(candidateNumber)) {
        numericValue = candidateNumber;
      }
    }

    if (numericValue === null) {
      console.log(`[Alert] Skip checking rules for ${deviceSn}: non-numeric value`, value);
      return;
    }

    // Get all alert rules for this user
    const allAlerts = await kv.getByPrefix(`alert:${username}:`);
    
    // Filter alerts for this specific device that are enabled
    const deviceAlerts = allAlerts.filter((alert: any) => 
      alert.deviceSn === deviceSn && alert.enabled
    );
    
    if (deviceAlerts.length === 0) {
      return; // No alerts configured for this device
    }
    
    // Get notification settings
    const notifSettings: any = await kv.get(`notification:${username}`);
    
    for (const alert of deviceAlerts) {
      const alertStateKey = `alert-state:${username}:${alert.id}`;
      let alertState: any = await kv.get(alertStateKey);
      
      // Initialize alert state if not exists
      if (!alertState) {
        alertState = {
          alertId: alert.id,
          deviceSn: alert.deviceSn,
          isAbnormal: false,
          abnormalStartTime: null,
          notificationSent: false,
          lastAlertHistoryId: null
        };
      }
      
      // Check if current value triggers the alert
      let isCurrentlyAbnormal = false;
      let alertMessage = '';
      let alertType = '';
      
      // Check upper limit
      if (alert.upperLimit !== null && numericValue > alert.upperLimit) {
        isCurrentlyAbnormal = true;
        alertType = '數據超過上限';
        alertMessage = `溫度超過上限！當前值：${numericValue}${deviceInfo.unit || '°C'}，上限：${alert.upperLimit}${deviceInfo.unit || '°C'}`;
      }
      
      // Check lower limit
      if (alert.lowerLimit !== null && numericValue < alert.lowerLimit) {
        isCurrentlyAbnormal = true;
        alertType = '數據低於下限';
        alertMessage = `溫度低於下限！當前值：${numericValue}${deviceInfo.unit || '°C'}，下限：${alert.lowerLimit}${deviceInfo.unit || '°C'}`;
      }
      
      // Scenario 1: Value is normal (within limits)
      if (!isCurrentlyAbnormal) {
        // If it was abnormal before, send recovery notification
        if (alertState.isAbnormal) {
          console.log(`[Alert Recovery] Device ${deviceSn} value returned to normal: ${value}`);
          
          // Update alert history if exists
          if (alertState.lastAlertHistoryId) {
            try {
              const historyRecord: any = await kv.get(`alert-history:${username}:${alertState.lastAlertHistoryId}`);
              if (historyRecord && !historyRecord.recoveredAt) {
                const updatedHistory = {
                  ...historyRecord,
                  recoveredAt: new Date().toISOString(),
                  status: '已處理',
                  remark: (historyRecord.remark || '') + ' [數值已恢復正常]'
                };
                await kv.set(`alert-history:${username}:${alertState.lastAlertHistoryId}`, updatedHistory);
                console.log(`[Alert History] Marked alert ${alertState.lastAlertHistoryId} as recovered`);
              }
            } catch (e) {
              console.error(`[Alert Recovery] Error updating history:`, e);
            }
          }
          
          // Send Slack recovery notification if enabled
          if (alert.recoveryAlert && alert.slackNotification && notifSettings?.slackEnabled && notifSettings?.slackWebhookUrl) {
            try {
              const recoveryMessage = {
                text: `✅ 恢復通知：${deviceInfo.name}`,
                blocks: [
                  {
                    type: "header",
                    text: {
                      type: "plain_text",
                      text: "✅ 數值恢復正常",
                      emoji: true
                    }
                  },
                  {
                    type: "section",
                    fields: [
                      {
                        type: "mrkdwn",
                        text: `*設備名稱：*\${deviceInfo.name}`
                      },
                      {
                        type: "mrkdwn",
                        text: `*SN 號碼：*\n${deviceSn}`
                      },
                      {
                        type: "mrkdwn",
                        text: `*當前數值：*\n${value} ${deviceInfo.unit || '°C'}`
                      },
                      {
                        type: "mrkdwn",
                        text: `*恢復時間：*\n${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
                      }
                    ]
                  },
                  {
                    type: "section",
                    text: {
                      type: "mrkdwn",
                      text: "✨ 設備數值已恢復到正常範圍內。"
                    }
                  }
                ]
              };
              
              const response = await fetch(notifSettings.slackWebhookUrl, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify(recoveryMessage)
              });
              
              if (response.ok) {
                console.log(`[Alert Recovery] ✅ Slack recovery notification sent for device ${deviceSn}`);
              }
            } catch (e) {
              console.error(`[Alert Recovery] ❌ Error sending Slack recovery notification:`, e);
            }
          }
          
          // Send Email recovery notification if enabled
          if (alert.recoveryAlert && alert.emailNotification && alert.emailRecipients && notifSettings?.emailEnabled) {
            try {
              const recipients = alert.emailRecipients.split(',').map((email: string) => email.trim()).filter(Boolean);
              
              if (recipients.length > 0) {
                const recoveryTime = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
                
                const emailSent = await sendEmail({
                  smtpHost: notifSettings.smtpHost,
                  smtpPort: parseInt(notifSettings.smtpPort) || 587,
                  smtpUser: notifSettings.smtpUser,
                  smtpPassword: notifSettings.smtpPassword,
                  senderEmail: notifSettings.senderEmail,
                  senderName: notifSettings.senderName || 'PUYOUNG IoT 系統',
                  to: recipients.join(', '),
                  subject: `✅ 恢復通知：${deviceInfo.name}`,
                  html: `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                        <h1 style="color: white; margin: 0; font-size: 24px;">✅ 數值恢復正常</h1>
                      </div>
                      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
                        <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                          <h2 style="color: #1e293b; margin-top: 0;">設備資訊</h2>
                          <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                            <tr>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">設備名稱</td>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceInfo.name}</td>
                            </tr>
                            <tr>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">SN 號碼</td>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceSn}</td>
                            </tr>
                            <tr>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">當前數值</td>
                              <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b; font-size: 18px; font-weight: bold;">${value} ${deviceInfo.unit || '°C'}</td>
                            </tr>
                            <tr>
                              <td style="padding: 10px; color: #64748b; font-weight: bold;">恢復時間</td>
                              <td style="padding: 10px; color: #1e293b;">${recoveryTime}</td>
                            </tr>
                          </table>
                          <div style="margin-top: 20px; padding: 15px; background: #d1fae5; border-left: 4px solid #10b981; border-radius: 4px;">
                            <p style="color: #065f46; margin: 0; line-height: 1.6;">
                              ✨ 設備數值已恢復到正常範圍內。
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  `
                });
                
                if (emailSent) {
                  console.log(`[Alert Recovery] ✅ Email recovery notification sent to ${recipients.length} recipient(s) for device ${deviceSn}`);
                }
              }
            } catch (e) {
              console.error(`[Alert Recovery] ❌ Error sending Email recovery notification:`, e);
            }
          }
          
          // Reset alert state
          alertState = {
            alertId: alert.id,
            deviceSn: alert.deviceSn,
            isAbnormal: false,
            abnormalStartTime: null,
            notificationSent: false,
            lastAlertHistoryId: null
          };
          await kv.set(alertStateKey, alertState);
        }
        
        continue; // Move to next alert rule
      }
      
      // Scenario 2: Value is abnormal (exceeds limits)
      
      const notificationMode = alert.notificationMode || 'immediate'; // Default to immediate
      
      // Mode 1: Immediate Notification
      if (notificationMode === 'immediate') {
        // If first time detecting abnormality, send notification immediately
        if (!alertState.isAbnormal) {
          alertState.alertId = alert.id;
          alertState.deviceSn = alert.deviceSn;
          alertState.isAbnormal = true;
          alertState.abnormalStartTime = new Date().toISOString();
          alertState.notificationSent = false;
          alertState.lastNotificationTime = null;
          await kv.set(alertStateKey, alertState);
          console.log(`[Alert] Abnormality detected for device ${deviceSn}, sending immediate notification`);
          // Don't continue, proceed to send notification
        } else if (alertState.notificationSent) {
          // Check continuous alert
          if (alert.continuousAlert) {
            const lastNotificationTime = alertState.lastNotificationTime ? new Date(alertState.lastNotificationTime).getTime() : null;
            const continuousIntervalMs = (alert.continuousIntervalMinutes || 5) * 60 * 1000;
            
            if (!lastNotificationTime || (Date.now() - lastNotificationTime >= continuousIntervalMs)) {
              console.log(`[Alert] Continuous alert triggered for device ${deviceSn}, resending notification`);
              // Reset notification sent flag to allow resending
              alertState.notificationSent = false;
              alertState.continuousNotificationCount = (alertState.continuousNotificationCount || 0) + 1;
              await kv.set(alertStateKey, alertState);
              // Don't continue, proceed to send notification
            } else {
              const remainingMinutes = Math.ceil((continuousIntervalMs - (Date.now() - lastNotificationTime)) / 60000);
              console.log(`[Alert] Continuous alert waiting for device ${deviceSn}, next notification in ${remainingMinutes} minutes`);
              continue;
            }
          } else {
            // Already sent notification for this abnormal period, skip
            console.log(`[Alert] Abnormality continues for device ${deviceSn}, notification already sent`);
            continue;
          }
        }
        // If not sent yet, proceed to send notification below
      } 
      // Mode 2: Delayed Notification
      else {
        // If this is the first time detecting abnormality, record start time
        if (!alertState.isAbnormal) {
          alertState.alertId = alert.id;
          alertState.deviceSn = alert.deviceSn;
          alertState.isAbnormal = true;
          alertState.abnormalStartTime = new Date().toISOString();
          alertState.notificationSent = false;
          alertState.lastNotificationTime = null;
          await kv.set(alertStateKey, alertState);
          console.log(`[Alert] Abnormality detected for device ${deviceSn}, starting delay countdown (${alert.delayMinutes} minutes)`);
          continue; // Don't send notification yet, wait for delay period
        }
        
        // If still abnormal, check if delay period has passed
        const abnormalDurationMs = Date.now() - new Date(alertState.abnormalStartTime).getTime();
        const abnormalDurationMinutes = abnormalDurationMs / (1000 * 60);
        const delayMinutes = alert.delayMinutes !== undefined && alert.delayMinutes !== null ? alert.delayMinutes : 5;
        
        if (abnormalDurationMinutes < delayMinutes) {
          console.log(`[Alert] Abnormality persists for device ${deviceSn}: ${abnormalDurationMinutes.toFixed(1)}/${delayMinutes} minutes`);
          continue; // Still within delay period, don't send notification yet
        }
        
        // Check if already sent
        if (alertState.notificationSent) {
          // Check continuous alert
          if (alert.continuousAlert) {
            const lastNotificationTime = alertState.lastNotificationTime ? new Date(alertState.lastNotificationTime).getTime() : null;
            const continuousIntervalMs = (alert.continuousIntervalMinutes || 5) * 60 * 1000;
            
            if (!lastNotificationTime || (Date.now() - lastNotificationTime >= continuousIntervalMs)) {
              console.log(`[Alert] Continuous alert triggered for device ${deviceSn}, resending notification`);
              // Reset notification sent flag to allow resending
              alertState.notificationSent = false;
              alertState.continuousNotificationCount = (alertState.continuousNotificationCount || 0) + 1;
              await kv.set(alertStateKey, alertState);
              // Don't continue, proceed to send notification
            } else {
              const remainingMinutes = Math.ceil((continuousIntervalMs - (Date.now() - lastNotificationTime)) / 60000);
              console.log(`[Alert] Continuous alert waiting for device ${deviceSn}, next notification in ${remainingMinutes} minutes`);
              continue;
            }
          } else {
            console.log(`[Alert] Abnormality continues for device ${deviceSn}, notification already sent`);
            continue;
          }
        }
      }
      
      // Delay period has passed (or immediate mode) and notification not sent yet
      if (!alertState.notificationSent) {
        // ⚠️ 雙重檢查：重新讀取最新的 alertState，防止並發請求同時觸發
        const latestAlertState: any = await kv.get(alertStateKey);
        if (latestAlertState && latestAlertState.notificationSent) {
          console.log(`[Alert] ⚠️ Double-check: notification already sent by another request for device ${deviceSn}, skipping`);
          continue;
        }
        // Additional short-window dedupe to avoid concurrent duplicate sends
        // when multiple data points are ingested almost at the same time.
        const lastSentAt = latestAlertState?.lastNotificationTime || alertState.lastNotificationTime;
        if (lastSentAt) {
          const diffMs = Date.now() - new Date(lastSentAt).getTime();
          if (diffMs >= 0 && diffMs < ALERT_MIN_NOTIFICATION_INTERVAL_SECONDS * 1000) {
            console.log(
              `[Alert] ⏱️ Skip duplicate notification for ${deviceSn}: ${(diffMs / 1000).toFixed(1)}s since last send (min ${ALERT_MIN_NOTIFICATION_INTERVAL_SECONDS}s)`
            );
            continue;
          }
        }
        
        const modeText = notificationMode === 'immediate' ? 'immediate' : `delayed after ${((Date.now() - new Date(alertState.abnormalStartTime).getTime()) / (1000 * 60)).toFixed(1)} minutes`;
        console.log(`[Alert] Sending ${modeText} notification for device ${deviceSn}`);
        
        // Record alert history only once per abnormal period.
        // Continuous notifications should reuse the first history record.
        let alertHistoryId: string | null = latestAlertState?.lastAlertHistoryId || alertState.lastAlertHistoryId || null;
        let createdNewAlertHistory = false;

        if (alertHistoryId) {
          const existingHistoryRecord: any = await kv.get(`alert-history:${username}:${alertHistoryId}`);
          if (!existingHistoryRecord) {
            console.warn(`[Alert History] Missing history ${alertHistoryId} for device ${deviceSn}, creating a new first record`);
            alertHistoryId = null;
          }
        }

        if (!alertHistoryId) {
          alertHistoryId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
          const alertHistoryData = {
            id: alertHistoryId,
            deviceSn,
            deviceName: deviceInfo.name,
            deviceUnit: deviceInfo.unit || '°C',
            alertType,
            alertReason: alertMessage,
            currentValue: numericValue,
            upperLimit: alert.upperLimit,
            lowerLimit: alert.lowerLimit,
            occurredAt: alertState.abnormalStartTime, // Use the time when abnormality first detected
            recoveredAt: null,
            status: '處理中',
            remark: alert.description || '',
            username
          };

          await kv.set(`alert-history:${username}:${alertHistoryId}`, alertHistoryData);
          createdNewAlertHistory = true;
          console.log(`[Alert History] Recorded first alert ${alertHistoryId} for device ${deviceSn}`);
        } else {
          console.log(`[Alert History] Reusing first alert ${alertHistoryId} for continuous notification on device ${deviceSn}`);
        }
        
        let notificationSent = false;

        // Send Slack notification if enabled
        if (alert.slackNotification && notifSettings?.slackEnabled && notifSettings?.slackWebhookUrl) {
          try {
            const continuousCount = alertState.continuousNotificationCount || 0;
            const notificationTitle = continuousCount > 0 
              ? `⚠️ 溫度異常告警 [連續通報 #${continuousCount + 1}]`
              : "⚠️ 溫度異常告警";
            
            const slackMessage = {
              text: `⚠️ 異常告警：${deviceInfo.name}`,
              blocks: [
                {
                  type: "header",
                  text: {
                    type: "plain_text",
                    text: notificationTitle,
                    emoji: true
                  }
                },
                {
                  type: "section",
                  fields: [
                    {
                      type: "mrkdwn",
                      text: `*設備名稱：*\n${deviceInfo.name}`
                    },
                    {
                      type: "mrkdwn",
                      text: `*SN 號碼：*\n${deviceSn}`
                    },
                    {
                      type: "mrkdwn",
                      text: `*當前數值：*\n${value} ${deviceInfo.unit || '°C'}`
                    },
                    {
                      type: "mrkdwn",
                      text: `*觸發時間：*\n${new Date(alertState.abnormalStartTime).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`
                    }
                  ]
                },
                {
                  type: "section",
                  text: {
                    type: "mrkdwn",
                    text: `*異常狀況：*\n${alertMessage}`
                  }
                },
                {
                  type: "section",
                  text: {
                    type: "mrkdwn",
                    text: alert.description ? `*備註：* ${alert.description}` : '請立即檢查設備狀態並採取適當措施。'
                  }
                },
                {
                  type: "context",
                  elements: [
                    {
                      type: "mrkdwn",
                      text: `上限：${alert.upperLimit !== null ? alert.upperLimit + (deviceInfo.unit || '��C') : '未設定'} | 下限：${alert.lowerLimit !== null ? alert.lowerLimit + (deviceInfo.unit || '°C') : '未設定'} | 模式：${notificationMode === 'immediate' ? '立即通報' : `延遲通報 (${alert.delayMinutes || 5} 分鐘)`}`
                    }
                  ]
                }
              ]
            };
            
            const response = await fetch(notifSettings.slackWebhookUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify(slackMessage)
            });
            
            if (response.ok) {
              console.log(`[Alert] ✅ Slack notification sent for device ${deviceSn}`);
              notificationSent = true;
            } else {
              console.error(`[Alert] ❌ Failed to send Slack notification: ${response.status}`);
            }
          } catch (e) {
            console.error(`[Alert] ❌ Error sending Slack notification:`, e);
          }
        }
        
        // Send Email notification if enabled
        console.log(`[Alert] Email notification check - emailNotification: ${alert.emailNotification}, emailRecipients: ${alert.emailRecipients}, emailEnabled: ${notifSettings?.emailEnabled}`);
        
        if (alert.emailNotification && alert.emailRecipients && notifSettings?.emailEnabled) {
          try {
            const recipients = alert.emailRecipients.split(',').map((email: string) => email.trim()).filter(Boolean);
            console.log(`[Alert] Attempting to send email to ${recipients.length} recipient(s): ${recipients.join(', ')}`);
            
            if (recipients.length > 0) {
              const triggerTime = new Date(alertState.abnormalStartTime).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
              
              const emailSent = await sendEmail({
                smtpHost: notifSettings.smtpHost,
                smtpPort: parseInt(notifSettings.smtpPort) || 587,
                smtpUser: notifSettings.smtpUser,
                smtpPassword: notifSettings.smtpPassword,
                senderEmail: notifSettings.senderEmail,
                senderName: notifSettings.senderName || 'PUYOUNG IoT 系統',
                to: recipients.join(', '),
                subject: `⚠️ 溫度異常告警：${deviceInfo.name}`,
                html: `
                  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                    <div style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                      <h1 style="color: white; margin: 0; font-size: 24px;">⚠️ 溫度異常告警</h1>
                    </div>
                    <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 10px 10px;">
                      <div style="background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
                        <h2 style="color: #1e293b; margin-top: 0;">設備資訊</h2>
                        <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">設備名稱</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceInfo.name}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">SN 號碼</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${deviceSn}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">當前數值</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b; font-size: 18px; font-weight: bold;">${value} ${deviceInfo.unit || '°C'}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">觸發時間</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${triggerTime}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: bold;">上限</td>
                            <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; color: #1e293b;">${alert.upperLimit !== null ? alert.upperLimit + (deviceInfo.unit || '°C') : '未設定'}</td>
                          </tr>
                          <tr>
                            <td style="padding: 10px; color: #64748b; font-weight: bold;">下限</td>
                            <td style="padding: 10px; color: #1e293b;">${alert.lowerLimit !== null ? alert.lowerLimit + (deviceInfo.unit || '°C') : '未設定'}</td>
                          </tr>
                        </table>
                        <div style="margin-top: 20px; padding: 15px; background: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 4px;">
                          <p style="color: #92400e; margin: 0; font-weight: bold;">異常狀況：</p>
                          <p style="color: #92400e; margin: 5px 0 0 0; line-height: 1.6;">
                            ${alertMessage}
                          </p>
                        </div>
                        ${alert.description ? `
                        <div style="margin-top: 15px; padding: 15px; background: #f1f5f9; border-radius: 4px;">
                          <p style="color: #475569; margin: 0; font-size: 14px;">
                            <strong>備註：</strong> ${alert.description}
                          </p>
                        </div>
                        ` : `
                        <div style="margin-top: 15px; padding: 15px; background: #fef2f2; border-radius: 4px;">
                          <p style="color: #991b1b; margin: 0; line-height: 1.6;">
                            請立即檢查設備狀態並採取適當措施。
                          </p>
                        </div>
                        `}
                        <div style="margin-top: 20px; padding-top: 15px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8;">
                          <p style="margin: 0;">
                            通報模式：${notificationMode === 'immediate' ? '立即通報' : `延遲通報 (${alert.delayMinutes || 5} 分鐘)`}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                `
              });
              
              if (emailSent) {
                console.log(`[Alert] ✅ Email notification sent to ${recipients.length} recipient(s) for device ${deviceSn}`);
                notificationSent = true;
              } else {
                console.error(`[Alert] ❌ Email notification failed for device ${deviceSn}`);
              }
            }
          } catch (e) {
            console.error(`[Alert] ❌ Error sending Email notification:`, e);
          }
        } else {
          console.log(`[Alert] ⚠️ Email notification skipped - Check: emailNotification=${alert.emailNotification}, emailRecipients=${!!alert.emailRecipients}, emailEnabled=${notifSettings?.emailEnabled}`);
        }
        
        // Mark as sent only when at least one channel actually succeeded.
        if (notificationSent) {
          alertState.notificationSent = true;
          if (alertHistoryId) {
            alertState.lastAlertHistoryId = alertHistoryId;
          }
          alertState.lastNotificationTime = new Date().toISOString();
          await kv.set(alertStateKey, alertState);
          console.log(`[Alert] ✅ Marked alert state as sent for device ${deviceSn}`);
        } else {
          if (alertHistoryId) {
            alertState.lastAlertHistoryId = alertHistoryId;
          }
          alertState.notificationSent = false;
          await kv.set(alertStateKey, alertState);
          if (createdNewAlertHistory) {
            console.log(`[Alert History] Kept first alert ${alertHistoryId} for ${deviceSn} even though delivery failed`);
          }
          console.log(`[Alert] ⚠️ No channels succeeded for ${deviceSn}, keep notificationSent=false for retry`);
        }
      }
    }
  } catch (e) {
    console.error(`[Alert] Error checking alert rules:`, e);
  }
}

// Background task to check device online status.
// Uses lastDataTime from device rows to avoid high-cost history scans.
async function checkDeviceStatus() {
  if (isDeviceStatusCheckRunning) {
    console.log('[Device Status Check] Previous run still in progress, skipping overlap run.');
    return;
  }

  isDeviceStatusCheckRunning = true;
  try {
    const lockAcquired = await acquireStatusCheckRunLock();
    if (!lockAcquired) {
      console.log('[Device Status Check] Global run lock is held by another instance, skipping this cycle.');
      return;
    }

    console.log('[Device Status Check] Running status check...');

    let allDeviceRows: any[] = [];
    try {
      const result = await retryKVOperation(
        () => kv.getByPrefix('device:'),
        'Get all devices',
        3,
        1000
      );

      if (!result) {
        console.log('[Device Status Check] No devices found or getByPrefix returned null, skipping this check cycle');
        return;
      }

      allDeviceRows = result;
    } catch (error) {
      console.error('[Device Status Check] Failed to get devices after retries, skipping this check cycle:', error);
      return;
    }

    console.log(`[Device Status Check] Found ${allDeviceRows.length} devices to check`);

    const nowMs = Date.now();
    let transitionCount = 0;

    for (const deviceRow of allDeviceRows) {
      try {
        const device = deviceRow;
        if (!device || !device.sn || !device.username) {
          continue;
        }

        const uploadCycleRaw = Number(device.uploadCycle);
        const uploadCycle = Number.isFinite(uploadCycleRaw) && uploadCycleRaw > 0
          ? Math.max(10, Math.floor(uploadCycleRaw))
          : 60;
        const offlineGraceSeconds = Math.max(10, Math.ceil(uploadCycle * 0.2));
        const offlineThresholdSeconds = uploadCycle + offlineGraceSeconds;

        const previousOnlineStatus = device.isOnline !== undefined ? device.isOnline : true;
        const lastDataTimeRaw = typeof device.lastDataTime === 'string' ? device.lastDataTime.trim() : '';
        const lastDataTimeMs = lastDataTimeRaw ? new Date(lastDataTimeRaw).getTime() : NaN;
        const hasValidLastDataTime = Boolean(lastDataTimeRaw) && !Number.isNaN(lastDataTimeMs);
        const hasEverReceivedData = hasValidLastDataTime || (device.lastValue !== undefined && device.lastValue !== null);

        let isOnline = true;

        if (hasValidLastDataTime) {
          const timeDiffSeconds = (nowMs - lastDataTimeMs) / 1000;
          isOnline = timeDiffSeconds <= offlineThresholdSeconds;

          // Keep logs focused to reduce noise while still leaving transition diagnostics.
          if (!isOnline || previousOnlineStatus !== isOnline) {
            console.log(
              `[Device Status Check] ${device.sn}: diff ${timeDiffSeconds.toFixed(1)}s, threshold ${offlineThresholdSeconds}s, status ${isOnline ? 'ONLINE' : 'OFFLINE'}`
            );
          }
        } else if (lastDataTimeRaw && Number.isNaN(lastDataTimeMs)) {
          isOnline = previousOnlineStatus;
          console.warn(`[Device Status Check] ${device.sn}: invalid lastDataTime "${lastDataTimeRaw}", keeping previous status`);
        } else if (hasEverReceivedData) {
          // Legacy rows may still have lastValue but no timestamp; avoid false offline flips.
          isOnline = previousOnlineStatus;
        } else {
          // Device never uploaded data; keep waiting state as online to avoid false alarms.
          isOnline = true;
        }

        if (previousOnlineStatus !== isOnline) {
          try {
            const nowIso = new Date().toISOString();
            const updatedDevice = {
              ...device,
              isOnline,
              lastStatusCheck: nowIso,
              lastValue: device.lastValue,
              // Record when device went offline (only if it has ever received data)
              offlineDetectedAt: !isOnline && hasEverReceivedData ? (device.offlineDetectedAt || nowIso) : null,
              pendingOfflineTime: null,
              pendingOnlineTime: null,
              // Reset offline notification flag ONLY when device comes back online
              offlineNotificationSent: isOnline ? false : (device.offlineNotificationSent || false),
              // Reset recovery notification flag when device goes offline
              recoveryNotificationSent: !isOnline ? false : (device.recoveryNotificationSent || false)
            };

            const deviceStorageKey = `device:${device.username}:${device.sn}`;
            await retryKVOperation(
              () => kv.set(deviceStorageKey, updatedDevice),
              `Update device status for ${device.sn}`,
              3,
              1000
            );

            if (ENABLE_DEVICE_STATUS_EVENT_LOG) {
              const statusText: 'online' | 'offline' = isOnline ? 'online' : 'offline';
              const eventMarker = isOnline
                ? (device.offlineDetectedAt || nowIso)
                : (updatedDevice.offlineDetectedAt || nowIso);
              const statusEventLockAcquired = await acquireStatusEventLock(
                device.username,
                device.sn,
                statusText,
                eventMarker
              );
              if (statusEventLockAcquired) {
                const canRecord = await shouldRecordStatusEvent(
                  device.username,
                  device.sn,
                  statusText,
                  nowIso,
                  30
                );
                if (canRecord) {
                  await recordDeviceStatusEvent(
                    device.username,
                    device.sn,
                    device.name,
                    statusText,
                    nowIso,
                    'status-checker'
                  );
                  console.log(`[Status Event] Recorded ${statusText} event for ${device.sn} at ${nowIso}`);
                } else {
                  console.log(`[Status Event] Cooldown skip for ${device.sn} ${statusText} at ${nowIso}`);
                }
              } else {
                console.log(`[Status Event] Duplicate ${statusText} event skipped for ${device.sn}`);
              }
            }

            transitionCount += 1;
            console.log(`[Device Status Check] Updated ${device.sn}: ${previousOnlineStatus ? 'ONLINE' : 'OFFLINE'} -> ${isOnline ? 'ONLINE' : 'OFFLINE'}`);

            // Immediate notification on transition with event-level dedupe.
            if (!isOnline && hasEverReceivedData && !updatedDevice.offlineNotificationSent) {
              const offlineMarker = updatedDevice.offlineDetectedAt || nowIso;
              const eventLockAcquired = await acquireNotificationEventLock(
                'offline',
                device.username,
                device.sn,
                offlineMarker
              );
              if (eventLockAcquired) {
                console.log(`[Device Status Check] Immediate offline notification for ${device.sn}`);
                await sendDeviceOfflineNotification(updatedDevice);
              } else {
                console.log(`[Device Status Check] Duplicate offline notification event skipped for ${device.sn}`);
              }
            } else if (isOnline && previousOnlineStatus === false && !updatedDevice.recoveryNotificationSent) {
              const onlineMarker = device.offlineDetectedAt || nowIso;
              const eventLockAcquired = await acquireNotificationEventLock(
                'online',
                device.username,
                device.sn,
                onlineMarker
              );
              if (eventLockAcquired) {
                console.log(`[Device Status Check] Immediate recovery notification for ${device.sn}`);
                await sendDeviceRecoveryNotification(updatedDevice);
              } else {
                console.log(`[Device Status Check] Duplicate online notification event skipped for ${device.sn}`);
              }
              console.log('[Alert History] 設備恢復上線，離線記錄不列入歷史（根據用戶設定）');
            }
          } catch (updateError: any) {
            let errorMsg = 'Unknown error';
            if (updateError?.message) {
              errorMsg = updateError.message;
            } else if (typeof updateError === 'string') {
              errorMsg = updateError;
            } else if (updateError) {
              try {
                errorMsg = JSON.stringify(updateError);
              } catch {
                errorMsg = String(updateError);
              }
            }

            if (errorMsg.includes('502') || errorMsg.includes('Bad gateway')) {
              console.error(`[Device Status Check] Supabase 502 error while updating device ${device.sn}, will retry next cycle`);
            } else {
              console.error(`[Device Status Check] Error updating device ${device.sn}:`, errorMsg.substring(0, 300));
            }
          }
        }
      } catch (e) {
        console.error('[Device Status Check] Error processing device:', e);
      }
    }

    console.log('[Device Status Check] Immediate notification mode enabled (no pending delay).');
    console.log(`[Device Status Check] Status check completed (transitions=${transitionCount}/${allDeviceRows.length})`);
  } catch (e) {
    console.error('[Device Status Check] Fatal error during status check:', e);
  } finally {
    isDeviceStatusCheckRunning = false;
  }
}

// Start background task with env-configurable interval (default 30s)
console.log(`[Server] Starting device status checker (interval: ${DEVICE_STATUS_CHECK_INTERVAL_SECONDS} seconds)`);
setInterval(checkDeviceStatus, DEVICE_STATUS_CHECK_INTERVAL_SECONDS * 1000);

// Run initial check after 10 seconds (give server time to start)
setTimeout(checkDeviceStatus, DEVICE_STATUS_CHECK_INTERVAL_SECONDS * 1000);

// Start background task - auto retention cleanup once per day (checked every 30 minutes)
console.log('[Server] Starting retention auto-cleanup scheduler (check interval: 30 minutes)');
setInterval(runAutoRetentionCleanupIfNeeded, RETENTION_AUTO_CLEANUP_INTERVAL_MS);
setTimeout(runAutoRetentionCleanupIfNeeded, 15000);

// Temperature Inspection Routes

// POST /inspection/submit: Submit a new inspection record
app.post("/make-server-58cb0914/inspection/submit", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json();
    
    const { id, timestamp, staffId, temperature, humidity, status, deviceSn, deviceName } = body;
    
    // Validate required fields
    if (!staffId || temperature === undefined || humidity === undefined || !status) {
      return c.json({ error: 'Missing required fields' }, 400);
    }
    
    // Store inspection record in KV store
    const recordId = id || `inspection_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const inspectionKey = `inspection:${username}:${recordId}`;
    
    const inspectionRecord = {
      id: recordId,
      timestamp: timestamp || new Date().toISOString(),
      staffId,
      temperature,
      humidity,
      status,
      deviceSn: deviceSn || 'SHT31_001',
      deviceName: deviceName || deviceSn || '未知設備',
      createdBy: username,
      createdAt: new Date().toISOString()
    };
    
    await retryKVOperation(
      () => kv.set(inspectionKey, inspectionRecord),
      `Submit inspection record ${recordId}`
    );
    
    console.log(`[Inspection] Submitted record ${recordId} for device ${deviceName || deviceSn} by staff ${staffId}`);
    
    return c.json({ success: true, record: inspectionRecord });
  } catch (e: any) {
    console.error("Error submitting inspection record:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /inspection/records: Get all inspection records for the authenticated user
app.get("/make-server-58cb0914/inspection/records", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all inspection records from KV store
    const records = await retryKVOperation(
      () => kv.getByPrefix(`inspection:${username}:`),
      'Fetch inspection records'
    );
    
    if (!records) {
      return c.json({ records: [] });
    }
    
    // Sort by timestamp (newest first)
    const sortedRecords = records.sort((a: any, b: any) => {
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
    
    console.log(`[Inspection] Retrieved ${sortedRecords.length} records for ${username}`);
    
    return c.json({ records: sortedRecords });
  } catch (e: any) {
    console.error("Error fetching inspection records:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /inspection/batch-submit: Submit a batch inspection record (all devices at once)
app.post("/make-server-58cb0914/inspection/batch-submit", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json();
    
    const { id, timestamp, staffId, devices, totalDevices, successCount, status } = body;
    
    // Validate required fields
    if (!staffId || !devices || !Array.isArray(devices) || devices.length === 0) {
      return c.json({ error: 'Missing required fields or empty devices array' }, 400);
    }
    
    // Store batch inspection record in KV store
    const recordId = id || `batch_inspection_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const inspectionKey = `batch_inspection:${username}:${recordId}`;
    
    const batchRecord = {
      id: recordId,
      timestamp: timestamp || new Date().toISOString(),
      staffId,
      devices,
      totalDevices: totalDevices || devices.length,
      successCount: successCount || devices.length,
      status: status || 'completed',
      createdBy: username,
      createdAt: new Date().toISOString()
    };
    
    await retryKVOperation(
      () => kv.set(inspectionKey, batchRecord),
      `Submit batch inspection record ${recordId}`
    );
    
    console.log(`[Batch Inspection] Submitted record ${recordId} with ${devices.length} devices by staff ${staffId}`);
    
    return c.json({ success: true, record: batchRecord });
  } catch (e: any) {
    console.error("Error submitting batch inspection record:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /inspection/batch-records: Get all batch inspection records for the authenticated user
app.get("/make-server-58cb0914/inspection/batch-records", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Get all batch inspection records from KV store
    const records = await retryKVOperation(
      () => kv.getByPrefix(`batch_inspection:${username}:`),
      'Fetch batch inspection records'
    );
    
    if (!records) {
      return c.json({ records: [] });
    }
    
    // Sort by timestamp (newest first)
    const sortedRecords = records.sort((a: any, b: any) => {
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
    
    console.log(`[Batch Inspection] Retrieved ${sortedRecords.length} batch records for ${username}`);
    
    return c.json({ records: sortedRecords });
  } catch (e: any) {
    console.error("Error fetching batch inspection records:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /inspection/batch-records/:recordId: Delete a batch inspection record
app.delete("/make-server-58cb0914/inspection/batch-records/:recordId", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const recordId = c.req.param('recordId');
    
    if (!recordId) {
      return c.json({ error: 'Record ID is required' }, 400);
    }
    
    const inspectionKey = `batch_inspection:${username}:${recordId}`;
    
    await retryKVOperation(
      () => kv.del(inspectionKey),
      `Delete batch inspection record ${recordId}`
    );
    
    console.log(`[Batch Inspection] Deleted record ${recordId} for ${username}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting batch inspection record:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /devices/:deviceSn/latest: Get latest device sensor data with temperature and humidity
app.get("/make-server-58cb0914/devices/:deviceSn/latest", authMiddleware, async (c) => {
  try {
    setDeviceIngestionDeprecationHeaders(c);
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('deviceSn');
    
    if (!deviceSn) {
      return c.json({ error: 'Device SN is required' }, 400);
    }
    
    // Get UTC+8 Taiwan time
    const now = new Date();
    const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    const today = utc8Time.toISOString().split('T')[0];
    
    // Try to get the latest data from history
    const historyKey = `history:${deviceSn}:${today}:${username}`;
    
    console.log(`[Device Data] Fetching latest data for device ${deviceSn} from ${historyKey}`);
    
    try {
      const historyData = await retryKVOperation(
        () => kv.get(historyKey),
        `Fetch ${deviceSn} latest data`
      );
      
      if (historyData && Array.isArray(historyData) && historyData.length > 0) {
        const latestData = historyData[historyData.length - 1];
        
        console.log(`[Device Data] Raw latest data for ${deviceSn}:`, JSON.stringify(latestData));
        
        // Parse the value - could be a single number or JSON object
        let temperature: number | undefined;
        let humidity: number | undefined;
        
        try {
          // Check if latestData directly has temperature and humidity (new format)
          if (latestData.temperature !== undefined) {
            temperature = parseFloat(latestData.temperature);
            humidity = parseFloat(latestData.humidity || 60);
            console.log(`[Device Data] Found direct temperature/humidity: temp=${temperature}, humidity=${humidity}`);
          } 
          // Otherwise check for 'value' field (old format)
          else if (latestData.value !== undefined) {
            let parsedValue = latestData.value;
            
            // If value is a string, try to parse it
            if (typeof parsedValue === 'string') {
              try {
                parsedValue = JSON.parse(parsedValue);
                console.log(`[Device Data] Parsed string value:`, parsedValue);
              } catch (e) {
                // Maybe it's just a plain number string
                const numValue = parseFloat(parsedValue);
                if (!isNaN(numValue)) {
                  temperature = numValue;
                  humidity = 60.0; // Default humidity value
                  console.log(`[Device Data] Parsed as plain number: ${numValue}`);
                }
              }
            }
            
            // If parsedValue is a number directly
            if (typeof parsedValue === 'number') {
              temperature = parsedValue;
              humidity = 60.0; // Default humidity value
              console.log(`[Device Data] Value is direct number: ${parsedValue}`);
            }
            // If parsedValue is now an object, extract temp and humidity
            else if (typeof parsedValue === 'object' && parsedValue !== null) {
              temperature = parsedValue.temperature || parsedValue.temp || parsedValue.t || parsedValue.Temperature;
              humidity = parsedValue.humidity || parsedValue.hum || parsedValue.h || parsedValue.Humidity || 60.0;
              console.log(`[Device Data] Extracted from object - temp: ${temperature}, humidity: ${humidity}`);
            }
          }
        } catch (error) {
          console.error(`[Device Data] Error parsing value for ${deviceSn}:`, error);
          // Try as plain number
          const numValue = parseFloat(latestData.value);
          if (!isNaN(numValue)) {
            // Assume it's temperature, estimate humidity
            temperature = numValue;
            humidity = 60.0; // Default humidity value
            console.log(`[Device Data] Fallback to plain number: ${numValue}`);
          }
        }
        
        if (temperature !== undefined && humidity !== undefined) {
          console.log(`[Device Data] Found data for ${deviceSn}: temp=${temperature}, humidity=${humidity}`);
          
          return c.json({
            temperature: temperature,
            humidity: humidity,
            timestamp: latestData.timestamp,
            status: 'online',
            deviceName: deviceSn,
            deviceSn: deviceSn
          });
        } else {
          console.log(`[Device Data] Data found but missing temp/humidity for ${deviceSn}. Raw data:`, latestData);
          return c.json({ error: '設備數據不包含溫濕度資訊' }, 404);
        }
      } else {
        console.log(`[Device Data] No history data found for ${deviceSn} on ${today}, trying fallback methods...`);
        
        // Fallback 1: Try to get data from device config (device:username:sn)
        const deviceKey = `device:${username}:${deviceSn}`;
        console.log(`[Device Data] Trying device config key: ${deviceKey}`);
        
        try {
          const deviceConfig = await retryKVOperation(
            () => kv.get(deviceKey),
            `Fetch ${deviceSn} device config`
          );
          
          if (deviceConfig) {
            console.log(`[Device Data] Found device config:`, JSON.stringify(deviceConfig));
            
            // Try to extract data from device config
            let temperature: number | undefined;
            let humidity: number | undefined;
            
            // Check if deviceConfig has a data array
            if (deviceConfig.data && Array.isArray(deviceConfig.data) && deviceConfig.data.length > 0) {
              const latestData = deviceConfig.data[deviceConfig.data.length - 1];
              
              // Check if latestData directly has temperature and humidity
              if (latestData.temperature !== undefined) {
                temperature = parseFloat(latestData.temperature);
                humidity = parseFloat(latestData.humidity || 60);
              } else {
                // Parse similar to history data
                let parsedValue = latestData.value || latestData;
                
                if (typeof parsedValue === 'string') {
                  try {
                    parsedValue = JSON.parse(parsedValue);
                  } catch (e) {
                    const numValue = parseFloat(parsedValue);
                    if (!isNaN(numValue)) {
                      temperature = numValue;
                      humidity = 60.0;
                    }
                  }
                }
                
                if (typeof parsedValue === 'number') {
                  temperature = parsedValue;
                  humidity = 60.0;
                } else if (typeof parsedValue === 'object' && parsedValue !== null) {
                  temperature = parsedValue.temperature || parsedValue.temp || parsedValue.t || parsedValue.Temperature;
                  humidity = parsedValue.humidity || parsedValue.hum || parsedValue.h || parsedValue.Humidity || 60.0;
                }
              }
              
              if (temperature !== undefined && humidity !== undefined) {
                console.log(`[Device Data] Found data from device config: temp=${temperature}, humidity=${humidity}`);
                
                return c.json({
                  temperature: temperature,
                  humidity: humidity,
                  timestamp: latestData.timestamp || new Date().toISOString(),
                  status: 'online',
                  deviceName: deviceConfig.name || deviceSn,
                  deviceSn: deviceSn
                });
              }
            }
          }
        } catch (error) {
          console.log(`[Device Data] Device config not found or error:`, error);
        }
        
        // Fallback 2: Try to search for any history data with this device SN
        console.log(`[Device Data] Searching for any history data for ${deviceSn}...`);
        
        try {
          const allHistory = await retryKVOperation(
            () => kv.getByPrefix(`history:${deviceSn}:`),
            `Search history for ${deviceSn}`
          );
          
          if (allHistory && allHistory.length > 0) {
            console.log(`[Device Data] Found ${allHistory.length} history entries for ${deviceSn}`);
            
            // Get the most recent entry
            const mostRecentEntry = allHistory[allHistory.length - 1];
            
            if (Array.isArray(mostRecentEntry) && mostRecentEntry.length > 0) {
              const latestData = mostRecentEntry[mostRecentEntry.length - 1];
              
              let temperature: number | undefined;
              let humidity: number | undefined;
              
              // Check if latestData directly has temperature and humidity
              if (latestData.temperature !== undefined) {
                temperature = parseFloat(latestData.temperature);
                humidity = parseFloat(latestData.humidity || 60);
              } else if (latestData.value !== undefined) {
                let parsedValue = latestData.value;
                
                if (typeof parsedValue === 'string') {
                  try {
                    parsedValue = JSON.parse(parsedValue);
                  } catch (e) {
                    const numValue = parseFloat(parsedValue);
                    if (!isNaN(numValue)) {
                      temperature = numValue;
                      humidity = 60.0;
                    }
                  }
                }
                
                if (typeof parsedValue === 'number') {
                  temperature = parsedValue;
                  humidity = 60.0;
                } else if (typeof parsedValue === 'object' && parsedValue !== null) {
                  temperature = parsedValue.temperature || parsedValue.temp || parsedValue.t || parsedValue.Temperature;
                  humidity = parsedValue.humidity || parsedValue.hum || parsedValue.h || parsedValue.Humidity || 60.0;
                }
              }
              
              if (temperature !== undefined && humidity !== undefined) {
                console.log(`[Device Data] Found data from old history: temp=${temperature}, humidity=${humidity}`);
                
                return c.json({
                  temperature: temperature,
                  humidity: humidity,
                  timestamp: latestData.timestamp,
                  status: 'online',
                  deviceName: deviceSn,
                  deviceSn: deviceSn
                });
              }
            }
          }
        } catch (error) {
          console.log(`[Device Data] Error searching history:`, error);
        }
        
        // All fallbacks failed
        console.log(`[Device Data] All fallback methods failed for ${deviceSn}`);
        return c.json({ error: '尚無設備數據，請確認設備是否已上傳數據' }, 404);
      }
    } catch (error: any) {
      console.error(`[Device Data] Error fetching data for ${deviceSn}:`, error.message || error);
      return c.json({ error: '讀取設備數據失敗' }, 500);
    }
  } catch (e: any) {
    console.error("Error fetching device data:", e);
    return c.json({ error: e.message || '讀取設備數據失敗' }, 500);
  }
});

// POST /devices/:deviceSn/init-data: Initialize test data for a device
app.post("/make-server-58cb0914/devices/:deviceSn/init-data", authMiddleware, async (c) => {
  try {
    setDeviceIngestionDeprecationHeaders(c);
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const deviceSn = c.req.param('deviceSn');
    
    if (!deviceSn) {
      return c.json({ error: 'Device SN is required' }, 400);
    }
    
    // Get UTC+8 Taiwan time
    const now = new Date();
    const utc8Time = new Date(now.getTime() + (8 * 60 * 60 * 1000));
    const today = utc8Time.toISOString().split('T')[0];
    
    // Generate realistic test data (temperature: 23-26°C, humidity: 50-65%)
    const temperature = (23 + Math.random() * 3).toFixed(1);
    const humidity = (50 + Math.random() * 15).toFixed(1);
    
    const testData = [{
      value: JSON.stringify({ temperature: parseFloat(temperature), humidity: parseFloat(humidity) }),
      timestamp: utc8Time.toISOString()
    }];
    
    // Store in history
    const historyKey = `history:${deviceSn}:${today}:${username}`;
    
    await retryKVOperation(
      () => kv.set(historyKey, testData),
      `Initialize test data for ${deviceSn}`
    );
    
    console.log(`[Device Init] Created test data for ${deviceSn}: temp=${temperature}°C, humidity=${humidity}%`);
    
    return c.json({ 
      success: true, 
      message: '測試數據已初始化',
      data: {
        temperature: parseFloat(temperature),
        humidity: parseFloat(humidity),
        timestamp: utc8Time.toISOString()
      }
    });
  } catch (e: any) {
    console.error("Error initializing device data:", e);
    return c.json({ error: e.message || '初始化數據失敗' }, 500);
  }
});

// POST /alert/status-change
// Compatibility endpoint for frontend BackgroundMonitor.
// Status and notification decisions are backend-authoritative:
// - online/offline: checkDeviceStatus()
// - threshold alerts: checkAlertRules()
app.post("/make-server-58cb0914/alert/status-change", async (c) => {
  try {
    const { deviceSN, isOnline, username } = await c.req.json();
    
    if (!deviceSN || !username) {
      return c.json({ error: 'Device SN and username are required' }, 400);
    }
    // Frontend hint is accepted but ignored.
    // This prevents frontend/backend double-judgement and status flapping.
    console.log(
      `[Status Change API] Ignored frontend status-change for ${deviceSN} (${isOnline ? 'ONLINE' : 'OFFLINE'}). Backend checker is authoritative.`
    );
    return c.json({
      success: true,
      ignored: true,
      mode: 'backend-authoritative',
      message: 'Status change is handled by backend checker'
    });
    
  } catch (e: any) {
    console.error("[Status Change API] Error:", e);
    return c.json({ error: e.message }, 500);
  }
});

// GET /device-status-events/:sn?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
// Query persisted online/offline transition events for a device
app.get("/make-server-58cb0914/device-status-events/:sn", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const sn = c.req.param('sn');
    const startDate = c.req.query('startDate');
    const endDate = c.req.query('endDate');

    if (!sn) {
      return c.json({ error: 'Device SN is required' }, 400);
    }

    const allEventBuckets = await kv.getByPrefix(`device-status-event:${username}:${sn}:`);
    const flattenedEvents = allEventBuckets.flatMap((bucket: any) => normalizeStatusEventList(bucket));
    let filtered = flattenedEvents.filter((e: any) => e && e.changedAt);

    if (startDate) {
      const startTs = new Date(`${startDate}T00:00:00.000Z`).getTime();
      filtered = filtered.filter((e: any) => new Date(e.changedAt).getTime() >= startTs);
    }
    if (endDate) {
      const endTs = new Date(`${endDate}T23:59:59.999Z`).getTime();
      filtered = filtered.filter((e: any) => new Date(e.changedAt).getTime() <= endTs);
    }

    filtered.sort((a: any, b: any) => new Date(b.changedAt).getTime() - new Date(a.changedAt).getTime());

    return c.json({
      success: true,
      deviceSn: sn,
      total: filtered.length,
      events: filtered
    });
  } catch (e: any) {
    console.error("[Device Status Events] Error:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /device-status-events/cleanup
// Cleanup old noisy status-event data in KV:
// 1) remove legacy timestamp-based status-event-lock keys
// 2) prune duplicate device-status-event rows within a short interval
// 3) optionally remove notif-event-lock rows
app.post("/make-server-58cb0914/device-status-events/cleanup", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    const body = await c.req.json().catch(() => ({}));

    const sn = typeof body?.sn === 'string' && body.sn.trim() ? body.sn.trim() : null;
    const dryRun = body?.dryRun === true;
    const cleanupOldLockKeys = body?.cleanupOldLockKeys !== false;
    const cleanupDuplicateEvents = body?.cleanupDuplicateEvents !== false;
    const removeAllStatusEvents = body?.removeAllStatusEvents === true;
    const cleanupNotificationEventLocks = body?.cleanupNotificationEventLocks !== false;
    const minIntervalSecondsRaw = Number(body?.minIntervalSeconds);
    const minIntervalSeconds = Number.isFinite(minIntervalSecondsRaw) && minIntervalSecondsRaw > 0
      ? minIntervalSecondsRaw
      : 30;

    let legacyLockCandidates = 0;
    let legacyLockDeleted = 0;
    let duplicateEventCandidates = 0;
    let duplicateEventDeleted = 0;
    let notificationLockCandidates = 0;
    let notificationLockDeleted = 0;
    const sampleDeletedKeys: string[] = [];

    if (cleanupOldLockKeys) {
      const lockPrefix = `status-event-lock:${username}:`;
      const lockRecords = await getByPrefixWithKeys(lockPrefix);

      for (const record of lockRecords) {
        const key = record.key;
        if (!key) continue;
        const parts = key.split(':');

        // New lock key format: status-event-lock:username:sn:status (exactly 4 parts)
        // Old noisy format includes timestamp in key, so it contains > 4 parts.
        const isLegacyTimestampKey = parts.length > 4;
        const keySn = parts.length >= 3 ? parts[2] : null;
        const snMatched = !sn || keySn === sn;

        if (isLegacyTimestampKey && snMatched) {
          legacyLockCandidates++;
          if (!dryRun) {
            await kv.del(key);
          }
          legacyLockDeleted++;
          if (sampleDeletedKeys.length < 20) {
            sampleDeletedKeys.push(key);
          }
        }
      }
    }

    if (cleanupNotificationEventLocks) {
      const notifLockRecords = await getByPrefixWithKeys('notif-event-lock:');
      for (const record of notifLockRecords) {
        const key = record.key;
        if (!key) continue;
        const parts = key.split(':');
        // key format: notif-event-lock:{eventType}:{username}:{sn}:{timestamp}
        const keyUsername = parts.length >= 3 ? parts[2] : null;
        const keySn = parts.length >= 4 ? parts[3] : null;
        const userMatched = keyUsername === username;
        const snMatched = !sn || keySn === sn;
        if (userMatched && snMatched) {
          notificationLockCandidates++;
          if (!dryRun) {
            await kv.del(key);
          }
          notificationLockDeleted++;
          if (sampleDeletedKeys.length < 20) {
            sampleDeletedKeys.push(key);
          }
        }
      }
    }

    if (cleanupDuplicateEvents) {
      const eventPrefix = sn
        ? `device-status-event:${username}:${sn}:`
        : `device-status-event:${username}:`;
      const eventRecords = await getByPrefixWithKeys(eventPrefix);

      if (removeAllStatusEvents) {
        for (const record of eventRecords) {
          if (!record.key) continue;
          duplicateEventCandidates++;
          if (!dryRun) {
            await kv.del(record.key);
          }
          duplicateEventDeleted++;
          if (sampleDeletedKeys.length < 20) {
            sampleDeletedKeys.push(record.key);
          }
        }
      } else {
        const groupedBySn = new Map<string, Array<{ key: string; index: number; status: string; changedAt: string }>>();
        const valuesByKey = new Map<string, any>();

        for (const record of eventRecords) {
          const key = record.key;
          const value: any = record.value || {};
          if (!key) continue;
          valuesByKey.set(key, value);

          const keyParts = key.split(':');
          const keySn = keyParts.length >= 3 ? keyParts[2] : null;
          const normalizedEvents = normalizeStatusEventList(value);

          normalizedEvents.forEach((eventItem: any, index: number) => {
            const eventSn = eventItem?.deviceSn || keySn;
            const status = eventItem?.status;
            const changedAt = eventItem?.changedAt;
            if (!eventSn || !status || !changedAt) {
              return;
            }
            if (!groupedBySn.has(eventSn)) {
              groupedBySn.set(eventSn, []);
            }
            groupedBySn.get(eventSn)!.push({ key, index, status, changedAt });
          });
        }

        const removeByKey = new Map<string, Set<number>>();
        for (const [, events] of groupedBySn) {
          events.sort((a, b) => new Date(a.changedAt).getTime() - new Date(b.changedAt).getTime());

          const kept: Array<{ key: string; index: number; status: string; changedAt: string }> = [];

          for (const current of events) {
            const currentTs = new Date(current.changedAt).getTime();
            if (Number.isNaN(currentTs)) {
              kept.push(current);
              continue;
            }

            const previous = kept.length > 0 ? kept[kept.length - 1] : null;
            if (!previous) {
              kept.push(current);
              continue;
            }

            const previousTs = new Date(previous.changedAt).getTime();
            const diffSeconds = (currentTs - previousTs) / 1000;
            const isDuplicateBurst =
              current.status === previous.status &&
              !Number.isNaN(previousTs) &&
              diffSeconds >= 0 &&
              diffSeconds < minIntervalSeconds;

            if (isDuplicateBurst) {
              duplicateEventCandidates++;
              if (!removeByKey.has(current.key)) {
                removeByKey.set(current.key, new Set<number>());
              }
              removeByKey.get(current.key)!.add(current.index);
              duplicateEventDeleted++;
              if (sampleDeletedKeys.length < 20) {
                sampleDeletedKeys.push(`${current.key}#${current.index}`);
              }
            } else {
              kept.push(current);
            }
          }
        }

        if (!dryRun && removeByKey.size > 0) {
          for (const [key, removeIndexSet] of removeByKey.entries()) {
            const rawValue = valuesByKey.get(key);
            const normalizedEvents = normalizeStatusEventList(rawValue);
            const keptEvents = normalizedEvents.filter((_: any, index: number) => !removeIndexSet.has(index));

            if (keptEvents.length === 0) {
              await kv.del(key);
            } else {
              await kv.set(key, keptEvents);
            }
          }
        }
      }
    }

    return c.json({
      success: true,
      dryRun,
      username,
      filters: {
        sn,
        minIntervalSeconds,
        cleanupOldLockKeys,
        cleanupDuplicateEvents,
        removeAllStatusEvents,
        cleanupNotificationEventLocks
      },
      summary: {
        legacyLockCandidates,
        legacyLockDeleted,
        duplicateEventCandidates,
        duplicateEventDeleted,
        notificationLockCandidates,
        notificationLockDeleted,
        totalDeleted: legacyLockDeleted + duplicateEventDeleted + notificationLockDeleted
      },
      sampleDeletedKeys
    });
  } catch (e: any) {
    console.error("[Device Status Events Cleanup] Error:", e);
    return c.json({ error: e.message }, 500);
  }
});

// ==================== Sub Account Management Routes ====================
const MAX_SUB_ACCOUNTS_PER_PARENT = 3;

// GET /subaccounts: Get all sub accounts for current user
app.get("/make-server-58cb0914/subaccounts", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot manage other sub accounts' }, 403);
    }
    
    // Get all sub accounts from KV store
    const subAccountsData = await kv.getByPrefix(`subaccount:${username}:`);
    
    // Transform to frontend format
    const subAccounts = subAccountsData.map((account: any) => ({
      id: account.id,
      username: account.username,
      email: account.email,
      allowedMenus: account.allowedMenus || [],
      enabled: account.enabled !== false,
      createdAt: account.createdAt,
      parentUsername: account.parentUsername
    }));
    
    return c.json(subAccounts);
  } catch (e: any) {
    console.error("Error fetching sub accounts:", e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /subaccounts: Create a new sub account
app.post("/make-server-58cb0914/subaccounts", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const parentUsername = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot create other sub accounts' }, 403);
    }
    
    const { username, password, enabled, allowedMenus } = await c.req.json();
    
    // Auto-generate email based on username
    const email = `${username}@puyoung.local`;
    
    console.log(`[Sub Account] Creating sub account - username: ${username}, email: ${email}, hasPassword: ${!!password}, passwordLength: ${password?.length || 0}`);
    
    if (!username || !password) {
      console.error('[Sub Account] Missing required fields:', { username: !!username, password: !!password });
      return c.json({ error: 'Username and password are required' }, 400);
    }
    
    if (password.length < 6) {
      console.error('[Sub Account] Password too short:', password.length);
      return c.json({ error: 'Password must be at least 6 characters' }, 400);
    }
    
    if (!allowedMenus || allowedMenus.length === 0) {
      return c.json({ error: 'At least one menu must be allowed' }, 400);
    }

    // Enforce sub account quota per parent account
    const existingSubAccountsForParent = await kv.getByPrefix(`subaccount:${parentUsername}:`);
    if (existingSubAccountsForParent.length >= MAX_SUB_ACCOUNTS_PER_PARENT) {
      return c.json({ error: `每個主帳號最多只能建立 ${MAX_SUB_ACCOUNTS_PER_PARENT} 位子帳號` }, 400);
    }
    
    // Check if username already exists in main accounts
    const existingMainAccount = await kv.get(`user:${username}`);
    if (existingMainAccount) {
      console.error(`[Sub Account] Username ${username} already exists as a main account`);
      return c.json({ error: '此用戶名已被主帳號使用，請選擇其他用戶名' }, 400);
    }
    
    // Check if username already exists in other sub accounts
    const allSubAccounts = await kv.getByPrefix('subaccount:');
    const duplicateSubAccount = allSubAccounts.find((account: any) => 
      account.username === username
    );
    if (duplicateSubAccount) {
      console.error(`[Sub Account] Username ${username} already exists as a sub account`);
      return c.json({ error: '此用戶名已被其他子帳號使用，請選擇其他用戶名' }, 400);
    }
    
    // Create user in Supabase Auth
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    console.log(`[Sub Account] Calling Supabase Auth to create user with auto-generated email: ${email}`);
    
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: email,
      password: password,
      email_confirm: true,
      user_metadata: {
        username: username,
        role: '子帳號',
        isSubAccount: true,
        parentUsername: parentUsername,
        allowedMenus: allowedMenus
      }
    });
    
    if (authError) {
      console.error('[Sub Account] Error creating auth user:', authError);
      return c.json({ error: authError.message }, 400);
    }
    
    console.log(`[Sub Account] Successfully created auth user with ID: ${authData.user.id}`);
    
    // Generate unique ID
    const subAccountId = authData.user.id;
    
    const subAccountData = {
      id: subAccountId,
      username,
      email,
      allowedMenus,
      enabled: enabled !== false,
      createdAt: new Date().toISOString(),
      parentUsername
    };
    
    // Save to KV store
    await kv.set(`subaccount:${parentUsername}:${subAccountId}`, subAccountData);
    
    console.log(`[Sub Account] Created sub account ${username} for parent ${parentUsername} - Auth ID: ${subAccountId}`);
    
    return c.json(subAccountData);
  } catch (e: any) {
    console.error("Error creating sub account:", e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /subaccounts/:id: Update a sub account
app.put("/make-server-58cb0914/subaccounts/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const parentUsername = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const subAccountId = c.req.param('id');
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot update other sub accounts' }, 403);
    }
    
    const { password, enabled, allowedMenus } = await c.req.json();
    
    // Get existing sub account
    const existingAccount: any = await kv.get(`subaccount:${parentUsername}:${subAccountId}`);
    
    if (!existingAccount) {
      return c.json({ error: 'Sub account not found' }, 404);
    }
    
    // Update Supabase Auth user
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    const updateData: any = {
      user_metadata: {
        username: existingAccount.username,
        role: '子帳號',
        isSubAccount: true,
        parentUsername: parentUsername,
        allowedMenus: allowedMenus || existingAccount.allowedMenus
      }
    };
    
    if (password) {
      updateData.password = password;
    }
    
    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(
      subAccountId,
      updateData
    );
    
    if (authError) {
      console.error('[Sub Account] Error updating auth user:', authError);
      return c.json({ error: authError.message }, 400);
    }
    
    const updatedAccount = {
      ...existingAccount,
      allowedMenus: allowedMenus || existingAccount.allowedMenus,
      enabled: enabled !== undefined ? enabled : existingAccount.enabled,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated sub account
    await kv.set(`subaccount:${parentUsername}:${subAccountId}`, updatedAccount);
    
    console.log(`[Sub Account] Updated sub account ${subAccountId}`);
    
    return c.json(updatedAccount);
  } catch (e: any) {
    console.error("Error updating sub account:", e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /subaccounts/:id: Delete a sub account
app.delete("/make-server-58cb0914/subaccounts/:id", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const parentUsername = user.user_metadata?.username || user.email?.split('@')[0] || user.id;
    const subAccountId = c.req.param('id');
    const subAccountKey = `subaccount:${parentUsername}:${subAccountId}`;
    
    // Check if current user is a sub account
    if (user.user_metadata?.isSubAccount) {
      return c.json({ error: 'Sub accounts cannot delete other sub accounts' }, 403);
    }

    const existingSubAccount: any = await kv.get(subAccountKey);
    const subAccountUsername = existingSubAccount?.username;
    
    // Delete from Supabase Auth
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    
    // Check if user exists before trying to delete
    const { data: existingUser, error: getUserError } = await supabaseAdmin.auth.admin.getUserById(subAccountId);
    
    if (getUserError || !existingUser) {
      console.log(`[Sub Account] User ${subAccountId} not found in auth, only deleting from KV store`);
      // User doesn't exist in auth, still clean related KV records
      await kv.del(subAccountKey);
      if (subAccountUsername) {
        await kv.del(`user:${subAccountUsername}`);
      }
      await kv.del(`user_profile:${subAccountId}`);
      return c.json({ success: true, message: 'Sub account removed from KV store (user not found in auth)' });
    }
    
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(subAccountId);
    
    if (authError) {
      console.error('[Sub Account] Error deleting auth user:', authError);
      // Still try to delete from KV even if auth deletion fails
      await kv.del(subAccountKey);
      if (subAccountUsername) {
        await kv.del(`user:${subAccountUsername}`);
      }
      await kv.del(`user_profile:${subAccountId}`);
      return c.json({ error: authError.message }, 400);
    }
    
    // Delete from KV store
    await kv.del(subAccountKey);
    if (subAccountUsername) {
      await kv.del(`user:${subAccountUsername}`);
    }
    await kv.del(`user_profile:${subAccountId}`);
    
    console.log(`[Sub Account] Deleted sub account ${subAccountId}${subAccountUsername ? ` (${subAccountUsername})` : ''}`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error("Error deleting sub account:", e);
    return c.json({ error: e.message }, 500);
  }
});

// ==================== Data Management Routes ====================

// GET /data-management/devices: Get all devices across all accounts (admin only)
app.get("/make-server-58cb0914/data-management/devices", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    
    // Get all devices from KV store
    const allDevices = await kv.getByPrefix('device:');
    
    console.log('[Data Management] Found devices:', allDevices.length);
    if (allDevices.length > 0) {
      console.log('[Data Management] Sample device:', JSON.stringify(allDevices[0]));
    }
    
    // Transform devices and add owner information
    const devicesWithOwner = allDevices.map((device: any) => ({
      id: device.id || device.sn,
      name: device.name,
      sn: device.sn,
      unit: device.unit,
      uploadInterval: device.uploadCycle || device.uploadInterval || 60,
      group: device.group || '預設群組',
      owner: device.username || device.owner || '未知',
      storageMode: device.storageMode || 'realtime',
      created_at: device.created_at || device.createdAt || new Date().toISOString(),
      isActive: device.isActive, // Return actual value from database
      isOnline: device.isOnline, // Return online status from database
      lastDataTime: device.lastDataTime || null
    }));
    
    console.log('[Data Management] Transformed devices:', devicesWithOwner.length);
    if (devicesWithOwner.length > 0) {
      console.log('[Data Management] Sample transformed:', JSON.stringify(devicesWithOwner[0]));
    }
    
    return c.json({ devices: devicesWithOwner });
  } catch (e: any) {
    console.error('[Data Management] Error fetching devices:', e);
    return c.json({ error: e.message }, 500);
  }
});

// PUT /data-management/devices/:id/toggle: Toggle device active status
app.put("/make-server-58cb0914/data-management/devices/:id/toggle", authMiddleware, async (c) => {
  try {
    const deviceId = c.req.param('id');
    const { isActive } = await c.req.json();
    
    console.log('[Data Management] Toggle request for device:', deviceId, 'to', isActive);
    
    // Find the device in KV store (deviceId is the SN)
    const allDevices = await kv.getByPrefix('device:');
    const device = allDevices.find((d: any) => d.sn === deviceId || d.id === deviceId);
    
    if (!device) {
      console.error('[Data Management] Device not found:', deviceId);
      return c.json({ error: 'Device not found' }, 404);
    }
    
    console.log('[Data Management] Found device:', JSON.stringify(device));
    
    // Update device status using username (not owner)
    const username = device.username || device.owner;
    if (!username) {
      console.error('[Data Management] Device has no username/owner:', device);
      return c.json({ error: 'Device owner information missing' }, 400);
    }
    
    const kvKey = `device:${username}:${device.sn}`;
    const updatedDevice = {
      ...device,
      isActive: isActive
    };
    
    await kv.set(kvKey, updatedDevice);
    
    console.log(`[Data Management] Toggled device ${device.sn} status to ${isActive ? 'active' : 'inactive'}`);
    
    return c.json({ success: true, device: updatedDevice });
  } catch (e: any) {
    console.error('[Data Management] Error toggling device status:', e);
    return c.json({ error: e.message }, 500);
  }
});

// DELETE /data-management/devices/:id: Delete device
app.delete("/make-server-58cb0914/data-management/devices/:id", authMiddleware, async (c) => {
  try {
    const deviceId = c.req.param('id');
    
    console.log('[Data Management] Delete request for device:', deviceId);
    
    // Find the device in KV store (deviceId is the SN)
    const allDevices = await kv.getByPrefix('device:');
    const device = allDevices.find((d: any) => d.sn === deviceId || d.id === deviceId);
    
    if (!device) {
      console.error('[Data Management] Device not found:', deviceId);
      return c.json({ error: 'Device not found' }, 404);
    }
    
    console.log('[Data Management] Found device to delete:', JSON.stringify(device));
    
    // Delete device from KV store using username (not owner)
    const username = device.username || device.owner;
    if (!username) {
      console.error('[Data Management] Device has no username/owner:', device);
      return c.json({ error: 'Device owner information missing' }, 400);
    }
    
    const kvKey = `device:${username}:${device.sn}`;
    await kv.del(kvKey);
    
    console.log('[Data Management] Deleted device key:', kvKey);
    
    // Also delete all history data for this device
    const historyKeys = await kv.getByPrefix(`history:${device.sn}:`);
    console.log(`[Data Management] Found ${historyKeys.length} history records to delete`);
    
    for (const historyKey of historyKeys) {
      if (historyKey && typeof historyKey === 'object') {
        const keyStr = `history:${device.sn}:${historyKey}`;
        await kv.del(keyStr);
      }
    }
    
    console.log(`[Data Management] Deleted device ${device.sn} and its history data`);
    
    return c.json({ success: true });
  } catch (e: any) {
    console.error('[Data Management] Error deleting device:', e);
    return c.json({ error: e.message }, 500);
  }
});

// POST /import-history: Import historical data from CSV file
app.post("/make-server-58cb0914/import-history", authMiddleware, async (c) => {
  try {
    const user = c.get('user');
    const username = getEffectiveUsername(user);
    
    // Parse multipart form data
    const formData = await c.req.formData();
    const file = formData.get('file');
    const sn = formData.get('sn');
    
    if (!file || typeof file === 'string') {
      return c.json({ error: 'CSV文���是必填的' }, 400);
    }
    
    if (!sn || typeof sn !== 'string') {
      return c.json({ error: '設備SN是必填的' }, 400);
    }
    
    // Read file content
    const text = await file.text();
    const lines = text.split('\n').map(line => line.trim()).filter(line => line);
    
    if (lines.length < 2) {
      return c.json({ error: 'CSV檔案格式錯誤：至少需要標題行和一筆數據' }, 400);
    }
    
    // Parse header
    const header = lines[0].split(',').map(h => h.trim().toLowerCase());
    const valueIndex = header.indexOf('value');
    const timestampIndex = header.indexOf('timestamp');
    
    if (valueIndex === -1 || timestampIndex === -1) {
      return c.json({ 
        error: 'CSV檔案格式錯誤：必須包含 timestamp, value 欄位',
        receivedHeaders: header
      }, 400);
    }
    
    console.log(`[Import History] Starting import for user ${username}, device ${sn}, ${lines.length - 1} rows`);
    
    // Group data by date and device
    const dataByDateAndDevice: { [key: string]: any[] } = {};
    let successCount = 0;
    let errorCount = 0;
    const errors: string[] = [];
    
    for (let i = 1; i < lines.length; i++) {
      try {
        const values = lines[i].split(',').map(v => v.trim());
        
        if (values.length < 2) {
          errors.push(`第${i + 1}行：欄位數量不足`);
          errorCount++;
          continue;
        }
        
        const value = parseFloat(values[valueIndex]);
        const timestamp = values[timestampIndex];
        
        if (isNaN(value) || !timestamp) {
          errors.push(`第${i + 1}行：數據格式錯誤 (value=${values[valueIndex]}, timestamp=${timestamp})`);
          errorCount++;
          continue;
        }
        
        // Parse timestamp (assume CSV contains local Taiwan time)
        // Parse as local time by removing timezone info if present
        let timestampStr = timestamp.trim();
        
        // If timestamp doesn't have timezone info, treat it as Taiwan time (UTC+8)
        // Convert it to UTC for consistent storage
        let dt: Date;
        if (!timestampStr.includes('Z') && !timestampStr.includes('+') && !timestampStr.includes('T')) {
          // Format like "2026-03-17 22:30:00" or "2026/3/17 22:30"
          // Parse as Taiwan local time
          dt = new Date(timestampStr);
          // Subtract 8 hours to convert Taiwan time to UTC
          dt = new Date(dt.getTime() - (8 * 60 * 60 * 1000));
        } else {
          // Already has timezone info, use as-is
          dt = new Date(timestampStr);
        }
        
        if (isNaN(dt.getTime())) {
          errors.push(`第${i + 1}行：時間格式錯誤 (${timestamp})`);
          errorCount++;
          continue;
        }
        
        // Extract date for grouping key (in UTC+8 timezone)
        const utc8Time = new Date(dt.getTime() + (8 * 60 * 60 * 1000));
        const year = utc8Time.getUTCFullYear();
        const month = String(utc8Time.getUTCMonth() + 1).padStart(2, '0');
        const day = String(utc8Time.getUTCDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;
        
        // Create history key
        const historyKey = `history:${sn}:${dateStr}:${username}`;
        
        // Group by key
        if (!dataByDateAndDevice[historyKey]) {
          dataByDateAndDevice[historyKey] = [];
        }
        
        // Add data point (object format for consistency: {value, timestamp})
        // Store in UTC ISO format
        dataByDateAndDevice[historyKey].push({
          value: value,
          timestamp: dt.toISOString()
        });
        
        successCount++;
      } catch (rowError: any) {
        errors.push(`第${i + 1}行：處理錯誤 - ${rowError.message}`);
        errorCount++;
      }
    }
    
    console.log(`[Import History] Parsed ${successCount} records, ${errorCount} errors`);
    console.log(`[Import History] Writing to ${Object.keys(dataByDateAndDevice).length} history keys`);
    
    // Write data to KV store
    let keysWritten = 0;
    let keysUpdated = 0;
    
    for (const [historyKey, newData] of Object.entries(dataByDateAndDevice)) {
      try {
        // Get existing data for this key
        const existingData: any = await retryKVOperation(
          () => kv.get(historyKey),
          `Get existing history ${historyKey}`,
          2,
          500
        );
        
        let mergedData = newData;
        
        if (existingData && Array.isArray(existingData)) {
          // Merge with existing data
          console.log(`[Import History] Merging ${newData.length} new records with ${existingData.length} existing records for ${historyKey}`);
          
          // Combine and sort by timestamp (support both array and object format)
          mergedData = [...existingData, ...newData].sort((a, b) => {
            const timestampA = Array.isArray(a) ? a[0] : a.timestamp;
            const timestampB = Array.isArray(b) ? b[0] : b.timestamp;
            return new Date(timestampA).getTime() - new Date(timestampB).getTime();
          });
          
          // Remove duplicates (same timestamp)
          const uniqueData: any[] = [];
          const seenTimestamps = new Set();
          
          for (const record of mergedData) {
            const recordTimestamp = Array.isArray(record) ? record[0] : record.timestamp;
            if (!seenTimestamps.has(recordTimestamp)) {
              seenTimestamps.add(recordTimestamp);
              uniqueData.push(record);
            }
          }
          
          mergedData = uniqueData;
          keysUpdated++;
        } else {
          // Sort new data by timestamp (support both array and object format)
          mergedData.sort((a, b) => {
            const timestampA = Array.isArray(a) ? a[0] : a.timestamp;
            const timestampB = Array.isArray(b) ? b[0] : b.timestamp;
            return new Date(timestampA).getTime() - new Date(timestampB).getTime();
          });
          keysWritten++;
        }
        
        // Save to KV store
        await retryKVOperation(
          () => kv.set(historyKey, mergedData),
          `Save history ${historyKey}`,
          3,
          1000
        );
        
        console.log(`[Import History] Saved ${mergedData.length} records to ${historyKey}`);
      } catch (keyError: any) {
        console.error(`[Import History] Error writing ${historyKey}:`, keyError);
        errors.push(`寫入 ${historyKey} 失敗：${keyError.message}`);
        errorCount++;
      }
    }
    
    console.log(`[Import History] Import complete: ${successCount} records imported, ${keysWritten} new keys, ${keysUpdated} keys updated, ${errorCount} errors`);
    
    const response: any = {
      success: true,
      recordsImported: successCount,
      recordsFailed: errorCount,
      historyKeysWritten: keysWritten,
      historyKeysUpdated: keysUpdated,
      totalHistoryKeys: Object.keys(dataByDateAndDevice).length
    };
    
    if (errors.length > 0) {
      response.errors = errors.slice(0, 10); // Only return first 10 errors to avoid huge response
      if (errors.length > 10) {
        response.moreErrors = errors.length - 10;
      }
    }
    
    return c.json(response);
  } catch (e: any) {
    console.error("Error importing history data:", e);
    return c.json({ error: '匯入失敗：' + e.message }, 500);
  }
});

// 🆕 POST /mqtt/send-ack: 發送 MQTT ACK 確認訊息到 EMQX（使用 REST API）
app.post("/make-server-58cb0914/mqtt/send-ack", async (c) => {
  try {
    const { device_sn, msg_id, status, timestamp } = await c.req.json();
    
    console.log('[MQTT ACK] 📤 準備發送 ACK 確認');
    console.log('[MQTT ACK]    設備 SN:', device_sn);
    console.log('[MQTT ACK]    訊息 ID:', msg_id);
    console.log('[MQTT ACK]    狀態:', status);
    
    if (!device_sn || !msg_id) {
      return c.json({ error: 'device_sn and msg_id are required' }, 400);
    }

    const ackResult = await publishDeviceAck({
      deviceSn: device_sn,
      msgId: msg_id,
      status: status || 'ok',
      savedRecords: 1,
      duplicate: false
    });

    if (!ackResult.success) {
      return c.json({
        error: 'EMQX API request failed',
        details: ackResult.error || 'Unknown error'
      }, 500);
    }

    return c.json({
      success: true,
      message: 'ACK sent successfully via EMQX REST API',
      device_sn,
      msg_id,
      requested_timestamp: timestamp || null,
      emqx_response: ackResult.response
    });
  } catch (e: any) {
    console.error('[MQTT ACK] ❌ 處理錯誤:', e);
    return c.json({ error: e.message || 'Internal server error' }, 500);
  }
});

// 🔬 GET /mqtt/diagnostic: MQTT ACK 系統診斷端點（無需認證）
app.get("/make-server-58cb0914/mqtt/diagnostic", async (c) => {
  try {
    console.log('[MQTT Diagnostic] ========== 開始診斷 ==========');
    
    const diagnosticResult: any = {
      timestamp: new Date().toISOString(),
      checks: {},
      overall_status: 'unknown'
    };
    
    // ✅ 檢查 1: 環境變數
    console.log('[MQTT Diagnostic] 檢查 1: 環境變數');
    const publishTarget = getEmqxPublishTargetInfo();
    const emqxBroker = publishTarget.emqxBroker;
    const emqxApiBaseUrl = publishTarget.emqxApiBaseUrl;
    const emqxPort = Deno.env.get('EMQX_PORT');
    const emqxApiUsername = Deno.env.get('EMQX_API_USERNAME');
    const emqxApiPassword = Deno.env.get('EMQX_API_PASSWORD');
    const emqxApiKey = Deno.env.get('EMQX_API_KEY');
    const emqxApiSecret = Deno.env.get('EMQX_API_SECRET');
    const emqxUsername = Deno.env.get('EMQX_USERNAME');
    const emqxPassword = Deno.env.get('EMQX_PASSWORD');
    const emqxApiUrl = publishTarget.publishApiUrl;
    const authSource = getEmqxAuthSource();
    const hasPublishTarget = Boolean((emqxBroker && emqxBroker.trim()) || (emqxApiBaseUrl && emqxApiBaseUrl.trim()));
    const hasApiUrl = Boolean(emqxApiUrl);
    const hasApiKeyAuth = Boolean(emqxApiKey && emqxApiSecret);
    const hasApiUserAuth = Boolean(emqxApiUsername && emqxApiPassword);
    const hasMqttAuth = Boolean(emqxUsername && emqxPassword);
    const hasSupportedAuth = hasApiKeyAuth || hasApiUserAuth || hasMqttAuth;
    
    diagnosticResult.checks.environment_variables = {
      status: hasPublishTarget && hasApiUrl && hasSupportedAuth ? 'pass' : 'fail',
      details: {
        EMQX_BROKER: emqxBroker
          ? `✅ ${emqxBroker}`
          : (emqxApiBaseUrl ? '⚠️ 未設定（已改用 EMQX_API_BASE_URL）' : '❌ 未設定'),
        EMQX_API_BASE_URL: emqxApiBaseUrl
          ? `✅ ${emqxApiBaseUrl}`
          : (emqxBroker ? '⚠️ 未設定（將使用 EMQX_BROKER 推導）' : '❌ 未設定'),
        EMQX_PORT: emqxPort ? `✅ ${emqxPort}` : '⚠️ 未設定（REST publish 不需要）',
        PUBLISH_TARGET_SOURCE: publishTarget.source,
        PUBLISH_API_URL: emqxApiUrl ? `✅ ${emqxApiUrl}` : '❌ 無法計算',
        AUTH_SOURCE: authSource,
        EMQX_API_KEY: emqxApiKey ? '✅ 已設定（隱藏）' : ((hasApiUserAuth || hasMqttAuth) ? '⚠️ 未設定（目前未使用）' : '⚠️ 未設定'),
        EMQX_API_SECRET: emqxApiSecret ? '✅ 已設定（隱藏）' : ((hasApiUserAuth || hasMqttAuth) ? '⚠️ 未設定（目前未使用）' : '⚠️ 未設定'),
        EMQX_API_USERNAME: emqxApiUsername ? `✅ ${emqxApiUsername}` : ((hasApiKeyAuth || hasMqttAuth) ? '⚠️ 未設定（目前未使用）' : '⚠️ 未設定'),
        EMQX_API_PASSWORD: emqxApiPassword ? '✅ 已設定（隱藏）' : ((hasApiKeyAuth || hasMqttAuth) ? '⚠️ 未設定（目前未使用）' : '⚠️ 未設定'),
        EMQX_USERNAME: emqxUsername ? `✅ ${emqxUsername}` : ((hasApiKeyAuth || hasApiUserAuth) ? '⚠️ 未設定（目前未使用）' : '❌ 未設定'),
        EMQX_PASSWORD: emqxPassword ? '✅ 已設定（隱藏）' : ((hasApiKeyAuth || hasApiUserAuth) ? '⚠️ 未設定（目前未使用）' : '❌ 未設定')
      }
    };
    
    if (!hasPublishTarget || !hasApiUrl || !hasSupportedAuth) {
      diagnosticResult.overall_status = 'fail';
      diagnosticResult.error = '環境變數未完整設定';
      diagnosticResult.recommendation = '請前往 Supabase Dashboard → Settings → Edge Functions → Secrets，設定發布目標（EMQX_API_BASE_URL 或 EMQX_BROKER）與任一組可用認證。建議優先使用 EMQX_API_KEY / EMQX_API_SECRET。';
      return c.json(diagnosticResult, 500);
    }
    
    // ✅ 檢查 2: EMQX REST API 連接
    console.log('[MQTT Diagnostic] 檢查 2: EMQX REST API 連接');
    try {
      const authHeader = getEmqxApiAuthHeader();
      const authSource = getEmqxAuthSource();
      if (!authHeader) {
        diagnosticResult.overall_status = 'fail';
        diagnosticResult.error = 'EMQX REST API 認證資訊未設定';
        diagnosticResult.recommendation = '請設定 EMQX_API_KEY/EMQX_API_SECRET，或設定 EMQX_API_USERNAME/EMQX_API_PASSWORD。不要只依賴 MQTT 用的 EMQX_USERNAME/EMQX_PASSWORD。';
        return c.json(diagnosticResult, 500);
      }
      
      // 發送測試消息
      const testResponse = await fetch(emqxApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader
        },
        body: JSON.stringify({
          topic: 'diagnostic/test',
          payload: JSON.stringify({ test: true, timestamp: new Date().toISOString() }),
          qos: 0,
          retain: false
        })
      });
      
      const testResponseText = await testResponse.text();
      
      diagnosticResult.checks.emqx_connection = {
        status: testResponse.ok ? 'pass' : 'fail',
        details: {
          api_url: emqxApiUrl,
          auth_source: authSource,
          http_status: testResponse.status,
          response: testResponseText,
          message: testResponse.ok ? '✅ EMQX REST API 連接成功' : '❌ EMQX REST API 連接失敗'
        }
      };
      
      if (!testResponse.ok) {
        diagnosticResult.overall_status = 'fail';
        diagnosticResult.error = 'EMQX REST API 連接失敗';
        diagnosticResult.recommendation = testResponse.status === 401 || testResponse.status === 403
          ? 'EMQX REST API 認證被拒絕。請優先改用 EMQX_API_KEY/EMQX_API_SECRET，或設定 EMQX_API_USERNAME/EMQX_API_PASSWORD。MQTT 用戶名密碼通常不能直接用於 8443 REST API。'
          : '請檢查 EMQX_BROKER / EMQX_API_BASE_URL 是否正確，並確認目前的 publish API URL 可由 Supabase Edge Functions 連線。';
        return c.json(diagnosticResult, 500);
      }
    } catch (connError: any) {
      diagnosticResult.checks.emqx_connection = {
        status: 'fail',
        details: {
          error: connError.message,
          message: '❌ 無法連接到 EMQX REST API'
        }
      };
      diagnosticResult.overall_status = 'fail';
      diagnosticResult.error = `EMQX 連接錯誤: ${connError.message}`;
      diagnosticResult.recommendation = '請檢查 EMQX_BROKER / EMQX_API_BASE_URL 是否正確，並確認 Supabase Edge Functions 可以連到該 REST API 位址。';
      return c.json(diagnosticResult, 500);
    }
    
    // ✅ 檢查 3: ACK 發送功能測試
    console.log('[MQTT Diagnostic] 檢查 3: ACK 發送功能測試');
    try {
      const testDeviceSn = '999';
      const testMsgId = `diagnostic-${Date.now()}`;
      const ackTopic = `devices/${testDeviceSn}/ack`;
      const ackPayload = {
        msg_id: testMsgId,
        status: 'diagnostic_test',
        timestamp: new Date().toISOString(),
        source: 'supabase_diagnostic'
      };
      
      const authHeader = getEmqxApiAuthHeader();
      const authSource = getEmqxAuthSource();
      if (!authHeader) {
        diagnosticResult.checks.ack_functionality = {
          status: 'fail',
          details: {
            message: '❌ 缺少 EMQX REST API 認證資訊'
          }
        };
        diagnosticResult.overall_status = 'fail';
        diagnosticResult.warning = 'ACK 測試前缺少 REST API 認證';
        return c.json(diagnosticResult, 500);
      }
      
      const ackResponse = await fetch(emqxApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': authHeader
        },
        body: JSON.stringify({
          topic: ackTopic,
          payload: JSON.stringify(ackPayload),
          qos: 1,
          retain: false
        })
      });
      
      const ackResponseText = await ackResponse.text();
      
      diagnosticResult.checks.ack_functionality = {
        status: ackResponse.ok ? 'pass' : 'fail',
        details: {
          test_topic: ackTopic,
          test_msg_id: testMsgId,
          auth_source: authSource,
          http_status: ackResponse.status,
          response: ackResponseText,
          message: ackResponse.ok ? '✅ ACK 發送功能正常' : '❌ ACK 發送功能失敗'
        }
      };
      
      if (!ackResponse.ok) {
        diagnosticResult.overall_status = 'partial';
        diagnosticResult.warning = 'ACK 發送測試失敗';
      }
    } catch (ackError: any) {
      diagnosticResult.checks.ack_functionality = {
        status: 'fail',
        details: {
          error: ackError.message,
          message: '❌ ACK 發送功能測試失敗'
        }
      };
      diagnosticResult.overall_status = 'partial';
      diagnosticResult.warning = `ACK 測試錯誤: ${ackError.message}`;
    }
    
    // 最終狀態
    if (!diagnosticResult.overall_status || diagnosticResult.overall_status === 'unknown') {
      diagnosticResult.overall_status = 'pass';
    }
    
    diagnosticResult.summary = {
      total_checks: Object.keys(diagnosticResult.checks).length,
      passed: Object.values(diagnosticResult.checks).filter((c: any) => c.status === 'pass').length,
      failed: Object.values(diagnosticResult.checks).filter((c: any) => c.status === 'fail').length
    };
    
    console.log('[MQTT Diagnostic] ========== 診斷完成 ==========');
    console.log('[MQTT Diagnostic] 總體狀態:', diagnosticResult.overall_status);
    console.log('[MQTT Diagnostic] 通過:', diagnosticResult.summary.passed, '/', diagnosticResult.summary.total_checks);
    
    return c.json(diagnosticResult);
    
  } catch (e: any) {
    console.error('[MQTT Diagnostic] ❌ 診斷錯誤:', e);
    return c.json({ 
      error: e.message || 'Diagnostic failed',
      overall_status: 'error'
    }, 500);
  }
});

// ==================== Data Retention Policy ====================
const getUtc8DateString = (date: Date = new Date()): string => {
  const utc8 = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const y = utc8.getUTCFullYear();
  const m = String(utc8.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc8.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

async function runRetentionCleanup(retentionDays: number, dryRun: boolean) {
  const retention = retentionDays || 2190; // Default: 6 years
  const now = new Date();
  const historyCutoffDate = new Date(now.getTime() - (retention * 24 * 60 * 60 * 1000));
  const statusCutoffDate = new Date(now.getTime() - (DEVICE_STATUS_RETENTION_DAYS * 24 * 60 * 60 * 1000));
  const deletedKeys: string[] = [];
  const errors: Array<{ key: string; error: string }> = [];
  const summary = {
    history: {
      checked: 0,
      deleted: 0,
      errors: 0
    },
    deviceStatus: {
      checked: 0,
      deleted: 0,
      errors: 0
    }
  };

  const allHistoryRecords = await getByPrefixWithKeys('history:');

  for (const record of allHistoryRecords) {
    try {
      summary.history.checked++;

      // Parse key format: history:{deviceSn}:{date}:{username}
      const parts = record.key.split(':');
      if (parts.length >= 4 && parts[0] === 'history') {
        const dateStr = parts[2]; // YYYY-MM-DD

        if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          const recordDate = new Date(`${dateStr}T00:00:00.000Z`);
          if (recordDate < historyCutoffDate) {
            if (!dryRun) {
              await kv.del(record.key);
            }
            summary.history.deleted++;
            if (deletedKeys.length < 100) {
              deletedKeys.push(record.key);
            }
          }
        }
      }
    } catch (error: any) {
      summary.history.errors++;
      errors.push({ key: record.key, error: error?.message || String(error) });
      console.error(`[Data Cleanup] Error processing ${record.key}:`, error);
    }
  }

  const statusPrefixes = [
    'status-event-lock:',
    'device-status-event:',
    'device-status-last:',
    'notif-event-lock:'
  ];

  for (const prefix of statusPrefixes) {
    const records = await getByPrefixWithKeys(prefix);

    for (const record of records) {
      try {
        summary.deviceStatus.checked++;

        const key = record.key;
        const value = record.value;
        let shouldDelete = false;

        if (key.startsWith('device-status-event:')) {
          const parts = key.split(':');
          const dateStr = parts[parts.length - 1];
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            const recordDate = new Date(`${dateStr}T00:00:00.000Z`);
            shouldDelete = recordDate < statusCutoffDate;
          }
        } else {
          const candidateDates = [
            value?.eventMarker,
            value?.pendingTime,
            value?.changedAt,
            value?.updatedAt,
            value?.at
          ].filter((item: any) => typeof item === 'string' && item);

          const newestTimestamp = candidateDates.reduce<number | null>((latest, item) => {
            const ts = new Date(item).getTime();
            if (Number.isNaN(ts)) {
              return latest;
            }
            if (latest === null || ts > latest) {
              return ts;
            }
            return latest;
          }, null);

          shouldDelete = newestTimestamp !== null && newestTimestamp < statusCutoffDate.getTime();
        }

        if (shouldDelete) {
          if (!dryRun) {
            await kv.del(key);
          }
          summary.deviceStatus.deleted++;
          if (deletedKeys.length < 100) {
            deletedKeys.push(key);
          }
        }
      } catch (error: any) {
        summary.deviceStatus.errors++;
        errors.push({ key: record.key, error: error?.message || String(error) });
        console.error(`[Device Status Cleanup] Error processing ${record.key}:`, error);
      }
    }
  }

  const checkedCount = summary.history.checked + summary.deviceStatus.checked;
  const deletedCount = summary.history.deleted + summary.deviceStatus.deleted;
  const errorCount = summary.history.errors + summary.deviceStatus.errors;

  return {
    summary: {
      historyRetentionDays: retention,
      historyRetentionYears: (retention / 365).toFixed(1),
      historyCutoffDate: historyCutoffDate.toISOString(),
      deviceStatusRetentionDays: DEVICE_STATUS_RETENTION_DAYS,
      deviceStatusCutoffDate: statusCutoffDate.toISOString(),
      checked: checkedCount,
      deleted: deletedCount,
      errors: errorCount,
      remaining: checkedCount - deletedCount,
      dryRun,
      details: summary
    },
    deletedKeys,
    errors: errors.length <= 10 ? errors : errors.slice(0, 10)
  };
}

async function acquireRetentionAutoCleanupLock(): Promise<boolean> {
  try {
    const existing: any = await kv.get(RETENTION_AUTO_CLEANUP_LOCK_KEY);
    const nowMs = Date.now();
    let isStaleLock = false;
    if (existing?.expiresAt) {
      const expiresAtMs = new Date(existing.expiresAt).getTime();
      if (!Number.isNaN(expiresAtMs) && expiresAtMs > nowMs) {
        return false;
      }
      if (!Number.isNaN(expiresAtMs) && expiresAtMs <= nowMs) {
        isStaleLock = true;
      }
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    if (isStaleLock) {
      await kv.del(RETENTION_AUTO_CLEANUP_LOCK_KEY).catch(() => {});
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + RETENTION_AUTO_CLEANUP_LOCK_TTL_SECONDS * 1000);
    const { error } = await supabaseAdmin
      .from('kv_store_58cb0914')
      .insert({
        key: RETENTION_AUTO_CLEANUP_LOCK_KEY,
        value: {
          at: now.toISOString(),
          expiresAt: expiresAt.toISOString()
        }
      });

    return !error;
  } catch (e: any) {
    console.error('[Retention Auto Cleanup] Failed to acquire lock:', e?.message || e);
    return false;
  }
}

async function runAutoRetentionCleanupIfNeeded() {
  try {
    const settings = await kv.get('system:retention_settings');
    const retentionDays = settings?.retentionDays || 2190;
    const todayUtc8 = getUtc8DateString();
    const state: any = await kv.get(RETENTION_AUTO_CLEANUP_STATE_KEY);

    if (state?.lastRunDate === todayUtc8) {
      return;
    }

    const lockAcquired = await acquireRetentionAutoCleanupLock();
    if (!lockAcquired) {
      return;
    }

    // Re-check after acquiring lock in case another instance already finished.
    const latestState: any = await kv.get(RETENTION_AUTO_CLEANUP_STATE_KEY);
    if (latestState?.lastRunDate === todayUtc8) {
      return;
    }

    console.log(`[Retention Auto Cleanup] Running daily cleanup for ${todayUtc8} (retention ${retentionDays} days)`);
    const result = await runRetentionCleanup(retentionDays, false);

    await kv.set(RETENTION_AUTO_CLEANUP_STATE_KEY, {
      lastRunAt: new Date().toISOString(),
      lastRunDate: todayUtc8,
      retentionDays,
      deleted: result.summary.deleted,
      checked: result.summary.checked,
      errors: result.summary.errors
    });

    console.log(
      `[Retention Auto Cleanup] Completed: deleted=${result.summary.deleted}, checked=${result.summary.checked}, errors=${result.summary.errors}`
    );
  } catch (e: any) {
    console.error('[Retention Auto Cleanup] Error:', e?.message || e);
  }
}

// Cleanup old data (older than retention period) - manual trigger API
app.post('/make-server-58cb0914/cleanup-old-data', async (c) => {
  console.log('[Data Cleanup] Starting cleanup process...');

  try {
    const body = await c.req.json();
    const { retentionDays, dryRun } = body;
    const result = await runRetentionCleanup(retentionDays || 2190, dryRun === true);

    return c.json({
      success: true,
      ...result
    });
  } catch (e: any) {
    console.error('[Data Cleanup] Fatal error:', e);
    return c.json({
      success: false,
      error: e.message
    }, 500);
  }
});

// Get data retention settings and statistics
app.get('/make-server-58cb0914/retention-info', async (c) => {
  try {
    console.log('[Retention Info] Fetching retention settings...');
    
    // Get retention settings from KV store
    const settings = await kv.get('system:retention_settings');
    const autoState: any = await kv.get(RETENTION_AUTO_CLEANUP_STATE_KEY);
    const defaultRetentionDays = settings?.retentionDays || 2190; // 6 years default
    
    console.log('[Retention Info] Current retention days:', defaultRetentionDays);
    
    // Use keys for accurate date calculation
    const allHistoryRecords = await getByPrefixWithKeys('history:');
    
    const now = new Date();
    const cutoffDate = new Date(now.getTime() - (defaultRetentionDays * 24 * 60 * 60 * 1000));
    
    let totalRecords = 0;
    let oldRecords = 0;
    let oldestDate: Date | null = null;
    let newestDate: Date | null = null;
    
    // Process history keys - key format: history:{sn}:{YYYY-MM-DD}:{username}
    for (const historyRecord of allHistoryRecords) {
      totalRecords++;

      const parts = historyRecord.key.split(':');
      if (parts.length >= 4) {
        const dateStr = parts[2];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          continue;
        }
        const recordDate = new Date(`${dateStr}T00:00:00.000Z`);
        if (Number.isNaN(recordDate.getTime())) {
          continue;
        }

        if (recordDate < cutoffDate) {
          oldRecords++;
        }

        if (!oldestDate || recordDate < oldestDate) {
          oldestDate = recordDate;
        }
        if (!newestDate || recordDate > newestDate) {
          newestDate = recordDate;
        }
      }
    }
    
    console.log('[Retention Info] Statistics:', { totalRecords, oldRecords });
    
    return c.json({
      success: true,
      settings: {
        retentionDays: defaultRetentionDays,
        retentionYears: (defaultRetentionDays / 365).toFixed(1),
        cutoffDate: cutoffDate.toISOString()
      },
      autoCleanup: {
        enabled: true,
        lastRunAt: autoState?.lastRunAt || null,
        lastRunDate: autoState?.lastRunDate || null,
        checkIntervalMinutes: RETENTION_AUTO_CLEANUP_INTERVAL_MS / (60 * 1000)
      },
      statistics: {
        totalRecords,
        oldRecords,
        remainingRecords: totalRecords - oldRecords,
        oldestRecord: oldestDate?.toISOString() || null,
        newestRecord: newestDate?.toISOString() || null,
        dataRangeYears: oldestDate && newestDate 
          ? ((newestDate.getTime() - oldestDate.getTime()) / (365 * 24 * 60 * 60 * 1000)).toFixed(1)
          : '0'
      }
    });
  } catch (e: any) {
    console.error('[Retention Info] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

// Update retention settings
app.post('/make-server-58cb0914/retention-settings', async (c) => {
  try {
    const body = await c.req.json();
    const { retentionDays } = body;
    
    if (!retentionDays || retentionDays < 1) {
      return c.json({ error: '保留天數必須大於 0' }, 400);
    }
    
    // Warn if retention is less than 1 year
    if (retentionDays < 365) {
      console.warn(`[Retention Settings] Warning: Short retention period set: ${retentionDays} days`);
    }
    
    await kv.set('system:retention_settings', {
      retentionDays,
      retentionYears: (retentionDays / 365).toFixed(1),
      updatedAt: new Date().toISOString()
    });
    
    console.log(`[Retention Settings] Updated retention period to ${retentionDays} days (${(retentionDays / 365).toFixed(1)} years)`);
    
    return c.json({
      success: true,
      settings: {
        retentionDays,
        retentionYears: (retentionDays / 365).toFixed(1)
      }
    });
  } catch (e: any) {
    console.error('[Retention Settings] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

// ==================== Login Time Management ====================
// Record user login - Store all login records in a single row per user
app.post('/make-server-58cb0914/login-record', async (c) => {
  try {
    const accessToken = c.req.header('Authorization')?.split(' ')[1];
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_ANON_KEY') ?? ""
    );

    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!user || error) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const body = await c.req.json();
    const { userAgent, ipAddress } = body;

    const loginTime = new Date().toISOString();
    const sessionId = crypto.randomUUID();

    // Get existing login history for this user
    const existingHistory = await kv.get(`user_login_history:${user.id}`) || {
      userId: user.id,
      email: user.email,
      username: user.user_metadata?.username || user.email?.split('@')[0] || 'Unknown',
      loginRecords: []
    };

    // Add new login record to the array
    existingHistory.loginRecords.push({
      sessionId,
      loginTime,
      logoutTime: null,
      duration: null,
      userAgent: userAgent || 'Unknown',
      ipAddress: ipAddress || 'Unknown',
      status: 'active'
    });

    // Save back to KV store (single row per user)
    await kv.set(`user_login_history:${user.id}`, existingHistory);
    
    // Also save current session for quick access
    await kv.set(`active_session:${user.id}`, {
      sessionId,
      loginTime,
      lastActive: loginTime
    });

    console.log(`[Login Record] User ${user.email} logged in at ${loginTime}`);

    return c.json({
      success: true,
      sessionId,
      loginTime
    });
  } catch (e: any) {
    console.error('[Login Record] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

// Update last active time (heartbeat)
app.post('/make-server-58cb0914/update-activity', async (c) => {
  try {
    const accessToken = c.req.header('Authorization')?.split(' ')[1];
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_ANON_KEY') ?? ""
    );

    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!user || error) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const body = await c.req.json();
    const { sessionId } = body;

    if (!sessionId) {
      return c.json({ error: 'Session ID required' }, 400);
    }

    const now = new Date().toISOString();

    // Update active session last active time
    const activeSession = await kv.get(`active_session:${user.id}`);
    if (activeSession && activeSession.sessionId === sessionId) {
      await kv.set(`active_session:${user.id}`, {
        ...activeSession,
        lastActive: now
      });
    }

    return c.json({ success: true, lastActive: now });
  } catch (e: any) {
    console.error('[Update Activity] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

// Record user logout
app.post('/make-server-58cb0914/logout-record', async (c) => {
  try {
    const accessToken = c.req.header('Authorization')?.split(' ')[1];
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_ANON_KEY') ?? ""
    );

    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!user || error) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const body = await c.req.json();
    const { sessionId } = body;

    if (!sessionId) {
      return c.json({ error: 'Session ID required' }, 400);
    }

    const logoutTime = new Date().toISOString();

    // Get user's login history
    const userHistory = await kv.get(`user_login_history:${user.id}`);
    if (userHistory) {
      // Find the session and update it
      const sessionIndex = userHistory.loginRecords.findIndex((r: any) => r.sessionId === sessionId);
      if (sessionIndex !== -1) {
        const session = userHistory.loginRecords[sessionIndex];
        const loginTimeMs = new Date(session.loginTime).getTime();
        const logoutTimeMs = new Date(logoutTime).getTime();
        const durationMs = logoutTimeMs - loginTimeMs;
        const durationMinutes = Math.round(durationMs / 1000 / 60);

        // Update session
        userHistory.loginRecords[sessionIndex] = {
          ...session,
          logoutTime,
          duration: durationMinutes,
          status: 'completed'
        };

        // Save back to KV store
        await kv.set(`user_login_history:${user.id}`, userHistory);

        // Remove active session
        await kv.del(`active_session:${user.id}`);

        console.log(`[Logout Record] User ${user.email} logged out. Duration: ${durationMinutes} minutes`);

        return c.json({
          success: true,
          logoutTime,
          duration: durationMinutes
        });
      }
    }
    
    return c.json({ error: 'Session not found' }, 404);
  } catch (e: any) {
    console.error('[Logout Record] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

// Get all users' login history (each user = one row)
app.get('/make-server-58cb0914/user-login-histories', async (c) => {
  try {
    const accessToken = c.req.header('Authorization')?.split(' ')[1];
    if (!accessToken) {
      console.log('[Get User Login Histories] No access token provided');
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_ANON_KEY') ?? ""
    );

    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!user || error) {
      console.log('[Get User Login Histories] User auth failed:', error?.message);
      return c.json({ error: 'Unauthorized' }, 401);
    }

    console.log('[Get User Login Histories] Fetching login histories for authenticated user:', user.email);

    // Get all user login histories
    const allHistories = await kv.getByPrefix('user_login_history:');
    
    console.log('[Get User Login Histories] Found histories count:', allHistories?.length || 0);
    
    // Handle empty histories
    if (!allHistories || allHistories.length === 0) {
      console.log('[Get User Login Histories] No login histories found');
      return c.json({
        success: true,
        users: [],
        total: 0
      });
    }
    
    // Calculate statistics for each user
    // Note: getByPrefix returns array of values directly (not wrapped in {value: ...})
    const usersWithStats = allHistories
      .filter(history => history != null && typeof history === 'object') // Filter out invalid entries
      .map(history => {
        console.log('[Get User Login Histories] Processing user:', history.email, 'Records:', history.loginRecords?.length || 0);
        
        const loginRecords = history.loginRecords || [];
        
        // Calculate stats
        const totalLogins = loginRecords.length;
        const activeLogins = loginRecords.filter((r: any) => r.status === 'active').length;
        const completedLogins = loginRecords.filter((r: any) => r.status === 'completed').length;
        
        const totalMinutes = loginRecords
          .filter((r: any) => r.duration !== null)
          .reduce((sum: number, r: any) => sum + (r.duration || 0), 0);
        
        const lastLogin = loginRecords.length > 0 
          ? loginRecords[loginRecords.length - 1].loginTime 
          : null;
        
        return {
          userId: history.userId,
          email: history.email,
          username: history.username,
          totalLogins,
          activeLogins,
          completedLogins,
          totalMinutes,
          totalHours: Math.round(totalMinutes / 60 * 10) / 10,
          lastLogin,
          loginRecords: loginRecords.sort((a: any, b: any) => 
            new Date(b.loginTime).getTime() - new Date(a.loginTime).getTime()
          )
        };
      });

    // Sort by last login time (most recent first)
    usersWithStats.sort((a, b) => {
      if (!a.lastLogin) return 1;
      if (!b.lastLogin) return -1;
      return new Date(b.lastLogin).getTime() - new Date(a.lastLogin).getTime();
    });

    console.log('[Get User Login Histories] Returning users count:', usersWithStats.length);

    return c.json({
      success: true,
      users: usersWithStats,
      total: usersWithStats.length
    });
  } catch (e: any) {
    console.error('[Get User Login Histories] Error:', e);
    return c.json({ error: e.message || 'Internal server error' }, 500);
  }
});

// Get login statistics (overall)
app.get('/make-server-58cb0914/login-statistics', async (c) => {
  try {
    const accessToken = c.req.header('Authorization')?.split(' ')[1];
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_ANON_KEY') ?? ""
    );

    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!user || error) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    // Get all user login histories
    const allHistories = await kv.getByPrefix('user_login_history:');
    
    let totalSessions = 0;
    let completedSessions = 0;
    let activeSessions = 0;
    let totalMinutes = 0;

    allHistories.forEach(h => {
      const loginRecords = h.value.loginRecords || [];
      totalSessions += loginRecords.length;
      completedSessions += loginRecords.filter((r: any) => r.status === 'completed').length;
      activeSessions += loginRecords.filter((r: any) => r.status === 'active').length;
      
      loginRecords.forEach((r: any) => {
        if (r.duration) {
          totalMinutes += r.duration;
        }
      });
    });

    const avgDuration = completedSessions > 0 ? Math.round(totalMinutes / completedSessions) : 0;

    return c.json({
      success: true,
      statistics: {
        totalSessions,
        completedSessions,
        activeSessions,
        totalMinutes,
        totalHours: Math.round(totalMinutes / 60 * 10) / 10,
        avgDuration,
        uniqueUsers: allHistories.length
      }
    });
  } catch (e: any) {
    console.error('[Get Login Statistics] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

// Delete user's login history (when deleting user account)
app.delete('/make-server-58cb0914/user-login-history/:userId', async (c) => {
  try {
    const accessToken = c.req.header('Authorization')?.split(' ')[1];
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_ANON_KEY') ?? ""
    );

    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!user || error) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const userId = c.req.param('userId');
    if (!userId) {
      return c.json({ error: 'User ID required' }, 400);
    }

    // Delete the single row for this user
    await kv.del(`user_login_history:${userId}`);
    await kv.del(`active_session:${userId}`);

    console.log(`[Delete User Login History] Deleted login history for user ${userId}`);

    return c.json({
      success: true,
      message: 'User login history deleted'
    });
  } catch (e: any) {
    console.error('[Delete User Login History] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

// Cleanup old login records (remove records older than X days from each user's history)
app.post('/make-server-58cb0914/cleanup-login-records', async (c) => {
  try {
    const accessToken = c.req.header('Authorization')?.split(' ')[1];
    if (!accessToken) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? "",
      Deno.env.get('SUPABASE_ANON_KEY') ?? ""
    );

    const { data: { user }, error } = await supabase.auth.getUser(accessToken);
    if (!user || error) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const body = await c.req.json();
    const { daysToKeep } = body;

    const keepDays = daysToKeep || 90;
    const cutoffDate = new Date(Date.now() - (keepDays * 24 * 60 * 60 * 1000));

    // Get all user histories
    const allHistories = await kv.getByPrefix('user_login_history:');
    
    let totalDeletedRecords = 0;

    for (const history of allHistories) {
      const userHistory = history.value;
      const originalCount = userHistory.loginRecords.length;

      // Filter out old records
      userHistory.loginRecords = userHistory.loginRecords.filter((record: any) => {
        const loginTime = new Date(record.loginTime);
        return loginTime >= cutoffDate;
      });

      const newCount = userHistory.loginRecords.length;
      const deletedCount = originalCount - newCount;
      totalDeletedRecords += deletedCount;

      // Save back if records were deleted
      if (deletedCount > 0) {
        await kv.set(history.key, userHistory);
      }
    }

    console.log(`[Cleanup Login Records] Deleted ${totalDeletedRecords} records older than ${keepDays} days`);

    return c.json({
      success: true,
      deletedCount: totalDeletedRecords,
      keepDays
    });
  } catch (e: any) {
    console.error('[Cleanup Login Records] Error:', e);
    return c.json({ error: e.message }, 500);
  }
});

Deno.serve(app.fetch);
