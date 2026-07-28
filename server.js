const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const PORT = process.env.PORT || 3000;
const MODEL = 'gpt-5.4-mini';

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function parseBirthDate(value) {
  const trimmed = String(value || '').trim();
  const normalized = trimmed.replace(/[./]/g, '-');
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return `${year.toString().padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseBirthTime(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function getZodiac(dateValue) {
  const date = new Date(dateValue);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const ranges = [
    ['염소자리', [[12, 22], [1, 19]]],
    ['물병자리', [[1, 20], [2, 18]]],
    ['물고기자리', [[2, 19], [3, 20]]],
    ['양자리', [[3, 21], [4, 19]]],
    ['황소자리', [[4, 20], [5, 20]]],
    ['쌍둥이자리', [[5, 21], [6, 21]]],
    ['게자리', [[6, 22], [7, 22]]],
    ['사자자리', [[7, 23], [8, 22]]],
    ['처녀자리', [[8, 23], [9, 22]]],
    ['천칭자리', [[9, 23], [10, 22]]],
    ['전갈자리', [[10, 23], [11, 22]]],
    ['사수자리', [[11, 23], [12, 21]]],
  ];
  for (const [name, pairRanges] of ranges) {
    for (const [m, d] of pairRanges) {
      if (month === m && day <= d) return name;
    }
  }
  return '염소자리';
}

function pickNumbers(count, excluded = new Set()) {
  const pool = Array.from({ length: 45 }, (_, i) => i + 1).filter((n) => !excluded.has(n));
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).sort((a, b) => a - b);
}

async function callOpenAI(payload, apiKey) {
  const zodiac = getZodiac(payload.birthDate);
  const numbers = pickNumbers(6);
  const bonus = pickNumbers(1, new Set(numbers))[0];

  const prompt = [
    '너는 별자리 기반 로또 추천 챗봇이다.',
    `사용자의 생년월일은 ${payload.birthDate}이고 별자리는 ${zodiac}이다.`,
    payload.birthTime ? `출생 시간은 ${payload.birthTime}이다.` : '출생 시간은 제공되지 않았다.',
    payload.nickname ? `호칭은 ${payload.nickname}님이다.` : '호칭은 일반 사용자다.',
    payload.extraContext ? `추가 요청: ${payload.extraContext}` : '추가 요청은 없다.',
    '반드시 한국어로 답하고, 결과는 간단하고 자연스럽게 설명하라.',
    '반환 형식은 JSON 한 개만 사용한다.',
    'JSON 키는 zodiac, numbers, bonus, explanation 이어야 한다.',
    'numbers는 6개의 정수 배열, bonus는 정수 1개, explanation은 3~5문장으로 작성하라.',
    `이미 뽑힌 번호 후보는 ${numbers.join(', ')} 이고 보너스 후보는 ${bonus}이다.`,
    '설명에는 별자리 성향과 번호 배치 이유를 함께 언급하라.',
  ].join('\n');

  const data = await new Promise((resolve, reject) => {
    const req = https.request(
      'https://api.openai.com/v1/responses',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          try {
            resolve({ statusCode: res.statusCode || 0, body: raw ? JSON.parse(raw) : {} });
          } catch (error) {
            reject(error);
          }
        });
      }
    );

    req.on('error', reject);
    req.write(JSON.stringify({
      model: MODEL,
      reasoning: { effort: 'low' },
      input: prompt,
      text: { format: { type: 'json_object' } },
    }));
    req.end();
  });

  if (data.statusCode < 200 || data.statusCode >= 300) {
    throw new Error(data.body?.error?.message || `OpenAI API request failed (${data.statusCode})`);
  }

  const output = data.body.output_text || data.body.output?.[0]?.content?.[0]?.text || '';
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch {
    parsed = null;
  }

  return {
    zodiac,
    numbers: Array.isArray(parsed?.numbers) ? parsed.numbers : numbers,
    bonus: Number.isInteger(parsed?.bonus) ? parsed.bonus : bonus,
    explanation: parsed?.explanation || '별자리 해석을 바탕으로 번호를 추첨했습니다.',
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/api/zodiac') {
    try {
      const body = await readBody(req);
      const apiKey = String(body.apiKey || process.env.OPENAI_API_KEY || '').trim();
      if (!apiKey) {
        return sendJson(res, 400, { error: 'OpenAI API Key를 입력해 주세요.' });
      }
      const birthDate = parseBirthDate(body.birthDate);
      if (!birthDate) {
        return sendJson(res, 400, { error: 'birthDate must be YYYY-MM-DD' });
      }
      const birthTime = parseBirthTime(body.birthTime);
      if (birthTime === null) {
        return sendJson(res, 400, { error: 'birthTime must be HH:MM' });
      }
      const result = await callOpenAI({ ...body, birthDate, birthTime }, apiKey);
      return sendJson(res, 200, result);
    } catch (error) {
      return sendJson(res, 500, { error: error.message });
    }
  }

  if (req.url === '/api/zodiac') {
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  const filePath = req.url === '/' ? path.join(__dirname, 'index.html') : path.join(__dirname, req.url);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    const type = ext === '.html' ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8';
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
