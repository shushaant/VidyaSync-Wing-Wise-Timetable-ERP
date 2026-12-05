/**
 * VidyaSync ERP v3 — Main Application Controller
 */
(function (global) {
  'use strict';

  const { loadState, saveState, resetState, createBlankMasterTimetable } = global.SchoolStorage;
  const { generateMasterTimetable } = global.SchoolSolver;
  const { computeDailyAdjustments, isTeacherUnavailable } = global.SchoolShortage;
  const { generateCsvTemplate, parseSpreadsheetText, applyImportedSchedule } = global.SchoolImporter;
  const { DAY_NAMES, getStreamDefaultSubjects, isTeacherSubjectMatch } = global.SchoolData;
  const UI = global.SchoolUI;

  let state = loadState();
  let activeTab = 'class-view';
  let activeSetupTab = 'upload-import';
  let gradeFilter = '10';
  let sectionFilter = 'ALL';
  let sidebarCadreFilter = 'ALL';
  let teacherCadreFilter = 'ALL';
  let selectedTeacherId = state.teachers[0]?.id || 'T01';
  let selectedMappingClassId = state.classes[0]?.id || '6-A';
  let selectedAssignTeacherId = state.teachers[0]?.id || 'T01';
  let teacherSearchQuery = '';
  let lastDailyResult = null;
  let editingCellContext = null;
  let importPreview = null;

  function showBanner(message, type = 'info') {
    const banner = document.getElementById('status-banner');
    const text = document.getElementById('status-banner-text');
    if (!banner || !text) return;

    const styles = {
      info: 'bg-sky-50 border-sky-200 text-sky-900',
      success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      error: 'bg-rose-50 border-rose-300 text-rose-900',
      warning: 'bg-amber-50 border-amber-200 text-amber-900'
    };

    banner.className = `mb-4 rounded-xl border px-4 py-3 text-sm flex items-center justify-between no-print ${styles[type] || styles.info}`;
    text.textContent = message;
    banner.classList.remove('hidden');
  }

  function ensureTimetableGenerated() {
    if (!state.masterTimetable) {
      const result = generateMasterTimetable(state, { wing: 'ALL', mode: state.generationMode });
      if (result.ok) {
        state.masterTimetable = result.timetable;
        state.solverStats = result.stats;
        saveState(state);
      } else {
        showBanner(result.error, 'error');
      }
    }
  }

  function renderAll() {
    ensureTimetableGenerated();
    lastDailyResult = computeDailyAdjustments(state, state.activeDay);

    UI.renderWingSwitcher(state);
    UI.renderKpiStrip(state, lastDailyResult);
    UI.renderAttendanceSidebar(state, teacherSearchQuery, sidebarCadreFilter);
    UI.renderClassTimetableView(state, lastDailyResult, gradeFilter, sectionFilter);
    UI.renderTeacherScheduleView(state, lastDailyResult, selectedTeacherId, teacherCadreFilter);
    UI.renderSubstitutionLogView(state, lastDailyResult);
    UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
  }

  function switchTab(tabId) {
    activeTab = tabId;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isSelected = btn.dataset.tab === tabId;
      btn.setAttribute('aria-selected', String(isSelected));
      btn.className = isSelected
        ? 'tab-btn active px-4 py-2.5 text-sm font-medium border-b-2 border-indigo-600 text-indigo-700 whitespace-nowrap flex items-center gap-1.5'
        : 'tab-btn px-4 py-2.5 text-sm font-medium border-b-2 border-transparent text-slate-600 hover:text-slate-900 whitespace-nowrap flex items-center gap-1.5';
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${tabId}`);
    });
  }

  function setupDialogPolyfill() {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      }
    }
  }

  // ===========================================================================
  // Manual Cell Assignment Modal (Wing-Safe + Live Clash Check)
  // ===========================================================================
  function getTeacherSlotStatusForCell(tid, classId, day, period) {
    const dayAtt = (state.attendanceByDay && state.attendanceByDay[day]) || {};
    if (isTeacherUnavailable(dayAtt[tid], period)) {
      return { status: 'UNAVAILABLE', detail: 'Absent / Late / Early Leave at this period' };
    }

    const teachingClasses = [];
    for (const cls of state.classes) {
      if (cls.id === classId) continue;
      const slot =
        day === state.activeDay && lastDailyResult?.effectiveByClass?.[cls.id]?.[period]
          ? lastDailyResult.effectiveByClass[cls.id][period]
          : state.masterTimetable?.[cls.id]?.[day]?.[period];
      if (slot && slot.teacherId === tid) teachingClasses.push(cls.id);
    }

    if (teachingClasses.length > 0) {
      return { status: 'BUSY', detail: `Already Teaching ${teachingClasses.join(' + ')}` };
    }
    return { status: 'FREE', detail: 'Free' };
  }

  function updateManualClashWarning() {
    const mode = document.getElementById('manual-mode').value;
    const tid = document.getElementById('manual-teacher').value;
    const subjVal = document.getElementById('manual-subject').value.trim();
    const warnEl = document.getElementById('manual-clash-warning');
    const applyBtn = document.getElementById('btn-manual-apply');
    if (!warnEl || !editingCellContext) return;

    const { classId, day, period } = editingCellContext;
    const targetCls = state.classes.find((c) => c.id === classId);

    // Hard Rule: Period 1 is always locked to the Class Teacher
    if (period === 1 && targetCls?.classTeacherId) {
      if (mode !== 'assign' || tid !== targetCls.classTeacherId) {
        const ctObj = state.teachers.find((t) => t.id === targetCls.classTeacherId);
        warnEl.textContent = `Period 1 Rule: Period 1 of Class ${classId} is always reserved for Class Teacher ${ctObj ? ctObj.name : targetCls.classTeacherId}.`;
        warnEl.classList.remove('hidden');
        if (applyBtn) applyBtn.disabled = true;
        return;
      }
    }

    if (mode !== 'assign' || !tid) {
      warnEl.classList.add('hidden');
      if (applyBtn) applyBtn.disabled = false;
      return;
    }

    const tObj = state.teachers.find((t) => t.id === tid);
    if (tObj && !tObj.isReserve && subjVal && !isTeacherSubjectMatch(tObj, subjVal)) {
      warnEl.textContent = `Subject Rule: ${tObj.name} (${tObj.dept}) can only take periods of their own subject.`;
      warnEl.classList.remove('hidden');
      if (applyBtn) applyBtn.disabled = true;
      return;
    }

    const info = getTeacherSlotStatusForCell(tid, classId, day, period);
    if (info.status === 'BUSY') {
      warnEl.textContent = `Real-Time Clash Guard: Selected teacher is ${info.detail} in ${day} Period ${period}. Choose a free teacher or use Manual Joined Period.`;
      warnEl.classList.remove('hidden');
      if (applyBtn) applyBtn.disabled = Boolean(state.manualBuilderMode);
    } else if (info.status === 'UNAVAILABLE') {
      warnEl.textContent = `Availability Warning: Selected teacher is marked ${info.detail} on ${day} Period ${period}.`;
      warnEl.classList.remove('hidden');
      if (applyBtn) applyBtn.disabled = false;
    } else {
      warnEl.classList.add('hidden');
      if (applyBtn) applyBtn.disabled = false;
    }
  }

  function updateManualModalVisibility() {
    const mode = document.getElementById('manual-mode').value;
    document.getElementById('manual-join-group').classList.toggle('hidden', mode !== 'join');
    document.getElementById('manual-teacher-group').classList.toggle('hidden', mode !== 'assign');
    document.getElementById('manual-subject-group').classList.toggle('hidden', mode === 'free');
    updateManualClashWarning();
  }

  function openManualCellModal(classId, day, period) {
    const dlg = document.getElementById('dialog-manual-cell');
    if (!dlg) return;

    editingCellContext = { classId, day, period: Number(period) };
    const p = Number(period);
    const targetCls = state.classes.find((c) => c.id === classId);
    const wing = targetCls?.wing || 'TGT';
    document.getElementById('manual-cell-subtitle').textContent = `Class ${classId} (${wing} Wing) • ${DAY_NAMES[day] || day} • Period ${p}`;

    const curSlot =
      day === state.activeDay && lastDailyResult?.effectiveByClass?.[classId]?.[p]
        ? lastDailyResult.effectiveByClass[classId][p]
        : state.masterTimetable?.[classId]?.[day]?.[p];

    const hasDayOverride = Boolean(state.manualOverrides?.[day]?.[classId]?.[p]);
    const hasMasterOverride = Boolean(state.masterTimetable?.[classId]?.[day]?.[p]?.isManualMaster);
    document.getElementById('btn-manual-revert').classList.toggle('hidden', !hasDayOverride && !hasMasterOverride);

    // Same-wing partner sections
    const sameWingClasses = state.classes
      .filter((c) => c.id !== classId && c.wing === wing)
      .sort((a, b) => (a.grade === targetCls?.grade ? -1 : 1) - (b.grade === targetCls?.grade ? -1 : 1));
    const joinSelect = document.getElementById('manual-join-class');
    joinSelect.innerHTML = sameWingClasses
      .map((c) => `<option value="${c.id}">Class ${c.id} (${c.grade === targetCls?.grade ? 'Same Grade' : `Grade ${c.grade}`})</option>`)
      .join('');

    // All teachers shown flat with Demo ID + live search
    const teacherSelect = document.getElementById('manual-teacher');
    const searchInput = document.getElementById('manual-teacher-search');
    const countLabel = document.getElementById('manual-teacher-count');
    const enriched = state.teachers.map((t) => {
      const sameWing = t.cadre === wing || t.cadre === 'SHARED';
      const info = getTeacherSlotStatusForCell(t.id, classId, day, p);
      let rank = 2;
      if (info.status === 'FREE' && t.isReserve) rank = 0;
      else if (info.status === 'FREE') rank = 1;
      else if (info.status === 'BUSY') rank = 2;
      else rank = 3;
      const tag =
        info.status === 'FREE'
          ? t.isReserve
            ? `[${t.cadre} Reserve - Free]`
            : `[${t.cadre} - Free]`
          : `[${t.cadre} - ${info.detail}]`;
      return { t, sameWing, rank, tag };
    });

    enriched.sort((a, b) => (a.sameWing === b.sameWing ? 0 : a.sameWing ? -1 : 1) || a.rank - b.rank || a.t.name.localeCompare(b.t.name));

    const renderManualTeacherOptions = (filterText = '') => {
      const q = filterText.trim().toLowerCase();
      const prevVal = teacherSelect.value || curSlot?.teacherId || '';
      const matched = enriched.filter(
        ({ t }) =>
          !q ||
          t.name.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q) ||
          t.dept.toLowerCase().includes(q) ||
          t.cadre.toLowerCase().includes(q)
      );
      teacherSelect.innerHTML = matched
        .map(({ t, tag }) => `<option value="${t.id}">[${t.id}] ${t.name} (${t.dept}) — ${tag}</option>`)
        .join('');
      if (countLabel) countLabel.textContent = `${matched.length} / ${enriched.length} teachers`;
      if (prevVal && matched.some((x) => x.t.id === prevVal)) {
        teacherSelect.value = prevVal;
      } else if (matched.length > 0) {
        teacherSelect.value = matched[0].t.id;
      }
    };

    if (searchInput) {
      searchInput.value = '';
      searchInput.oninput = () => renderManualTeacherOptions(searchInput.value);
    }
    renderManualTeacherOptions('');

    const modeEl = document.getElementById('manual-mode');
    const subjEl = document.getElementById('manual-subject');
    if (curSlot?.manualOverride?.mode) {
      modeEl.value = curSlot.manualOverride.mode;
      if (curSlot.manualOverride.teacherId) teacherSelect.value = curSlot.manualOverride.teacherId;
      if (curSlot.manualOverride.joinedWithClassId) joinSelect.value = curSlot.manualOverride.joinedWithClassId;
    } else {
      modeEl.value = 'assign';
      if (curSlot?.teacherId && state.teachers.some((t) => t.id === curSlot.teacherId)) {
        teacherSelect.value = curSlot.teacherId;
      }
    }
    const chosenTeacher = state.teachers.find((t) => t.id === teacherSelect.value);
    subjEl.value =
      curSlot?.subject ||
      (chosenTeacher && !chosenTeacher.isReserve ? chosenTeacher.dept : 'Revision / Activity');

    const defaultScope = state.manualBuilderMode ? 'master' : 'day';
    document.querySelector(`input[name="manual-scope"][value="${defaultScope}"]`).checked = true;
    updateManualModalVisibility();
    dlg.showModal();
  }

  // ===========================================================================
  // Ultra-Sharp 3x HD Image Export Engine (300 DPI / Off-Screen 1600px Clone)
  // ===========================================================================
  async function exportViewAsHDImage(format, targetElementOverride = null, customFilename = null) {
    if (typeof global.html2canvas !== 'function') {
      showBanner('HD image export library is still loading. Please try again in a moment.', 'warning');
      return;
    }

    const sourceEl = targetElementOverride || document.getElementById(`tab-${activeTab}`);
    if (!sourceEl) return;

    showBanner(`Rendering 3x HD ${format.toUpperCase()} (300 DPI Anti-Blur)...`, 'info');

    // Build off-screen fixed-width 1600px container with solid #ffffff background
    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-99999px';
    host.style.top = '0';
    host.style.width = '1600px';
    host.style.backgroundColor = '#ffffff';
    host.style.padding = '28px';
    host.style.zIndex = '-1';

    const wingTitle =
      state.activeWing === 'TGT'
        ? 'TGT Wing (Classes 6–10)'
        : state.activeWing === 'PGT'
          ? 'PGT Wing (Classes 11–12)'
          : 'Complete School (Classes 6–12)';

    const headerBanner = document.createElement('div');
    headerBanner.style.cssText = 'border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; background: #ffffff;';
    headerBanner.innerHTML = `
      <div>
        <div style="font-size: 22px; font-weight: 800; color: #0f172a;">VidyaSync School ERP — ${wingTitle}</div>
        <div style="font-size: 13px; color: #475569;">Active Day: ${DAY_NAMES[state.activeDay]} • View: ${activeTab.replace('-', ' ').toUpperCase()}</div>
      </div>
      <div style="font-size: 12px; font-weight: 600; color: #334155;">Generated: ${new Date().toLocaleDateString()}</div>
    `;
    host.appendChild(headerBanner);

    const clone = sourceEl.cloneNode(true);
    clone.querySelectorAll('.no-print').forEach((el) => el.remove());
    clone.querySelectorAll('.table-wrapper').forEach((w) => {
      w.style.overflow = 'visible';
      w.style.maxBlockSize = 'none';
      w.style.maxInlineSize = 'none';
      w.style.width = '100%';
    });
    clone.querySelectorAll('*').forEach((el) => {
      el.style.transition = 'none';
      el.style.animation = 'none';
    });

    host.appendChild(clone);
    document.body.appendChild(host);

    try {
      const canvas = await global.html2canvas(host, {
        scale: 3,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: 1680
      });

      const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
      const dataUrl = canvas.toDataURL(mime, 0.98);
      const link = document.createElement('a');
      link.download = customFilename || `VidyaSync-${state.activeWing}-${activeTab}-${state.activeDay}-HD.${format}`;
      link.href = dataUrl;
      link.click();
      showBanner(`Downloaded crisp 3x HD image: ${link.download}`, 'success');
    } catch (err) {
      console.error(err);
      showBanner(`Failed to export HD ${format.toUpperCase()}: ${err.message}`, 'error');
    } finally {
      document.body.removeChild(host);
    }
  }

  function downloadTextFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function bindEvents() {
    setupDialogPolyfill();

    document.getElementById('status-banner-close')?.addEventListener('click', () => {
      document.getElementById('status-banner')?.classList.add('hidden');
    });

    // Wing Switcher
    document.querySelectorAll('.wing-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeWing = btn.dataset.wing;
        gradeFilter = 'ALL';
        sectionFilter = 'ALL';
        saveState(state);
        renderAll();
      });
    });

    // Tab navigation
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Mobile sidebar toggle
    const sidebar = document.getElementById('attendance-sidebar');
    document.getElementById('mobile-sidebar-toggle')?.addEventListener('click', () => {
      sidebar?.classList.toggle('hidden');
      sidebar?.classList.toggle('fixed');
      sidebar?.classList.toggle('inset-y-0');
      sidebar?.classList.toggle('left-0');
    });
    document.getElementById('close-sidebar-mobile')?.addEventListener('click', () => {
      sidebar?.classList.add('hidden');
    });

    // Day & Sidebar Cadre controls
    document.getElementById('sim-day-select')?.addEventListener('change', (e) => {
      state.activeDay = e.target.value;
      saveState(state);
      renderAll();
    });
    document.getElementById('sidebar-cadre-filter')?.addEventListener('change', (e) => {
      sidebarCadreFilter = e.target.value;
      UI.renderAttendanceSidebar(state, teacherSearchQuery, sidebarCadreFilter);
    });
    document.getElementById('teacher-search-input')?.addEventListener('input', (e) => {
      teacherSearchQuery = e.target.value;
      UI.renderAttendanceSidebar(state, teacherSearchQuery, sidebarCadreFilter);
    });

    // Live Attendance Status changes
    document.getElementById('faculty-attendance-list')?.addEventListener('change', (e) => {
      if (!state.attendanceByDay[state.activeDay]) state.attendanceByDay[state.activeDay] = {};
      const dayAtt = state.attendanceByDay[state.activeDay];

      if (e.target.dataset.attMode) {
        const tid = e.target.dataset.attMode;
        const mode = e.target.value;
        if (mode === 'present') delete dayAtt[tid];
        else {
          const prev = dayAtt[tid] || {};
          dayAtt[tid] = { mode, fromPeriod: prev.fromPeriod || 3, afterPeriod: prev.afterPeriod || 5 };
        }
        saveState(state);
        renderAll();
      } else if (e.target.dataset.attFrom) {
        const tid = e.target.dataset.attFrom;
        if (dayAtt[tid]) {
          dayAtt[tid].fromPeriod = Number(e.target.value);
          saveState(state);
          renderAll();
        }
      } else if (e.target.dataset.attAfter) {
        const tid = e.target.dataset.attAfter;
        if (dayAtt[tid]) {
          dayAtt[tid].afterPeriod = Number(e.target.value);
          saveState(state);
          renderAll();
        }
      }
    });

    document.getElementById('btn-clear-absences')?.addEventListener('click', () => {
      state.attendanceByDay[state.activeDay] = {};
      saveState(state);
      renderAll();
      showBanner(`All faculty marked Full Day Present for ${DAY_NAMES[state.activeDay]}.`, 'success');
    });

    // Manual Builder Mode Toggle
    document.getElementById('btn-toggle-manual-builder')?.addEventListener('click', () => {
      state.manualBuilderMode = !state.manualBuilderMode;
      saveState(state);
      renderAll();
      showBanner(
        state.manualBuilderMode
          ? 'Manual Builder Mode ON: Click any period cell to assign subjects/teachers with Real-Time Clash Guard, then click "Save & Lock Master".'
          : 'Manual Builder Mode OFF.',
        'info'
      );
    });

    // Save & Lock Master Timetable
    document.getElementById('btn-save-lock-master')?.addEventListener('click', () => {
      state.manualBuilderMode = false;
      saveState(state);
      renderAll();
      showBanner('Master Timetable saved and locked in localStorage.', 'success');
    });

    // Make New Timetable Modal
    const makeNewDlg = document.getElementById('dialog-make-new');
    document.getElementById('btn-make-new-tt')?.addEventListener('click', () => {
      const lbl = document.getElementById('new-snapshot-label');
      if (lbl) lbl.value = `Snapshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      makeNewDlg?.showModal();
    });
    makeNewDlg?.addEventListener('close', () => {
      const rv = makeNewDlg.returnValue;
      makeNewDlg.returnValue = '';
      if (!rv || rv === 'cancel') return;

      // Archive current masterTimetable
      if (state.masterTimetable) {
        const label = document.getElementById('new-snapshot-label')?.value.trim() || `Snapshot ${state.snapshots.length + 1}`;
        state.snapshots.unshift({
          id: `snap_${Date.now()}`,
          label,
          wing: state.activeWing,
          savedAt: new Date().toISOString(),
          masterTimetable: JSON.parse(JSON.stringify(state.masterTimetable))
        });
        if (state.snapshots.length > 15) state.snapshots.pop();
      }

      if (rv === 'blank-manual') {
        state.masterTimetable = createBlankMasterTimetable(state.classes);
        state.manualBuilderMode = true;
        state.solverStats = { totalClasses: state.classes.length, totalTeachers: state.teachers.length, totalSlots: state.classes.length * 48, filledSlots: 0, unplacedCount: state.classes.length * 48 };
        saveState(state);
        renderAll();
        showBanner('Archived previous timetable. Started a fresh Blank Manual Grid — click any cell to build!', 'info');
      } else {
        const mode = rv === 'auto-teacher' ? 'teacher' : 'class';
        state.generationMode = mode;
        const result = generateMasterTimetable(state, { wing: state.activeWing, mode });
        if (!result.ok) {
          showBanner(result.error, 'error');
          return;
        }
        state.masterTimetable = result.timetable;
        state.solverStats = result.stats;
        state.manualBuilderMode = false;
        saveState(state);
        renderAll();
        showBanner(`Archived previous timetable & generated new ${state.activeWing} Master (${mode}-first).`, 'success');
      }
    });

    // Restore Snapshot
    document.getElementById('snapshot-select')?.addEventListener('change', (e) => {
      const snapId = e.target.value;
      if (!snapId) return;
      const snap = (state.snapshots || []).find((s) => s.id === snapId);
      if (snap) {
        state.masterTimetable = JSON.parse(JSON.stringify(snap.masterTimetable));
        saveState(state);
        renderAll();
        showBanner(`Restored saved timetable snapshot: "${snap.label}".`, 'success');
      }
    });

    // Grade, Section & Teacher Cadre Filters
    document.getElementById('filter-grade')?.addEventListener('change', (e) => {
      gradeFilter = e.target.value;
      sectionFilter = 'ALL';
      renderAll();
    });
    document.getElementById('filter-section')?.addEventListener('change', (e) => {
      sectionFilter = e.target.value;
      renderAll();
    });
    document.getElementById('teacher-cadre-filter')?.addEventListener('change', (e) => {
      teacherCadreFilter = e.target.value;
      renderAll();
    });
    document.getElementById('teacher-schedule-select')?.addEventListener('change', (e) => {
      selectedTeacherId = e.target.value;
      renderAll();
    });

    // Click-to-Assign / Override Any Cell
    document.getElementById('class-timetable-container')?.addEventListener('click', (e) => {
      const td = e.target.closest('[data-edit-cell]');
      if (!td) return;
      const [cid, day, p] = td.dataset.editCell.split('|');
      openManualCellModal(cid, day, p);
    });
    document.getElementById('teacher-timetable-container')?.addEventListener('click', (e) => {
      const openTcBtn = e.target.closest('[data-open-tc-for]');
      if (openTcBtn) {
        selectedAssignTeacherId = openTcBtn.dataset.openTcFor;
        switchTab('setup-manager');
        activeSetupTab = 'teacher-classes';
        document.querySelectorAll('.setup-subtab').forEach((b) => {
          const active = b.dataset.setupTab === activeSetupTab;
          b.className = active
            ? 'setup-subtab active px-3 py-2 text-xs font-semibold border-b-2 border-indigo-600 text-indigo-700'
            : 'setup-subtab px-3 py-2 text-xs font-semibold border-b-2 border-transparent text-slate-600 hover:text-slate-900';
        });
        UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
        return;
      }

      const tcTd = e.target.closest('[data-edit-teacher-cell]');
      if (tcTd) {
        const [tid, day, p] = tcTd.dataset.editTeacherCell.split('|');
        const currentClass = tcTd.dataset.currentClass || '';
        openTeacherCellModal(tid, day, p, currentClass);
        return;
      }

      const td = e.target.closest('[data-edit-cell]');
      if (!td) return;
      const [cid, day, p] = td.dataset.editCell.split('|');
      openManualCellModal(cid, day, p);
    });

    // Teacher-Referenced Cell Assignment Modal
    let editingTeacherCellContext = null; // { teacherId, day, period, currentClass }
    const teacherMap = () => new Map(state.teachers.map((t) => [t.id, t]));

    function updateTeacherCellModalInfo() {
      if (!editingTeacherCellContext) return;
      const { teacherId, day, period } = editingTeacherCellContext;
      const classId = document.getElementById('tc-modal-class').value;
      const warnEl = document.getElementById('tc-modal-clash-warning');
      const subjEl = document.getElementById('tc-modal-subject');
      const tObj = state.teachers.find((t) => t.id === teacherId);

      // Auto-fill subject from mapping or teacher dept
      const mapped = state.mappings.find((m) => m.classId === classId && m.teacherId === teacherId);
      if (mapped && subjEl) {
        subjEl.value = mapped.subject;
      } else if (tObj && !tObj.isReserve && subjEl && !subjEl.dataset.userEdited) {
        subjEl.value = tObj.dept;
      }

      const curSlot =
        day === state.activeDay && lastDailyResult?.effectiveByClass?.[classId]?.[period]
          ? lastDailyResult.effectiveByClass[classId][period]
          : state.masterTimetable?.[classId]?.[day]?.[period];

      if (warnEl) {
        if (curSlot && curSlot.teacherId && curSlot.teacherId !== teacherId) {
          const otherT = teacherMap().get(curSlot.teacherId);
          warnEl.textContent = `Note: Class ${classId} currently has ${curSlot.subject} (${otherT ? otherT.name : curSlot.teacherId}) in ${day} Period ${period}. Assigning will replace it.`;
          warnEl.classList.remove('hidden');
        } else {
          warnEl.classList.add('hidden');
        }
      }
    }

    function openTeacherCellModal(teacherId, day, period, currentClass = '') {
      const dlg = document.getElementById('dialog-teacher-cell');
      if (!dlg) return;
      const p = Number(period);
      editingTeacherCellContext = { teacherId, day, period: p, currentClass };
      const tObj = state.teachers.find((t) => t.id === teacherId);
      document.getElementById('teacher-cell-subtitle').textContent =
        `[${teacherId}] ${tObj ? tObj.name : teacherId} • ${DAY_NAMES[day] || day} • Period ${p}`;

      document.getElementById('btn-tc-modal-clear')?.classList.toggle('hidden', !currentClass);

      const tMap = teacherMap();
      const mappedClassIds = new Set(state.mappings.filter((m) => m.teacherId === teacherId).map((m) => m.classId));

      const enrichedClasses = state.classes.map((cls) => {
        const slot =
          day === state.activeDay && lastDailyResult?.effectiveByClass?.[cls.id]?.[p]
            ? lastDailyResult.effectiveByClass[cls.id][p]
            : state.masterTimetable?.[cls.id]?.[day]?.[p];
        const isMapped = mappedClassIds.has(cls.id);
        const mappedSubj = state.mappings.find((m) => m.classId === cls.id && m.teacherId === teacherId)?.subject;
        const isFree = !slot || !slot.teacherId;
        let rank = 2;
        if (cls.id === currentClass) rank = 0;
        else if (isMapped && isFree) rank = 1;
        else if (isFree) rank = 2;
        else if (isMapped) rank = 3;
        else rank = 4;

        const statusTag =
          cls.id === currentClass
            ? '[Current]'
            : isFree
              ? isMapped
                ? `[Mapped: ${mappedSubj} — Free]`
                : '[Free]'
              : `[Occupied: ${slot.subject} by ${tMap.get(slot.teacherId)?.name || slot.teacherId}]`;

        return { cls, rank, statusTag };
      });

      enrichedClasses.sort((a, b) => a.rank - b.rank || a.cls.id.localeCompare(b.cls.id));

      const classSelect = document.getElementById('tc-modal-class');
      const searchEl = document.getElementById('tc-modal-class-search');
      const renderOpts = (q = '') => {
        const needle = q.trim().toLowerCase();
        const filtered = enrichedClasses.filter(
          ({ cls, statusTag }) =>
            !needle ||
            cls.id.toLowerCase().includes(needle) ||
            cls.wing.toLowerCase().includes(needle) ||
            statusTag.toLowerCase().includes(needle)
        );
        classSelect.innerHTML = filtered
          .map(({ cls, statusTag }) => `<option value="${cls.id}">Class ${cls.id} (${cls.wing}) — ${statusTag}</option>`)
          .join('');
        if (currentClass && filtered.some((x) => x.cls.id === currentClass)) {
          classSelect.value = currentClass;
        } else if (filtered.length > 0) {
          classSelect.value = filtered[0].cls.id;
        }
        updateTeacherCellModalInfo();
      };

      const subjEl = document.getElementById('tc-modal-subject');
      if (subjEl) {
        delete subjEl.dataset.userEdited;
        subjEl.value = tObj && !tObj.isReserve ? tObj.dept : 'Revision / Activity';
      }
      if (searchEl) {
        searchEl.value = '';
        searchEl.oninput = () => renderOpts(searchEl.value);
      }
      renderOpts('');

      const defaultScope = state.manualBuilderMode ? 'master' : 'master';
      document.querySelector(`input[name="tc-modal-scope"][value="${defaultScope}"]`).checked = true;
      dlg.showModal();
    }

    document.getElementById('tc-modal-class')?.addEventListener('change', updateTeacherCellModalInfo);
    document.getElementById('tc-modal-subject')?.addEventListener('input', (e) => {
      e.target.dataset.userEdited = '1';
    });
    document.getElementById('btn-tc-modal-add-class')?.addEventListener('click', () => {
      document.getElementById('dialog-teacher-cell')?.close('cancel');
      document.getElementById('btn-open-add-class')?.click();
    });

    const teacherCellDlg = document.getElementById('dialog-teacher-cell');
    teacherCellDlg?.addEventListener('close', () => {
      const rv = teacherCellDlg.returnValue;
      teacherCellDlg.returnValue = '';
      if (!editingTeacherCellContext || rv === 'cancel' || !rv) return;

      const { teacherId, day, period, currentClass } = editingTeacherCellContext;
      const classId = document.getElementById('tc-modal-class').value;
      const subject = document.getElementById('tc-modal-subject').value.trim() || 'Activity';
      const scope = document.querySelector('input[name="tc-modal-scope"]:checked')?.value || 'master';

      if (rv === 'clear' && currentClass) {
        if (state.manualOverrides?.[day]?.[currentClass]?.[period]) {
          delete state.manualOverrides[day][currentClass][period];
        }
        if (state.masterTimetable?.[currentClass]?.[day]?.[period]) {
          state.masterTimetable[currentClass][day][period] = null;
        }
        saveState(state);
        renderAll();
        showBanner(`Cleared Class ${currentClass} (${day} Period ${period}) — teacher is now FREE.`, 'info');
        return;
      }

      if (rv === 'confirm' && classId) {
        const targetDays = scope === 'all-days' ? global.SchoolData.DAYS : [day];
        if (scope === 'day') {
          if (!state.manualOverrides[day]) state.manualOverrides[day] = {};
          if (!state.manualOverrides[day][classId]) state.manualOverrides[day][classId] = {};
          state.manualOverrides[day][classId][period] = {
            mode: 'assign',
            teacherId,
            subject,
            joinedWithClassId: null
          };
          showBanner(`Assigned Class ${classId} (${subject}) to teacher for ${day} Period ${period} (Live Override).`, 'success');
        } else {
          for (const d of targetDays) {
            if (!state.masterTimetable[classId]) state.masterTimetable[classId] = {};
            if (!state.masterTimetable[classId][d]) state.masterTimetable[classId][d] = {};
            state.masterTimetable[classId][d][period] = {
              subject,
              teacherId,
              isClassTeacherPeriod: period === 1 && state.classes.find((c) => c.id === classId)?.classTeacherId === teacherId,
              isPermanentJoined: false,
              joinedWith: [],
              isManualMaster: true
            };
            if (state.manualOverrides?.[d]?.[classId]?.[period]) delete state.manualOverrides[d][classId][period];
          }
          showBanner(
            scope === 'all-days'
              ? `Assigned Class ${classId} (${subject}) across ALL Days (Mon–Sat) Period ${period}.`
              : `Assigned Class ${classId} (${subject}) in Master Timetable (${day} Period ${period}).`,
            'success'
          );
        }
        saveState(state);
        renderAll();
      }
    });

    // Manual Modal Controls
    document.getElementById('manual-mode')?.addEventListener('change', updateManualModalVisibility);
    document.getElementById('manual-teacher')?.addEventListener('change', () => {
      const tid = document.getElementById('manual-teacher').value;
      const tObj = state.teachers.find((t) => t.id === tid);
      const subjInput = document.getElementById('manual-subject');
      if (tObj && !tObj.isReserve && subjInput) {
        subjInput.value = tObj.dept;
      }
      updateManualClashWarning();
    });
    document.getElementById('manual-subject')?.addEventListener('input', updateManualClashWarning);

    const manualDlg = document.getElementById('dialog-manual-cell');
    manualDlg?.addEventListener('close', () => {
      const rv = manualDlg.returnValue;
      manualDlg.returnValue = '';
      if (!editingCellContext) return;
      const { classId, day, period } = editingCellContext;

      if (rv === 'revert') {
        if (state.manualOverrides?.[day]?.[classId]?.[period]) delete state.manualOverrides[day][classId][period];
        if (state.masterTimetable?.[classId]?.[day]?.[period]?.isManualMaster) {
          state.masterTimetable[classId][day][period].isManualMaster = false;
        }
        saveState(state);
        renderAll();
        showBanner(`Reverted Class ${classId} (${day} Period ${period}) to automatic scheduling.`, 'info');
        return;
      }

      if (rv === 'confirm') {
        const mode = document.getElementById('manual-mode').value;
        const teacherId = document.getElementById('manual-teacher').value;
        const subject = document.getElementById('manual-subject').value.trim() || 'Activity';
        const joinedWithClassId = document.getElementById('manual-join-class').value;
        const scope = document.querySelector('input[name="manual-scope"]:checked')?.value || 'day';

        if (scope === 'day') {
          if (!state.manualOverrides[day]) state.manualOverrides[day] = {};
          if (!state.manualOverrides[day][classId]) state.manualOverrides[day][classId] = {};
          state.manualOverrides[day][classId][period] = {
            mode,
            teacherId: mode === 'assign' ? teacherId : null,
            subject: mode === 'free' ? 'Library / Free Period' : subject,
            joinedWithClassId: mode === 'join' ? joinedWithClassId : null
          };
          saveState(state);
          renderAll();
          showBanner(`Applied live daily override to Class ${classId} (${day} Period ${period}).`, 'success');
        } else if (scope === 'all-days') {
          const targetDays = global.SchoolData.DAYS;
          for (const d of targetDays) {
            if (!state.masterTimetable[classId]) state.masterTimetable[classId] = {};
            if (!state.masterTimetable[classId][d]) state.masterTimetable[classId][d] = {};
            const hostSlot = mode === 'join' ? state.masterTimetable?.[joinedWithClassId]?.[d]?.[period] : null;
            const resolvedSubj = mode === 'join' ? hostSlot?.subject || subject : subject;
            const resolvedTid = mode === 'join' ? hostSlot?.teacherId || teacherId : teacherId;
            state.masterTimetable[classId][d][period] =
              mode === 'free'
                ? null
                : {
                    subject: resolvedSubj,
                    teacherId: resolvedTid,
                    isClassTeacherPeriod: period === 1 && state.classes.find((c) => c.id === classId)?.classTeacherId === resolvedTid,
                    isPermanentJoined: mode === 'join',
                    joinedWith: mode === 'join' ? [joinedWithClassId] : [],
                    isManualMaster: true
                  };
            if (mode === 'join' && hostSlot) {
              hostSlot.isPermanentJoined = true;
              hostSlot.joinedWith = Array.from(new Set([...(hostSlot.joinedWith || []), classId]));
            }
            if (state.manualOverrides?.[d]?.[classId]?.[period]) delete state.manualOverrides[d][classId][period];
          }
          saveState(state);
          renderAll();
          showBanner(`Assigned Class ${classId} Period ${period} across ALL Days (Mon–Sat) in Master Timetable.`, 'success');
        } else {
          const hostSlot = mode === 'join' ? state.masterTimetable?.[joinedWithClassId]?.[day]?.[period] : null;
          const resolvedSubj = mode === 'join' ? hostSlot?.subject || subject : subject;
          const resolvedTid = mode === 'join' ? hostSlot?.teacherId || teacherId : teacherId;
          state.masterTimetable[classId][day][period] =
            mode === 'free'
              ? null
              : {
                  subject: resolvedSubj,
                  teacherId: resolvedTid,
                  isClassTeacherPeriod: period === 1 && state.classes.find((c) => c.id === classId)?.classTeacherId === resolvedTid,
                  isPermanentJoined: mode === 'join',
                  joinedWith: mode === 'join' ? [joinedWithClassId] : [],
                  isManualMaster: true
                };
          if (mode === 'join' && hostSlot) {
            hostSlot.isPermanentJoined = true;
            hostSlot.joinedWith = Array.from(new Set([...(hostSlot.joinedWith || []), classId]));
          }
          if (state.manualOverrides?.[day]?.[classId]?.[period]) delete state.manualOverrides[day][classId][period];
          saveState(state);
          renderAll();
          showBanner(`Updated Master Timetable permanently for Class ${classId} (${day} Period ${period}).`, 'success');
        }
      }
    });

    // Header Regenerate Active Wing
    document.getElementById('btn-generate-master')?.addEventListener('click', () => {
      const result = generateMasterTimetable(state, { wing: state.activeWing, mode: state.generationMode });
      if (!result.ok) {
        showBanner(result.error, 'error');
        return;
      }
      state.masterTimetable = result.timetable;
      state.solverStats = result.stats;
      saveState(state);
      renderAll();
      showBanner(
        `Regenerated ${state.activeWing} Wing (${state.generationMode}-first): ${result.stats.filledSlots}/${result.stats.totalSlots} total slots filled.`,
        result.stats.unplacedCount === 0 ? 'success' : 'warning'
      );
    });

    // HD PNG / JPG / Complete Wing Export & Print
    document.getElementById('btn-export-png')?.addEventListener('click', () => exportViewAsHDImage('png'));
    document.getElementById('btn-export-jpg')?.addEventListener('click', () => exportViewAsHDImage('jpg'));
    document.getElementById('btn-export-wing-hd')?.addEventListener('click', () => {
      gradeFilter = 'ALL';
      sectionFilter = 'ALL';
      renderAll();
      setTimeout(() => {
        exportViewAsHDImage('png', document.getElementById('class-timetable-container'), `VidyaSync-${state.activeWing}-Complete-Wing-${state.activeDay}-HD.png`);
      }, 60);
    });
    document.getElementById('btn-print-pdf')?.addEventListener('click', () => window.print());
    document.getElementById('btn-print-notice')?.addEventListener('click', () => {
      switchTab('substitution-log');
      setTimeout(() => window.print(), 50);
    });

    // Setup Manager Sub-tabs
    document.querySelectorAll('.setup-subtab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSetupTab = btn.dataset.setupTab;
        document.querySelectorAll('.setup-subtab').forEach((b) => {
          const active = b.dataset.setupTab === activeSetupTab;
          b.className = active
            ? 'setup-subtab active px-3 py-2 text-xs font-semibold border-b-2 border-indigo-600 text-indigo-700'
            : 'setup-subtab px-3 py-2 text-xs font-semibold border-b-2 border-transparent text-slate-600 hover:text-slate-900';
        });
        UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
      });
    });

    // Setup Manager Delegated Clicks & Changes
    const setupContainer = document.getElementById('setup-panel-container');
    setupContainer?.addEventListener('click', (e) => {
      if (e.target.id === 'btn-dl-tgt-csv') {
        downloadTextFile('VidyaSync-TGT-6-10-Template.csv', generateCsvTemplate(state, 'TGT'), 'text/csv');
      } else if (e.target.id === 'btn-dl-pgt-csv') {
        downloadTextFile('VidyaSync-PGT-11-12-Template.csv', generateCsvTemplate(state, 'PGT'), 'text/csv');
      } else if (e.target.id === 'btn-export-json-backup') {
        downloadTextFile(`VidyaSync-Backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(state, null, 2), 'application/json');
      } else if (e.target.id === 'btn-parse-spreadsheet') {
        const text = document.getElementById('paste-spreadsheet-text')?.value || '';
        const parsed = parseSpreadsheetText(text, state);
        if (!parsed.ok) {
          showBanner(parsed.error, 'error');
          return;
        }
        importPreview = parsed;
        UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
      } else if (e.target.id === 'btn-lock-imported-master' && importPreview) {
        const applied = applyImportedSchedule(state, importPreview);
        importPreview = null;
        saveState(state);
        renderAll();
        showBanner(`Locked imported Master Timetable (${applied.importedClasses} classes, ${applied.rowsApplied} slots).`, 'success');
      } else if (e.target.id === 'btn-save-tc-assignments') {
        const tid = e.target.dataset.tcSaveTeacher;
        const teacher = state.teachers.find((t) => t.id === tid);
        if (!teacher) return;

        const wingsUsed = new Set();
        const newClassTeacherIds = [];

        // Remove existing mappings for this teacher, then re-add checked ones
        state.mappings = state.mappings.filter((m) => m.teacherId !== tid);

        setupContainer.querySelectorAll('[data-tc-toggle]').forEach((cb) => {
          const cid = cb.dataset.tcToggle;
          const cls = state.classes.find((c) => c.id === cid);
          const subj = setupContainer.querySelector(`[data-tc-subject="${cid}"]`)?.value || teacher.dept;
          const periods = Math.max(1, Math.min(16, Number(setupContainer.querySelector(`[data-tc-periods="${cid}"]`)?.value) || 6));
          const isCT = setupContainer.querySelector(`[data-tc-ct="${cid}"]`)?.checked;

          if (cb.checked || isCT) {
            if (cls) wingsUsed.add(cls.wing);
            // Replace any existing mapping for (cid, subj) or add new
            state.mappings = state.mappings.filter((m) => !(m.classId === cid && m.subject === subj));
            state.mappings.push({
              id: `${cid}__${subj}`,
              classId: cid,
              subject: subj,
              teacherId: tid,
              periodsPerWeek: isCT ? Math.max(6, periods) : periods,
              isPermanentJoined: false,
              joinGroup: null
            });
          }

          if (isCT && cls) {
            newClassTeacherIds.push(cid);
            cls.classTeacherId = tid;
            cls.classTeacherSubject = subj;
          } else if (cls && cls.classTeacherId === tid && !isCT) {
            cls.classTeacherId = '';
          }
        });

        if (wingsUsed.size > 1) {
          teacher.cadre = 'SHARED';
        } else if (wingsUsed.size === 1) {
          teacher.cadre = Array.from(wingsUsed)[0];
        }

        if (newClassTeacherIds.length > 1) {
          showBanner(`Warning: ${teacher.name} was marked Class Teacher for multiple classes (${newClassTeacherIds.join(', ')}). Only 1 Class Teacher per teacher is allowed.`, 'warning');
        } else {
          showBanner(`Saved assignments for [${teacher.id}] ${teacher.name}. Click "Make New Timetable" -> Auto-Generate to schedule!`, 'success');
        }
        saveState(state);
        renderAll();
      } else if (e.target.dataset.genWing) {
        const wing = e.target.dataset.genWing;
        const result = generateMasterTimetable(state, { wing, mode: state.generationMode });
        if (!result.ok) {
          showBanner(result.error, 'error');
          return;
        }
        state.masterTimetable = result.timetable;
        state.solverStats = result.stats;
        saveState(state);
        renderAll();
        showBanner(`Generated ${wing} Wing in ${state.generationMode}-first mode (${result.stats.filledSlots}/${result.stats.totalSlots} slots).`, 'success');
      } else if (e.target.dataset.deleteClass) {
        removeClassById(e.target.dataset.deleteClass);
      } else if (e.target.dataset.deleteTeacher) {
        removeTeacherById(e.target.dataset.deleteTeacher);
      } else if (e.target.id === 'btn-mapping-add-subject') {
        openAddSubjectDialog(e.target.dataset.addSubjectClass || selectedMappingClassId);
      } else if (e.target.dataset.deleteMapping) {
        const mid = e.target.dataset.deleteMapping;
        const mObj = state.mappings.find((m) => m.id === mid);
        if (!mObj) return;
        if (!global.confirm(`Remove subject "${mObj.subject}" from Class ${mObj.classId}?`)) return;
        state.mappings = state.mappings.filter((m) => m.id !== mid);
        saveState(state);
        renderAll();
        showBanner(`Removed subject "${mObj.subject}" from Class ${mObj.classId}.`, 'info');
      }
    });

    setupContainer?.addEventListener('change', (e) => {
      // File uploads (CSV / JSON)
      if (e.target.id === 'input-import-csv' && e.target.files?.[0]) {
        const reader = new FileReader();
        reader.onload = () => {
          const textarea = document.getElementById('paste-spreadsheet-text');
          if (textarea) textarea.value = String(reader.result || '');
          const parsed = parseSpreadsheetText(String(reader.result || ''), state);
          if (!parsed.ok) showBanner(parsed.error, 'error');
          else {
            importPreview = parsed;
            UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
          }
        };
        reader.readAsText(e.target.files[0]);
      } else if (e.target.id === 'input-import-json' && e.target.files?.[0]) {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result || '{}'));
            if (!parsed || !Array.isArray(parsed.classes) || !Array.isArray(parsed.teachers)) {
              throw new Error('Invalid VidyaSync JSON backup file.');
            }
            state = { ...state, ...parsed, version: 3 };
            saveState(state);
            renderAll();
            showBanner('Restored full ERP state from JSON backup.', 'success');
          } catch (err) {
            showBanner(err.message, 'error');
          }
        };
        reader.readAsText(e.target.files[0]);
      } else if (e.target.id === 'select-generation-mode') {
        state.generationMode = e.target.value;
        saveState(state);
      } else if (e.target.dataset.timingLunch) {
        state.wingTimings[e.target.dataset.timingLunch].lunchAfterPeriod = Number(e.target.value);
        saveState(state);
        renderAll();
      } else if (e.target.dataset.timingWing) {
        const w = e.target.dataset.timingWing;
        const p = Number(e.target.dataset.timingPeriod);
        state.wingTimings[w].periods[p] = e.target.value;
        saveState(state);
      } else if (e.target.dataset.ctClass) {
        const cid = e.target.dataset.ctClass;
        const newTid = e.target.value;
        const conflict = state.classes.find((c) => c.id !== cid && c.classTeacherId === newTid);
        if (conflict) {
          showBanner(`Duplicate Class Teacher: already assigned to ${conflict.id}.`, 'error');
          UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
          return;
        }
        const cls = state.classes.find((c) => c.id === cid);
        if (cls) {
          const newT = state.teachers.find((t) => t.id === newTid);
          cls.classTeacherId = newTid;
          if (newT && !newT.isReserve && newT.dept) {
            cls.classTeacherSubject = newT.dept;
          }
          let mapItem = state.mappings.find((m) => m.classId === cid && m.subject === cls.classTeacherSubject);
          if (mapItem) {
            mapItem.teacherId = newTid;
            mapItem.periodsPerWeek = Math.max(6, Number(mapItem.periodsPerWeek) || 6);
          } else {
            state.mappings.push({
              id: `${cid}__${cls.classTeacherSubject}`,
              classId: cid,
              subject: cls.classTeacherSubject,
              teacherId: newTid,
              periodsPerWeek: 6,
              isPermanentJoined: false,
              joinGroup: null
            });
          }
          if (state.masterTimetable?.[cid]) {
            for (const d of global.SchoolData.DAYS) {
              if (!state.masterTimetable[cid][d]) state.masterTimetable[cid][d] = {};
              state.masterTimetable[cid][d][1] = newTid
                ? { subject: cls.classTeacherSubject, teacherId: newTid, isClassTeacherPeriod: true, isPermanentJoined: false, joinedWith: [] }
                : null;
            }
          }
          saveState(state);
          renderAll();
          showBanner(`Updated Class Teacher for ${cid} to ${newT ? newT.name : newTid} and locked Period 1 (${cls.classTeacherSubject}) Mon–Sat.`, 'success');
        }
      } else if (e.target.dataset.ctSubjClass) {
        const cid = e.target.dataset.ctSubjClass;
        const cls = state.classes.find((c) => c.id === cid);
        if (cls) {
          cls.classTeacherSubject = e.target.value;
          const mapItem = state.mappings.find((m) => m.classId === cid && m.subject === cls.classTeacherSubject);
          if (mapItem) mapItem.teacherId = cls.classTeacherId;
          if (state.masterTimetable?.[cid] && cls.classTeacherId) {
            for (const d of global.SchoolData.DAYS) {
              if (state.masterTimetable[cid][d]?.[1]) {
                state.masterTimetable[cid][d][1].subject = cls.classTeacherSubject;
              }
            }
          }
          saveState(state);
          renderAll();
        }
      } else if (e.target.id === 'setup-tc-teacher-select') {
        selectedAssignTeacherId = e.target.value;
        UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
      } else if (e.target.id === 'setup-mapping-class-select') {
        selectedMappingClassId = e.target.value;
        UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
      } else if (e.target.dataset.mapTeacher) {
        const m = state.mappings.find((x) => x.id === e.target.dataset.mapTeacher);
        if (m) { m.teacherId = e.target.value; saveState(state); }
      } else if (e.target.dataset.mapPeriods) {
        const m = state.mappings.find((x) => x.id === e.target.dataset.mapPeriods);
        if (m) {
          m.periodsPerWeek = Math.max(1, Math.min(16, Number(e.target.value) || 1));
          saveState(state);
          UI.renderSetupManager(state, activeSetupTab, selectedMappingClassId, importPreview, selectedAssignTeacherId);
        }
      } else if (e.target.dataset.mapPerm) {
        const m = state.mappings.find((x) => x.id === e.target.dataset.mapPerm);
        if (m) { m.isPermanentJoined = e.target.checked; saveState(state); }
      } else if (e.target.dataset.mapGroup) {
        const m = state.mappings.find((x) => x.id === e.target.dataset.mapGroup);
        if (m) { m.joinGroup = e.target.value.trim() || null; saveState(state); }
      } else if (e.target.dataset.teacherCadre) {
        const t = state.teachers.find((x) => x.id === e.target.dataset.teacherCadre);
        if (t) { t.cadre = e.target.value; saveState(state); renderAll(); }
      } else if (e.target.dataset.teacherMaxday) {
        const t = state.teachers.find((x) => x.id === e.target.dataset.teacherMaxday);
        if (t) { t.maxPerDay = Number(e.target.value) || 6; saveState(state); }
      } else if (e.target.dataset.teacherMaxcons) {
        const t = state.teachers.find((x) => x.id === e.target.dataset.teacherMaxcons);
        if (t) { t.maxConsecutive = Number(e.target.value) || 3; saveState(state); }
      } else if (e.target.dataset.teacherBlocked) {
        const t = state.teachers.find((x) => x.id === e.target.dataset.teacherBlocked);
        if (t) {
          t.blockedSlots = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
          saveState(state);
        }
      }
    });

    // Shared Helpers: Remove Class & Remove Teacher
    function removeClassById(cid) {
      if (!cid) return;
      if (!global.confirm(`Remove Class ${cid} and its subject mappings? This frees up its Class Teacher.`)) return;
      state.classes = state.classes.filter((c) => c.id !== cid);
      state.mappings = state.mappings.filter((m) => m.classId !== cid);
      if (state.masterTimetable?.[cid]) delete state.masterTimetable[cid];
      if (state.manualOverrides) {
        for (const d of global.SchoolData.DAYS) {
          if (state.manualOverrides[d]?.[cid]) delete state.manualOverrides[d][cid];
        }
      }
      if (sectionFilter === cid) sectionFilter = 'ALL';
      if (selectedMappingClassId === cid) selectedMappingClassId = state.classes[0]?.id || '';
      saveState(state);
      renderAll();
      showBanner(`Removed Class ${cid} and freed its Class Teacher.`, 'info');
    }

    function removeTeacherById(tid) {
      if (!tid) return false;
      const tObj = state.teachers.find((t) => t.id === tid);
      if (!tObj) return false;
      const ctClasses = state.classes.filter((c) => c.classTeacherId === tid).map((c) => c.id);
      const mappedCount = state.mappings.filter((m) => m.teacherId === tid).length;
      if (ctClasses.length > 0 || mappedCount > 0) {
        const ok = global.confirm(
          `${tObj.name} is assigned to ${ctClasses.length ? `Class Teacher (${ctClasses.join(', ')}) and ` : ''}${mappedCount} subject mapping(s). Removing will unassign their slots cleanly so you can reassign a replacement. Continue?`
        );
        if (!ok) return false;
      }
      state.classes.forEach((c) => {
        if (c.classTeacherId === tid) c.classTeacherId = '';
      });
      state.mappings.forEach((m) => {
        if (m.teacherId === tid) m.teacherId = '';
      });
      if (state.masterTimetable) {
        for (const cid of Object.keys(state.masterTimetable)) {
          for (const d of global.SchoolData.DAYS) {
            for (const p of global.SchoolData.PERIODS) {
              const slot = state.masterTimetable[cid]?.[d]?.[p];
              if (slot && slot.teacherId === tid) {
                slot.teacherId = null;
              }
            }
          }
        }
      }
      if (state.attendanceByDay) {
        for (const d of global.SchoolData.DAYS) {
          if (state.attendanceByDay[d]?.[tid]) delete state.attendanceByDay[d][tid];
        }
      }
      if (state.manualOverrides) {
        for (const d of global.SchoolData.DAYS) {
          const dayOv = state.manualOverrides[d];
          if (!dayOv) continue;
          for (const cid of Object.keys(dayOv)) {
            for (const p of Object.keys(dayOv[cid] || {})) {
              const ov = dayOv[cid][p];
              if (ov && ov.teacherId === tid) {
                ov.teacherId = null;
                ov.teacherName = 'Unassigned';
              }
            }
          }
        }
      }
      state.teachers = state.teachers.filter((t) => t.id !== tid);
      if (selectedTeacherId === tid) {
        selectedTeacherId = state.teachers[0]?.id || '';
      }
      saveState(state);
      renderAll();
      showBanner(`Removed ${tObj.name} and cleanly unassigned their slots for replacement.`, 'info');
      return true;
    }

    // Dialog: Add Teacher
    const addTeacherDlg = document.getElementById('dialog-add-teacher');
    const openAddTeacherDialog = () => addTeacherDlg?.showModal();
    document.getElementById('btn-open-add-teacher')?.addEventListener('click', openAddTeacherDialog);
    document.getElementById('btn-sidebar-add-teacher')?.addEventListener('click', openAddTeacherDialog);
    document.getElementById('btn-teacher-view-add')?.addEventListener('click', openAddTeacherDialog);
    addTeacherDlg?.addEventListener('close', () => {
      const rv = addTeacherDlg.returnValue;
      addTeacherDlg.returnValue = '';
      if (rv === 'confirm') {
        const customId = document.getElementById('new-teacher-id')?.value.trim().toUpperCase();
        const name = document.getElementById('new-teacher-name').value.trim();
        const cadre = document.getElementById('new-teacher-cadre').value;
        const dept = document.getElementById('new-teacher-dept').value;
        const isReserve = document.getElementById('new-teacher-reserve').checked || dept.startsWith('Reserve');
        if (name) {
          const prefix = cadre === 'PGT' ? 'P' : cadre === 'SHARED' ? 'S' : 'T';
          const autoId = `${prefix}${String(state.teachers.length + 1).padStart(2, '0')}`;
          const id = customId || autoId;
          if (state.teachers.some((t) => t.id === id)) {
            showBanner(`Demo ID "${id}" already exists. Choose a unique ID.`, 'error');
            return;
          }
          state.teachers.push({ id, name, dept, cadre, isReserve, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] });
          selectedTeacherId = id;
          selectedAssignTeacherId = id;
          saveState(state);
          document.getElementById('form-add-teacher').reset();
          renderAll();
          showBanner(`Added [${id}] ${name} (${cadre}${isReserve ? ' Reserve' : ''}) to faculty roster.`, 'success');
        }
      }
    });

    // Dialog: Remove Teacher
    const removeTeacherDlg = document.getElementById('dialog-remove-teacher');
    const openRemoveTeacherDialog = (preselectId) => {
      if (state.teachers.length === 0) {
        showBanner('No teachers in the faculty roster to remove.', 'warning');
        return;
      }
      const sel = document.getElementById('remove-teacher-select');
      const ctMap = new Map(state.classes.map((c) => [c.classTeacherId, c.id]));
      sel.innerHTML = state.teachers
        .map((t) => {
          const ctOf = ctMap.get(t.id);
          const mapCount = state.mappings.filter((m) => m.teacherId === t.id).length;
          const extra = [ctOf ? `CT ${ctOf}` : '', mapCount ? `${mapCount} subj` : ''].filter(Boolean).join(', ');
          return `<option value="${t.id}">[${t.cadre}] ${t.name} — ${t.dept}${extra ? ` (${extra})` : ''}</option>`;
        })
        .join('');
      if (preselectId && state.teachers.some((t) => t.id === preselectId)) {
        sel.value = preselectId;
      }
      removeTeacherDlg?.showModal();
    };
    document.getElementById('btn-open-remove-teacher')?.addEventListener('click', () => openRemoveTeacherDialog());
    document.getElementById('btn-sidebar-remove-teacher')?.addEventListener('click', () => openRemoveTeacherDialog());
    document.getElementById('btn-teacher-view-remove')?.addEventListener('click', () => {
      const currentTid = document.getElementById('teacher-schedule-select')?.value || selectedTeacherId;
      openRemoveTeacherDialog(currentTid);
    });
    removeTeacherDlg?.addEventListener('close', () => {
      const rv = removeTeacherDlg.returnValue;
      removeTeacherDlg.returnValue = '';
      if (rv === 'confirm') {
        const tid = document.getElementById('remove-teacher-select')?.value;
        if (tid) removeTeacherById(tid);
      }
    });

    // Dialog: Add Class & Section
    const addClassDlg = document.getElementById('dialog-add-class');
    const newClassGradeEl = document.getElementById('new-class-grade');
    const newClassStreamEl = document.getElementById('new-class-stream');
    const syncDefaultStreamForGrade = () => {
      const g = Number(newClassGradeEl?.value || 6);
      if (!newClassStreamEl) return;
      if (g >= 11) newClassStreamEl.value = 'Commerce (Maths / IP)';
      else if (g >= 9) newClassStreamEl.value = 'Secondary';
      else newClassStreamEl.value = 'Middle';
    };
    newClassGradeEl?.addEventListener('change', syncDefaultStreamForGrade);

    const openAddClassDialog = () => {
      const ctSelect = document.getElementById('new-class-ct');
      const usedCts = new Set(state.classes.map((c) => c.classTeacherId).filter(Boolean));
      const freeTeachers = state.teachers.filter((t) => !usedCts.has(t.id) && !t.isReserve);
      const freeOpts = freeTeachers
        .map((t) => `<option value="${t.id}">[${t.cadre}] ${t.name} (${t.dept})</option>`)
        .join('');
      ctSelect.innerHTML = `<option value="">-- Unassigned (Assign Later) --</option>${freeOpts}`;
      if (freeTeachers.length > 0) ctSelect.value = freeTeachers[0].id;
      syncDefaultStreamForGrade();
      addClassDlg?.showModal();
    };
    document.getElementById('btn-open-add-class')?.addEventListener('click', openAddClassDialog);
    document.getElementById('btn-class-view-add-class')?.addEventListener('click', openAddClassDialog);

    addClassDlg?.addEventListener('close', () => {
      const rv = addClassDlg.returnValue;
      addClassDlg.returnValue = '';
      if (rv === 'confirm') {
        const grade = Number(document.getElementById('new-class-grade').value);
        const section = document.getElementById('new-class-section').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        const stream = document.getElementById('new-class-stream').value;
        const ctId = document.getElementById('new-class-ct').value;
        const cid = `${grade}-${section}`;
        const wing = grade >= 11 ? 'PGT' : 'TGT';

        if (!section) {
          showBanner('Please enter a valid section name (e.g., E or A1).', 'error');
          return;
        }
        if (state.classes.some((c) => c.id === cid)) {
          showBanner(`Class ${cid} already exists.`, 'error');
          return;
        }
        const ct = ctId ? state.teachers.find((t) => t.id === ctId) : null;
        const ctSubj =
          wing === 'TGT'
            ? 'English'
            : stream.startsWith('Commerce')
              ? 'Accountancy'
              : 'History';
        state.classes.push({ id: cid, grade, section, wing, stream, classTeacherId: ctId, classTeacherSubject: ctSubj });
        state.classes.sort((a, b) => a.grade - b.grade || a.section.localeCompare(b.section));

        const defs = getStreamDefaultSubjects(stream, ctId, ctSubj);
        defs.forEach((d) => {
          state.mappings.push({
            id: `${cid}__${d.subject}`,
            classId: cid,
            subject: d.subject,
            teacherId: d.teacherId,
            periodsPerWeek: d.periodsPerWeek,
            isPermanentJoined: d.isPermanentJoined,
            joinGroup: null
          });
        });

        // Initialize masterTimetable grid for the new class & section
        if (!state.masterTimetable) {
          state.masterTimetable = createBlankMasterTimetable(state.classes);
        } else {
          state.masterTimetable[cid] = {};
          for (const d of global.SchoolData.DAYS) {
            state.masterTimetable[cid][d] = {};
            for (const p of global.SchoolData.PERIODS) {
              if (p === 1 && ctId) {
                state.masterTimetable[cid][d][p] = {
                  subject: ctSubj,
                  teacherId: ctId,
                  isClassTeacherPeriod: true,
                  isPermanentJoined: false
                };
              } else {
                state.masterTimetable[cid][d][p] = null;
              }
            }
          }
        }

        if (state.activeWing !== 'ALL' && state.activeWing !== wing) {
          state.activeWing = wing;
        }
        gradeFilter = String(grade);
        sectionFilter = cid;
        selectedMappingClassId = cid;

        saveState(state);
        document.getElementById('form-add-class').reset();
        renderAll();
        showBanner(
          `Added Class ${cid} (${wing} Wing) with Class Teacher ${ct ? ct.name : 'Unassigned'}.`,
          'success'
        );
      }
    });

    // Dialog: Add Subject
    const addSubjectDlg = document.getElementById('dialog-add-subject');
    const newSubjClassEl = document.getElementById('new-subject-class');
    const newSubjTeacherEl = document.getElementById('new-subject-teacher');
    const newSubjCatalogEl = document.getElementById('subject-catalog-list');

    const populateSubjectTeacherOptions = (cid, subjectHint = '') => {
      if (!newSubjTeacherEl) return;
      const cls = state.classes.find((c) => c.id === cid);
      const wing = cls?.wing;
      const wingEligible = state.teachers.filter(
        (t) => !t.isReserve && (!wing || t.cadre === wing || t.cadre === 'SHARED')
      );
      const matched = subjectHint.trim()
        ? wingEligible.filter((t) => isTeacherSubjectMatch(t, subjectHint))
        : [];
      const list = matched.length > 0 ? matched : wingEligible;
      newSubjTeacherEl.innerHTML =
        `<option value="">-- Unassigned (Assign Later) --</option>` +
        list.map((t) => `<option value="${t.id}">[${t.cadre}] ${t.name} (${t.dept})</option>`).join('');
      if (matched.length > 0) newSubjTeacherEl.value = matched[0].id;
    };

    newSubjClassEl?.addEventListener('change', () => {
      const subjHint = document.getElementById('new-subject-name')?.value || '';
      populateSubjectTeacherOptions(newSubjClassEl.value, subjHint);
    });
    document.getElementById('new-subject-name')?.addEventListener('input', (e) => {
      if (newSubjClassEl) populateSubjectTeacherOptions(newSubjClassEl.value, e.target.value);
    });

    const openAddSubjectDialog = (preselectClassId) => {
      if (state.classes.length === 0) {
        showBanner('Add a class first before adding subjects.', 'warning');
        return;
      }
      if (newSubjClassEl) {
        newSubjClassEl.innerHTML = state.classes
          .map((c) => `<option value="${c.id}">[${c.wing}] ${c.id} (${c.stream})</option>`)
          .join('');
        const targetCid =
          preselectClassId && state.classes.some((c) => c.id === preselectClassId)
            ? preselectClassId
            : selectedMappingClassId && state.classes.some((c) => c.id === selectedMappingClassId)
              ? selectedMappingClassId
              : state.classes[0].id;
        newSubjClassEl.value = targetCid;
        populateSubjectTeacherOptions(targetCid);
      }
      if (newSubjCatalogEl) {
        const baseCatalog = global.SchoolData.DEFAULT_SUBJECT_CATALOG || ['Beauty', 'Home Science'];
        const existingSubjects = state.mappings.map((m) => m.subject);
        const allSubjects = Array.from(new Set([...baseCatalog, ...existingSubjects]));
        newSubjCatalogEl.innerHTML = allSubjects.map((s) => `<option value="${s}"></option>`).join('');
      }
      addSubjectDlg?.showModal();
    };

    document.getElementById('btn-open-add-subject')?.addEventListener('click', () => openAddSubjectDialog());

    addSubjectDlg?.addEventListener('close', () => {
      const rv = addSubjectDlg.returnValue;
      addSubjectDlg.returnValue = '';
      if (rv === 'confirm') {
        const classId = document.getElementById('new-subject-class').value;
        const subject = document.getElementById('new-subject-name').value.trim();
        const teacherId = document.getElementById('new-subject-teacher').value;
        const periodsPerWeek = Math.max(1, Math.min(16, Number(document.getElementById('new-subject-periods').value) || 6));
        const isPermanentJoined = document.getElementById('new-subject-perm').checked;
        const joinGroup = document.getElementById('new-subject-group').value.trim() || null;

        if (!classId || !subject) return;
        const duplicate = state.mappings.some(
          (m) => m.classId === classId && m.subject.toLowerCase() === subject.toLowerCase()
        );
        if (duplicate) {
          showBanner(`Subject "${subject}" is already mapped to Class ${classId}.`, 'error');
          return;
        }

        state.mappings.push({
          id: `${classId}__${subject}`,
          classId,
          subject,
          teacherId,
          periodsPerWeek,
          isPermanentJoined,
          joinGroup
        });
        selectedMappingClassId = classId;
        saveState(state);
        document.getElementById('form-add-subject').reset();
        renderAll();
        showBanner(`Added subject "${subject}" (${periodsPerWeek} periods/wk) to Class ${classId}.`, 'success');
      }
    });

    // Dialog: Reset Demo Data
    const resetDlg = document.getElementById('dialog-confirm-reset');
    document.getElementById('btn-reset-demo')?.addEventListener('click', () => resetDlg?.showModal());
    resetDlg?.addEventListener('close', () => {
      const rv = resetDlg.returnValue;
      resetDlg.returnValue = '';
      if (rv === 'confirm') {
        state = resetState();
        importPreview = null;
        renderAll();
        showBanner('Demo dataset restored and Master Timetable regenerated for both TGT & PGT wings.', 'success');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    renderAll();
  });
})(typeof window !== 'undefined' ? window : globalThis);
