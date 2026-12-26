// Both type checks at the same time. Started without npx, which takes longer to find tsc than tsc takes to check.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tsc = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));

const check = (project) => new Promise((resolve) => {
  const child = spawn(process.execPath, [tsc, '-p', project], { cwd: root, windowsHide: true });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  child.on('error', (error) => resolve({ project, code: 1, output: String(error) }));
  child.on('close', (code) => resolve({ project, code: code ?? 1, output }));
});

// Printed one after the other, so that the errors of the two do not mix.
for (const { project, code, output } of await Promise.all(['tsconfig.app.json', 'tsconfig.node.json'].map(check))) {
  if (output.trim()) console.log(output.trimEnd());
  console.log(`${project}: ${code ? 'failed' : 'ok'}`);
  if (code) process.exitCode = 1;
}
