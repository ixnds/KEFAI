#!/usr/bin/env node
/**
 * Genera los mockups oficiales de KEFAI (docs/mockups/*.png) con las cuentas demo.
 *
 *   node scripts/demo/capture.mjs [URL]      # por defecto, producción
 *
 * Usa Microsoft Edge o Google Chrome sin interfaz (variable BROWSER para otra
 * ruta). Escritorio a 1440×900 @2x e iPhone 17 Pro a 402×874 @3x.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEMO_PASSWORD, PERSONAS } from './personas.mjs';

const BASE = (process.argv[2] ?? 'https://kefai-task.up.railway.app').replace(/\/$/, '');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'docs', 'mockups');
const BROWSERS = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].filter(Boolean);
const BROWSER = BROWSERS.find((path) => existsSync(path));

const DESKTOP = { width: 1440, height: 900, scale: 2, mobile: false };
const IPHONE = { width: 402, height: 874, scale: 3, mobile: true };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const persona = (key) => PERSONAS.find((item) => item.key === key);

/* --------------------------------------------------------------- browser */

async function openBrowser() {
  const port = 9400 + Math.floor(Math.random() * 400);
  const profile = mkdtempSync(join(tmpdir(), 'kefai-mockups-'));
  const child = spawn(BROWSER, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-extensions', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank',
  ], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i += 1) {
    await sleep(200);
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    } catch { /* aún arrancando */ }
  }
  if (!target) throw new Error('No se pudo abrir el navegador.');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => ws.addEventListener('open', done));
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    }
  });
  const send = (method, params = {}) => new Promise((done) => {
    id += 1;
    pending.set(id, done);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  const page = {
    errors,
    async viewport(device) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: device.width, height: device.height, deviceScaleFactor: device.scale, mobile: device.mobile,
      });
      await send('Emulation.setTouchEmulationEnabled', { enabled: device.mobile, maxTouchPoints: device.mobile ? 5 : 0 });
    },
    async goto(url, wait = 2500) {
      await send('Page.navigate', { url });
      await sleep(wait);
    },
    async eval(expression, wait = 400) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.result?.exceptionDetails) {
        throw new Error(`${expression.slice(0, 80)}… → ${result.result.exceptionDetails.exception?.description}`);
      }
      await sleep(wait);
      return result.result?.result?.value;
    },
    async shot(name) {
      const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      writeFileSync(join(OUT, name), Buffer.from(result.result.data, 'base64'));
      console.log(`  ✓ ${name}`);
    },
    close() {
      ws.close();
      child.kill();
      try { rmSync(profile, { recursive: true, force: true }); } catch { /* el navegador puede tardar en soltarlo */ }
    },
  };
  return page;
}

/* ---------------------------------------------------------------- pasos */

const click = (selector, text) => `(() => {
  const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
  const node = ${text ? `nodes.find((n) => n.innerText && n.innerText.includes(${JSON.stringify(text)}))` : 'nodes[0]'};
  if (!node) throw new Error('No encontrado: ${selector} ${text ?? ''}');
  node.click();
  return true;
})()`;

async function signIn(page, who, device, { pomodoro } = {}) {
  await page.viewport(device);
  await page.goto(`${BASE}/`, 1500);
  await page.eval(`(async () => {
    localStorage.clear();
    ${pomodoro ? `localStorage.setItem('kefai:pomodoro', JSON.stringify(${pomodoro}));` : ''}
    await fetch('/api/auth/csrf/');
    const token = document.cookie.split('; ').find((c) => c.startsWith('csrftoken=')).split('=')[1];
    const response = await fetch('/api/auth/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
      body: JSON.stringify({ username: ${JSON.stringify(who.username)}, password: ${JSON.stringify(DEMO_PASSWORD)}, remember: true }),
    });
    if (!response.ok) throw new Error('login ' + response.status);
    return true;
  })()`, 200);
  await page.goto(`${BASE}/`, 4500);
}

/** Pomodoro corriendo en enfoque con `minutesLeft` minutos restantes. */
const runningFocus = (who, minutesLeft, completedFocus = 2) => {
  const [section, index] = who.focus.taskKey.split(':');
  return `{ phase: 'focus', status: 'running', endsAt: Date.now() + ${Math.round(minutesLeft * 60000)}, remainingMs: ${Math.round(minutesLeft * 60000)}, completedFocus: ${completedFocus}, taskId: 'task-${who.key}-${section}-${index}' }`;
};

/* --------------------------------------------------------------- mockups */

async function main() {
  if (!BROWSER) throw new Error('No se encontró Edge ni Chrome. Indica la ruta con BROWSER=…');
  mkdirSync(OUT, { recursive: true });
  console.log(`Capturando mockups desde ${BASE}`);
  const page = await openBrowser();
  try {
    // 01 · Acceso
    await page.viewport(DESKTOP);
    await page.goto(`${BASE}/`, 3500);
    await page.eval('localStorage.clear()', 100);
    await page.goto(`${BASE}/`, 3500);
    await page.shot('01-acceso-escritorio.png');
    await page.viewport(IPHONE);
    await page.goto(`${BASE}/`, 3500);
    await page.shot('01-acceso-iphone.png');

    // 02-07 · Un perfil por tema: escritorio + iPhone
    for (const [index, who] of PERSONAS.entries()) {
      const number = String(index + 2).padStart(2, '0');
      await signIn(page, who, DESKTOP);
      await page.shot(`${number}-${who.key}-escritorio.png`);
      await signIn(page, who, IPHONE);
      await page.shot(`${number}-${who.key}-iphone.png`);
    }

    // 08 · Modo enfoque (Pomodoro)
    const valentina = persona('estudiante');
    await signIn(page, valentina, DESKTOP, { pomodoro: runningFocus(valentina, 18.7) });
    await page.eval(click('.topbar-pomodoro'), 1800);
    await page.shot('08-enfoque-escritorio.png');
    const diego = persona('desarrollador');
    await signIn(page, diego, IPHONE, { pomodoro: runningFocus(diego, 12.25, 3) });
    await page.eval(click('.mobile-focus-tab'), 1800);
    await page.shot('08-enfoque-iphone.png');

    // 09 · Detalle de tarea en el iPhone y estructura con la tarjeta de enfoque
    const mateo = persona('freelance');
    await signIn(page, mateo, IPHONE);
    await page.eval(click('.is-board .task-open'), 1200);
    await page.shot('09-detalle-tarea-iphone.png');
    const sofia = persona('creadora');
    await signIn(page, sofia, IPHONE);
    await page.eval(click('.mobile-workspace-nav button', 'Estructura'), 1200);
    await page.shot('09-estructura-iphone.png');

    // 10 · Personalización: paletas y temas
    const camila = persona('startup');
    await signIn(page, camila, DESKTOP);
    await page.eval(click('button', 'Personalizar'), 1500);
    await page.shot('10-personalizar-escritorio.png');

    if (page.errors.length) {
      console.warn('\nErrores de JavaScript durante la captura:');
      page.errors.forEach((error) => console.warn(`  - ${error}`));
    }
  } finally {
    page.close();
  }
}

await main();
