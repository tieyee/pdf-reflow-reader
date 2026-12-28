// Runs the assert-based self-check of the pure reflow functions inside index.html.
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.match(/<script id="reflow-core">([\s\S]*?)<\/script>/)[1];
vm.runInNewContext(code + '\nReflow.selfTest();');
console.log('reflow self-test: ok');
