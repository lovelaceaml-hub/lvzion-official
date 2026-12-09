// Mount the production client in a disposable Next app. The tests provide their own API fixtures.
import {cp, mkdir, mkdtemp, rm, symlink, writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function runBrowserFixture({route, component, suite, spec, port}) {
  const dir = await mkdtemp(join(tmpdir(), 'lvz-client-'));
  try {
    const page = join(dir, 'app/modules', route);
    await mkdir(page, {recursive: true});
    for (const source of ['components', 'lib', 'styles', 'package.json']) {
      await cp(join(root, source), join(dir, source), {recursive: true});
    }
    await symlink(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
    await writeFile(join(dir, 'next.config.mjs'), 'export default {devIndicators:false};');
    await writeFile(join(dir, 'app/layout.tsx'), `
      import AppFrame from '../components/app-frame';
      import '../styles/lvz-tokens.css';
      import '../styles/lvz-ui.css';
      export default function Layout({children}:{children:React.ReactNode}) {
        return <html lang="en"><body><AppFrame>{children}</AppFrame></body></html>;
      }
    `);
    await writeFile(join(page, 'page.tsx'), `export {default} from '../../../components/${component}';`);
    const baseURL = 'http://127.0.0.1:' + port;
    await writeFile(join(dir, 'playwright.config.mjs'), `
      import {defineConfig, devices} from '@playwright/test';
      export default defineConfig({
        testDir: ${JSON.stringify(join(root, 'tests', suite))},
        outputDir: ${JSON.stringify(join(root, 'test-results', suite))},
        workers: 1,
        use: {
          ...devices['iPhone 13'],
          baseURL: ${JSON.stringify(baseURL)},
          browserName: 'chromium',
          launchOptions: {executablePath: process.env.LVZ_CHROMIUM_PATH},
        },
        webServer: {
          command: 'node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port ${port}',
          url: ${JSON.stringify(baseURL + '/modules/' + route)},
          timeout: 120000,
          reuseExistingServer: false,
        },
        reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github']] : [['list']],
      });
    `);
    const args = [join(root, 'node_modules/@playwright/test/cli.js'), 'test', '--config', join(dir, 'playwright.config.mjs'), spec];
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, {cwd: root, stdio: 'inherit'});
      child.once('error', reject);
      child.once('exit', code => resolve(code ?? 1));
    });
    process.exitCode = code;
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
}
