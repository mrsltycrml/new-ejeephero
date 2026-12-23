import {test} from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore Worker source is shipped directly as ESM.
import worker from '../cloudflare/worker.mjs';
test('asset gateway returns R2 JSON and genuine missing-file errors, never the app HTML',async()=>{
  const env={EJEEPHERO_STATIC:{get:async(key:string)=>key==='transit/test.json'?{body:'{"ok":true}',httpEtag:'"one"',writeHttpMetadata:(h:Headers)=>h.set('Content-Type','application/json')}:null},ASSETS:{fetch:async()=>new Response('<html>app</html>',{headers:{'Content-Type':'text/html'}})}};
  const found=await worker.fetch(new Request('https://app.example/transit/test.json'),env);
  assert.equal(found.status,200);assert.equal(found.headers.get('content-type'),'application/json');
  assert.deepEqual(await found.json(),{ok:true});
  const missing=await worker.fetch(new Request('https://app.example/releases/missing.apk'),env);
  assert.equal(missing.status,404);
  const published = { ...env, ANDROID_RELEASE_TAG: 'android-v1.0.0-6' };
  for (const method of ['GET', 'HEAD']) {
    const download = await worker.fetch(new Request('https://app.example/releases/ejeephero-latest.apk', { method }), published);
    assert.equal(download.status, 302);
    assert.equal(download.headers.get('location'), 'https://github.com/mrsltycrml/new-ejeephero/releases/download/android-v1.0.0-6/eSAKAY.apk');
    assert.equal(download.headers.get('cache-control'), 'no-store');
  }
  const method=await worker.fetch(new Request('https://app.example/transit/test.json',{method:'POST'}),env);
  assert.equal(method.status,405);
  const page=await worker.fetch(new Request('https://app.example/'),env);
  assert.equal(page.headers.get('cache-control'),'no-cache');
  assert.equal(page.headers.get('x-content-type-options'),'nosniff');
  assert.equal(page.headers.get('strict-transport-security'),'max-age=31536000; includeSubDomains');
  const csp=page.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("worker-src 'self' blob:"));
  assert.ok(!csp.includes('openweathermap.org'), 'Browser CSP should not expose direct OpenWeather requests');

  const weatherBadMethod=await worker.fetch(new Request('https://app.example/api/weather',{method:'POST'}),env);
  assert.equal(weatherBadMethod.status,405);
  const weatherMissingKey=await worker.fetch(new Request('https://app.example/api/weather'),env);
  assert.equal(weatherMissingKey.status,503);

  const geoBadMethod=await worker.fetch(new Request('https://app.example/api/reverse-geocode?lat=14.5655&lon=121.0266',{method:'POST'}),env);
  assert.equal(geoBadMethod.status,405);
  const geoOutOfBounds=await worker.fetch(new Request('https://app.example/api/reverse-geocode?lat=0&lon=0'),env);
  assert.equal(geoOutOfBounds.status,400);
  const geoMissing=await worker.fetch(new Request('https://app.example/api/reverse-geocode'),env);
  assert.equal(geoMissing.status,400);

  const assetEnv={EJEEPHERO_STATIC:env.EJEEPHERO_STATIC,ASSETS:{fetch:async()=>new Response('console.log(1)',{headers:{'Content-Type':'application/javascript'}})}};
  const jsAsset=await worker.fetch(new Request('https://app.example/_expo/static/js/web/entry-abc123.js'),assetEnv);
  assert.equal(jsAsset.headers.get('cache-control'),'public, max-age=31536000, immutable');
});
