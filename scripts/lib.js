const readline = require('readline');
// Prompt (optionally hiding what is typed, e.g. passwords).
function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.startsWith(question)) process.stdout.write(question); else if (/[\r\n]/.test(s)) process.stdout.write('\n'); };
    rl.question(question, (a) => { rl.close(); resolve(a); });
  });
}
const strongEnough = (p) => typeof p === 'string' && p.length >= 8 && /[A-Za-z]/.test(p) && /[0-9]/.test(p);
async function askNewPassword() {
  for (let i = 0; i < 3; i++) {
    const p1 = await ask('Password (min 8 chars, letters + numbers): ', { hidden: true });
    if (!strongEnough(p1)) { console.log('Too weak. Use at least 8 characters with letters and numbers.'); continue; }
    const p2 = await ask('Repeat password: ', { hidden: true });
    if (p1 !== p2) { console.log('Passwords do not match.'); continue; }
    return p1;
  }
  throw new Error('Password not set.');
}
module.exports = { ask, askNewPassword, strongEnough };
