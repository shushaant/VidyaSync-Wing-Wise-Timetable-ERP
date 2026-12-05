/**
 * VidyaSync ERP — LocalStorage Persistence Layer (v4)
 * Clean production state (no pre-filled testing absences/overrides),
 * Saved Timetable Snapshots / Version History, and Blank Manual Timetable support.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'vidyasync_erp_state_v4';

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createEmptyDayMap() {
    return { Mon: {}, Tue: {}, Wed: {}, Thu: {}, Fri: {}, Sat: {} };
  }

  function createBlankMasterTimetable(classes) {
    const { DAYS, PERIODS } = global.SchoolData;
    const tt = {};
    for (const cls of classes) {
      tt[cls.id] = {};
      for (const d of DAYS) {
        tt[cls.id][d] = {};
        for (const p of PERIODS) {
          tt[cls.id][d][p] = null;
        }
      }
    }
    return tt;
  }

  function createDefaultState() {
    return {
      version: 4,
      activeWing: 'TGT', // 'TGT' | 'PGT' | 'ALL'
      generationMode: 'class', // 'class' | 'teacher'
      manualBuilderMode: false,
      wingTimings: clone(global.SchoolData.DEFAULT_WING_TIMINGS),
      teachers: clone(global.SchoolData.DEFAULT_TEACHERS),
      classes: clone(global.SchoolData.DEFAULT_CLASSES),
      mappings: global.SchoolData.buildDefaultMappings(),
      masterTimetable: null,
      solverStats: null,
      snapshots: [], // [{ id, label, savedAt, wing, masterTimetable }]
      activeDay: 'Mon',
      attendanceByDay: createEmptyDayMap(),
      manualOverrides: createEmptyDayMap()
    };
  }

  function loadState() {
    try {
      const raw = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null;
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 4 || !Array.isArray(parsed.classes) || !Array.isArray(parsed.teachers)) {
        return createDefaultState();
      }
      if (!parsed.wingTimings) parsed.wingTimings = clone(global.SchoolData.DEFAULT_WING_TIMINGS);
      if (!parsed.attendanceByDay) parsed.attendanceByDay = createEmptyDayMap();
      if (!parsed.manualOverrides) parsed.manualOverrides = createEmptyDayMap();
      if (!Array.isArray(parsed.snapshots)) parsed.snapshots = [];
      if (!parsed.activeWing) parsed.activeWing = 'TGT';
      if (!parsed.generationMode) parsed.generationMode = 'class';
      return parsed;
    } catch (e) {
      console.warn('Failed to load ERP state from localStorage, falling back to default school setup.', e);
      return createDefaultState();
    }
  }

  function saveState(state) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch (e) {
      console.warn('Failed to save ERP state to localStorage.', e);
    }
  }

  function resetState() {
    const fresh = createDefaultState();
    saveState(fresh);
    return fresh;
  }

  global.SchoolStorage = {
    STORAGE_KEY,
    createBlankMasterTimetable,
    createDefaultState,
    loadState,
    saveState,
    resetState
  };
})(typeof window !== 'undefined' ? window : globalThis);
