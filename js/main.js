/* ============================================================
   main.js — Shared utilities (mobile nav, toast, fa digits)
   ============================================================ */

(function () {
  // Mobile nav toggle
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('mainNav');
  if (toggle && nav) {
    toggle.addEventListener('click', () => nav.classList.toggle('open'));
    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!nav.contains(e.target) && !toggle.contains(e.target)) nav.classList.remove('open');
    });
  }

  // Persian digit conversion
  window.toFa = function (n) {
    if (n === null || n === undefined || n === '') return '';
    const map = '۰۱۲۳۴۵۶۷۸۹';
    return String(n).replace(/\d/g, d => map[+d]);
  };

  // Toast helper
  window.showToast = function (message, type, duration) {
    const t = document.getElementById('toast');
    if (!t) { alert(message); return; }
    t.className = 'toast' + (type ? ' ' + type : '');
    t.textContent = message;
    // force reflow
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), duration || 3200);
  };

  // Persian-friendly weekday names by index (0=Sat)
  window.WEEKDAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
})();