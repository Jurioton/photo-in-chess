// Help with a new password: how strong it is, a strong one on request, and a way to copy it.
// All of it happens in the page. zxcvbn.js knows common passwords, names, words and keyboard patterns.
{
const $ = id => document.getElementById(id), pw = $('pw'), pw2 = $('pw2');

// The limits are powers of ten of guesses. Someone with the games can try passwords on their own computers.
// Each try is slow (see lock.js), so this assumes about a million a second from someone with many graphics cards:
// 10^8 guesses then take minutes, 10^11 about a day and 10^14 a few years.
const LEVELS = [[14, 'Strong'], [11, 'Fair'], [8, 'Weak'], [0, 'Very weak']];
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';     // without i, l, o, 0 and 1, which look alike
const known = ['photo', 'chess', 'photoinchess', 'games'];

function strengthOf(password) {                   // -> { level: 1 to 4, name, tip }
  const r = zxcvbn(password.slice(0, 100), known), at = LEVELS.findIndex(([least]) => r.guesses_log10 >= least);
  const tip = at === 0 ? '' : r.feedback.warning ? r.feedback.warning.replace(/\.?$/, '.') : 'Make it longer, or add a few unrelated words.';
  return { level: 4 - at, name: LEVELS[at][1], tip };
}
function createPassword() {                       // 4 groups of 5, such as k7mqp-..., about 99 bits
  const picked = [], most = 256 - 256 % LETTERS.length;   // bytes past this would favour the first letters
  while (picked.length < 20) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < most && picked.length < 20) picked.push(LETTERS[b % LETTERS.length]);
  return picked.join('').match(/.{5}/g).join('-');
}

function reveal(on) {
  pw.type = pw2.type = on ? 'text' : 'password';
  $('pwshow').textContent = on ? 'Hide password' : 'Show password';
}
function update() {
  const p = pw.value; $('pwcopy').disabled = !p; $('strength').hidden = !p; $('pwsaid').textContent = '';
  if (!p) return;
  const short = [...p].length < 8, s = strengthOf(p);
  $('strength').dataset.level = short ? 1 : s.level;
  $('strengtht').textContent = short ? 'Too short. Use at least 8 characters.' : `${s.name} password.${s.tip && ' ' + s.tip}`;
}
async function copy() {
  try { await navigator.clipboard.writeText(pw.value); return true; } catch {}
  const shown = pw.type === 'text'; reveal(true); pw.select();     // the older way, which needs visible text
  const ok = document.execCommand('copy'); if (ok) reveal(shown);
  return ok;
}

pw.addEventListener('input', update);
$('pwshow').onclick = () => reveal(pw.type === 'password');
$('pwmake').onclick = () => {
  pw.value = pw2.value = createPassword(); reveal(true); update();
  $('pwsaid').textContent = 'Copy this password and save it before you make the games.';
};
$('pwcopy').onclick = async () => {
  $('pwsaid').textContent = await copy() ? 'Copied. Now paste it somewhere safe, such as a password manager.' : 'It could not be copied. Select the password and copy it yourself.';
};
update();
}
