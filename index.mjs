/*
Copyright 2024 Google LLC

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    https://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

import {createHash, timingSafeEqual} from 'node:crypto';
import functions from '@google-cloud/functions-framework';

/*
  Example webhook for the Google CCaaS API Response Direct Access Point (DAP).
  See README.md for full setup instructions.

  Configuration (environment variables):
    API_KEY           (required) Secret API key, injected from Secret Manager.
    API_KEY_PREVIOUS  (optional) Previous API key, accepted during a key
                      rotation so the CCaaS can be updated without downtime.
    DEBUG             (optional) Set to 'true' to log request details. API keys
                      are never logged and personal data is masked.
*/

const UNAUTHORIZED = {message: 'ERROR: Unauthorized'};

/**
 * Writes a structured log entry that Cloud Logging parses into a LogEntry
 * with the given severity.
 * @param {string} severity Cloud Logging severity, e.g. 'INFO' or 'ERROR'.
 * @param {string} message Human-readable message.
 * @param {object} [fields] Additional structured fields.
 */
export function log(severity, message, fields = {}) {
  const entry = JSON.stringify({severity, message, ...fields});
  if (severity === 'ERROR' || severity === 'WARNING') {
    console.error(entry);
  } else {
    console.log(entry);
  }
}

/**
 * Masks personal data (phone numbers, email addresses) in a value so it can be
 * logged safely. Phone numbers keep their last 4 digits; emails keep their
 * domain.
 * @param {*} value Any JSON-compatible value.
 * @return {*} A copy of the value with personal data masked.
 */
export function maskPersonalData(value) {
  if (typeof value === 'string') {
    if (/^[^@\s]+@[^@\s]+$/.test(value)) {
      return `***@${value.split('@')[1]}`;
    }
    const digits = value.replace(/\D/g, '');
    if (digits.length >= 7) {
      return `***${digits.slice(-4)}`;
    }
    return value;
  }
  if (typeof value === 'number' && String(Math.abs(value)).length >= 7) {
    return `***${String(Math.abs(value)).slice(-4)}`;
  }
  if (Array.isArray(value)) {
    return value.map(maskPersonalData);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, maskPersonalData(v)]));
  }
  return value;
}

/**
 * Compares two strings in constant time. Both values are hashed first so the
 * comparison does not leak the length of the expected key.
 * @param {string} provided The value supplied by the caller.
 * @param {string} expected The configured secret.
 * @return {boolean} True if the values are equal.
 */
function safeEqual(provided, expected) {
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Creates the HTTP handler for the DAP webhook.
 * @param {object} config Handler configuration.
 * @param {string[]} config.apiKeys Accepted API keys. Empty values are
 *     ignored; if none remain, every request is rejected (fail closed).
 * @param {boolean} config.debug Whether to log request details.
 * @return {function(object, object): void} An Express-style handler.
 */
export function createHandler({apiKeys, debug}) {
  const keys = apiKeys.filter((key) => typeof key === 'string' && key !== '');

  if (keys.length === 0) {
    log('ERROR', 'API_KEY is not configured; all requests will be rejected');
  }

  return (req, res) => {
    if (req.method !== 'POST') {
      res.set('Allow', 'POST');
      return res.status(405).json({message: 'ERROR: Method Not Allowed'});
    }

    if (keys.length === 0) {
      log('ERROR', 'Rejected request: API_KEY is not configured');
      return res.status(500).json({message: 'ERROR: Server misconfigured'});
    }

    const providedKey = req.get('x-api-key');
    if (typeof providedKey !== 'string' || providedKey === '') {
      log('WARNING', 'Rejected request: X-Api-Key header missing');
      return res.status(401).json(UNAUTHORIZED);
    }

    // Check every key (no short-circuit) so timing doesn't reveal a match.
    const matches = keys.map((key) => safeEqual(providedKey, key));
    if (!matches.includes(true)) {
      log('WARNING', 'Rejected request: X-Api-Key mismatch');
      return res.status(401).json(UNAUTHORIZED);
    }

    if (debug) {
      log('DEBUG', 'DAP request', {
        headers: {...req.headers, 'x-api-key': '[REDACTED]'},
        body: maskPersonalData(req.body),
      });
    }

    // Routing logic goes here. Return one of:
    //   {dap_route: true}   route the session via this direct access point
    //   {menu_id: 79}       route to a specific IVR menu ID
    const response = {dap_route: true};

    if (debug) {
      log('DEBUG', 'DAP response', {response});
    }

    return res.json(response);
  };
}

functions.http('doRequest', createHandler({
  apiKeys: [process.env.API_KEY, process.env.API_KEY_PREVIOUS],
  debug: process.env.DEBUG === 'true',
}));
