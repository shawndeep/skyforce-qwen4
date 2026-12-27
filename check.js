// JScript-Strukturcheck: entfernt Strings & Kommentare, prueft Klammer-Balance.
// Aufruf: cscript //nologo check.js
function readFile(path) {
  var s = new ActiveXObject('ADODB.Stream');
  s.Charset = 'utf-8';
  s.Open();
  s.LoadFromFile(path);
  var txt = s.ReadText();
  s.Close();
  return txt;
}

function checkFile(path) {
  var txt = readFile(path);
  var i = 0, n = txt.length;
  var line = 1;
  var stack = [];
  var pairs = { '(': ')', '{': '}', '[': ']' };
  var closes = { ')': '(', '}': '{', ']': '[' };
  var problems = [];
  var state = 0; // 0 code, 1 single, 2 double, 3 backtick, 4 line-comment, 5 block-comment

  while (i < n) {
    var c = txt.charAt(i);
    var c2 = (i + 1 < n) ? txt.charAt(i + 1) : '';
    if (c === '\n') { line++; if (state === 4) state = 0; i++; continue; }

    if (state === 0) {
      if (c === '/' && c2 === '/') { state = 4; i += 2; continue; }
      if (c === '/' && c2 === '*') { state = 5; i += 2; continue; }
      if (c === "'") { state = 1; i++; continue; }
      if (c === '"') { state = 2; i++; continue; }
      if (c === '`') { state = 3; i++; continue; }
      if (c === '(' || c === '{' || c === '[') { stack.push([c, line]); i++; continue; }
      if (c === ')' || c === '}' || c === ']') {
        if (stack.length === 0) { problems.push('Zu schliessendes ' + c + ' in Zeile ' + line); }
        else {
          var top = stack.pop();
          if (top[0] !== closes[c]) problems.push('Mismatch: ' + top[0] + ' (Zeile ' + top[1] + ') geschlossen durch ' + c + ' (Zeile ' + line + ')');
        }
        i++; continue;
      }
      i++; continue;
    }
    if (state === 1 || state === 2 || state === 3) {
      if (c === '\\') { i += 2; continue; }
      var q = state === 1 ? "'" : (state === 2 ? '"' : '`');
      if (c === q) state = 0;
      i++; continue;
    }
    if (state === 5) {
      if (c === '*' && c2 === '/') { state = 0; i += 2; continue; }
      i++; continue;
    }
    i++;
  }
  if (state !== 0) problems.push('Datei endet in String/Kommentar-Zustand ' + state);
  while (stack.length) {
    var t = stack.pop();
    problems.push('Nicht geschlossen: ' + t[0] + ' aus Zeile ' + t[1]);
    if (stack.length > 20) { problems.push('... (abbruch)'); break; }
  }
  return problems;
}

var files = [
  'js/version.js', 'js/changelog.js', 'js/config.js', 'js/records.js', 'js/leaderboard.js', 'js/audio.js', 'js/input.js', 'js/particles.js',
  'js/background.js', 'js/entities.js', 'js/waves.js', 'js/upgrades.js',
  'js/ui.js', 'js/game.js', 'js/main.js',
  'leaderboard/worker.js'
];
var fso = new ActiveXObject('Scripting.FileSystemObject');
var bad = 0;
for (var f = 0; f < files.length; f++) {
  var p = fso.GetAbsolutePathName(files[f]);
  var probs;
  try { probs = checkFile(p); } catch (e) { probs = ['LESEFEHLER: ' + e.message]; }
  if (probs.length) {
    bad++;
    WScript.Echo('[FEHLER] ' + files[f]);
    for (var q = 0; q < probs.length && q < 8; q++) WScript.Echo('    ' + probs[q]);
  } else {
    WScript.Echo('[ OK ]   ' + files[f]);
  }
}
WScript.Echo(bad === 0 ? 'ALLE DATEIEN STRUKTURELL OK' : bad + ' DATEI(MEN) MIT PROBLEMEN');
