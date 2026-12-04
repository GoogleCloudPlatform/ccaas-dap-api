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

import {after, before, beforeEach, describe, it} from 'node:test';
import assert from 'node:assert/strict';
import functions from '@google-cloud/functions-framework';
import {getTestServer} from '@google-cloud/functions-framework/testing';
import supertest from 'supertest';

const API_KEY = 'current-test-api-key';
const API_KEY_PREVIOUS = 'previous-test-api-key';
const PHONE = '+15555550123';
const EMAIL = 'caller@example.com';

let createHandler;
let maskPersonalData;

// Captures everything written to console.log / console.error.
const logged = [];
const originalLog = console.log;
const originalError = console.error;

before(async () => {
  // Configuration is read when the module loads, so set it before importing.
  process.env.API_KEY = API_KEY;
  process.env.API_KEY_PREVIOUS = API_KEY_PREVIOUS;
  process.env.DEBUG = 'true';
  console.log = (...args) => logged.push(args.join(' '));
  console.error = (...args) => logged.push(args.join(' '));
  ({createHandler, maskPersonalData} = await import('./index.mjs'));
});

after(() => {
  console.log = originalLog;
  console.error = originalError;
});

beforeEach(() => {
  logged.length = 0;
});

describe('doRequest', () => {
  const server = () => getTestServer('doRequest');

  it('returns dap_route for a valid POST request', async () => {
    const res = await supertest(server())
        .post('/')
        .set('X-Api-Key', API_KEY)
        .send({phone_number: PHONE});
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {dap_route: true});
  });

  it('accepts the previous key during rotation', async () => {
    const res = await supertest(server())
        .post('/')
        .set('X-Api-Key', API_KEY_PREVIOUS)
        .send({});
    assert.equal(res.status, 200);
  });

  it('rejects a POST request without an API key', async () => {
    const res = await supertest(server()).post('/').send({});
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, {message: 'ERROR: Unauthorized'});
  });

  it('rejects a POST request with an empty API key', async () => {
    const res = await supertest(server()).post('/').set('X-Api-Key', '');
    assert.equal(res.status, 401);
  });

  it('rejects a POST request with the wrong API key', async () => {
    const res = await supertest(server())
        .post('/')
        .set('X-Api-Key', 'wrong-key')
        .send({});
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, {message: 'ERROR: Unauthorized'});
  });

  it('returns 405 with an Allow header for non-POST requests', async () => {
    const res = await supertest(server()).get('/');
    assert.equal(res.status, 405);
    assert.equal(res.headers.allow, 'POST');
  });

  it('never logs API keys or raw personal data', async () => {
    await supertest(server())
        .post('/')
        .set('X-Api-Key', API_KEY)
        .send({phone_number: PHONE, email: EMAIL});
    await supertest(server()).post('/').set('X-Api-Key', 'wrong-key');
    const output = logged.join('\n');
    assert.ok(output.length > 0, 'expected debug logs to be written');
    for (const secret of [API_KEY, 'wrong-key', PHONE, EMAIL]) {
      assert.ok(!output.includes(secret), `log output contains ${secret}`);
    }
  });

  it('writes structured JSON logs with a severity', async () => {
    await supertest(server()).post('/').set('X-Api-Key', 'wrong-key');
    const entry = JSON.parse(logged.at(-1));
    assert.equal(entry.severity, 'WARNING');
    assert.match(entry.message, /mismatch/);
  });
});

describe('when no API key is configured', () => {
  before(() => {
    functions.http('noKey', createHandler({apiKeys: ['', undefined]}));
  });

  for (const key of [undefined, '']) {
    it(`fails closed for X-Api-Key=${JSON.stringify(key)}`, async () => {
      const req = supertest(getTestServer('noKey')).post('/');
      if (key !== undefined) req.set('X-Api-Key', key);
      const res = await req;
      assert.equal(res.status, 500);
    });
  }
});

describe('maskPersonalData', () => {
  it('masks phone numbers and emails, keeps other values', () => {
    assert.deepEqual(
        maskPersonalData({
          phone: PHONE,
          nested: [{email: EMAIL}],
          number: 15555550123,
          lang: 'en',
          count: 3,
        }),
        {
          phone: '***0123',
          nested: [{email: '***@example.com'}],
          number: '***0123',
          lang: 'en',
          count: 3,
        });
  });
});
