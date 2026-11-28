const feedbackModes = new Set(['completion', 'score', 'correctness', 'answers', 'explanations']);
const defaultFeedback = { onSubmit: 'score', afterDeadline: 'score', deadline: null };
const feedbackEncoding = new TextEncoder();

function validFeedback(policy) {
  return Boolean(policy && feedbackModes.has(policy.onSubmit) && feedbackModes.has(policy.afterDeadline) &&
    (policy.deadline === null || (Number.isSafeInteger(policy.deadline) && policy.deadline >= 0 &&
      policy.deadline <= 8640000000000000)));
}
async function examLinkKey(env) {
  const hex = env.EXAM_LINK_SECRET;
  if (!/^[a-f0-9]{64}$/.test(hex ?? '')) throw Error('Exam link configuration unavailable');
  const bytes = Uint8Array.from(hex.match(/../g), pair => Number.parseInt(pair, 16));
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
function linkCipherParams(id, iv) {
  return { name: 'AES-GCM', iv, additionalData: feedbackEncoding.encode('exam-feedback:v1:' + id) };
}
async function sealFeedback(env, id, feedback) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(linkCipherParams(id, iv), await examLinkKey(env),
    feedbackEncoding.encode(JSON.stringify(feedback)));
  return base64url(new Uint8Array([...iv, ...new Uint8Array(ciphertext)]));
}
async function protectedFeedback(request, env, id, expected) {
  if (!expected) return defaultFeedback;
  const token = request.headers.get('X-Exam-Link') ?? '';
  if (!/^[A-Za-z0-9_-]{40,400}$/.test(token)) return null;
  const key = await examLinkKey(env);
  try {
    const bytes = Uint8Array.from(atob(token.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    const plain = await crypto.subtle.decrypt(linkCipherParams(id, bytes.subarray(0, 12)), key, bytes.subarray(12));
    const policy = JSON.parse(new TextDecoder().decode(plain));
    if (!validFeedback(policy) || policy.onSubmit !== expected.onSubmit ||
        policy.afterDeadline !== expected.afterDeadline || policy.deadline !== expected.deadline) return null;
    return policy;
  } catch { return null; }
}
function studentFeedback(exam, row, policy, now) {
  const expired = policy.deadline != null && now >= policy.deadline;
  const mode = expired ? policy.afterDeadline : policy.onSubmit;
  const result = { reason: row.reason, mode, nextChange: !expired && policy.deadline != null &&
    policy.onSubmit !== policy.afterDeadline ? policy.deadline : null, now };
  if (mode === 'completion') return result;
  result.score = row.score;
  result.total = flatQuestions(exam).length;
  if (mode === 'score') return result;
  const graded = flatQuestions({ sections: reviewSections(exam, JSON.parse(row.answers)) });
  result.questions = graded.map(question => {
    const { status, response, correctAnswer, explanation } = question.review;
    const detail = { prompt: question.prompt, status };
    if (mode === 'answers' || mode === 'explanations') {
      detail.response = response;
      detail.correctAnswer = correctAnswer;
    }
    if (mode === 'explanations' && explanation) detail.explanation = explanation;
    return detail;
  });
  return result;
}
