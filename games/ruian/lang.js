/* Ruian language runtime — everything user-facing goes through T(zh, en).
   English is the default; ?lang=zh (or a stored choice) switches to Chinese. */
(function () {
  var q = new URLSearchParams(location.search);
  var fromUrl = q.get('lang');
  try {
    if (fromUrl === 'zh' || fromUrl === 'en') localStorage.setItem('ruian.lang', fromUrl);
  } catch (e) {}
  var lang = fromUrl;
  if (lang !== 'zh' && lang !== 'en') {
    try { lang = localStorage.getItem('ruian.lang'); } catch (e) { lang = null; }
  }
  if (lang !== 'zh') lang = 'en';
  window.RUIAN_LANG = lang;
  window.T = function (zh, en) { return lang === 'zh' ? zh : en; };
  function apply() {
    var nodes = document.querySelectorAll('[data-en]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      el.textContent = lang === 'zh' ? el.getAttribute('data-zh') : el.getAttribute('data-en');
    }
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = lang === 'zh'
      ? (document.documentElement.getAttribute('data-title-zh') || document.title)
      : (document.documentElement.getAttribute('data-title-en') || document.title);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
