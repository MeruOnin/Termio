/* ============================================================
   result.js — Renders API response (plans, week grid, courses)
   ============================================================ */

(function () {
  const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  // Grid hour range: 8:00 - 19:00 (each slot = 30 min)
  const GRID_START_MIN = 8 * 60;     // 480
  const GRID_END_MIN = 19 * 60;      // 1140
  const SLOT_MIN = 30;

  // Day name normalization (response uses day_name + day index)
  function dayName(day) {
    if (day == null) return '';
    return WEEKDAYS[day] || '';
  }

  // difficulty number -> label
  function diffLabel(d) {
    if (d === 1) return 'سبک';
    if (d === 2) return 'متوسط';
    if (d === 3) return 'سنگین';
    return '—';
  }

  function diffColor(d) {
    return d === 1 ? 'd1' : d === 2 ? 'd2' : d === 3 ? 'd3' : '';
  }

  // Determine block class by course type / general flag
  function blockClass(c) {
    if (c.is_general || c.course_type === 'general' || c.course_type === 'general-course' || c.course_type === 'general-skill') return 'general';
    // labs tend to be practical-heavy; mark "lab" if name includes آزمایشگاه/کارگاه
    const n = (c.course_name || '') + '';
    if (n.includes('آزمایشگاه') || n.includes('کارگاه')) return 'lab';
    return '';
  }

  // ----- Load response -----
  function loadResponse() {
    const raw = sessionStorage.getItem('termio_last_response');
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function emptyState() {
    const c = document.getElementById('plansContainer');
    c.innerHTML = `
      <div class="empty-state">
        <div class="icon">📅</div>
        <h2>برنامه‌ای برای نمایش وجود ندارد</h2>
        <p>هنوز برنامه‌ای ساخته نشده است یا نشست شما منقضی شده.</p>
        <a href="create.html" class="btn btn-primary">ساخت برنامه جدید</a>
      </div>`;
  }

  // ----- Render summary strip -----
  function renderSummary(data) {
    const strip = document.getElementById('summaryStrip');
    const s = data.summary || {};
    const student = data.student || {};
    const req = data.request || {};
    const planCount = (data.plans || []).length;
    const totalUnits = data.plans && data.plans[0] ? data.plans[0].total_units : '—';
    const shortfall = data.plans && data.plans[0] ? data.plans[0].shortfall_units : 0;

    const cards = [
      { label: 'تعداد برنامه پیشنهادی', value: toFa(planCount), sub: 'تا سقف ۳ گزینه' },
      { label: 'امتیاز بهترین برنامه', value: toFa(Math.round(s.best_plan_score || 0)), sub: s.has_valid_schedule ? 'برنامه معتبر' : '—' },
      { label: 'مجموع واحد بهترین برنامه', value: toFa(totalUnits), sub: shortfall > 0 ? 'کمبود: ' + toFa(shortfall) + ' واحد' : 'تطابق کامل با هدف' },
      { label: 'روزهای حضور در هفته', value: toFa(req.days_per_week || '—'), sub: 'طبق درخواست' }
    ];
    strip.innerHTML = cards.map(c => `
      <div class="stat-card">
        <div class="label">${c.label}</div>
        <div class="value">${c.value}</div>
        <div class="sub">${c.sub}</div>
      </div>
    `).join('');
  }

  // ----- Render plan jump-bar (all plans shown at once; bar = quick nav) -----
  function renderTabs(data) {
    const tabs = document.getElementById('planTabs');
    const plans = data.plans || [];
    if (plans.length === 0) { tabs.innerHTML = ''; return; }
    const bestRank = data.summary ? data.summary.best_plan_rank : 1;
    const isSingle = plans.length === 1;

    if (isSingle) {
      // No need for a jump bar when there is only one plan
      tabs.innerHTML = '';
      return;
    }

    tabs.innerHTML = `
      <span style="font-size:13px; color:var(--text-muted); font-weight:600; align-self:center; padding-left:4px;">
        ${toFa(plans.length)} برنامه پیشنهادی — برای پرش سریع:
      </span>` +
      plans.map((p, i) => {
        const isBest = p.rank === bestRank;
        return `
          <a class="plan-tab" href="#plan-${i}" data-plan-idx="${i}">
            <span class="rank-badge">گزینه ${toFa(p.rank)}</span>
            ${isBest ? '<span class="best-flag">بهترین</span>' : ''}
            <span style="opacity:.85;">${toFa(p.total_units)} واحد</span>
          </a>`;
      }).join('');

    // Smooth scroll on click (desktop only — carousel handles mobile).
    tabs.querySelectorAll('.plan-tab').forEach(t => {
      t.addEventListener('click', (e) => {
        e.preventDefault();
        const target = document.getElementById('plan-' + t.dataset.planIdx);
        if (target) {
          const headerH = 80;
          const y = target.getBoundingClientRect().top + window.pageYOffset - headerH;
          window.scrollTo({ top: y, behavior: 'smooth' });
        }
      });
    });

    // Highlight the active tab based on scroll position (desktop only).
    setupScrollSpy(plans.length);
  }

  // Scroll-spy: highlight the tab whose plan is currently in view
  let scrollSpyObserver = null;
  let scrollSpyTimer = null;
  function setupScrollSpy(count) {
    if (scrollSpyObserver) scrollSpyObserver.disconnect();
    const tabs = document.querySelectorAll('#planTabs .plan-tab');
    if (!tabs.length) return;

    const setActive = (idx) => {
      tabs.forEach((t, i) => t.classList.toggle('active', i === idx));
    };

    // Use IntersectionObserver as the primary mechanism, with a generous
    // rootMargin so the active plan is the one whose heading is near the top.
    scrollSpyObserver = new IntersectionObserver((entries) => {
      // Pick the entry with the highest intersection ratio that is intersecting
      let bestIdx = -1;
      let bestRatio = 0;
      entries.forEach(en => {
        if (en.isIntersecting && en.intersectionRatio > bestRatio) {
          bestRatio = en.intersectionRatio;
          bestIdx = +en.target.dataset.planIdx;
        }
      });
      if (bestIdx >= 0) setActive(bestIdx);
    }, {
      // top offset accounts for sticky header (64) + sticky tabs (~50) + a buffer
      rootMargin: '-130px 0px -55% 0px',
      threshold: [0, 0.1, 0.25, 0.5, 0.75, 1]
    });

    for (let i = 0; i < count; i++) {
      const el = document.getElementById('plan-' + i);
      if (el) {
        el.dataset.planIdx = i;
        scrollSpyObserver.observe(el);
      }
    }

    // Fallback: also recompute on scroll (covers edge cases where the
    // observer doesn't fire, e.g. very short plans).
    window.addEventListener('scroll', () => {
      clearTimeout(scrollSpyTimer);
      scrollSpyTimer = setTimeout(() => {
        let activeIdx = 0;
        for (let i = 0; i < count; i++) {
          const el = document.getElementById('plan-' + i);
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          // A plan is "active" if its top is at or above ~140px from viewport top
          if (rect.top <= 160) activeIdx = i;
        }
        setActive(activeIdx);
      }, 80);
    }, { passive: true });

    setActive(0);
  }

  // ----- Render warnings -----
  function renderWarnings(data) {
    const box = document.getElementById('warningsBox');
    const ws = data.warnings || [];
    if (ws.length === 0) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <div class="warn-list">
        ${ws.map(w => `
          <div class="warn-item">
            <span class="wi-title">⚠ توجه</span>
            ${w.message || w.note || JSON.stringify(w)}
          </div>
        `).join('')}
      </div>`;
  }

  // ----- Render week grid (desktop) -----
  // Uses explicit grid-column/grid-row placement so multi-slot class blocks
  // span correctly without disturbing neighbouring columns.
  function renderWeekGrid(plan) {
    const days = plan.days || [];
    const dayCols = [0, 1, 2, 3, 4, 5]; // Sat..Thu (Fri excluded)
    const totalSlots = Math.ceil((GRID_END_MIN - GRID_START_MIN) / SLOT_MIN);

    // Build a map: (dayIdx, slotIdx) -> class info (with isStart flag)
    const cellMap = {};
    days.forEach(d => {
      (d.classes || []).forEach(c => {
        const startSlot = Math.floor((c.start - GRID_START_MIN) / SLOT_MIN);
        const endSlot = Math.ceil((c.end - GRID_START_MIN) / SLOT_MIN);
        const span = endSlot - startSlot;
        cellMap[d.day + ':' + startSlot] = { cls: c, span: span, isStart: true };
        // Mark covered (continuation) slots
        for (let s = startSlot + 1; s < endSlot; s++) {
          cellMap[d.day + ':' + s] = { covered: true };
        }
      });
    });

    // Header row = row 1; slots start at row 2
    let html = `<div class="week-grid-wrap"><div class="week-grid-view" style="--days-count:${dayCols.length};">`;
    // Corner
    html += `<div class="wgv-corner" style="grid-row:1; grid-column:1;"></div>`;
    // Day headers
    dayCols.forEach((d, i) => {
      html += `<div class="wgv-day-head" style="grid-row:1; grid-column:${i + 2};">${dayName(d)}</div>`;
    });
    // Time rows + slots
    for (let s = 0; s < totalSlots; s++) {
      const tStart = GRID_START_MIN + s * SLOT_MIN;
      const gridRow = s + 2;
      // Time label cell
      html += `<div class="wgv-time" style="grid-row:${gridRow}; grid-column:1;">${fmtTime(tStart)}</div>`;
      // Day cells
      dayCols.forEach((d, i) => {
        const key = d + ':' + s;
        const cell = cellMap[key];
        const col = i + 2;
        if (!cell) {
          html += `<div class="wgv-slot" style="grid-row:${gridRow}; grid-column:${col};"></div>`;
          return;
        }
        if (cell.covered) {
          // Cell is covered by a spanning class above; emit nothing.
          return;
        }
        // Start of a class — render block spanning rows
        const c = cell.cls;
        const span = cell.span;
        const isGeneral = c.course_type === 'general' || c.course_type === 'general-course' || c.course_type === 'general-skill';
        const isLab = (c.course_name || '').includes('آزمایشگاه') || (c.course_name || '').includes('کارگاه');
        const bc = isGeneral ? 'general' : (isLab ? 'lab' : '');
        html += `<div class="wgv-slot" style="grid-row:${gridRow} / span ${span}; grid-column:${col}; padding:0;">
          <div class="wgv-class ${bc}">
            <span class="wgv-diff ${diffColor(c.difficulty)}"></span>
            <div class="wgv-name">${c.course_name}</div>
            <div class="wgv-time-s">${c.start_time} - ${c.end_time}</div>
            ${c.instructor ? '<div class="wgv-loc">' + c.instructor + '</div>' : ''}
          </div>
        </div>`;
      });
    }
    html += `</div></div>`;
    return html;
  }

  function fmtTime(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return toFa(String(h).padStart(2, '0')) + ':' + toFa(String(m).padStart(2, '0'));
  }

  // ----- Render day list (mobile) -----
  // On mobile this becomes a horizontal day-tab strip: tapping a day shows
  // only that day's classes (no long vertical scroll through all days).
  function renderDayList(plan) {
    const days = plan.days || [];
    if (days.length === 0) return '<p style="color:var(--text-muted);">کلاسی در این برنامه وجود ندارد.</p>';

    const cards = days.map(d => {
      const classes = d.classes.slice().sort((a, b) => a.start - b.start);
      return `
        <div class="day-card" data-day-idx="${days.indexOf(d)}">
          <div class="dc-head">
            <span>${d.day_name || dayName(d.day)}</span>
            <span class="cnt">${toFa(classes.length)} کلاس</span>
          </div>
          <div class="dc-body">
            ${classes.map(c => {
              const bc = blockClass(c);
              const isGen = bc === 'general';
              const isLab = bc === 'lab';
              const tag = isGen ? '<span class="dc-tag">عمومی</span>' : (isLab ? '<span class="dc-tag">آزمایشگاه</span>' : '<span class="dc-tag">تخصصی</span>');
              return `
                <div class="day-class ${bc}">
                  <div class="dc-name">${c.course_name} ${tag}</div>
                  <div class="dc-time">⏱ ${c.start_time} - ${c.end_time}</div>
                  <div class="dc-meta">
                    ${c.instructor ? '👨‍🏫 ' + c.instructor : ''}
                    ${c.location ? ' · 📍 ' + c.location : ''}
                    ${c.units ? ' · ' + toFa(c.units) + ' واحد' : ''}
                    ${c.difficulty ? ' · دشواری: ' + diffLabel(c.difficulty) : ''}
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>`;
    }).join('');

    // Tab strip + panels. The first day is active by default.
    const tabs = days.map((d, i) => `
      <button class="day-tab${i === 0 ? ' is-active' : ''}" data-day-tab="${i}">
        ${d.day_name || dayName(d.day)}
        <span class="day-tab-cnt">${toFa(d.classes.length)}</span>
      </button>`).join('');

    const panels = days.map((d, i) => `
      <div class="day-panel${i === 0 ? ' is-active' : ''}" data-day-panel="${i}">
        <div class="dc-head">
          <span>${d.day_name || dayName(d.day)}</span>
          <span class="cnt">${toFa(d.classes.length)} کلاس</span>
        </div>
        <div class="dc-body">
          ${d.classes.slice().sort((a, b) => a.start - b.start).map(c => {
            const bc = blockClass(c);
            const isGen = bc === 'general';
            const isLab = bc === 'lab';
            const tag = isGen ? '<span class="dc-tag">عمومی</span>' : (isLab ? '<span class="dc-tag">آزمایشگاه</span>' : '<span class="dc-tag">تخصصی</span>');
            return `
              <div class="day-class ${bc}">
                <div class="dc-name">${c.course_name} ${tag}</div>
                <div class="dc-time">⏱ ${c.start_time} - ${c.end_time}</div>
                <div class="dc-meta">
                  ${c.instructor ? '👨‍🏫 ' + c.instructor : ''}
                  ${c.location ? ' · 📍 ' + c.location : ''}
                  ${c.units ? ' · ' + toFa(c.units) + ' واحد' : ''}
                  ${c.difficulty ? ' · دشواری: ' + diffLabel(c.difficulty) : ''}
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>`).join('');

    // day-cards (legacy vertical) is hidden; day-tabs + day-panels are the
    // new mobile UI. Both coexist; CSS decides which shows.
    return `
      <div class="day-list">
        ${cards}
        <div class="day-tabs-strip" role="tablist">${tabs}</div>
        <div class="day-panels">${panels}</div>
      </div>`;
  }

  // ----- Render coordination courses -----
  function renderCoordination(plan) {
    const cs = plan.coordination_courses || [];
    if (cs.length === 0) return '';
    return `
      <div class="coord-card">
        <h3>دروس هماهنگی (بدون زمان‌بندی ثابت)</h3>
        <p>دروس زیر فاقد زمان‌بندی ثابت کلاس هستند و زمان‌بندی آن‌ها با هماهنگی مدیر گروه و استاد مربوطه انجام می‌شود.</p>
        <div class="coord-list">
          ${cs.map(c => `
            <div class="coord-item">
              <div class="ci-name">${c.course_name}</div>
              <div class="ci-meta">
                کد: ${toFa(c.course_code)} · ${toFa(c.units)} واحد<br>
                استاد: ${c.instructor || '—'}
              </div>
            </div>
          `).join('')}
        </div>
      </div>`;
  }

  // ----- Render selected courses table -----
  function renderSelectedCourses(plan) {
    const cs = plan.selected_courses || [];
    if (cs.length === 0) return '';
    const total = cs.reduce((s, c) => s + (c.units || 0), 0);
    return `
      <div class="courses-block print-courses">
        <h3>دروس انتخابی این برنامه <span style="font-size:13px; color:var(--text-muted); font-weight:600;">(مجموع: ${toFa(total)} واحد)</span></h3>
        <div class="courses-table-wrap">
          <table class="courses-table">
            <thead>
              <tr>
                <th>کد درس</th>
                <th>نام درس</th>
                <th>استاد</th>
                <th>واحد</th>
                <th>نوع</th>
                <th>کد گروه</th>
              </tr>
            </thead>
            <tbody>
              ${cs.map(c => {
                const type = c.is_general ? 'عمومی' :
                             c.is_coordination ? 'هماهنگی' :
                             (c.course_type === 'base' ? 'پایه' :
                              c.course_type === 'optional-selective' ? 'اختیاری-تخصصی' :
                              c.course_type === 'compensatory' ? 'جبرانی' :
                              c.course_type === 'pre-university' ? 'پیش‌نیاز' :
                              c.course_type === 'general-skill' ? 'مهارت عمومی' : 'تخصصی');
                const cls = c.is_general ? 'type-general' :
                            c.course_type === 'base' ? 'type-base' :
                            c.course_type === 'optional-selective' ? 'type-optional-selective' :
                            c.course_type === 'compensatory' ? 'type-compensatory' :
                            c.course_type === 'pre-university' ? 'type-pre-university' :
                            'type-specialized';
                return `
                  <tr>
                    <td>${toFa(c.course_code)}</td>
                    <td style="font-weight:600;">${c.course_name}</td>
                    <td>${c.instructor || '—'}</td>
                    <td>${toFa(c.units)}</td>
                    <td><span class="tag ${cls}">${type}</span></td>
                    <td>${c.offering_code ? toFa(c.offering_code) : '—'}</td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  // ----- Render metrics -----
  function renderMetrics(plan) {
    const m = plan.metrics || {};
    const gaps = m.gaps || [];
    const nonZeroGaps = gaps.filter(g => g > 0);
    return `
      <div class="courses-block">
        <h3>شاخص‌های کیفیت برنامه</h3>
        <div class="metrics-grid">
          <div class="metric-box"><div class="v">${toFa(plan.total_units)}</div><div class="l">مجموع واحد</div></div>
          <div class="metric-box"><div class="v">${toFa(plan.day_count)}</div><div class="l">روز حضور</div></div>
          <div class="metric-box"><div class="v">${toFa(m.max_gap_minutes || 0)}</div><div class="l">بیشترین فاصله (دقیقه)</div></div>
          <div class="metric-box"><div class="v">${toFa(m.total_gap_minutes || 0)}</div><div class="l">مجموع فاصله‌ها (دقیقه)</div></div>
          <div class="metric-box"><div class="v">${toFa(m.heavy_days || 0)}</div><div class="l">روزهای سنگین</div></div>
          <div class="metric-box"><div class="v">${toFa(nonZeroGaps.length)}</div><div class="l">تعداد فاصله‌ها</div></div>
          <div class="metric-box"><div class="v">${toFa(plan.score ? Math.round(plan.score) : 0)}</div><div class="l">امتیاز برنامه</div></div>
          <div class="metric-box"><div class="v">${plan.is_exact_unit_target ? '✓' : '—'}</div><div class="l">تطابق با هدف واحد</div></div>
        </div>
      </div>`;
  }

  // ----- Render all plans (shown sequentially, all visible) -----
  function renderPlans(data) {
    const container = document.getElementById('plansContainer');
    const plans = data.plans || [];
    if (plans.length === 0) {
      container.innerHTML = `<div class="empty-state"><div class="icon">📭</div><h2>گزینه‌ای یافت نشد</h2><p>با توجه به محدودیت‌های واردشده، سامانه نتوانست برنامه معتبری تولید کند. لطفاً محدودیت‌ها را تعدیل کنید.</p><a href="create.html" class="btn btn-primary">تلاش دوباره</a></div>`;
      return;
    }
    const bestRank = data.summary ? data.summary.best_plan_rank : null;
    container.innerHTML = plans.map((p, i) => `
      <section class="plan-section ${bestRank && p.rank === bestRank ? 'is-best' : ''}" id="plan-${i}" data-plan-idx="${i}">
        <div class="plan-section-head">
          <div>
            <span class="ps-eyebrow">گزینه ${toFa(p.rank)}${bestRank && p.rank === bestRank ? ' — بهترین پیشنهاد' : ''}</span>
            <h2 class="ps-title">برنامه هفتگی${bestRank && p.rank === bestRank ? ' برتر' : ''}</h2>
          </div>
          <div class="ps-pillset">
            <span class="meta-pill">${toFa(p.total_units)} واحد</span>
            <span class="meta-pill">${toFa(p.day_count)} روز</span>
            <span class="meta-pill">بیشترین فاصله: ${toFa(p.max_gap_minutes_in_plan || 0)} دقیقه</span>
            ${p.shortfall_units > 0 ? '<span class="meta-pill" style="background:var(--warn-bg); color:var(--warn); border-color:#f0d9b0;">کمبود: ' + toFa(p.shortfall_units) + ' واحد</span>' : ''}
            <span class="meta-pill" style="background:var(--azad-blue); color:#fff;">امتیاز: ${toFa(Math.round(p.score || 0))}</span>
          </div>
        </div>
        <div class="week-grid print-schedule">
          <div style="padding:16px;">
            ${renderWeekGrid(p)}
            <div class="day-list">${renderDayList(p)}</div>
          </div>
        </div>
        ${renderCoordination(p)}
        ${renderSelectedCourses(p)}
        ${renderMetrics(p)}
        ${i < plans.length - 1 ? '<div class="plan-separator"><span>پایان گزینه ' + toFa(p.rank) + '</span></div>' : ''}
      </section>
    `).join('');
  }

  // ----- Render meta -----
  function renderMeta(data) {
    const box = document.getElementById('metaBox');
    const m = data.meta || {};
    if (!m || Object.keys(m).length === 0) { box.innerHTML = ''; return; }
    const items = [];
    if (m.candidate_courses != null) items.push(['تعداد درس کاندید', toFa(m.candidate_courses)]);
    if (m.courses_with_usable_offerings_in_time_window != null) items.push(['درس با گروه زمانی مناسب', toFa(m.courses_with_usable_offerings_in_time_window)]);
    if (m.maximum_possible_units_before_timetable_conflicts != null) items.push(['حداکثر واحد ممکن قبل از تداخل', toFa(m.maximum_possible_units_before_timetable_conflicts)]);
    if (m.last_term_rule) items.push(['قاعده ترم آخر', m.last_term_rule]);
    if (m.bridging_course_rule) items.push(['قاعده دروس جبرانی', m.bridging_course_rule]);
    if (m.unscheduled_course_rule) items.push(['قاعده دروس بدون زمان‌بندی', m.unscheduled_course_rule]);
    if (m.unit_target_rule) items.push(['قاعده هدف واحد', m.unit_target_rule]);
    if (m.gap_policy) items.push(['سیاست فاصله', m.gap_policy]);
    if (m.note) items.push(['یادداشت', m.note]);

    box.innerHTML = `
      <div class="courses-block">
        <h3>یادداشت‌ها و قواعد اعمال‌شده</h3>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px 18px; font-size:13px;">
          ${items.map(([k,v]) => `<div style="padding:6px 0; border-bottom:1px dashed var(--azad-line);"><strong style="color:var(--text-muted); font-weight:600; display:block; font-size:12px;">${k}</strong><span style="color:var(--text-strong);">${v}</span></div>`).join('')}
        </div>
      </div>`;
  }

  // ----- Header meta -----
  function renderHeaderMeta(data) {
    const el = document.getElementById('resultMeta');
    const s = data.student || {};
    const name = (s.first_name || '') + ' ' + (s.last_name || '');
    const parts = [];
    if (name.trim()) parts.push(name.trim());
    if (s.current_term) parts.push('ترم ' + toFa(s.current_term));
    if (s.is_last_term != null) parts.push(s.is_last_term ? 'ترم آخر' : 'ترم عادی');
    if (data.semester) parts.push('نیمسال ' + toFa(data.semester));
    if (data.generated_at) {
      const d = new Date(data.generated_at);
      parts.push('تاریخ تولید: ' + toFa(d.toLocaleDateString('fa-IR')));
    }
    if (sessionStorage.getItem('termio_used_sample')) {
      parts.push('پیش‌نمایش با داده نمونه');
    }
    el.textContent = parts.join(' · ');
  }

  // ----- Print -----
  // Trim the DOM for printing: keep only the first 3 plans, drop separators and
  // restore afterwards. This avoids phantom blank pages from hidden elements.
  let _printStash = null;
  window.addEventListener('beforeprint', () => {
    const plans = Array.from(document.querySelectorAll('.plan-section'));
    const removed = [];
    // Remove plans after the third
    plans.slice(3).forEach(p => { removed.push(p); p.remove(); });
    // Remove plan separators (they don't belong in print)
    document.querySelectorAll('.plan-separator').forEach(s => { removed.push(s); s.remove(); });
    _printStash = removed;
  });
  window.addEventListener('afterprint', () => {
    if (!_printStash) return;
    const container = document.getElementById('plansContainer');
    _printStash.forEach(el => container.appendChild(el));
    _printStash = null;
  });
  document.getElementById('printBtn').addEventListener('click', () => window.print());

  // ----- Init -----
  // ----- Mobile carousel: swipe / buttons between plans -----
  // Only active on mobile (<=640px) where the container is a scroll-snap
  // carousel. On desktop it's a no-op.
  let carouselState = { count: 0, current: 0, container: null };

  function initCarousel(planCount) {
    carouselState.count = planCount;
    carouselState.container = document.getElementById('plansContainer');
    const nav = document.getElementById('planCarouselNav');
    const prevBtn = document.getElementById('pcPrev');
    const nextBtn = document.getElementById('pcNext');
    const indicator = document.getElementById('pcIndicator');

    if (!nav || planCount <= 1) {
      if (nav) nav.style.display = 'none';
      return;
    }

    // Build indicator dots
    indicator.innerHTML = planCount > 1
      ? Array.from({ length: planCount }, (_, i) =>
          `<span class="pc-dot ${i === 0 ? 'active' : ''}" data-idx="${i}"></span>`
        ).join('') + `<span class="pc-count" style="margin-right:8px;">۱ از ${toFa(planCount)}</span>`
      : '';
    // Persian numerals for the count label
    const countLabel = indicator.querySelector('.pc-count');
    if (countLabel) countLabel.textContent = toFa(1) + ' از ' + toFa(planCount);

    function updateActive(idx) {
      carouselState.current = idx;
      // Update dots
      indicator.querySelectorAll('.pc-dot').forEach((d, i) =>
        d.classList.toggle('active', i === idx)
      );
      if (countLabel) countLabel.textContent = toFa(idx + 1) + ' از ' + toFa(planCount);
      // Update buttons
      prevBtn.disabled = idx === 0;
      nextBtn.disabled = idx === planCount - 1;
    }

    function goTo(idx) {
      idx = Math.max(0, Math.min(planCount - 1, idx));
      const sections = carouselState.container.querySelectorAll('.plan-section');
      const target = sections[idx];
      if (target) {
        // Use scrollIntoView with inline start for carousel alignment
        target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
      updateActive(idx);
    }

    prevBtn.addEventListener('click', () => goTo(carouselState.current - 1));
    nextBtn.addEventListener('click', () => goTo(carouselState.current + 1));

    // Track scroll position to update the active indicator
    let scrollTimer = null;
    carouselState.container.addEventListener('scroll', () => {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        const sections = carouselState.container.querySelectorAll('.plan-section');
        const containerLeft = carouselState.container.scrollLeft;
        const containerWidth = carouselState.container.clientWidth;
        let activeIdx = 0;
        let bestDist = Infinity;
        sections.forEach((s, i) => {
          // Distance from section center to container center
          const sCenter = s.offsetLeft + s.offsetWidth / 2;
          const cCenter = containerLeft + containerWidth / 2;
          const dist = Math.abs(sCenter - cCenter);
          if (dist < bestDist) { bestDist = dist; activeIdx = i; }
        });
        updateActive(activeIdx);
      }, 80);
    }, { passive: true });

    // Keyboard arrows (RTL: ArrowLeft = next, ArrowRight = prev)
    document.addEventListener('keydown', (e) => {
      if (window.innerWidth > 640) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(carouselState.current + 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(carouselState.current - 1); }
    });

    // Dot click
    indicator.querySelectorAll('.pc-dot').forEach(d => {
      d.addEventListener('click', () => goTo(+d.dataset.idx));
    });

    updateActive(0);
  }

  // ----- Mobile day-tabs: switch between days without scrolling -----
  // Each plan has a horizontal tab strip (one tab per day); tapping a tab
  // shows that day's classes and hides the others.
  function initDayTabs() {
    document.querySelectorAll('.day-tabs-strip').forEach(strip => {
      strip.querySelectorAll('.day-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          const idx = tab.dataset.dayTab;
          const list = tab.closest('.day-list');
          if (!list) return;
          list.querySelectorAll('.day-tab').forEach(t => t.classList.toggle('is-active', t === tab));
          list.querySelectorAll('.day-panel').forEach(p =>
            p.classList.toggle('is-active', p.dataset.dayPanel === idx)
          );
          // Scroll the active tab into view within the strip (for many days)
          tab.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        });
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const data = loadResponse();
    if (!data) {
      emptyState();
      return;
    }
    renderHeaderMeta(data);
    renderSummary(data);
    renderTabs(data);
    renderWarnings(data);
    renderPlans(data);
    renderMeta(data);
    initCarousel((data.plans || []).length);
    initDayTabs();
  });
})();