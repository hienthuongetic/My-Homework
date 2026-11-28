export function d1Rest(env, send = fetch) {
  const account = env.CLOUDFLARE_ACCOUNT_ID;
  const database = env.CLOUDFLARE_D1_DATABASE_ID;
  const token = env.CLOUDFLARE_D1_API_TOKEN;

  async function execute(payload) {
    if (!/^[a-f0-9]{32}$/i.test(account ?? '') || !/^[a-f0-9-]{36}$/i.test(database ?? '') || !token) {
      throw new Error('Chưa cấu hình cơ sở dữ liệu D1 cho Netlify.');
    }
    const url = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/d1/database/' + database + '/query';
    const response = await send(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('D1 trả lỗi HTTP ' + response.status + '.');
    const envelope = await response.json();
    if (!envelope.success || !Array.isArray(envelope.result) || !envelope.result.length ||
        envelope.result.some(result => !result.success)) throw new Error('Không thực hiện được truy vấn D1.');
    return envelope.result;
  }

  function prepare(sql, params = []) {
    const statement = { sql, params };
    const query = async () => (await execute(statement))[0];
    return {
      statement,
      bind: (...values) => prepare(sql, values),
      all: query,
      run: query,
      first: async () => (await query()).results?.[0] ?? null
    };
  }
  return {
    prepare,
    batch: statements => execute({ batch: statements.map(prepared => prepared.statement) })
  };
}
