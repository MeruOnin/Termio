/* ============================================================
   data.js — Loads curriculum JSONs and exposes helpers
   ============================================================ */

window.TermioData = (function () {
  let specialized = [];
  let general = [];
  let allCourses = [];
  let loaded = false;

  // Type labels (Persian) and CSS classes
  const TYPE_LABELS = {
    'specialized': 'تخصصی',
    'base': 'پایه',
    'general-course': 'عمومی',
    'general-skill': 'مهارت عمومی',
    'optional-selective': 'اختیاری-تخصصی',
    'pre-university': 'پیش‌نیاز دانشگاهی',
    'compensatory': 'جبرانی'
  };

  function typeLabel(t) { return TYPE_LABELS[t] || t; }

  function typeClass(t) {
    if (t === 'general-course' || t === 'general-skill') return 'type-general';
    return 'type-' + (t || '');
  }

  // Persian digits
  function fa(n) {
    if (n === null || n === undefined || n === '') return '';
    const map = '۰۱۲۳۴۵۶۷۸۹';
    return String(n).replace(/\d/g, d => map[+d]);
  }

  async function load() {
    if (loaded) return allCourses;
    try {
      const [specRes, genRes] = await Promise.all([
        fetch('data/curriculum.json'),
        fetch('data/curriculum-general.json')
      ]);
      const specJson = await specRes.json();
      const genJson = await genRes.json();
      specialized = (specJson.courses || []).map(c => ({ ...c, _category: 'specialized_src' }));
      general = (genJson.courses || []).map(c => ({ ...c, _category: 'general_src' }));
      allCourses = specialized.concat(general);
      loaded = true;
      return allCourses;
    } catch (e) {
      console.error('Failed to load curriculum data:', e);
      return [];
    }
  }

  function getAll() { return allCourses; }
  function getSpecialized() { return specialized; }
  function getGeneral() { return general; }

  function findByCode(code) {
    return allCourses.find(c => String(c.course_code) === String(code));
  }

  function search(query, typeFilter, list) {
    list = list || allCourses;
    const q = (query || '').trim().toLowerCase();
    return list.filter(c => {
      if (typeFilter && c.course_type !== typeFilter) return false;
      if (!q) return true;
      const name = (c.course_name || '').toLowerCase();
      const code = String(c.course_code || '').toLowerCase();
      return name.includes(q) || code.includes(q);
    });
  }

  return {
    load, getAll, getSpecialized, getGeneral, findByCode, search,
    typeLabel, typeClass, fa,
    TYPE_LABELS
  };
})();