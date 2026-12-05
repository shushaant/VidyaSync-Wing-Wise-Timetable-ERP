/**
 * VidyaSync ERP v3 — CSV / Excel Paste / JSON Regular Timetable Importer & Clash Checker
 * Columns: Wing,Class,Day,Period,Subject,Teacher_Name,Cadre,Is_Class_Teacher_P1
 */
(function (global) {
  'use strict';

  const DAY_ALIAS = {
    mon: 'Mon', monday: 'Mon',
    tue: 'Tue', tuesday: 'Tue',
    wed: 'Wed', wednesday: 'Wed',
    thu: 'Thu', thursday: 'Thu',
    fri: 'Fri', friday: 'Fri',
    sat: 'Sat', saturday: 'Sat'
  };

  function csvEscape(val) {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function generateCsvTemplate(state, wing) {
    const { DAYS, PERIODS } = global.SchoolData;
    const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));
    const targetClasses = state.classes.filter((c) => wing === 'ALL' || c.wing === wing);

    const lines = ['Wing,Class,Day,Period,Subject,Teacher_Name,Cadre,Is_Class_Teacher_P1'];
    for (const cls of targetClasses) {
      for (const day of DAYS) {
        for (const p of PERIODS) {
          const slot = state.masterTimetable?.[cls.id]?.[day]?.[p];
          const t = slot?.teacherId ? teacherMap.get(slot.teacherId) : teacherMap.get(cls.classTeacherId);
          const subj = slot?.subject || (p === 1 ? cls.classTeacherSubject : 'Subject');
          const tName = t ? t.name : 'TBD Teacher';
          const cadre = t ? t.cadre : cls.wing;
          const isCT = p === 1 ? 'Yes' : 'No';
          lines.push(
            [cls.wing, cls.id, day, p, subj, tName, cadre, isCT].map(csvEscape).join(',')
          );
        }
      }
    }
    return lines.join('\n');
  }

  function splitCsvLine(line, delimiter) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseSpreadsheetText(text, state) {
    const rawLines = String(text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (rawLines.length < 2) {
      return { ok: false, error: 'Please provide a header row and at least one timetable row.' };
    }

    const delimiter = rawLines[0].includes('\t') ? '\t' : ',';
    const headers = splitCsvLine(rawLines[0], delimiter).map((h) => h.toLowerCase().replace(/\s+/g, '_'));

    const idxWing = headers.findIndex((h) => h.includes('wing'));
    const idxClass = headers.findIndex((h) => h === 'class' || h.includes('class'));
    const idxDay = headers.findIndex((h) => h.includes('day'));
    const idxPeriod = headers.findIndex((h) => h.includes('period'));
    const idxSubject = headers.findIndex((h) => h.includes('subject'));
    const idxTeacher = headers.findIndex((h) => h.includes('teacher'));
    const idxCadre = headers.findIndex((h) => h.includes('cadre'));
    const idxCT = headers.findIndex((h) => h.includes('class_teacher') || h.includes('p1'));

    if (idxClass === -1 || idxDay === -1 || idxPeriod === -1 || idxSubject === -1 || idxTeacher === -1) {
      return {
        ok: false,
        error: 'Missing required columns. Expected: Wing, Class, Day, Period, Subject, Teacher_Name, Cadre, Is_Class_Teacher_P1'
      };
    }

    const existingTeacherByName = new Map(state.teachers.map((t) => [t.name.toLowerCase(), t]));
    const rows = [];
    const errors = [];

    for (let r = 1; r < rawLines.length; r++) {
      const cols = splitCsvLine(rawLines[r], delimiter);
      const classId = (cols[idxClass] || '').toUpperCase();
      const dayRaw = (cols[idxDay] || '').toLowerCase();
      const day = DAY_ALIAS[dayRaw];
      const period = Number(cols[idxPeriod]);
      const subject = cols[idxSubject] || '';
      const teacherName = cols[idxTeacher] || '';
      const gradeMatch = classId.match(/^(\d+)/);
      const grade = gradeMatch ? Number(gradeMatch[1]) : 10;
      const inferredWing = grade >= 11 ? 'PGT' : 'TGT';
      const wingRaw = idxWing !== -1 ? (cols[idxWing] || '').toUpperCase() : inferredWing;
      const wing = wingRaw === 'PGT' || wingRaw === 'TGT' ? wingRaw : inferredWing;
      const knownT = existingTeacherByName.get(teacherName.toLowerCase());
      const cadreRaw = idxCadre !== -1 ? (cols[idxCadre] || '').toUpperCase() : (knownT?.cadre || wing);
      const cadre = ['TGT', 'PGT', 'SHARED'].includes(cadreRaw) ? cadreRaw : wing;
      const isCT = idxCT !== -1 ? /^y(es)?|true|1$/i.test(cols[idxCT] || '') : period === 1;

      if (!classId || !day || !(period >= 1 && period <= 8) || !subject || !teacherName) {
        errors.push(`Line ${r + 1}: Invalid or incomplete row (${rawLines[r].slice(0, 60)})`);
        continue;
      }
      rows.push({ line: r + 1, wing, classId, grade, day, period, subject, teacherName, cadre, isCT });
    }

    // Pre-Import Clash & Cadre Mismatch Checker
    const clashes = [];
    const cadreMismatches = [];
    const slotTracker = new Map(); // `${day}|${period}|${teacherName.toLowerCase()}` -> [{ classId, subject, wing }]

    for (const row of rows) {
      if (row.cadre !== 'SHARED' && row.cadre !== row.wing) {
        cadreMismatches.push(
          `Line ${row.line}: ${row.teacherName} (${row.cadre}) assigned to ${row.classId} (${row.wing} Wing)`
        );
      }
      const key = `${row.day}|${row.period}|${row.teacherName.toLowerCase()}`;
      if (!slotTracker.has(key)) slotTracker.set(key, []);
      slotTracker.get(key).push(row);
    }

    for (const [, list] of slotTracker.entries()) {
      if (list.length > 1) {
        // Allow if same wing + same grade + same subject (Permanent Joined), else flag clash!
        const first = list[0];
        const isValidJoin = list.every(
          (x) => x.wing === first.wing && x.grade === first.grade && x.subject === first.subject
        );
        if (!isValidJoin) {
          clashes.push(
            `${first.day} P${first.period}: ${first.teacherName} double-booked in ${list.map((x) => `${x.classId} (${x.subject})`).join(' & ')}`
          );
        }
      }
    }

    return {
      ok: true,
      rows,
      errors,
      clashes,
      cadreMismatches,
      summary: {
        rowCount: rows.length,
        classCount: new Set(rows.map((r) => r.classId)).size,
        teacherCount: new Set(rows.map((r) => r.teacherName.toLowerCase())).size
      }
    };
  }

  function applyImportedSchedule(state, parsed) {
    const { DAYS, PERIODS } = global.SchoolData;
    const teacherByName = new Map(state.teachers.map((t) => [t.name.toLowerCase(), t]));
    const classById = new Map(state.classes.map((c) => [c.id, c]));

    // Ensure all teachers exist
    for (const row of parsed.rows) {
      const key = row.teacherName.toLowerCase();
      if (!teacherByName.has(key)) {
        const prefix = row.cadre === 'PGT' ? 'P' : row.cadre === 'SHARED' ? 'S' : 'T';
        const id = `${prefix}${String(state.teachers.length + 1).padStart(2, '0')}_${Date.now().toString().slice(-3)}`;
        const newT = {
          id,
          name: row.teacherName,
          dept: row.subject,
          cadre: row.cadre,
          isReserve: false,
          maxPerDay: 6,
          maxConsecutive: 3,
          blockedSlots: []
        };
        state.teachers.push(newT);
        teacherByName.set(key, newT);
      }
    }

    // Ensure all classes exist & sync Period 1 Class Teachers
    const importedClassIds = new Set(parsed.rows.map((r) => r.classId));
    for (const row of parsed.rows) {
      if (!classById.has(row.classId)) {
        const sec = row.classId.split('-')[1] || 'A';
        const newCls = {
          id: row.classId,
          grade: row.grade,
          section: sec,
          wing: row.wing,
          stream: row.wing === 'PGT' ? 'Senior Secondary' : row.grade >= 9 ? 'Secondary' : 'Middle',
          classTeacherId: teacherByName.get(row.teacherName.toLowerCase()).id,
          classTeacherSubject: row.subject
        };
        state.classes.push(newCls);
        classById.set(row.classId, newCls);
      }
      if (row.period === 1 && row.isCT) {
        const cls = classById.get(row.classId);
        cls.classTeacherId = teacherByName.get(row.teacherName.toLowerCase()).id;
        cls.classTeacherSubject = row.subject;
      }
    }

    if (!state.masterTimetable) state.masterTimetable = {};

    // Clear and populate imported classes
    for (const cid of importedClassIds) {
      state.masterTimetable[cid] = {};
      for (const d of DAYS) {
        state.masterTimetable[cid][d] = {};
        for (const p of PERIODS) state.masterTimetable[cid][d][p] = null;
      }
    }

    // Group slots to detect Permanent Joined pairs in imported data
    const slotGroup = new Map();
    for (const row of parsed.rows) {
      const t = teacherByName.get(row.teacherName.toLowerCase());
      const k = `${row.day}|${row.period}|${t.id}|${row.subject}`;
      if (!slotGroup.has(k)) slotGroup.set(k, []);
      slotGroup.get(k).push(row.classId);
    }

    for (const row of parsed.rows) {
      const t = teacherByName.get(row.teacherName.toLowerCase());
      const k = `${row.day}|${row.period}|${t.id}|${row.subject}`;
      const group = slotGroup.get(k) || [row.classId];
      const isPermJoined = group.length > 1;
      state.masterTimetable[row.classId][row.day][row.period] = {
        subject: row.subject,
        teacherId: t.id,
        isClassTeacherPeriod: row.period === 1 && row.isCT,
        isPermanentJoined: isPermJoined,
        joinedWith: isPermJoined ? group.filter((id) => id !== row.classId) : []
      };
    }

    // Rebuild mappings for imported classes
    state.mappings = state.mappings.filter((m) => !importedClassIds.has(m.classId));
    const mapAgg = new Map();
    for (const row of parsed.rows) {
      const t = teacherByName.get(row.teacherName.toLowerCase());
      const mKey = `${row.classId}__${row.subject}`;
      if (!mapAgg.has(mKey)) {
        mapAgg.set(mKey, {
          id: mKey,
          classId: row.classId,
          subject: row.subject,
          teacherId: t.id,
          periodsPerWeek: 0,
          isPermanentJoined: false,
          joinGroup: null
        });
      }
      const entry = mapAgg.get(mKey);
      entry.periodsPerWeek += 1;
      const slot = state.masterTimetable[row.classId][row.day][row.period];
      if (slot?.isPermanentJoined) {
        entry.isPermanentJoined = true;
        entry.joinGroup = `${row.grade}-${row.subject}-${t.id}`;
      }
    }
    for (const m of mapAgg.values()) state.mappings.push(m);

    return { importedClasses: importedClassIds.size, rowsApplied: parsed.rows.length };
  }

  global.SchoolImporter = {
    generateCsvTemplate,
    parseSpreadsheetText,
    applyImportedSchedule
  };
})(typeof window !== 'undefined' ? window : globalThis);
