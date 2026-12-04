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

import {before, describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {getTestServer} from '@google-cloud/functions-framework/testing';
import supertest from 'supertest';

const TEST_API_KEY = 'test-api-key';

describe('doRequest', () => {
  let server;

  before(async () => {
    // API_KEY is read when the module loads, so set it before importing.
    process.env.API_KEY = TEST_API_KEY;
    // Enable debug logging so the redaction test exercises the log path.
    process.env.DEBUG = 'true';
    await import('./index.mjs');
    server = getTestServer('doRequest');
  });

  it('returns dap_route for a valid POST request', async () => {
    const res = await supertest(server)
        .post('/')
        .set('X-Api-Key', TEST_API_KEY)
        .send({phone_number: '+15555550100'});
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {dap_route: true});
  });

  it('rejects a POST request without an API key', async () => {
    const res = await supertest(server).post('/').send({});
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, {message: 'ERROR: Unauthorized'});
  });

  it('rejects a POST request with the wrong API key', async () => {
    const res = await supertest(server)
        .post('/')
        .set('X-Api-Key', 'wrong-key')
        .send({});
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, {message: 'ERROR: Unauthorized'});
  });

  it('never logs the API key', async () => {
    const logged = [];
    const original = console.log;
    console.log = (...args) => logged.push(JSON.stringify(args));
    try {
      await supertest(server).post('/').set('X-Api-Key', TEST_API_KEY).send({});
    } finally {
      console.log = original;
    }
    assert.ok(logged.every((line) => !line.includes(TEST_API_KEY)));
  });

  it('rejects non-POST requests', async () => {
    const res = await supertest(server).get('/');
    assert.equal(res.status, 401);
    assert.deepEqual(res.body, {message: 'ERROR: Unauthorized'});
  });
});
