// FAQ assistant widget. Add to any page:
//   <script src="https://your-assistant.example.com/widget.js" data-title="Questions?" defer></script>
// Optional: data-placeholder, data-color, data-endpoint (defaults to the script's own origin).
(function () {
  var script = document.currentScript;
  if (!script) return;
  var origin = new URL(script.src).origin;
  var endpoint = script.dataset.endpoint || origin + '/api/ask';
  var title = script.dataset.title || 'Questions?';
  var placeholder = script.dataset.placeholder || 'Ask your question';
  var color = script.dataset.color || '#1f4b99';

  var root = document.createElement('div');
  var shadow = root.attachShadow({ mode: 'open' });
  shadow.innerHTML =
    '<style>' +
    ':host{all:initial}' +
    '.btn{position:fixed;right:20px;bottom:20px;border:0;border-radius:24px;padding:12px 18px;font:600 15px system-ui,sans-serif;color:#fff;background:' + color + ';cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.2)}' +
    '.panel{position:fixed;right:20px;bottom:76px;width:min(360px,calc(100vw - 40px));max-height:min(480px,70vh);display:none;flex-direction:column;background:#fff;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.18);font:15px/1.45 system-ui,sans-serif;color:#1d1d1f;overflow:hidden}' +
    '.panel.open{display:flex}' +
    '.head{padding:12px 16px;font-weight:600;background:' + color + ';color:#fff}' +
    '.log{flex:1;overflow:auto;padding:12px 16px;display:flex;flex-direction:column;gap:8px}' +
    '.msg{padding:8px 12px;border-radius:10px;max-width:85%;white-space:pre-wrap}' +
    '.me{align-self:flex-end;background:#eef2f9}.bot{align-self:flex-start;background:#f5f5f7}' +
    '.src{font-size:12px;color:#6e6e73;margin-top:4px}' +
    'form{display:flex;border-top:1px solid #e5e5ea}' +
    'input{flex:1;border:0;padding:12px 14px;font:inherit;outline:none}' +
    'button.send{border:0;background:none;color:' + color + ';font:600 15px system-ui;padding:0 14px;cursor:pointer}' +
    '</style>' +
    '<button class="btn" type="button" aria-expanded="false"></button>' +
    '<div class="panel" role="dialog"><div class="head"></div><div class="log" aria-live="polite"></div>' +
    '<form><input maxlength="500" autocomplete="off"><button class="send" type="submit">Send</button></form></div>';

  var btn = shadow.querySelector('.btn');
  var panel = shadow.querySelector('.panel');
  var log = shadow.querySelector('.log');
  var form = shadow.querySelector('form');
  var input = shadow.querySelector('input');
  btn.textContent = title;
  shadow.querySelector('.head').textContent = title;
  panel.setAttribute('aria-label', title);
  input.placeholder = placeholder;
  input.setAttribute('aria-label', placeholder);

  btn.addEventListener('click', function () {
    var open = panel.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
  });

  // Text only: answers are never inserted as HTML.
  function add(text, who, sources) {
    var el = document.createElement('div');
    el.className = 'msg ' + who;
    el.textContent = text;
    if (sources && sources.length) {
      var s = document.createElement('div');
      s.className = 'src';
      s.textContent = 'From: ' + sources.join(' · ');
      el.appendChild(s);
    }
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var question = input.value.trim();
    if (question.length < 3) return;
    input.value = '';
    add(question, 'me');
    var pending = add('…', 'bot');
    fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: question }) })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        pending.remove();
        add(data.answer || data.error || 'Sorry, something went wrong.', 'bot', data.sources);
      })
      .catch(function () {
        pending.remove();
        add('Sorry, the assistant is not reachable right now.', 'bot');
      });
  });

  document.body.appendChild(root);
})();
