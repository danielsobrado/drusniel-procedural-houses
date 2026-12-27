/** The Lab's villages use the other Drusniel libraries, which live in town/ so that nobody who installs the house library gets them. */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const lock = new URL('../town/package-lock.json', import.meta.url);
const mark = new URL('../town/node_modules/.installed', import.meta.url);
const wanted = readFileSync(lock, 'utf8');
if (!existsSync(mark) || readFileSync(mark, 'utf8') !== wanted) {
  console.log('Installing the libraries of town/, which takes about two minutes.');
  const { status } = spawnSync('npm', ['ci', '--prefix', 'town', '--no-audit', '--no-fund'], { cwd: new URL('../', import.meta.url), stdio: 'inherit', shell: process.platform === 'win32' });
  if (status !== 0) process.exit(status ?? 1);
  writeFileSync(mark, wanted);
}
