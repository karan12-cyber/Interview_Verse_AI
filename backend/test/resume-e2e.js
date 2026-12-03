const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');

const backendDir = path.resolve(__dirname, '..');
const projectDir = path.resolve(backendDir, '..');
const analyzerDir = path.join(projectDir, 'resume-analyzer');
const fixturePath = path.join(analyzerDir, 'tests', 'fixtures', 'resume_test_fixture.docx');
const isWindows = process.platform === 'win32';
const pythonPath = path.join(analyzerDir, '.venv', isWindows ? 'Scripts' : 'bin', isWindows ? 'python.exe' : 'python');
const serviceToken = crypto.randomBytes(32).toString('hex');
let analyzer;
let analyzerSpawnError;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

function checkHealth(url) {
  return new Promise((resolve) => {
    const request = http.get(url, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.setTimeout(1500, () => request.destroy());
    request.on('error', () => resolve(false));
  });
}

async function waitForAnalyzer(url, child) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (analyzerSpawnError) throw new Error(`FastAPI could not start: ${analyzerSpawnError.message}`);
    if (child.exitCode !== null) {
      throw new Error('FastAPI exited before becoming healthy.');
    }
    if (await checkHealth(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('FastAPI did not become healthy within 120 seconds.');
}

function runNodeTests(env, testFile = 'test/api.test.js') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [testFile], {
      cwd: backendDir,
      env,
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`Node API tests exited with ${signal || `code ${code}`}.`));
    });
  });
}

async function verifyInternalServiceAuth(url) {
  const response = await fetch(`${url}/analyze`, { method: 'POST' });
  assert.equal(response.status, 401, 'FastAPI /analyze must reject requests without the internal service token.');
  console.log('FastAPI rejected a direct unauthenticated analyze request.');
}

async function stopAnalyzer() {
  if (!analyzer || analyzer.exitCode !== null) return;
  const exited = new Promise((resolve) => analyzer.once('exit', resolve));
  analyzer.kill();
  const stopped = await Promise.race([
    exited.then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 5000)),
  ]);
  if (!stopped && isWindows) {
    await new Promise((resolve) => {
      const killer = spawn('taskkill', ['/pid', String(analyzer.pid), '/t', '/f'], { stdio: 'ignore' });
      killer.once('exit', resolve);
      killer.once('error', resolve);
    });
  } else if (!stopped) {
    analyzer.kill('SIGKILL');
  }
}

async function main() {
  if (!fs.existsSync(pythonPath)) {
    throw new Error(`Python virtual environment not found at ${pythonPath}. Install resume-analyzer/requirements.txt first.`);
  }
  if (!fs.existsSync(fixturePath)) {
    throw new Error(`Synthetic DOCX fixture not found at ${fixturePath}.`);
  }

  const port = await getFreePort();
  const analyzerUrl = `http://127.0.0.1:${port}`;
  analyzer = spawn(pythonPath, ['-m', 'uvicorn', 'api.main:app', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: analyzerDir,
    env: {
      ...process.env,
      RESUME_ANALYZER_SERVICE_TOKEN: serviceToken,
      RESUME_MAX_UPLOAD_BYTES: String(5 * 1024 * 1024),
    },
    stdio: 'inherit',
  });
  analyzer.once('error', (error) => { analyzerSpawnError = error; });

  try {
    await waitForAnalyzer(`${analyzerUrl}/health`, analyzer);
    console.log('FastAPI health check passed. Running authenticated Express → FastAPI → model → persistence-boundary test.');
    await verifyInternalServiceAuth(analyzerUrl);
    const testEnv = {
      ...process.env,
      RESUME_ANALYZER_E2E: '1',
      RESUME_ANALYZER_URL: analyzerUrl,
      RESUME_ANALYZER_SERVICE_TOKEN: serviceToken,
      RESUME_MAX_UPLOAD_BYTES: String(1024 * 1024),
      RESUME_ANALYZER_TIMEOUT_MS: String(300_000),
    };
    await runNodeTests(testEnv);
    console.log('Running the same authenticated analysis against an isolated local MongoDB database.');
    await runNodeTests(testEnv, 'test/resume-e2e-mongodb.js');
    console.log('End-to-end Resume Analyzer workflow passed through Express, FastAPI inference, and real MongoDB persistence.');
  } finally {
    await stopAnalyzer();
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
