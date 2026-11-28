const firestoreProject = 'my-homework-5df35';
const firebaseEncoding = new TextEncoder();
const firestoreRoot = 'projects/' + firestoreProject + '/databases/(default)/documents';
const firestoreBase = 'https://firestore.googleapis.com/v1/' + firestoreRoot;
let accessToken;
let credentialsSource;

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
async function exchangeFirebaseToken(source) {
  const credential = JSON.parse(source);
  if (credential.project_id !== firestoreProject || !credential.client_email || !credential.private_key) {
    throw Error('Firestore service account configuration is invalid');
  }
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: credential.client_email, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  };
  const unsigned = base64url(firebaseEncoding.encode('{"alg":"RS256","typ":"JWT"}')) + '.' +
    base64url(firebaseEncoding.encode(JSON.stringify(claims)));
  const keyBytes = Uint8Array.from(atob(credential.private_key.replace(/-----[^-]+-----|\s/g, '')), char => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, firebaseEncoding.encode(unsigned));
  const response = await fetch(claims.aud, { method: 'POST', body: new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: unsigned + '.' + base64url(new Uint8Array(signature))
  }) });
  if (!response.ok) throw Error('Firestore token exchange HTTP ' + response.status);
  const result = await response.json();
  return { token: result.access_token, expires: Date.now() + (result.expires_in - 60) * 1000 };
}
async function firestoreToken(source) {
  if (credentialsSource !== source) {
    credentialsSource = source;
    accessToken = undefined;
  }
  if (!accessToken || accessToken.expires <= Date.now()) accessToken = await exchangeFirebaseToken(source);
  return accessToken.token;
}
async function firestore(env, path, payload, method = payload ? 'POST' : 'GET') {
  const response = await fetch(firestoreBase + path, {
    method, headers: { Authorization: 'Bearer ' + await firestoreToken(env.FIREBASE_SERVICE_ACCOUNT),
      ...(payload && { 'Content-Type': 'application/json' }) },
    body: payload ? JSON.stringify(payload) : undefined
  });
  if (response.status === 401) accessToken = undefined;
  return response;
}
const fieldString = value => ({ stringValue: String(value) });
const fieldInt = value => ({ integerValue: String(value) });
const resultCollection = id => 'exam_results_' + id;
const guardPath = id => '/exam_result_state/' + id;

async function mirrorFirebaseAttempt(env, examId, token, row, total) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return;
  const path = guardPath(examId);
  for (let i = 0; i < 5; i++) {
    const state = await firestore(env, path);
    if (!state.ok && state.status !== 404) throw Error('Firestore result state HTTP ' + state.status);
    const guard = state.ok ? await state.json() : null;
    if (guard?.fields?.closed?.booleanValue) throw Error('Firestore exam collection is closed');
    const reply = await firestore(env, ':commit', { writes: [
      {
        update: { name: firestoreRoot + path, fields: { closed: { booleanValue: false } } },
        currentDocument: guard ? { updateTime: guard.updateTime } : { exists: false }
      },
      { update: { name: firestoreRoot + '/' + resultCollection(examId) + '/' + token, fields: {
        examId: fieldString(examId), student: fieldString(row.student),
        studentKey: fieldString(row.name_key), started: fieldInt(row.started), finished: fieldInt(row.finished),
        reason: fieldString(row.reason), score: fieldInt(row.score), total: fieldInt(total),
        answers: fieldString(row.answers)
      } } }
    ] });
    if (reply.ok) return;
    if (![409, 400, 412].includes(reply.status)) throw Error('Firestore write HTTP ' + reply.status);
    const failure = (await reply.json()).error?.status;
    if (!['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS'].includes(failure)) throw Error('Firestore write precondition failed');
    await new Promise(resolve => setTimeout(resolve, 25 * (i + 1)));
  }
  throw Error('Firestore result collection is busy');
}
async function deleteFirebaseResults(env, id) {
  const lock = await firestore(env, guardPath(id), { fields: { closed: { booleanValue: true } } }, 'PATCH');
  if (!lock.ok) throw Error('Firestore deletion lock HTTP ' + lock.status);
  let removed = 0;
  for (;;) {
    const response = await firestore(env, '/' + resultCollection(id) + '?pageSize=200&mask.fieldPaths=examId');
    if (!response.ok) throw Error('Firestore list HTTP ' + response.status);
    const documents = (await response.json()).documents ?? [];
    if (!documents.length) return removed;
    const result = await firestore(env, ':commit', { writes: documents.map(document => ({ delete: document.name })) });
    if (!result.ok) throw Error('Firestore batch deletion HTTP ' + result.status);
    removed += documents.length;
  }
}
