/**
 * VidyaSync ERP v3 — UI Rendering Module
 * Wing-Isolated TGT (6-10) & PGT (11-12) Views, Explicit Dual-Class Joined Labels,
 * Upload/Import Preview & Clash Checker, and Teacher-First Constraint Editor.
 */
(function (global) {
  'use strict';

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDualClassLabel(classList) {
    return (classList || []).map((c) => `Class ${c}`).join(' + ');
  }

  function renderWingSwitcher(state) {
    document.querySelectorAll('.wing-btn').forEach((btn) => {
      const active = btn.dataset.wing === state.activeWing;
      btn.className = active
        ? 'wing-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 text-white shadow-sm transition'
        : 'wing-btn px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:text-slate-900 transition';
    });

    const mbBtn = document.getElementById('btn-toggle-manual-builder');
    if (mbBtn) {
      mbBtn.textContent = state.manualBuilderMode ? 'Manual Builder: ON' : 'Manual Builder: OFF';
      mbBtn.className = state.manualBuilderMode
        ? 'px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-sm transition'
        : 'px-3 py-2 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold transition';
    }

    const snapSelect = document.getElementById('snapshot-select');
    if (snapSelect) {
      const snaps = state.snapshots || [];
      snapSelect.innerHTML =
        `<option value="">History / Snapshots (${snaps.length})</option>` +
        snaps.map((s) => `<option value="${esc(s.id)}">${esc(s.label)} (${esc(s.wing)})</option>`).join('');
    }
  }

  function renderKpiStrip(state, dailyResult) {
    const el = document.getElementById('kpi-strip');
    if (!el) return;
    const stats = state.solverStats;
    const dayAtt = (state.attendanceByDay && state.attendanceByDay[state.activeDay]) || {};
    const unavailableCount = Object.values(dayAtt).filter((a) => a && a.mode && a.mode !== 'present').length;
    const logCount = dailyResult.logs.length;

    const tgtCount = state.classes.filter((c) => c.wing === 'TGT').length;
    const pgtCount = state.classes.filter((c) => c.wing === 'PGT').length;

    el.innerHTML = `
      <span class="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">${tgtCount} TGT + ${pgtCount} PGT</span>
      <span class="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">${state.teachers.length} Faculty</span>
      ${
        stats
          ? `<span class="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">${stats.filledSlots}/${stats.totalSlots} Slots</span>`
          : ''
      }
      <span class="px-2 py-1 rounded-lg ${
        unavailableCount > 0 ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-600'
      } font-medium">${state.activeDay}: ${unavailableCount} Unavail. (${logCount} Adj.)</span>
    `;

    const badge = document.getElementById('log-count-badge');
    if (badge) {
      badge.textContent = String(logCount);
      badge.className =
        logCount > 0
          ? 'px-1.5 py-0.5 text-xs rounded-full bg-amber-500 text-white font-semibold'
          : 'px-1.5 py-0.5 text-xs rounded-full bg-slate-200 text-slate-700 font-semibold';
    }
  }

  function renderAttendanceSidebar(state, searchQuery, sidebarCadreFilter) {
    const listEl = document.getElementById('faculty-attendance-list');
    const summaryEl = document.getElementById('shortage-summary-pill');
    const daySelect = document.getElementById('sim-day-select');
    const cadreSelect = document.getElementById('sidebar-cadre-filter');
    if (!listEl || !summaryEl) return;

    if (daySelect) daySelect.value = state.activeDay;
    if (cadreSelect) cadreSelect.value = sidebarCadreFilter || 'ALL';

    const dayAtt = (state.attendanceByDay && state.attendanceByDay[state.activeDay]) || {};
    const ctByTeacher = new Map(state.classes.map((c) => [c.classTeacherId, c.id]));
    const q = (searchQuery || '').trim().toLowerCase();

    const filtered = state.teachers.filter((t) => {
      if (sidebarCadreFilter && sidebarCadreFilter !== 'ALL' && t.cadre !== sidebarCadreFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.dept.toLowerCase().includes(q) ||
        t.cadre.toLowerCase().includes(q) ||
        (t.isReserve && 'reserve'.includes(q)) ||
        (ctByTeacher.get(t.id) || '').toLowerCase().includes(q)
      );
    });

    let absentCnt = 0;
    let lateCnt = 0;
    let earlyCnt = 0;
    for (const a of Object.values(dayAtt)) {
      if (a?.mode === 'absent') absentCnt++;
      else if (a?.mode === 'late') lateCnt++;
      else if (a?.mode === 'early') earlyCnt++;
    }
    const presentCnt = state.teachers.length - absentCnt - lateCnt - earlyCnt;

    summaryEl.innerHTML = `
      <span>Present: <strong class="text-emerald-700">${presentCnt}</strong></span>
      <span>Leave: <strong class="text-rose-600">${absentCnt}</strong></span>
      <span>Late: <strong class="text-amber-600">${lateCnt}</strong></span>
      <span>Early: <strong class="text-indigo-600">${earlyCnt}</strong></span>
    `;

    const periodOpts = (selected, min, max, prefix) => {
      let html = '';
      for (let i = min; i <= max; i++) {
        html += `<option value="${i}" ${Number(selected) === i ? 'selected' : ''}>${prefix} P${i}</option>`;
      }
      return html;
    };

    listEl.innerHTML = filtered
      .map((t) => {
        const att = dayAtt[t.id] || { mode: 'present', fromPeriod: 3, afterPeriod: 5 };
        const mode = att.mode || 'present';
        const ctClass = ctByTeacher.get(t.id);
        const rowBg =
          mode === 'absent'
            ? 'bg-rose-50/70'
            : mode === 'late'
              ? 'bg-amber-50/70'
              : mode === 'early'
                ? 'bg-indigo-50/60'
                : 'hover:bg-slate-50';
        const cadreBadge =
          t.cadre === 'PGT'
            ? '<span class="px-1 py-0.5 rounded bg-violet-100 text-violet-800 text-[9px] font-bold shrink-0">PGT</span>'
            : t.cadre === 'SHARED'
              ? '<span class="px-1 py-0.5 rounded bg-slate-200 text-slate-800 text-[9px] font-bold shrink-0">SHARED</span>'
              : '<span class="px-1 py-0.5 rounded bg-sky-100 text-sky-800 text-[9px] font-bold shrink-0">TGT</span>';

        return `
          <div class="p-2 rounded-lg ${rowBg} transition space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-slate-800 truncate flex items-center gap-1">
                  <span class="px-1 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[9px] font-bold shrink-0">${esc(t.id)}</span>
                  ${cadreBadge}
                  <span class="truncate">${esc(t.name)}</span>
                  ${t.isReserve ? '<span class="px-1 py-0.5 rounded bg-teal-100 text-teal-800 text-[9px] font-bold shrink-0">RESERVE</span>' : ''}
                </div>
                <div class="text-[11px] text-slate-500 truncate">
                  ${esc(t.dept)}${ctClass ? ` • <span class="text-sky-700 font-medium">CT ${esc(ctClass)}</span>` : ''}
                </div>
              </div>
              <select
                data-att-mode="${esc(t.id)}"
                aria-label="Attendance status for ${esc(t.name)}"
                class="shrink-0 rounded-md text-[11px] font-semibold border px-1.5 py-1 bg-white ${
                  mode === 'absent'
                    ? 'border-rose-300 text-rose-700'
                    : mode === 'late'
                      ? 'border-amber-300 text-amber-800'
                      : mode === 'early'
                        ? 'border-indigo-300 text-indigo-800'
                        : 'border-emerald-200 text-emerald-700'
                }"
              >
                <option value="present" ${mode === 'present' ? 'selected' : ''}>Present</option>
                <option value="absent" ${mode === 'absent' ? 'selected' : ''}>Full Leave</option>
                <option value="late" ${mode === 'late' ? 'selected' : ''}>Late Arrival</option>
                <option value="early" ${mode === 'early' ? 'selected' : ''}>Early Leave</option>
              </select>
            </div>
            ${
              mode === 'late'
                ? `<div class="flex items-center justify-end gap-1.5 text-[11px]">
                    <span class="text-amber-800 font-medium">Available from:</span>
                    <select data-att-from="${esc(t.id)}" class="rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                      ${periodOpts(att.fromPeriod || 3, 2, 8, 'From')}
                    </select>
                  </div>`
                : mode === 'early'
                  ? `<div class="flex items-center justify-end gap-1.5 text-[11px]">
                      <span class="text-indigo-800 font-medium">Leaving after:</span>
                      <select data-att-after="${esc(t.id)}" class="rounded border border-indigo-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-indigo-900">
                        ${periodOpts(att.afterPeriod || 5, 1, 7, 'After')}
                      </select>
                    </div>`
                  : ''
            }
          </div>
        `;
      })
      .join('');
  }

  function renderSlotCell(slot, teacherMap, isActiveDay, classId, day, period, isManualBuilder) {
    const editAttr = `data-edit-cell="${esc(classId)}|${esc(day)}|${period}" title="Click to manually assign or override this period"`;
    if (!slot) {
      return `<td ${editAttr} class="p-2 border-b border-r border-slate-200 text-center text-xs ${isManualBuilder ? 'text-teal-700 bg-teal-50/30 font-semibold' : 'text-slate-400 bg-slate-50/40'} cursor-pointer hover:bg-teal-50/60 transition">${isManualBuilder ? '+ Assign' : '—'}</td>`;
    }

    const adj = isActiveDay ? slot.adjustment : null;
    const manual = isActiveDay ? slot.manualOverride : null;
    const baseTeacher = slot.teacherId ? teacherMap.get(slot.teacherId) : null;
    let cellClass = 'bg-white border-slate-200 text-slate-800';
    let badgeHtml = '';
    let mainSubject = slot.subject;
    let subLine = baseTeacher ? `${baseTeacher.name} (${baseTeacher.cadre})` : slot.teacherId || 'Free / Library';

    if (adj) {
      if (adj.priority === 1 || adj.priority === 2) {
        cellClass = 'bg-purple-50 border-purple-200 text-purple-950';
        const dual = formatDualClassLabel(adj.mergedClasses);
        badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-purple-600 text-white text-[10px] font-bold mb-1">JOINED: ${esc(dual)}</span>`;
        mainSubject = adj.subject;
        subLine = `${esc(adj.coveringTeacherName)} (covers ${esc(adj.absentTeacherName)})`;
      } else if (adj.priority === 3) {
        cellClass = 'bg-amber-50 border-amber-200 text-amber-950';
        badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold mb-1">${adj.isReserve ? `${esc(adj.wing)} RESERVE SUB` : 'ARRANGEMENT'}</span>`;
        subLine = `${esc(adj.coveringTeacherName)} (sub for ${esc(adj.absentTeacherName)})`;
      } else if (adj.priority === 4) {
        cellClass = 'bg-rose-100 border-rose-300 text-rose-950';
        badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold mb-1">HALL ALERT</span>`;
        subLine = 'Assembly Hall / Library';
      }
    } else if (manual || slot.isManualMaster) {
      cellClass = 'bg-teal-50 border-teal-300 text-teal-950';
      if (manual?.mode === 'join' && manual.mergedClasses) {
        badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-bold mb-1">MANUAL JOIN: ${esc(formatDualClassLabel(manual.mergedClasses))}</span>`;
        subLine = `${esc(manual.teacherName)}`;
      } else if (manual?.mode === 'free') {
        badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-bold mb-1">MANUAL FREE</span>`;
      } else {
        badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-bold mb-1">MANUAL</span>`;
      }
    } else if (slot.isClassTeacherPeriod) {
      cellClass = 'bg-sky-50 border-sky-200 text-sky-950';
      badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold mb-1">P1 CLASS TEACHER</span>`;
    } else if (slot.isPermanentJoined) {
      cellClass = 'bg-indigo-50 border-indigo-200 text-indigo-950';
      const allJoined = [classId, ...(slot.joinedWith || [])].sort();
      badgeHtml = `<span class="inline-block px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold mb-1">JOINED: ${esc(formatDualClassLabel(allJoined))}</span>`;
    }

    return `
      <td ${editAttr} class="p-2 border-b border-r ${cellClass} align-top min-w-[140px] cursor-pointer hover:ring-2 hover:ring-inset hover:ring-teal-500 transition">
        ${badgeHtml}
        <div class="text-xs font-bold leading-snug">${esc(mainSubject)}</div>
        <div class="text-[11px] opacity-85 leading-tight mt-0.5">${esc(subLine)}</div>
      </td>
    `;
  }

  function renderClassTimetableView(state, dailyResult, gradeFilter, sectionFilter) {
    const container = document.getElementById('class-timetable-container');
    const gradeSelect = document.getElementById('filter-grade');
    const sectionSelect = document.getElementById('filter-section');
    if (!container || !gradeSelect || !sectionSelect) return;

    const { DAYS, DAY_NAMES, PERIODS } = global.SchoolData;
    const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));

    // Filter classes by activeWing
    const wingClasses =
      state.activeWing === 'ALL'
        ? state.classes
        : state.classes.filter((c) => c.wing === state.activeWing);

    const availableGrades = Array.from(new Set(wingClasses.map((c) => c.grade))).sort((a, b) => a - b);
    gradeSelect.innerHTML =
      `<option value="ALL">All Grades in ${state.activeWing === 'ALL' ? 'School' : `${state.activeWing} Wing`}</option>` +
      availableGrades.map((g) => `<option value="${g}">Class ${g} (${g >= 11 ? 'PGT' : 'TGT'})</option>`).join('');

    const effectiveGrade =
      gradeFilter === 'ALL' || availableGrades.includes(Number(gradeFilter)) ? String(gradeFilter) : 'ALL';
    gradeSelect.value = effectiveGrade;

    const classesInGrade =
      effectiveGrade === 'ALL'
        ? wingClasses
        : wingClasses.filter((c) => String(c.grade) === effectiveGrade);

    sectionSelect.innerHTML =
      `<option value="ALL">${effectiveGrade === 'ALL' ? `All ${classesInGrade.length} Classes` : `All Grade ${esc(effectiveGrade)} Sections`}</option>` +
      classesInGrade.map((c) => `<option value="${esc(c.id)}">${esc(c.id)} (${esc(c.stream)})</option>`).join('');

    const effectiveSec =
      sectionFilter === 'ALL' || classesInGrade.some((c) => c.id === sectionFilter) ? sectionFilter : 'ALL';
    sectionSelect.value = effectiveSec;

    const visibleClasses =
      effectiveSec === 'ALL' ? classesInGrade : classesInGrade.filter((c) => c.id === effectiveSec);

    if (!state.masterTimetable) {
      container.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">Click <strong>Regenerate</strong> or import a timetable in Setup Manager.</div>`;
      return;
    }

    const { isClass10BPtRuleActive, getClass10BPtTeacher } = global.SchoolShortage;
    const pt10BTeacher = isClass10BPtRuleActive?.() ? getClass10BPtTeacher?.(state) : null;

    container.innerHTML = visibleClasses
      .map((cls) => {
        const ct = teacherMap.get(cls.classTeacherId);
        const timing = state.wingTimings?.[cls.wing] || global.SchoolData.DEFAULT_WING_TIMINGS[cls.wing];
        const lunchAfter = Number(timing.lunchAfterPeriod || 4);

        const rowsHtml = DAYS.map((day) => {
          const isActiveDay = day === state.activeDay;
          const cells = PERIODS.map((p) => {
            let slot = isActiveDay
              ? dailyResult.effectiveByClass[cls.id]?.[p]
              : state.masterTimetable[cls.id]?.[day]?.[p];
            if (!isActiveDay && cls.id === '10-B' && pt10BTeacher && (!slot || !slot.teacherId)) {
              slot = {
                subject: 'Physical Education',
                teacherId: pt10BTeacher.id,
                isClassTeacherPeriod: false,
                isPermanentJoined: false
              };
            }
            const cellHtml = renderSlotCell(slot, teacherMap, isActiveDay, cls.id, day, p, state.manualBuilderMode);
            if (p === lunchAfter) {
              return (
                cellHtml +
                `<td class="lunch-col border-b border-r border-slate-200 text-center text-[10px] font-bold text-slate-400 tracking-widest px-1">LUNCH</td>`
              );
            }
            return cellHtml;
          }).join('');

          return `
            <tr class="${isActiveDay ? 'ring-2 ring-inset ring-amber-400/70' : ''}">
              <th scope="row" class="p-2.5 border-b border-r border-slate-200 text-left text-xs font-bold whitespace-nowrap ${
                isActiveDay ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700'
              }">
                ${esc(DAY_NAMES[day])}
                ${isActiveDay ? '<span class="block text-[10px] font-semibold text-amber-600">Active Sim Day</span>' : ''}
              </th>
              ${cells}
            </tr>
          `;
        }).join('');

        return `
          <article class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden print-break-avoid">
            <div class="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-3">
                <span class="px-2.5 py-1 rounded-lg ${cls.wing === 'PGT' ? 'bg-violet-600' : 'bg-indigo-500'} text-white text-sm font-bold">${esc(cls.id)}</span>
                <div>
                  <h3 class="text-sm font-bold">Class ${esc(cls.id)} — ${esc(cls.stream)} (${esc(cls.wing)} Wing)</h3>
                  <p class="text-xs text-slate-300">Class Teacher: <strong>${esc(ct ? ct.name : cls.classTeacherId || 'Unassigned')}</strong> (${esc(cls.classTeacherSubject)})</p>
                </div>
              </div>
              <span class="text-xs text-slate-300">${esc(timing.name)} • Lunch after P${lunchAfter}</span>
            </div>
            <div tabindex="0" role="region" aria-label="Timetable for Class ${esc(cls.id)}" class="table-wrapper">
              <table class="erp-table">
                <thead>
                  <tr class="bg-slate-100 text-slate-700 text-xs">
                    <th scope="col" class="p-2.5 border-b border-r border-slate-200 text-left font-bold bg-slate-100">Day</th>
                    ${PERIODS.map((p) => {
                      const th = `<th scope="col" class="p-2 border-b border-r border-slate-200 text-left font-bold bg-slate-100">
                        <div>Period ${p}</div>
                        <div class="text-[10px] font-normal text-slate-500">${esc(timing.periods[p] || '')}</div>
                      </th>`;
                      if (p === lunchAfter) {
                        return th + `<th scope="col" class="p-2 border-b border-r border-slate-200 text-center font-bold bg-slate-200/70 text-slate-600 text-[10px]">LUNCH<br/>${esc(timing.lunchLabel || '')}</th>`;
                      }
                      return th;
                    }).join('')}
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderTeacherScheduleView(state, dailyResult, selectedTeacherId, teacherCadreFilter) {
    const cadreEl = document.getElementById('teacher-cadre-filter');
    const selectEl = document.getElementById('teacher-schedule-select');
    const statsEl = document.getElementById('teacher-stats-cards');
    const container = document.getElementById('teacher-timetable-container');
    if (!selectEl || !statsEl || !container) return;

    if (cadreEl) cadreEl.value = teacherCadreFilter || 'ALL';

    const { DAYS, DAY_NAMES, PERIODS } = global.SchoolData;
    const { isTeacherUnavailable, getTeacherStatusSummary, isClass10BPtRuleActive, getClass10BPtTeacher } = global.SchoolShortage;
    const pt10BTeacher = isClass10BPtRuleActive?.() ? getClass10BPtTeacher?.(state) : null;

    const filteredTeachers = state.teachers.filter(
      (t) => !teacherCadreFilter || teacherCadreFilter === 'ALL' || t.cadre === teacherCadreFilter
    );

    selectEl.innerHTML = filteredTeachers
      .map((t) => `<option value="${esc(t.id)}">[${esc(t.id)}] [${esc(t.cadre)}] ${esc(t.name)} — ${esc(t.dept)}${t.isReserve ? ' [Reserve]' : ''}</option>`)
      .join('');

    const tid = filteredTeachers.some((t) => t.id === selectedTeacherId)
      ? selectedTeacherId
      : filteredTeachers[0]?.id;
    selectEl.value = tid || '';

    const teacher = state.teachers.find((t) => t.id === tid);
    if (!teacher) {
      statsEl.innerHTML = '';
      container.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">No faculty member selected or available in this cadre filter. Click <strong>+ Add Teacher</strong> to add one.</div>`;
      return;
    }
    if (!state.masterTimetable) return;

    const ctClass = state.classes.find((c) => c.classTeacherId === tid);
    const dayAtt = (state.attendanceByDay && state.attendanceByDay[state.activeDay]) || {};
    const attEntry = dayAtt[tid];
    const attSummary = getTeacherStatusSummary(attEntry);
    const timingWing = teacher.cadre === 'PGT' ? 'PGT' : 'TGT';
    const timing = state.wingTimings?.[timingWing] || global.SchoolData.DEFAULT_WING_TIMINGS[timingWing];
    const lunchAfter = Number(timing.lunchAfterPeriod || 4);

    let totalWeekly = 0;
    let permJoinedWeekly = 0;
    let freeWeekly = 0;

    const grid = {};
    for (const day of DAYS) {
      grid[day] = {};
      for (const p of PERIODS) {
        if (day === state.activeDay) {
          const duty = dailyResult.teacherDayDuties[tid]?.[p];
          if (duty) {
            grid[day][p] = { ...duty, isLiveDay: true };
            totalWeekly++;
            if (duty.status === 'PERMANENT_JOINED') permJoinedWeekly++;
          } else {
            grid[day][p] = null;
            freeWeekly++;
          }
        } else {
          const classesInSlot = [];
          let subj = '';
          let isPerm = false;
          let isCT = false;
          for (const cls of state.classes) {
            let slot = state.masterTimetable[cls.id]?.[day]?.[p];
            if (cls.id === '10-B' && pt10BTeacher && tid === pt10BTeacher.id && (!slot || !slot.teacherId)) {
              slot = { subject: 'Physical Education', teacherId: pt10BTeacher.id };
            }
            if (slot && slot.teacherId === tid) {
              classesInSlot.push(cls.id);
              subj = slot.subject;
              if (slot.isPermanentJoined) isPerm = true;
              if (slot.isClassTeacherPeriod) isCT = true;
            }
          }
          if (classesInSlot.length > 0) {
            grid[day][p] = {
              classes: classesInSlot,
              subject: subj,
              status: isPerm ? 'PERMANENT_JOINED' : isCT ? 'CLASS_TEACHER' : 'REGULAR',
              isLiveDay: false
            };
            totalWeekly++;
            if (isPerm) permJoinedWeekly++;
          } else {
            grid[day][p] = null;
            freeWeekly++;
          }
        }
      }
    }

    const activeDayJoinCount = Object.values(dailyResult.teacherDayDuties[tid] || {}).filter(
      (d) => d.status === 'JOINED_SHORTAGE'
    ).length;
    const activeDayArrCount = Object.values(dailyResult.teacherDayDuties[tid] || {}).filter(
      (d) => d.status === 'ARRANGEMENT'
    ).length;

    statsEl.innerHTML = `
      <span class="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-semibold">Teaching: ${totalWeekly} / 48</span>
      <span class="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">Free: ${freeWeekly}</span>
      <span class="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">Max/Day: ${teacher.maxPerDay || 6} • Max Cons.: ${teacher.maxConsecutive || 3}</span>
      <span class="px-3 py-1.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-xs font-semibold">${state.activeDay} Joined: ${activeDayJoinCount}</span>
      <span class="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">${state.activeDay} Sub: ${activeDayArrCount}</span>
    `;

    const rowsHtml = DAYS.map((day) => {
      const isActive = day === state.activeDay;
      const cells = PERIODS.map((p) => {
        const cell = grid[day][p];
        const unavailHere = isActive && isTeacherUnavailable(attEntry, p);
        const isBlocked = (teacher.blockedSlots || []).includes(`${day}:${p}`);
        let tdHtml = '';

        if (unavailHere) {
          tdHtml = `<td class="p-2 border-b border-r border-rose-200 bg-rose-50 text-rose-700 text-center text-xs font-semibold">UNAVAILABLE<span class="block text-[10px] font-normal">${esc(attEntry?.mode === 'late' ? 'Late Arrival' : attEntry?.mode === 'early' ? 'Early Leave' : 'On Leave')}</span></td>`;
        } else if (!cell) {
          tdHtml = `<td data-edit-teacher-cell="${esc(tid)}|${esc(day)}|${p}" title="Click to assign a Class to ${esc(teacher.name)} in ${esc(day)} Period ${p}" class="p-2 border-b border-r border-slate-200 ${isBlocked ? 'bg-slate-100 text-slate-500' : 'bg-emerald-50/40 text-emerald-700'} text-center text-xs font-medium cursor-pointer hover:bg-teal-50 hover:ring-2 hover:ring-inset hover:ring-teal-400 transition">${isBlocked ? 'BLOCKED' : state.manualBuilderMode ? '+ Assign Class' : 'FREE'}</td>`;
        } else {
          let clsStyle = 'bg-white text-slate-800';
          let badge = '';
          const isJoined = cell.classes.length > 1;
          const dualText = isJoined ? `${formatDualClassLabel(cell.classes)} (Joined)` : `Class ${cell.classes[0]}`;

          if (cell.status === 'MANUAL') {
            clsStyle = 'bg-teal-50 text-teal-950';
            badge = `<span class="inline-block px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-bold mb-1">MANUAL</span>`;
          } else if (cell.status === 'CLASS_TEACHER' || (p === 1 && ctClass && cell.classes.includes(ctClass.id))) {
            clsStyle = 'bg-sky-50 text-sky-950';
            badge = `<span class="inline-block px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold mb-1">P1 CLASS TEACHER</span>`;
          } else if (cell.status === 'PERMANENT_JOINED') {
            clsStyle = 'bg-indigo-50 text-indigo-950';
            badge = `<span class="inline-block px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold mb-1">PERM JOINED</span>`;
          } else if (cell.status === 'JOINED_SHORTAGE') {
            clsStyle = 'bg-purple-50 text-purple-950';
            badge = `<span class="inline-block px-1.5 py-0.5 rounded bg-purple-600 text-white text-[10px] font-bold mb-1">SHORTAGE JOIN</span>`;
          } else if (cell.status === 'ARRANGEMENT') {
            clsStyle = 'bg-amber-50 text-amber-950';
            badge = `<span class="inline-block px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold mb-1">${teacher.isReserve ? 'RESERVE DUTY' : 'ARRANGEMENT'}</span>`;
          }

          const firstClass = cell.classes[0];
          tdHtml = `
            <td data-edit-teacher-cell="${esc(tid)}|${esc(day)}|${p}" data-current-class="${esc(firstClass)}" title="Click to change Class or edit ${esc(teacher.name)} Period ${p}" class="p-2 border-b border-r border-slate-200 ${clsStyle} align-top min-w-[135px] cursor-pointer hover:ring-2 hover:ring-inset hover:ring-teal-500 transition">
              ${badge}
              <div class="text-xs font-bold">${esc(dualText)}</div>
              <div class="text-[11px] opacity-85">${esc(cell.subject)}</div>
            </td>
          `;
        }
        if (p === lunchAfter) {
          return tdHtml + `<td class="lunch-col border-b border-r border-slate-200 text-center text-[10px] font-bold text-slate-400">LUNCH</td>`;
        }
        return tdHtml;
      }).join('');

      return `
        <tr class="${isActive ? 'ring-2 ring-inset ring-amber-400/70' : ''}">
          <th scope="row" class="p-2.5 border-b border-r border-slate-200 text-left text-xs font-bold ${isActive ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700'}">
            ${esc(DAY_NAMES[day])}
          </th>
          ${cells}
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold">[${esc(teacher.id)}] [${esc(teacher.cadre)}] ${esc(teacher.name)} (${esc(teacher.dept)}) ${teacher.isReserve ? '<span class="ml-1.5 px-2 py-0.5 rounded bg-teal-500 text-white text-[10px]">RESERVE / RELIEF</span>' : ''}</h3>
            <p class="text-xs text-slate-300">${teacher.isReserve ? `${esc(teacher.cadre)} Reserve Faculty (Priority Substitution)` : ctClass ? `Class Teacher of ${esc(ctClass.id)}` : 'Subject Faculty'} • ${esc(DAY_NAMES[state.activeDay])}: <strong>${esc(attSummary)}</strong></p>
          </div>
          <button type="button" data-open-tc-for="${esc(teacher.id)}" class="no-print px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-semibold transition">
            + Set Classes Taught by ${esc(teacher.name.split(' ').slice(-1)[0])}
          </button>
        </div>
        <div tabindex="0" role="region" aria-label="Schedule for ${esc(teacher.name)}" class="table-wrapper">
          <table class="erp-table">
            <thead>
              <tr class="bg-slate-100 text-slate-700 text-xs">
                <th scope="col" class="p-2.5 border-b border-r border-slate-200 text-left font-bold bg-slate-100">Day</th>
                ${PERIODS.map((p) => {
                  const th = `<th scope="col" class="p-2 border-b border-r border-slate-200 text-left font-bold bg-slate-100">
                    <div>Period ${p}</div>
                    <div class="text-[10px] font-normal text-slate-500">${esc(timing.periods[p] || '')}</div>
                  </th>`;
                  if (p === lunchAfter) return th + `<th scope="col" class="p-2 border-b border-r border-slate-200 text-center font-bold bg-slate-200/70 text-[10px]">LUNCH</th>`;
                  return th;
                }).join('')}
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderSubstitutionLogSection(title, wingColor, logs, timing) {
    if (logs.length === 0) {
      return `
        <div class="rounded-xl border border-slate-200 p-4 bg-slate-50/50">
          <h3 class="text-sm font-bold text-slate-800 mb-1">${esc(title)}</h3>
          <p class="text-xs text-slate-500">No adjustments required in this wing.</p>
        </div>
      `;
    }

    const rowsHtml = logs
      .map((log) => {
        let badge = '';
        let rowBg = '';
        if (log.priority === 1 || log.priority === 2) {
          badge = `<span class="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 text-[11px] font-bold">Priority ${log.priority} Joined</span>`;
        } else if (log.priority === 3) {
          badge = `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold">Priority 3 Arrangement</span>`;
        } else {
          badge = `<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-bold">Priority 4 Hall Alert</span>`;
          rowBg = 'bg-rose-50/60';
        }

        return `
          <tr class="${rowBg} hover:bg-slate-50/70">
            <td data-label="Period" class="p-3 border-b border-slate-200 text-xs font-bold text-slate-800">
              Period ${log.period}
              <span class="block text-[10px] font-normal text-slate-500">${esc(timing.periods[log.period] || '')}</span>
            </td>
            <td data-label="Absent / Timing" class="p-3 border-b border-slate-200 text-xs">
              <div class="text-rose-700 font-semibold">${esc(log.absentTeacherName)}</div>
              <div class="text-[11px] text-slate-500">${esc(log.statusSummary)}</div>
            </td>
            <td data-label="Affected Class" class="p-3 border-b border-slate-200 text-xs">
              <span class="font-bold text-slate-900">Class ${esc(log.affectedClassId)}</span>
              <span class="text-slate-500">(${esc(log.originalSubject)})</span>
            </td>
            <td data-label="Merged Classes" class="p-3 border-b border-slate-200 text-xs font-bold text-indigo-700">${esc(log.mergedClasses)}</td>
            <td data-label="Covering Teacher" class="p-3 border-b border-slate-200 text-xs font-semibold ${log.priority === 4 ? 'text-rose-700' : 'text-slate-900'}">${esc(log.coveringTeacherName)}</td>
            <td data-label="Adjustment Reason" class="p-3 border-b border-slate-200 text-xs text-slate-700">
              <div class="mb-1">${badge}</div>
              <div>${esc(log.reason)}</div>
            </td>
          </tr>
        `;
      })
      .join('');

    return `
      <div class="space-y-2 print-break-avoid">
        <div class="flex items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-md ${wingColor} text-white text-xs font-bold">${esc(title)}</span>
          <span class="text-xs text-slate-500">${logs.length} adjustment(s)</span>
        </div>
        <div tabindex="0" role="region" aria-label="${esc(title)}" class="table-wrapper border border-slate-200">
          <table class="erp-table responsive-stack-table">
            <thead>
              <tr class="bg-slate-100 text-slate-700 text-xs">
                <th scope="col" class="p-3 border-b border-slate-200 text-left font-bold">Period</th>
                <th scope="col" class="p-3 border-b border-slate-200 text-left font-bold">Absent / Timing</th>
                <th scope="col" class="p-3 border-b border-slate-200 text-left font-bold">Affected Class</th>
                <th scope="col" class="p-3 border-b border-slate-200 text-left font-bold">Merged Classes</th>
                <th scope="col" class="p-3 border-b border-slate-200 text-left font-bold">Covering Teacher</th>
                <th scope="col" class="p-3 border-b border-slate-200 text-left font-bold">Adjustment Reason</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderSubstitutionLogView(state, dailyResult) {
    const subtitle = document.getElementById('sub-log-subtitle');
    const container = document.getElementById('substitution-log-container');
    if (!subtitle || !container) return;

    const { DAY_NAMES } = global.SchoolData;
    const dayAtt = (state.attendanceByDay && state.attendanceByDay[state.activeDay]) || {};
    const unavailCount = Object.values(dayAtt).filter((a) => a && a.mode && a.mode !== 'present').length;
    subtitle.textContent = `Active Day: ${DAY_NAMES[state.activeDay]} • ${unavailCount} Unavailable Teacher(s) • ${dailyResult.logs.length} Wing-Safe Adjustment(s)`;

    const tgtLogs = dailyResult.logs.filter((l) => l.wing === 'TGT');
    const pgtLogs = dailyResult.logs.filter((l) => l.wing === 'PGT');

    container.innerHTML =
      renderSubstitutionLogSection('TGT Wing (Classes 6–10)', 'bg-indigo-600', tgtLogs, state.wingTimings.TGT) +
      renderSubstitutionLogSection('PGT Wing (Classes 11–12)', 'bg-violet-600', pgtLogs, state.wingTimings.PGT);
  }

  function renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId) {
    const container = document.getElementById('setup-panel-container');
    if (!container) return;

    const { isTeacherSubjectMatch, DEFAULT_SUBJECT_CATALOG } = global.SchoolData;
    const teacherOptions = (selectedId, wingFilter = null, subjectFilter = null) => {
      const sorted = [...state.teachers].sort((a, b) => {
        const aWing = !wingFilter || a.cadre === wingFilter || a.cadre === 'SHARED' ? 0 : 1;
        const bWing = !wingFilter || b.cadre === wingFilter || b.cadre === 'SHARED' ? 0 : 1;
        if (aWing !== bWing) return aWing - bWing;
        if (subjectFilter && isTeacherSubjectMatch) {
          const aSub = isTeacherSubjectMatch(a, subjectFilter) ? 0 : 1;
          const bSub = isTeacherSubjectMatch(b, subjectFilter) ? 0 : 1;
          if (aSub !== bSub) return aSub - bSub;
        }
        return a.name.localeCompare(b.name);
      });
      return sorted
        .map((t) => `<option value="${esc(t.id)}" ${t.id === selectedId ? 'selected' : ''}>[${esc(t.id)}] [${esc(t.cadre)}] ${esc(t.name)} (${esc(t.dept)})</option>`)
        .join('');
    };

    if (activeSetupTab === 'upload-import') {
      container.innerHTML = `
        <div class="space-y-4">
          <div class="grid md:grid-cols-2 gap-4">
            <div class="rounded-xl border border-slate-200 p-4 bg-slate-50/70 space-y-3">
              <h3 class="text-sm font-bold text-slate-900">Mode A — Upload or Paste Existing Regular Timetable</h3>
              <p class="text-xs text-slate-600">Import your school's existing timetable via <strong>.CSV file</strong>, <strong>Excel/Sheets Paste</strong>, or <strong>JSON Backup</strong>. Columns: <code class="bg-white px-1 py-0.5 rounded border">Wing,Class,Day,Period,Subject,Teacher_Name,Cadre,Is_Class_Teacher_P1</code></p>
              <div class="flex flex-wrap gap-2">
                <button id="btn-dl-tgt-csv" type="button" class="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold">Download TGT (6–10) CSV Template</button>
                <button id="btn-dl-pgt-csv" type="button" class="px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-xs font-semibold">Download PGT (11–12 Commerce &amp; Arts) CSV Template</button>
              </div>
              <div class="flex flex-wrap items-center gap-2 pt-1">
                <label class="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
                  Upload .CSV File
                  <input id="input-import-csv" type="file" accept=".csv,.txt" class="hidden" />
                </label>
                <button id="btn-export-json-backup" type="button" class="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50">Export JSON Backup</button>
                <label class="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
                  Import JSON Backup
                  <input id="input-import-json" type="file" accept=".json" class="hidden" />
                </label>
              </div>
            </div>

            <div class="rounded-xl border border-slate-200 p-4 bg-white space-y-2">
              <label for="paste-spreadsheet-text" class="block text-xs font-bold text-slate-700">Or Paste from Excel / Google Sheets / CSV</label>
              <textarea id="paste-spreadsheet-text" rows="5" placeholder="Wing,Class,Day,Period,Subject,Teacher_Name,Cadre,Is_Class_Teacher_P1&#10;TGT,10-A,Mon,1,Mathematics,Mr. R.K. Sharma,TGT,Yes" class="w-full rounded-lg border border-slate-300 p-2 text-xs font-mono"></textarea>
              <div class="flex justify-end">
                <button id="btn-parse-spreadsheet" type="button" class="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Parse &amp; Run Clash Checker</button>
              </div>
            </div>
          </div>

          ${
            importPreview
              ? `<div class="rounded-xl border ${importPreview.clashes.length || importPreview.cadreMismatches.length ? 'border-amber-300 bg-amber-50/50' : 'border-emerald-300 bg-emerald-50/50'} p-4 space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="text-xs font-bold text-slate-900">
                      Pre-Import Check: ${importPreview.summary.rowCount} rows • ${importPreview.summary.classCount} classes • ${importPreview.summary.teacherCount} teachers
                    </div>
                    <button id="btn-lock-imported-master" type="button" class="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm">
                      Save &amp; Lock Master Timetable
                    </button>
                  </div>
                  ${
                    importPreview.cadreMismatches.length > 0
                      ? `<div class="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5"><strong>TGT/PGT Cadre Mismatches (${importPreview.cadreMismatches.length}):</strong><ul class="list-disc pl-4 mt-1">${importPreview.cadreMismatches.slice(0, 6).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`
                      : ''
                  }
                  ${
                    importPreview.clashes.length > 0
                      ? `<div class="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5"><strong>Teacher Double-Booking Clashes (${importPreview.clashes.length}):</strong><ul class="list-disc pl-4 mt-1">${importPreview.clashes.slice(0, 6).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`
                      : `<div class="text-xs text-emerald-800 font-semibold">Zero teacher clashes and zero cadre mismatches detected!</div>`
                  }
                </div>`
              : ''
          }
        </div>
      `;
    } else if (activeSetupTab === 'generator-timings') {
      const renderTimingEditor = (wingKey, label) => {
        const t = state.wingTimings[wingKey];
        return `
          <div class="rounded-xl border border-slate-200 p-4 bg-white space-y-3">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-bold text-slate-900">${esc(label)}</h4>
              <label class="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                Lunch After:
                <select data-timing-lunch="${wingKey}" class="rounded border border-slate-300 px-2 py-1 text-xs">
                  ${[3, 4, 5].map((p) => `<option value="${p}" ${Number(t.lunchAfterPeriod) === p ? 'selected' : ''}>Period ${p}</option>`).join('')}
                </select>
              </label>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              ${global.SchoolData.PERIODS.map(
                (p) => `
                  <div>
                    <label class="block text-[10px] font-semibold text-slate-500">Period ${p}</label>
                    <input type="text" data-timing-wing="${wingKey}" data-timing-period="${p}" value="${esc(t.periods[p] || '')}" class="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
                  </div>
                `
              ).join('')}
            </div>
          </div>
        `;
      };

      container.innerHTML = `
        <div class="space-y-4">
          <div class="rounded-xl border border-slate-200 p-4 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Mode B — Two-Way Master Timetable Generator</h3>
              <p class="text-xs text-slate-600">Generate TGT (6–10) and PGT (11–12) wings independently using Class-Referenced or Teacher-Referenced constraints.</p>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <select id="select-generation-mode" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold">
                <option value="class" ${state.generationMode === 'class' ? 'selected' : ''}>Class-Referenced Mode</option>
                <option value="teacher" ${state.generationMode === 'teacher' ? 'selected' : ''}>Teacher-Referenced (Teacher-First) Mode</option>
              </select>
              <button type="button" data-gen-wing="TGT" class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Generate TGT (6–10)</button>
              <button type="button" data-gen-wing="PGT" class="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold">Generate PGT (11–12)</button>
              <button type="button" data-gen-wing="ALL" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold">Generate Both Wings</button>
            </div>
          </div>

          <div class="grid lg:grid-cols-2 gap-4">
            ${renderTimingEditor('TGT', 'TGT Wing Bell Schedule (Classes 6–10)')}
            ${renderTimingEditor('PGT', 'PGT Wing Bell Schedule (Classes 11–12)')}
          </div>
        </div>
      `;
    } else if (activeSetupTab === 'teacher-classes') {
      const tid = state.teachers.some((t) => t.id === selectedAssignTeacherId)
        ? selectedAssignTeacherId
        : state.teachers[0]?.id;
      const teacher = state.teachers.find((t) => t.id === tid);
      const subjectList = Array.from(new Set([...(DEFAULT_SUBJECT_CATALOG || []), ...(teacher && !teacher.isReserve ? [teacher.dept] : [])]));

      const assignedMappings = state.mappings.filter((m) => m.teacherId === tid);
      const totalAssignedPeriods = assignedMappings.reduce((sum, m) => sum + Number(m.periodsPerWeek || 0), 0);

      const rows = state.classes
        .map((cls) => {
          const existingMap = state.mappings.find((m) => m.classId === cls.id && m.teacherId === tid);
          const isAssigned = Boolean(existingMap);
          const isCT = cls.classTeacherId === tid;
          const curSubj = existingMap ? existingMap.subject : (teacher && !teacher.isReserve ? teacher.dept : 'English');
          const curPeriods = existingMap ? existingMap.periodsPerWeek : (cls.wing === 'PGT' ? 8 : 7);

          return `
            <tr class="${isAssigned ? 'bg-indigo-50/40' : 'hover:bg-slate-50'}">
              <td class="p-2.5 border-b border-slate-200 text-xs">
                <label class="inline-flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                  <input type="checkbox" data-tc-toggle="${esc(cls.id)}" ${isAssigned ? 'checked' : ''} class="rounded border-slate-300 text-indigo-600" />
                  <span>Class ${esc(cls.id)}</span>
                  <span class="px-1.5 py-0.5 rounded text-[10px] ${cls.wing === 'PGT' ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800'}">${esc(cls.wing)}</span>
                </label>
              </td>
              <td class="p-2.5 border-b border-slate-200 text-xs text-slate-600">${esc(cls.stream)}</td>
              <td class="p-2.5 border-b border-slate-200">
                <select data-tc-subject="${esc(cls.id)}" class="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white">
                  ${subjectList.map((s) => `<option value="${esc(s)}" ${s === curSubj ? 'selected' : ''}>${esc(s)}</option>`).join('')}
                  ${!subjectList.includes(curSubj) ? `<option value="${esc(curSubj)}" selected>${esc(curSubj)}</option>` : ''}
                </select>
              </td>
              <td class="p-2.5 border-b border-slate-200">
                <input type="number" min="1" max="16" value="${curPeriods}" data-tc-periods="${esc(cls.id)}" class="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
              </td>
              <td class="p-2.5 border-b border-slate-200">
                <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input type="checkbox" data-tc-ct="${esc(cls.id)}" ${isCT ? 'checked' : ''} class="rounded border-slate-300 text-sky-600" />
                  <span class="${isCT ? 'font-bold text-sky-700' : 'text-slate-600'}">Class Teacher (P1 Lock)</span>
                </label>
              </td>
            </tr>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="space-y-4">
          <div class="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-3">
              <div>
                <label for="setup-tc-teacher-select" class="block text-xs font-bold text-slate-700 mb-1">Select Teacher (Demo ID &amp; Name)</label>
                <select id="setup-tc-teacher-select" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold min-w-[280px]">
                  ${state.teachers.map((t) => `<option value="${esc(t.id)}" ${t.id === tid ? 'selected' : ''}>[${esc(t.id)}] [${esc(t.cadre)}] ${esc(t.name)} (${esc(t.dept)})</option>`).join('')}
                </select>
              </div>
              <div class="pt-4 text-xs font-semibold text-slate-700">
                Assigned Load: <span class="px-2 py-1 rounded bg-white border border-indigo-200 text-indigo-800">${assignedMappings.length} Class(es) • ${totalAssignedPeriods} Periods/Week</span>
              </div>
            </div>
            <button id="btn-save-tc-assignments" data-tc-save-teacher="${esc(tid || '')}" type="button" class="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm">
              Save Teacher → Class Assignments
            </button>
          </div>

          <div tabindex="0" role="region" aria-label="Teacher to Class Assignments" class="table-wrapper border border-slate-200">
            <table class="erp-table">
              <thead>
                <tr class="bg-slate-100 text-slate-700 text-xs">
                  <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Assign to Class</th>
                  <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Stream</th>
                  <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Subject Taught</th>
                  <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Periods / Week</th>
                  <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Period 1 Class Teacher</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    } else if (activeSetupTab === 'class-teachers') {
      const visibleClasses =
        state.activeWing === 'ALL'
          ? state.classes
          : state.classes.filter((c) => c.wing === state.activeWing);

      const rows = visibleClasses
        .map((cls) => {
          const classSubjects = state.mappings.filter((m) => m.classId === cls.id).map((m) => m.subject);
          const subjOptions = classSubjects
            .map((s) => `<option value="${esc(s)}" ${s === cls.classTeacherSubject ? 'selected' : ''}>${esc(s)}</option>`)
            .join('');

          return `
            <tr class="hover:bg-slate-50">
              <td class="p-2.5 border-b border-slate-200 text-xs font-bold text-slate-900">${esc(cls.id)} <span class="ml-1 px-1.5 py-0.5 rounded text-[10px] ${cls.wing === 'PGT' ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800'}">${esc(cls.wing)}</span></td>
              <td class="p-2.5 border-b border-slate-200 text-xs text-slate-600">Grade ${cls.grade} • ${esc(cls.stream)}</td>
              <td class="p-2.5 border-b border-slate-200">
                <select data-ct-class="${esc(cls.id)}" class="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white w-full max-w-[260px]">
                  ${teacherOptions(cls.classTeacherId, cls.wing)}
                </select>
              </td>
              <td class="p-2.5 border-b border-slate-200">
                <select data-ct-subj-class="${esc(cls.id)}" class="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white">
                  ${subjOptions}
                </select>
              </td>
              <td class="p-2.5 border-b border-slate-200 text-right">
                <button type="button" data-delete-class="${esc(cls.id)}" class="text-xs text-rose-600 hover:text-rose-800 font-semibold">Remove</button>
              </td>
            </tr>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="mb-3 text-xs text-slate-600 bg-sky-50 border border-sky-200 rounded-lg p-3">
          <strong>Strict Wing &amp; Period 1 Rule:</strong> Showing <strong>${state.activeWing}</strong> classes. Every class has a unique Class Teacher from its own wing locked into Period 1 (Mon–Sat).
        </div>
        <div tabindex="0" role="region" aria-label="Classes and Class Teachers" class="table-wrapper border border-slate-200">
          <table class="erp-table">
            <thead>
              <tr class="bg-slate-100 text-slate-700 text-xs">
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Class (Wing)</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Grade / Stream</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Dedicated Class Teacher</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Period 1 Subject</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-right font-bold">Action</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    } else if (activeSetupTab === 'subject-mappings') {
      const cid = state.classes.some((c) => c.id === selectedMappingClassId)
        ? selectedMappingClassId
        : state.classes[0]?.id;
      const clsObj = state.classes.find((c) => c.id === cid);
      const classMappings = state.mappings.filter((m) => m.classId === cid);
      const totalPeriods = classMappings.reduce((sum, m) => sum + Number(m.periodsPerWeek || 0), 0);

      const rows = classMappings
        .map(
          (m) => `
          <tr class="hover:bg-slate-50">
            <td class="p-2.5 border-b border-slate-200 text-xs font-bold text-slate-900">${esc(m.subject)}</td>
            <td class="p-2.5 border-b border-slate-200">
              <select data-map-teacher="${esc(m.id)}" class="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white">
                ${teacherOptions(m.teacherId, clsObj?.wing, m.subject)}
              </select>
            </td>
            <td class="p-2.5 border-b border-slate-200">
              <input type="number" min="1" max="16" value="${m.periodsPerWeek}" data-map-periods="${esc(m.id)}" class="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
            </td>
            <td class="p-2.5 border-b border-slate-200">
              <label class="inline-flex items-center gap-1.5 text-xs">
                <input type="checkbox" data-map-perm="${esc(m.id)}" ${m.isPermanentJoined ? 'checked' : ''} class="rounded border-slate-300 text-indigo-600" />
                <span>Permanent Joined</span>
              </label>
            </td>
            <td class="p-2.5 border-b border-slate-200">
              <input type="text" placeholder="e.g. 10-AB-LANG" value="${esc(m.joinGroup || '')}" data-map-group="${esc(m.id)}" class="w-32 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
            </td>
            <td class="p-2.5 border-b border-slate-200 text-right">
              <button type="button" data-delete-mapping="${esc(m.id)}" class="text-xs text-rose-600 hover:text-rose-800 font-semibold">Remove</button>
            </td>
          </tr>
        `
        )
        .join('');

      container.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div class="flex items-center gap-3">
            <label for="setup-mapping-class-select" class="text-xs font-semibold text-slate-700">Select Class:</label>
            <select id="setup-mapping-class-select" class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold bg-white">
              ${state.classes.map((c) => `<option value="${esc(c.id)}" ${c.id === cid ? 'selected' : ''}>[${esc(c.wing)}] ${esc(c.id)} (${esc(c.stream)})</option>`).join('')}
            </select>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="text-xs font-semibold px-3 py-1.5 rounded-lg ${totalPeriods === 48 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}">
              Weekly Periods Sum: ${totalPeriods} / 48
            </div>
            <button id="btn-mapping-add-subject" type="button" data-add-subject-class="${esc(cid || '')}" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition">
              + Add Subject
            </button>
          </div>
        </div>
        <div tabindex="0" role="region" aria-label="Subject to Teacher Mappings" class="table-wrapper border border-slate-200">
          <table class="erp-table">
            <thead>
              <tr class="bg-slate-100 text-slate-700 text-xs">
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Subject</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Locked Same-Wing Teacher</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Periods/Week</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Optional Join</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Join Group Key</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-right font-bold">Action</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    } else if (activeSetupTab === 'faculty-roster') {
      const ctMap = new Map(state.classes.map((c) => [c.classTeacherId, c.id]));
      const rows = state.teachers
        .map((t) => {
          const ctOf = ctMap.get(t.id);
          return `
            <tr class="hover:bg-slate-50">
              <td class="p-2.5 border-b border-slate-200 text-xs font-mono font-bold text-slate-700">${esc(t.id)}</td>
              <td class="p-2.5 border-b border-slate-200 text-xs font-bold text-slate-900">
                ${esc(t.name)}
                ${t.isReserve ? '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-bold">RESERVE</span>' : ''}
              </td>
              <td class="p-2.5 border-b border-slate-200">
                <select data-teacher-cadre="${esc(t.id)}" class="rounded border border-slate-300 px-2 py-1 text-xs bg-white">
                  <option value="TGT" ${t.cadre === 'TGT' ? 'selected' : ''}>TGT (6–10)</option>
                  <option value="PGT" ${t.cadre === 'PGT' ? 'selected' : ''}>PGT (11–12)</option>
                  <option value="SHARED" ${t.cadre === 'SHARED' ? 'selected' : ''}>SHARED</option>
                </select>
              </td>
              <td class="p-2.5 border-b border-slate-200 text-xs text-slate-600">${esc(t.dept)}</td>
              <td class="p-2.5 border-b border-slate-200 text-xs">${ctOf ? `<span class="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-semibold">CT ${esc(ctOf)}</span>` : '<span class="text-slate-400">—</span>'}</td>
              <td class="p-2.5 border-b border-slate-200 text-xs">
                <input type="number" min="1" max="8" value="${t.maxPerDay || 6}" data-teacher-maxday="${esc(t.id)}" class="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-xs" title="Max periods per day" />
                /
                <input type="number" min="1" max="8" value="${t.maxConsecutive || 3}" data-teacher-maxcons="${esc(t.id)}" class="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-xs" title="Max consecutive periods" />
              </td>
              <td class="p-2.5 border-b border-slate-200">
                <input type="text" placeholder="e.g. Mon:7,Mon:8" value="${esc((t.blockedSlots || []).join(','))}" data-teacher-blocked="${esc(t.id)}" class="w-32 rounded border border-slate-300 px-2 py-1 text-xs" />
              </td>
              <td class="p-2.5 border-b border-slate-200 text-right">
                <button type="button" data-delete-teacher="${esc(t.id)}" class="text-xs text-rose-600 hover:text-rose-800 font-semibold">Remove</button>
              </td>
            </tr>
          `;
        })
        .join('');

      container.innerHTML = `
        <div tabindex="0" role="region" aria-label="Faculty and Teacher-First Constraints" class="table-wrapper border border-slate-200">
          <table class="erp-table">
            <thead>
              <tr class="bg-slate-100 text-slate-700 text-xs">
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Demo ID</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Faculty Name</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Cadre</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Department</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Class Teacher</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Max Day / Cons.</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-left font-bold">Blocked Slots</th>
                <th scope="col" class="p-2.5 border-b border-slate-200 text-right font-bold">Action</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }
  }

  global.SchoolUI = {
    renderWingSwitcher,
    renderKpiStrip,
    renderAttendanceSidebar,
    renderClassTimetableView,
    renderTeacherScheduleView,
    renderSubstitutionLogView,
    renderSetupManager
  };
})(typeof window !== 'undefined' ? window : globalThis);
