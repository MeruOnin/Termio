/* ============================================================
   form.js — Multi-step form, course pickers, validation, API fetch
   ============================================================ */

(function () {
  // Config is loaded from js/config.js (loaded before this file).
  const CFG = window.TermioConfig || {
    API_ENDPOINT: 'https://termino-service-lh8-termino1.runflare.cloud/api/v1/schedules/generate/',
    SAMPLE_RESPONSE_URL: 'data/sample-response.json',
    REQUEST_TIMEOUT_MS: 45000,
    FORCE_SAMPLE: false
  };
  const API_ENDPOINT = CFG.API_ENDPOINT;
  const SAMPLE_RESPONSE_URL = CFG.SAMPLE_RESPONSE_URL;

  // State
  let currentStep = 1;
  const totalSteps = 4;
  const picked = { passed: new Set(), failed: new Set(), required: new Set(), remaining: new Set() };
  let coursesLoaded = false;

  const form = document.getElementById('scheduleForm');
  const stepperItems = document.querySelectorAll('#stepper .step-item');
  const panels = document.querySelectorAll('.step-panel');

  // ----- Helpers -----
  function setStep(n) {
    currentStep = n;
    panels.forEach(p => p.classList.toggle('active', +p.dataset.panel === n));
    stepperItems.forEach(s => {
      const sn = +s.dataset.step;
      s.classList.toggle('active', sn === n);
      s.classList.toggle('done', sn < n);
    });
    if (n === 4) renderReview();
    updateSidebar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function validateStep(n) {
    const panel = document.querySelector('.step-panel[data-panel="' + n + '"]');
    let ok = true;
    panel.querySelectorAll('input, select').forEach(el => {
      // Reset error
      const field = el.closest('.field');
      if (field) field.classList.remove('has-error');

      if (!el.required) return;
      // Skip hidden inputs (handled by their visible counterparts)
      if (el.type === 'hidden') return;
      // Skip radios (handled as group)
      if (el.type === 'radio') return;

      const val = (el.value || '').trim();
      if (!val) {
        ok = false;
        if (field) field.classList.add('has-error');
      }
    });

    // Step 1 extra: name fields
    if (n === 1) {
      ['first_name', 'last_name'].forEach(id => {
        const el = document.getElementById(id);
        if (!el.value.trim()) {
          ok = false;
          el.closest('.field').classList.add('has-error');
        }
      });
    }

    // Step 2: time range and order checks (08:00–18:00)
    if (n === 2) {
      const e = document.getElementById('earliest_time').value;
      const l = document.getElementById('latest_time').value;
      const MIN_T = '08:00', MAX_T = '18:00';
      if (e && e < MIN_T) {
        ok = false;
        showToast('ساعت شروع نمی‌تواند قبل از ۰۸:۰۰ صبح باشد.', 'error');
        document.getElementById('earliest_time').closest('.field').classList.add('has-error');
      } else if (l && l > MAX_T) {
        ok = false;
        showToast('ساعت پایان نمی‌تواند بعد از ۱۸:۰۰ باشد.', 'error');
        document.getElementById('latest_time').closest('.field').classList.add('has-error');
      } else if (e && l && e >= l) {
        ok = false;
        showToast('ساعت پایان باید بعد از ساعت شروع باشد.', 'error');
        document.getElementById('latest_time').closest('.field').classList.add('has-error');
      }
      // max_units is enforced to 12–24 by the slider min/max, but double-check
      const mu = +document.getElementById('max_units').value;
      if (mu < 12 || mu > 24) {
        ok = false;
        showToast('حداکثر واحد باید بین ۱۲ تا ۲۴ باشد.', 'error');
      }
    }

    // Step 3: if last term, remaining courses required (at least one)
    if (n === 3) {
      if (document.getElementById('is_last_term').checked) {
        if (picked.remaining.size === 0) {
          ok = false;
          showToast('در حالت ترم آخر، حداقل یک درس باقی‌مانده انتخاب کنید.', 'error');
        }
      }
      // Cap checks for required (≤3) and failed (≤4)
      if (picked.required.size > 3) {
        ok = false;
        showToast('حداکثر ۳ درس موردنظر می‌توانید انتخاب کنید.', 'error');
      }
      if (picked.failed.size > 4) {
        ok = false;
        showToast('حداکثر ۴ درس تجدیدشده می‌توانید انتخاب کنید.', 'error');
      }
    }

    return ok;
  }

  // ----- Navigation -----
  document.querySelectorAll('[data-next]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!validateStep(currentStep)) {
        showToast('لطفاً فیلدهای الزامی را تکمیل کنید.', 'error');
        return;
      }
      if (currentStep < totalSteps) setStep(currentStep + 1);
    });
  });

  document.querySelectorAll('[data-prev]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (currentStep > 1) setStep(currentStep - 1);
    });
  });

  // Stepper click (jump back to completed steps)
  stepperItems.forEach(s => {
    s.addEventListener('click', () => {
      const target = +s.dataset.step;
      if (target <= currentStep) setStep(target);
    });
  });

  // ----- Range sliders -----
  const maxUnitsRange = document.getElementById('max_units_range');
  const maxUnitsVal = document.getElementById('max_units_val');
  const maxUnitsHidden = document.getElementById('max_units');
  maxUnitsRange.addEventListener('input', () => {
    maxUnitsVal.textContent = toFa(maxUnitsRange.value);
    maxUnitsHidden.value = maxUnitsRange.value;
    updateSidebar();
  });

  const maxGapRange = document.getElementById('max_gap_range');
  const maxGapVal = document.getElementById('max_gap_val');
  const maxGapHidden = document.getElementById('max_gap_minutes');
  maxGapRange.addEventListener('input', () => {
    maxGapVal.textContent = toFa(maxGapRange.value);
    maxGapHidden.value = maxGapRange.value;
  });

  // ----- Last term toggle -----
  const isLastTerm = document.getElementById('is_last_term');
  const remainingField = document.getElementById('remainingField');
  const passedField = document.getElementById('passedField');
  const step3Desc = document.getElementById('step3Desc');
  const ssRowPassed = document.getElementById('ssRowPassed');
  const ssLabelPassed = document.getElementById('ssLabelPassed');
  const currentTermSel = document.getElementById('current_term');
  const lastTermHint = document.getElementById('lastTermHint');

  // The "last term" option is only available from term 4 onward. When the
  // student is in term 1–3 the switch is disabled (and auto-unchecked if it
  // was somehow on).
  function refreshLastTermAvailability() {
    const term = +currentTermSel.value;
    const allowed = term >= 4;
    isLastTerm.disabled = !allowed;
    if (!allowed && isLastTerm.checked) {
      isLastTerm.checked = false;
      applyLastTermMode(false);
      updateSidebar();
    }
    if (lastTermHint) lastTermHint.style.display = allowed ? 'none' : 'block';
  }
  currentTermSel.addEventListener('change', refreshLastTermAvailability);

  function applyLastTermMode(isLast) {
    if (isLast) {
      // Hide passed-courses field, show remaining-courses field
      if (passedField) passedField.style.display = 'none';
      if (remainingField) remainingField.style.display = 'block';
      if (step3Desc) step3Desc.textContent = 'در حالت ترم آخر، دروس باقی‌مانده، تجدیدشده و درس‌های موردنظر خود را از فهرست دروس انتخاب کنید.';
      // Sidebar: relabel the "passed" row as "remaining"
      if (ssLabelPassed) ssLabelPassed.textContent = 'دروس باقی‌مانده:';
    } else {
      if (passedField) passedField.style.display = 'block';
      if (remainingField) remainingField.style.display = 'none';
      if (step3Desc) step3Desc.textContent = 'دروس پاس‌شده، تجدیدشده و درس‌های موردنظر خود را از فهرست دروس انتخاب کنید.';
      if (ssLabelPassed) ssLabelPassed.textContent = 'دروس پاس‌شده:';
    }
  }
  isLastTerm.addEventListener('change', () => {
    applyLastTermMode(isLastTerm.checked);
    updateSidebar();
  });

  // ----- Difficulty radio styling -----
  document.querySelectorAll('.diff-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('.diff-opt').forEach(o => o.classList.remove('sel'));
      opt.classList.add('sel');
      const input = opt.querySelector('input');
      if (input) input.checked = true;
    });
  });

  // ----- Course pickers -----
  async function initPickers() {
    if (coursesLoaded) return;
    await TermioData.load();
    coursesLoaded = true;
    document.querySelectorAll('.course-picker').forEach(initPicker);
  }

  function initPicker(picker) {
    const key = picker.dataset.picker;
    const listEl = picker.querySelector('[data-cp-list]');
    const searchEl = picker.querySelector('[data-cp-search]');
    const filterEl = picker.querySelector('[data-cp-filter]');
    const pickedEl = document.querySelector('[data-picked="' + key + '"]');

    // Max units cap for the "remaining" picker (last-term mode).
    // When the sum of selected courses' units reaches this cap, further
    // selections are disabled (the student cannot exceed 26 units).
    const REMAINING_MAX_UNITS = 26;
    // Optional hard cap on the number of courses a student may pick in this
    // list (e.g. required ≤ 3, failed ≤ 4). Set via data-max-count on the
    // picker element.
    const maxCount = +picker.dataset.maxCount || 0;

    // Sum the units of currently-picked courses for a given key.
    function pickedUnits(k) {
      let sum = 0;
      picked[k].forEach(code => {
        const c = TermioData.findByCode(code);
        if (c) sum += (+c.total_units || 0);
      });
      return sum;
    }

    function render() {
      const q = searchEl.value;
      const typeF = filterEl.value;
      // For "remaining" picker, exclude passed courses
      let list = TermioData.getAll();
      if (key === 'remaining') {
        list = list.filter(c => !picked.passed.has(String(c.course_code)));
      }
      const results = TermioData.search(q, typeF, list);

      // For the "remaining" picker, compute the unit cap state so we can
      // disable unselected rows once the 26-unit ceiling is reached.
      const isRemaining = key === 'remaining';
      const usedUnits = isRemaining ? pickedUnits('remaining') : 0;
      const atUnitCap = isRemaining && usedUnits >= REMAINING_MAX_UNITS;
      // Count cap (required/failed): once the limit is reached, unselected rows
      // are disabled until the user unselects one.
      const atCountCap = maxCount > 0 && picked[key].size >= maxCount;

      if (results.length === 0) {
        listEl.innerHTML = '<div class="cp-empty">موردی یافت نشد.</div>';
        // Still show the unit meter for the remaining picker
        if (isRemaining) renderUnitMeter();
        return;
      }
      listEl.innerHTML = results.map(c => {
        const code = String(c.course_code);
        const selected = picked[key].has(code);
        // Disable this row if at cap AND it is not already selected
        const units = +c.total_units || 0;
        const wouldExceed = isRemaining && !selected && (usedUnits + units > REMAINING_MAX_UNITS);
        const disabled = (!selected) && ((isRemaining && (atUnitCap || wouldExceed)) || atCountCap);
        const disabledCls = disabled ? ' is-disabled' : '';
        const disabledAttr = disabled ? ' aria-disabled="true"' : '';
        return `
          <div class="course-row ${selected ? 'selected' : ''}${disabledCls}" data-code="${code}"${disabledAttr}>
            <div class="cbox"></div>
            <div class="c-info">
              <span class="c-name">${c.course_name}</span>
              <span class="c-meta">کد: ${toFa(code)} · ترم ${toFa(c.term)} · ${TermioData.typeLabel(c.course_type)}</span>
            </div>
            <span class="c-units">${toFa(c.total_units)} واحد</span>
            <span class="c-type ${TermioData.typeClass(c.course_type)}">${TermioData.typeLabel(c.course_type)}</span>
          </div>
        `;
      }).join('');

      // Render the unit meter above the list for the remaining picker
      if (isRemaining) renderUnitMeter();

      listEl.querySelectorAll('.course-row').forEach(row => {
        row.addEventListener('click', () => {
          if (row.classList.contains('is-disabled')) {
            // Friendly toasts when the user tries to exceed a cap
            if (isRemaining && atUnitCap) {
              showToast('سقف ۲۶ واحد تکمیل شده است. برای افزودن درس جدید، ابتدا یکی از دروس انتخاب‌شده را حذف کنید.', 'warn');
            } else if (isRemaining) {
              showToast('افزودن این درس از سقف ۲۶ واحد فراتر می‌رود.', 'warn');
            } else if (atCountCap) {
              showToast(`حداکثر ${toFa(maxCount)} درس می‌توانید انتخاب کنید. برای افزودن درس جدید، ابتدا یکی از دروس انتخاب‌شده را حذف کنید.`, 'warn');
            }
            return;
          }
          const code = row.dataset.code;
          if (picked[key].has(code)) picked[key].delete(code);
          else picked[key].add(code);
          render();
          renderPicked();
          updateSidebar();
          // If this picker is "passed", re-render the "remaining" picker to keep it in sync
          if (key === 'passed') {
            const remPicker = document.querySelector('.course-picker[data-picker="remaining"]');
            if (remPicker && remPicker._render) remPicker._render();
          }
        });
      });
    }

    // Unit meter: shows used / 26 units with a progress bar, shown only for
    // the "remaining" picker. Inserted above the list.
    function renderUnitMeter() {
      let meter = picker.querySelector('.cp-unit-meter');
      if (!meter) {
        meter = document.createElement('div');
        meter.className = 'cp-unit-meter';
        picker.insertBefore(meter, listEl);
      }
      const used = pickedUnits('remaining');
      const pct = Math.min(100, Math.round((used / REMAINING_MAX_UNITS) * 100));
      const over = used > REMAINING_MAX_UNITS;
      const atCap = used >= REMAINING_MAX_UNITS;
      meter.innerHTML = `
        <div class="cp-um-row">
          <span class="cp-um-label">واحدهای باقی‌مانده انتخاب‌شده</span>
          <span class="cp-um-val ${atCap ? 'is-cap' : ''}">${toFa(used)} / ${toFa(REMAINING_MAX_UNITS)} واحد</span>
        </div>
        <div class="cp-um-bar"><div class="cp-um-fill ${over ? 'is-over' : atCap ? 'is-cap' : ''}" style="width:${pct}%"></div></div>
        ${atCap ? '<div class="cp-um-hint">سقف ۲۶ واحد تکمیل شد — برای افزودن درس، یکی از انتخاب‌ها را حذف کنید.</div>' : ''}
      `;
    }

    function renderPicked() {
      if (picked[key].size === 0) {
        pickedEl.innerHTML = maxCount
          ? `<span class="picked-count">۰ از ${toFa(maxCount)} درس انتخاب شده</span>`
          : '';
        return;
      }
      const countText = maxCount
        ? `<span class="picked-count">${toFa(picked[key].size)} از ${toFa(maxCount)} درس انتخاب شده</span>`
        : '';
      pickedEl.innerHTML = countText + Array.from(picked[key]).map(code => {
        const c = TermioData.findByCode(code);
        const name = c ? c.course_name : code;
        return `<span class="pill">${name}<span class="x" data-code="${code}">×</span></span>`;
      }).join('');
      pickedEl.querySelectorAll('.x').forEach(x => {
        x.addEventListener('click', (e) => {
          e.stopPropagation();
          picked[key].delete(x.dataset.code);
          render();
          renderPicked();
          updateSidebar();
          if (key === 'passed') {
            const remPicker = document.querySelector('.course-picker[data-picker="remaining"]');
            if (remPicker && remPicker._render) remPicker._render();
          }
        });
      });
    }

    searchEl.addEventListener('input', render);
    filterEl.addEventListener('change', render);
    // Expose render for cross-picker sync
    picker._render = render;
    render();
  }

  // ----- Sidebar summary -----
  function updateSidebar() {
    const set = (k, v) => {
      const el = document.querySelector('[data-ss="' + k + '"]');
      if (el) {
        el.textContent = v || '—';
        if (v) el.classList.remove('muted'); else el.classList.add('muted');
      }
    };
    const firstName = document.getElementById('first_name').value.trim();
    const lastName = document.getElementById('last_name').value.trim();
    set('name', (firstName || lastName) ? (firstName + ' ' + lastName).trim() : '');
    const g = document.querySelector('input[name="gender"]:checked');
    set('gender', g ? (g.value === 'male' ? 'آقا' : 'خانم') : '');
    set('term', toFa(document.getElementById('current_term').value));
    const d = document.getElementById('diploma_type').value;
    set('diploma', d === 'technical_software' ? 'فنی‌وحرفه‌ای نرم‌افزار' : 'نظری');
    set('last', document.getElementById('is_last_term').checked ? 'بله' : 'خیر');
    set('days', toFa(document.getElementById('days_per_week').value) + ' روز');
    set('units', toFa(document.getElementById('max_units').value) + ' واحد');
    set('time', document.getElementById('earliest_time').value + ' تا ' + document.getElementById('latest_time').value);
    // In last-term mode, the sidebar "passed" row actually shows remaining courses
    const isLast = document.getElementById('is_last_term').checked;
    set('passed', toFa(isLast ? picked.remaining.size : picked.passed.size));
    set('failed', toFa(picked.failed.size));
    set('required', toFa(picked.required.size));
  }

  function renderReview() {
    const box = document.getElementById('reviewBox');
    if (!box) return;
    const firstName = document.getElementById('first_name').value.trim();
    const lastName = document.getElementById('last_name').value.trim();
    const g = document.querySelector('input[name="gender"]:checked');
    const diff = document.querySelector('input[name="difficulty"]:checked');
    const isLast = document.getElementById('is_last_term').checked;
    const rows = [
      ['نام و نام خانوادگی', (firstName + ' ' + lastName).trim()],
      ['جنسیت', g ? (g.value === 'male' ? 'آقا' : 'خانم') : ''],
      ['ترم جاری', toFa(document.getElementById('current_term').value)],
      ['نوع دیپلم', document.getElementById('diploma_type').value === 'technical_software' ? 'فنی‌وحرفه‌ای نرم‌افزار' : 'نظری'],
      ['ترم آخر', isLast ? 'بله' : 'خیر'],
      ['تعداد روز در هفته', toFa(document.getElementById('days_per_week').value)],
      ['حداکثر واحد', toFa(document.getElementById('max_units').value)],
      ['بازه زمانی', document.getElementById('earliest_time').value + ' تا ' + document.getElementById('latest_time').value],
      ['حداکثر فاصله کلاس‌ها', toFa(document.getElementById('max_gap_minutes').value) + ' دقیقه'],
      ['حداکثر درس عمومی', toFa(document.getElementById('max_general_courses').value)],
      isLast
        ? ['دروس باقی‌مانده', toFa(picked.remaining.size) + ' درس']
        : ['دروس پاس‌شده', toFa(picked.passed.size) + ' درس'],
      ['دروس تجدیدشده', toFa(picked.failed.size) + ' درس'],
      ['دروس موردنظر', toFa(picked.required.size) + ' درس'],
      ['شدت دشواری', diff ? ({light:'سبک',medium:'متوسط',heavy:'سنگین'})[diff.value] : ''],
    ];
    box.innerHTML = '<div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px 16px;">' +
      rows.map(([k,v]) => `<div><strong style="color:var(--text-muted); font-weight:600;">${k}:</strong> <span style="color:var(--text-strong); font-weight:700;">${v || '—'}</span></div>`).join('') +
      '</div>';
  }

  // Real-time sidebar update
  ['first_name', 'last_name', 'current_term', 'diploma_type', 'days_per_week', 'earliest_time', 'latest_time', 'max_general_courses', 'is_last_term'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', updateSidebar);
  });
  document.querySelectorAll('input[name="gender"]').forEach(r => r.addEventListener('change', updateSidebar));

  // ----- Build request payload -----
  function buildPayload() {
    const firstName = document.getElementById('first_name').value.trim();
    const lastName = document.getElementById('last_name').value.trim();
    const g = document.querySelector('input[name="gender"]:checked').value;
    const isLast = document.getElementById('is_last_term').checked;

    const payload = {
      first_name: firstName,
      last_name: lastName,
      gender: g,
      current_term: +document.getElementById('current_term').value,
      is_last_term: isLast,
      diploma_type: document.getElementById('diploma_type').value,
      days_per_week: +document.getElementById('days_per_week').value,
      max_units: +document.getElementById('max_units').value,
      earliest_time: document.getElementById('earliest_time').value,
      latest_time: document.getElementById('latest_time').value,
      max_gap_minutes: +document.getElementById('max_gap_minutes').value,
      max_general_courses: +document.getElementById('max_general_courses').value,
      failed_courses: Array.from(picked.failed),
      required_courses: Array.from(picked.required),
      difficulty_overrides: {}
    };

    if (isLast) {
      // Last-term mode: send remaining_courses instead of passed_courses.
      // passed_courses is intentionally omitted (the student is declaring
      // which courses are still left, not which ones they already passed).
      payload.passed_courses = [];
      payload.remaining_courses = Array.from(picked.remaining);
    } else {
      payload.passed_courses = Array.from(picked.passed);
      // remaining_courses is intentionally omitted in normal mode
    }

    // Difficulty preference (soft hint, not a per-course override)
    const diff = document.querySelector('input[name="difficulty"]:checked');
    if (diff && diff.value !== 'medium') {
      payload.difficulty_overrides.__preference = diff.value;
    }

    return payload;
  }

  // ----- Submit -----
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateStep(currentStep)) {
      showToast('لطفاً فیلدهای الزامی را تکمیل کنید.', 'error');
      return;
    }

    const payload = buildPayload();
    const overlay = document.getElementById('loadingOverlay');
    overlay.classList.add('show');

    // Save payload to sessionStorage for the result page (debug + retry)
    sessionStorage.setItem('termio_last_payload', JSON.stringify(payload));

    // Shortcut: FORCE_SAMPLE skips the backend entirely (UI-only demo)
    if (CFG.FORCE_SAMPLE) {
      try {
        const sr = await fetch(SAMPLE_RESPONSE_URL);
        const data = await sr.json();
        sessionStorage.setItem('termio_last_response', JSON.stringify(data));
        sessionStorage.setItem('termio_used_sample', '1');
        window.location.href = 'result.html';
      } catch (e2) {
        overlay.classList.remove('show');
        showToast('بارگذاری نمونه پاسخ ناموفق بود.', 'error');
      }
      return;
    }

    // Detect whether the backend origin differs from this page's origin
    // (cross-origin → CORS rules apply).
    let isCrossOrigin = false;
    try {
      const apiOrigin = new URL(API_ENDPOINT).origin;
      isCrossOrigin = apiOrigin !== window.location.origin;
    } catch (_) {}

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), CFG.REQUEST_TIMEOUT_MS || 45000);
      const res = await fetch(API_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!res.ok) {
        let errMsg = 'خطای سرور: ' + res.status;
        try {
          const ej = await res.json();
          errMsg = ej.detail || ej.message || errMsg;
        } catch (_) {}
        throw new Error(errMsg);
      }
      const data = await res.json();
      sessionStorage.setItem('termio_last_response', JSON.stringify(data));
      sessionStorage.removeItem('termio_used_sample');
      window.location.href = 'result.html';
    } catch (err) {
      // Fallback: offer sample response so the user can preview the UI
      overlay.classList.remove('show');

      // Build a helpful error message. The generic "Failed to fetch" from
      // the browser almost always means a network/CORS failure when the
      // request is cross-origin.
      const isLikelyCors = isCrossOrigin && (
        err.name === 'TypeError' ||
        /failed to fetch|networkerror|load failed/i.test(err.message)
      );

      let diag = 'خطا: ' + err.message;
      if (err.name === 'AbortError') {
        diag = 'پاسخی از سرور در زمان مقرر دریافت نشد (timeout).';
      } else if (isLikelyCors) {
        diag =
          'خطا: ' + err.message + '\n\n' +
          'احتمالاً دلیل: مرورگر درخواست cross-origin را مسدود کرده است (CORS).\n' +
          'مبدأ کلاینت: ' + window.location.origin + '\n' +
          'مقصد API:    ' + API_ENDPOINT + '\n\n' +
          'راه‌حل: مبدأ کلاینت را به CORS_ALLOWED_ORIGINS در تنظیمات Django اضافه کنید.\n' +
          'مثال: CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,' + window.location.origin;
      }

      const useSample = confirm(
        'اتصال به سرور برقرار نشد.\n' +
        diag + '\n\n' +
        'برای پیش‌نمایش رابط کاربری، از نمونه پاسخ استفاده می‌شود. ادامه می‌دهید؟'
      );
      if (useSample) {
        try {
          const sr = await fetch(SAMPLE_RESPONSE_URL);
          const data = await sr.json();
          sessionStorage.setItem('termio_last_response', JSON.stringify(data));
          sessionStorage.setItem('termio_used_sample', '1');
          window.location.href = 'result.html';
        } catch (e2) {
          showToast('بارگذاری نمونه پاسخ نیز ناموفق بود.', 'error');
        }
      }
    } finally {
      overlay.classList.remove('show');
    }
  });

  // ----- Init -----
  document.addEventListener('DOMContentLoaded', () => {
    refreshLastTermAvailability();
    applyLastTermMode(isLastTerm.checked);
    initPickers();
    updateSidebar();
  });
})();