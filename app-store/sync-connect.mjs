import assert from 'node:assert/strict';
import {createHash, createPrivateKey, sign} from 'node:crypto';
import {existsSync, readFileSync, readdirSync} from 'node:fs';

const appId = '6823890365';
const origin = 'https://api.appstoreconnect.apple.com';
const key = createPrivateKey(process.env.ASC_KEY.trim());
const directory = new URL('./', import.meta.url);
const draft = JSON.parse(readFileSync(new URL('metadata.tr.json', directory), 'utf8'));
const reviewBuildFile = new URL('review-build.txt', directory);
const reviewBuild = existsSync(reviewBuildFile) ? readFileSync(reviewBuildFile, 'utf8').trim() : draft.baseBuild;
assert.match(reviewBuild, /^\d+\.\d+$/, 'Invalid App Store draft build number');
const editable = new Set(['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY']);
const base64url = value => Buffer.from(JSON.stringify(value)).toString('base64url');

let authHeader, renewAt = 0;
function authorization() {
  const now = Math.floor(Date.now() / 1000);
  if (now < renewAt) return authHeader;
  const unsigned = base64url({alg: 'ES256', kid: process.env.ASC_KEY_ID.trim(), typ: 'JWT'}) + '.' +
    base64url({iss: process.env.ASC_ISSUER.trim(), iat: now - 10, exp: now + 240, aud: 'appstoreconnect-v1'});
  const token = unsigned + '.' + sign('sha256', Buffer.from(unsigned), {key, dsaEncoding: 'ieee-p1363'}).toString('base64url');
  if (process.env.GITHUB_ACTIONS) console.log('::add-mask::' + token);
  authHeader = 'Bearer ' + token;
  renewAt = now + 180;
  return authHeader;
}

async function api(path, method = 'GET', data) {
  const url = new URL(path, origin);
  assert.equal(url.origin, origin);
  const response = await fetch(url, {
    method, headers: {Authorization: authorization(), 'Content-Type': 'application/json'},
    body: data === undefined ? undefined : JSON.stringify({data}),
    redirect: 'error', signal: AbortSignal.timeout(35000),
  });
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(`Apple API ${method} ${url.pathname} HTTP ${response.status} ` +
      JSON.stringify(result.errors?.map(({code,title,detail}) => ({code,title,detail}))));
    error.status = response.status;
    throw error;
  }
  return result;
}

async function list(path) {
  const items = [];
  while (path) {
    const page = await api(path);
    items.push(...page.data);
    path = page.links?.next;
  }
  return items;
}

async function optional(path) {
  try { return (await api(path)).data; }
  catch (error) { if (error.status === 404) return null; throw error; }
}

const update = (path, record, attributes) => api(path + record.id, 'PATCH', {
  type: record.type, id: record.id, attributes,
});

async function saveProduct(version, localization, app) {
  assert(draft.name.length <= 30 && draft.subtitle.length <= 30 && Buffer.byteLength(draft.keywords) <= 100);
  assert(draft.promotionalText.length <= 170 && draft.description.length <= 4000);
  const versionPath = '/v1/appStoreVersionLocalizations/';
  const info = (await list(`/v1/apps/${appId}/appInfos`)).find(row => editable.has(row.attributes.appStoreState ?? row.attributes.state));
  assert(info, 'Editable app information missing');
  const localizedInfo = (await list(`/v1/appInfos/${info.id}/appInfoLocalizations`)).find(row => row.attributes.locale === draft.locale);
  assert.equal(localizedInfo?.attributes.name, draft.name, 'Unexpected localized app name');
  const infoPath = '/v1/appInfoLocalizations/';
  const attributes = Object.fromEntries(['description', 'keywords', 'promotionalText', 'supportUrl', 'marketingUrl'].map(field => [field, draft[field]]));
  await update(versionPath, localization, attributes);
  const infoAttributes = {subtitle: draft.subtitle, privacyPolicyUrl: draft.privacyPolicyUrl};
  await update(infoPath, localizedInfo, infoAttributes);
  const notices = [];
  try {
    await update(versionPath, localization, {whatsNew: draft.whatsNew});
    attributes.whatsNew = draft.whatsNew;
  } catch (error) {
    if (![400, 409, 422].includes(error.status) || !/whatsNew|WHAT.?S.?NEW|version/i.test(error.message)) throw error;
    notices.push(error.message);
  }
  const review = (await api(`/v1/appStoreVersions/${version.id}/appStoreReviewDetail`)).data;
  await update('/v1/appStoreReviewDetails/', review, {notes: draft.reviewNotes, demoAccountRequired: false});

  let build = await optional(`/v1/appStoreVersions/${version.id}/build`);
  if (build?.attributes?.version !== reviewBuild) {
    const expected = await api(`/v1/builds?filter[app]=${appId}&filter[version]=${encodeURIComponent(reviewBuild)}&include=preReleaseVersion&limit=10`);
    const candidate = expected.data.find(row => row.attributes.processingState === 'VALID' && !row.attributes.expired &&
      expected.included?.some(train => train.id === row.relationships?.preReleaseVersion?.data?.id &&
        train.attributes.version === draft.version && train.attributes.platform === 'IOS'));
    assert(candidate, 'Expected processed iOS build missing');
    assert(!build || Date.parse(candidate.attributes.uploadedDate) >= Date.parse(build.attributes.uploadedDate), 'Refusing to attach an older build');
    await api(`/v1/appStoreVersions/${version.id}/relationships/build`, 'PATCH', {type: 'builds', id: candidate.id});
    build = await optional(`/v1/appStoreVersions/${version.id}/build`);
  }
  assert.equal(build?.attributes.version, reviewBuild);
  const [saved, shared, reviewed, age, category] = await Promise.all([
    api(versionPath + localization.id), api(infoPath + localizedInfo.id), api('/v1/appStoreReviewDetails/' + review.id),
    api(`/v1/appInfos/${info.id}/ageRatingDeclaration`), api(`/v1/appInfos/${info.id}/primaryCategory`),
  ]);
  for (const [k, value] of Object.entries(attributes)) assert.equal(saved.data.attributes[k], value, 'Store text readback: ' + k);
  for (const [k, value] of Object.entries(infoAttributes)) assert.equal(shared.data.attributes[k], value, 'App information readback: ' + k);
  assert.equal(reviewed.data.attributes.notes, draft.reviewNotes);
  assert.equal(reviewed.data.attributes.demoAccountRequired, false);
  console.log('STORE_DRAFT_VERIFIED ' + JSON.stringify({
    version: draft.version, locale: draft.locale, build: build.attributes.version,
    state: version.attributes.appStoreState ?? version.attributes.state,
    fields: [...Object.keys(attributes), ...Object.keys(infoAttributes), 'reviewNotes', 'demoAccountRequired', 'build'],
    reviewContactComplete: ['contactFirstName','contactLastName','contactPhone','contactEmail'].every(k => Boolean(reviewed.data.attributes[k])),
    contentRights: app.attributes.contentRightsDeclaration,
    category: category.data?.id, age: age.data?.attributes, notices,
  }));
}

const deviceConfigs = {
  iphone: {folder: 'iPhone-6.9', display: 'APP_IPHONE_67'},
  ipad: {folder: 'iPad-13', display: 'APP_IPAD_PRO_3GEN_129'},
};

async function saveMedia(localization, device) {
  const {folder, display} = deviceConfigs[device];
  const source = new URL('screenshots/333.1/' + folder + '/', directory);
  const files = readdirSync(source).filter(name => /^0[1-4]-.*\.jpg$/.test(name)).sort();
  assert.equal(files.length, 4);
  const path = `/v1/appStoreVersionLocalizations/${localization.id}/appScreenshotSets`;
  let set = (await list(path)).find(row => row.attributes.screenshotDisplayType === display);
  if (!set) set = (await api('/v1/appScreenshotSets', 'POST', {
    type: 'appScreenshotSets', attributes: {screenshotDisplayType: display},
    relationships: {appStoreVersionLocalization: {data: {type: localization.type, id: localization.id}}},
  })).data;
  const memberPath = `/v1/appScreenshotSets/${set.id}/appScreenshots`;
  const existing = await list(memberPath);
  const requested = files.map(file => {
    const bytes = readFileSync(new URL(file, source));
    return {bytes, name: `prime-333-${device}-${file}`, checksum: createHash('md5').update(bytes).digest('hex')};
  });
  const old = existing.filter(item => !requested.some(file => file.name === item.attributes.fileName));
  assert(old.length <= 6, 'Existing media would exceed the Apple limit before the new set is verified');
  const ids = [];
  for (const {bytes, name, checksum} of requested) {
    let item = existing.find(row => row.attributes.fileName === name);
    if (item && (item.attributes.sourceFileChecksum !== checksum || item.attributes.assetDeliveryState?.state === 'FAILED')) {
      await api('/v1/appScreenshots/' + item.id, 'DELETE');
      item = null;
    }
    if (!item) {
      item = (await api('/v1/appScreenshots', 'POST', {
        type: 'appScreenshots', attributes: {fileName: name, fileSize: bytes.length},
        relationships: {appScreenshotSet: {data: {type: set.type, id: set.id}}},
      })).data;
      assert(item.attributes.uploadOperations?.length);
      for (const op of item.attributes.uploadOperations) {
        assert(new URL(op.url).protocol === 'https:');
        const part = await fetch(op.url, {
          method: op.method, headers: Object.fromEntries(op.requestHeaders.map(x => [x.name, x.value])),
          body: bytes.subarray(op.offset, op.offset + op.length), redirect: 'error', signal: AbortSignal.timeout(60000),
        });
        assert(part.ok, 'Apple screenshot asset upload HTTP ' + part.status);
      }
      await update('/v1/appScreenshots/', item, {uploaded: true, sourceFileChecksum: checksum});
    }
    ids.push(item.id);
  }
  for (let attempt = 0; ; attempt++) {
    const images = (await list(memberPath)).filter(row => ids.includes(row.id));
    assert(!images.some(row => row.attributes.assetDeliveryState?.state === 'FAILED'),
      JSON.stringify(images.map(row => ({name: row.attributes.fileName, delivery: row.attributes.assetDeliveryState}))));
    if (images.length === ids.length && images.every(row => row.attributes.assetDeliveryState?.state === 'COMPLETE')) break;
    assert(attempt < 24, 'Apple asset processing still pending; prior screenshots kept');
    await new Promise(resolve => setTimeout(resolve, 7000));
  }
  for (const item of old) await api('/v1/appScreenshots/' + item.id, 'DELETE');
  await api(`/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`, 'PATCH', ids.map(id => ({type: 'appScreenshots', id})));
  const saved = await list(memberPath);
  assert.deepEqual(saved.map(item => item.id), ids, 'Screenshot order readback');
  assert.deepEqual(saved.map(item => item.attributes.sourceFileChecksum), requested.map(file => file.checksum));
  assert(saved.every(item => item.attributes.assetDeliveryState?.state === 'COMPLETE'));
  console.log('STORE_MEDIA_VERIFIED ' + JSON.stringify({device, display, count: saved.length,
    files: saved.map(item => ({name: item.attributes.fileName, state: item.attributes.assetDeliveryState.state}))}));
}

const mode = process.argv[2];
assert(mode === 'product' || Object.hasOwn(deviceConfigs, mode));
const app = (await api('/v1/apps/' + appId)).data;
assert.equal(app.attributes.bundleId, 'com.literaturmasasi.prime');
// Read only aggregate crash diagnostics. Never emit tester fields, raw logs or identifiers.
if (mode === 'product' && reviewBuild === '407.1') {
  try {
    const result = await api('/v1/apps/' + appId + '/betaFeedbackCrashSubmissions?limit=50&include=build&fields[builds]=version&fields[betaFeedbackCrashSubmissions]=build,createdDate');
    const builds = new Set(result.included?.filter(b=>b.attributes.version===reviewBuild).map(b=>b.id));
    const crashes = result.data.filter(c=>builds.has(c.relationships?.build?.data?.id));
    console.log('CRASH_COUNT', crashes.length, 'of', result.data.length);
    for(const c of crashes.slice(0,5)){
      const raw = (await api('/v1/betaFeedbackCrashSubmissions/'+c.id+'/crashLog')).data?.attributes?.logText || '';
      const known = ['EXC_BREAKPOINT','SIGABRT','SIGTRAP','EXC_BAD_ACCESS','EXC_CRASH','EXC_RESOURCE','watchdog','_dispatch_assert_queue_fail','swift_task_checkIsolated','swift_task_reportUnexpectedExecutor','PrimePushDelegate','didReceive','userNotificationCenter','WKWebView','NSInvalidArgumentException','NSInternalInconsistencyException','UNNotification','SwiftUI','libswift_Concurrency','_assertionFailure','objc_exception_throw'];
      console.log('CRASH_SIGNALS',raw.length,known.filter(x=>raw.includes(x)).join(','));
      const thread = raw.match(/Thread \d+ Crashed[^\n]*\n((?:\d+\s+[^\n]+\n){1,14})/);
      for(const line of raw.split('\n').filter(line=>/^\d+\s+[a-zA-Z0-9_.-]+\s+0x/.test(line)&&/UIKitCore|PrimePushDelegate|UserNotifications|Foundation|SwiftUI|WebKit/.test(line)).slice(0,35)){
        console.log('CRASH_FRAME',line.replace(/^.*?0x[0-9a-fA-F]+\s+/,'').replace(/[^a-zA-Z0-9_. +():\[\]-]/g,'').slice(0,170));
      }
      if(thread)console.log('CRASH_MODULES', thread[1].split('\n').map(line=>line.match(/^\d+\s+([a-zA-Z0-9_.-]+)/)?.[1]).join(','));
    }
  }catch(e){console.log('CRASH_QUERY_UNAVAILABLE',e.status||'response');}
}
const version = (await list(`/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=50`)).find(row =>
  row.attributes.versionString === draft.version && editable.has(row.attributes.appStoreState ?? row.attributes.state));
assert(version, 'Expected editable iOS version missing');
const localization = (await list(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)).find(row => row.attributes.locale === draft.locale);
assert(localization, 'Expected Turkish App Store localization missing');
if (mode === 'product') await saveProduct(version, localization, app);
else {
  // Never replace selected screenshots with the retired 333.1 set on unrelated pushes.
  const sets=await list('/v1/appStoreVersionLocalizations/'+localization.id+'/appScreenshotSets');
  for(const set of sets){
    const shots=await list('/v1/appScreenshotSets/'+set.id+'/appScreenshots');
    console.log('MEDIA_INVENTORY',set.attributes.screenshotDisplayType,shots.length,shots.map(s=>s.attributes.fileName).join(','));
  }
  console.log('MEDIA_SOURCES',readdirSync(directory),readdirSync(new URL('screenshots/',directory)),readdirSync(new URL('../.github/workflows/',directory)));
}
