/**
 * VidyaSync ERP v3 — Wing-Safe Live Daily Attendance, Reserve Faculty & Joined-Period Engine
 * Strict TGT (6-10) / PGT (11-12) Cadre Isolation + Explicit Dual-Class Display Support.
 */
(function (global) {
  'use strict';

  function isTeacherUnavailable(attEntry, period) {
    if (!attEntry || attEntry.mode === 'present') return false;
    if (attEntry.mode === 'absent') return true;
    if (attEntry.mode === 'late') {
      const fromP = Number(attEntry.fromPeriod || 2);
      return period < fromP;
    }
    if (attEntry.mode === 'early') {
      const afterP = Number(attEntry.afterPeriod || 7);
      return period > afterP;
    }
    return false;
  }

  function getTeacherStatusSummary(attEntry) {
    if (!attEntry || attEntry.mode === 'present') return 'Full Day Present';
    if (attEntry.mode === 'absent') return 'Full-Day Leave (P1–P8)';
    if (attEntry.mode === 'late') {
      const fromP = Number(attEntry.fromPeriod || 2);
      return fromP <= 2
        ? `Late Arrival (Missed P1, From P${fromP})`
        : `Late Arrival (Missed P1–P${fromP - 1}, From P${fromP})`;
    }
    if (attEntry.mode === 'early') {
      const afterP = Number(attEntry.afterPeriod || 7);
      return afterP >= 7
        ? `Early Leave (After P${afterP}, Missed P8)`
        : `Early Leave (After P${afterP}, Missed P${afterP + 1}–P8)`;
    }
    return 'Full Day Present';
  }

  function computeDailyAdjustments(state, day) {
    const { PERIODS } = global.SchoolData;
    const { classes, teachers, masterTimetable, attendanceByDay, manualOverrides } = state;

    if (!masterTimetable) {
      return { logs: [], effectiveByClass: {}, teacherDayDuties: {}, teacherDailyLoad: {}, teacherPeriodSections: {} };
    }

    const dayAtt = (attendanceByDay && attendanceByDay[day]) || {};
    const dayManual = (manualOverrides && manualOverrides[day]) || {};
    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    const classMap = new Map(classes.map((c) => [c.id, c]));

    const effectiveByClass = {};
    for (const cls of classes) {
      effectiveByClass[cls.id] = {};
      for (const p of PERIODS) {
        const base = masterTimetable[cls.id]?.[day]?.[p] || null;
        effectiveByClass[cls.id][p] = base ? { ...base, adjustment: null, manualOverride: null } : null;
      }
    }

    // Apply Live Manual Overrides FIRST (non-destructive overlay for this day)
    for (const cls of classes) {
      const clsManual = dayManual[cls.id];
      if (!clsManual) continue;
      for (const p of PERIODS) {
        const ov = clsManual[p];
        if (!ov) continue;

        if (ov.mode === 'free') {
          effectiveByClass[cls.id][p] = {
            subject: ov.subject || 'Library / Free Period',
            teacherId: null,
            isClassTeacherPeriod: false,
            isPermanentJoined: false,
            joinedWith: [],
            adjustment: null,
            manualOverride: { ...ov, label: 'Library / Free Period' }
          };
        } else if (ov.mode === 'assign') {
          const tObj = teacherMap.get(ov.teacherId);
          effectiveByClass[cls.id][p] = {
            subject: ov.subject || 'General Activity',
            teacherId: ov.teacherId,
            isClassTeacherPeriod: false,
            isPermanentJoined: false,
            joinedWith: [],
            adjustment: null,
            manualOverride: {
              ...ov,
              teacherName: tObj ? tObj.name : ov.teacherId,
              label: `Manual: ${ov.subject || 'Assigned'}`
            }
          };
        } else if (ov.mode === 'join' && ov.joinedWithClassId) {
          const hostSlot = effectiveByClass[ov.joinedWithClassId]?.[p];
          const tid = ov.teacherId || hostSlot?.teacherId || null;
          const subj = ov.subject || hostSlot?.subject || 'Joined Period';
          const tObj = tid ? teacherMap.get(tid) : null;
          const mergedList = [ov.joinedWithClassId, cls.id];
          const ovInfo = {
            ...ov,
            teacherId: tid,
            teacherName: tObj ? tObj.name : 'Staff',
            mergedClasses: mergedList,
            label: `Manual Join: ${mergedList.join(' + ')}`
          };

          effectiveByClass[cls.id][p] = {
            subject: subj,
            teacherId: tid,
            isClassTeacherPeriod: false,
            isPermanentJoined: false,
            joinedWith: [ov.joinedWithClassId],
            adjustment: null,
            manualOverride: ovInfo
          };
          // Also mark partner host cell with dual-class display
          if (effectiveByClass[ov.joinedWithClassId]?.[p]) {
            effectiveByClass[ov.joinedWithClassId][p] = {
              ...effectiveByClass[ov.joinedWithClassId][p],
              manualOverride: { ...ovInfo, isHost: true }
            };
          }
        }
      }
    }

    if (isClass10BPtRuleActive() && effectiveByClass['10-B']) {
      const ptTeacher = getClass10BPtTeacher(state);
      if (ptTeacher) {
        for (const p of PERIODS) {
          const curSlot = effectiveByClass['10-B'][p];
          if ((!curSlot || !curSlot.teacherId) && !isTeacherUnavailable(dayAtt[ptTeacher.id], p)) {
            effectiveByClass['10-B'][p] = {
              subject: 'Physical Education',
              teacherId: ptTeacher.id,
              isClassTeacherPeriod: false,
              isPermanentJoined: false,
              joinedWith: [],
              adjustment: null,
              manualOverride: null
            };
          }
        }
      }
    }

    const teacherPeriodSections = {};
    const teacherDailyLoad = {};
    const teacherDayDuties = {};

    for (const t of teachers) {
      teacherDailyLoad[t.id] = 0;
      teacherDayDuties[t.id] = {};
    }

    for (const p of PERIODS) {
      teacherPeriodSections[p] = {};
      for (const cls of classes) {
        const slot = effectiveByClass[cls.id][p];
        if (!slot || !slot.teacherId) continue;
        const tid = slot.teacherId;
        if (!teacherPeriodSections[p][tid]) teacherPeriodSections[p][tid] = [];
        if (!teacherPeriodSections[p][tid].includes(cls.id)) {
          teacherPeriodSections[p][tid].push(cls.id);
        }
      }

      for (const tid of Object.keys(teacherPeriodSections[p])) {
        if (!isTeacherUnavailable(dayAtt[tid], p)) {
          teacherDailyLoad[tid] = (teacherDailyLoad[tid] || 0) + 1;
          const firstCid = teacherPeriodSections[p][tid][0];
          const firstSlot = effectiveByClass[firstCid][p];
          const isManual = Boolean(firstSlot.manualOverride);
          teacherDayDuties[tid][p] = {
            classes: [...teacherPeriodSections[p][tid]],
            subject: firstSlot.subject,
            status: isManual
              ? 'MANUAL'
              : teacherPeriodSections[p][tid].length > 1
                ? 'PERMANENT_JOINED'
                : 'REGULAR',
            reason: isManual ? firstSlot.manualOverride.label : null
          };
        }
      }
    }

    const logs = [];

    for (const p of PERIODS) {
      const affected = [];
      for (const cls of classes) {
        const slot = effectiveByClass[cls.id][p];
        if (!slot || !slot.teacherId) continue;
        if (slot.manualOverride && !isTeacherUnavailable(dayAtt[slot.teacherId], p)) continue;
        if (isTeacherUnavailable(dayAtt[slot.teacherId], p)) {
          affected.push({ classId: cls.id, grade: cls.grade, wing: cls.wing, slot });
        }
      }

      for (const item of affected) {
        const { classId, grade, wing, slot } = item;
        const absentTeacher = teacherMap.get(slot.teacherId);
        const statusSummary = getTeacherStatusSummary(dayAtt[slot.teacherId]);

        // Wing-safe same-grade candidates (same wing + same grade + < 2 sections)
        const sameGradeCandidates = [];
        for (const otherCls of classes) {
          if (otherCls.id === classId || otherCls.grade !== grade || otherCls.wing !== wing) continue;
          const otherSlot = effectiveByClass[otherCls.id][p];
          if (!otherSlot || !otherSlot.teacherId) continue;
          if (isTeacherUnavailable(dayAtt[otherSlot.teacherId], p)) continue;

          const currentSections = teacherPeriodSections[p][otherSlot.teacherId] || [];
          if (currentSections.length >= 2) continue;
          if (otherSlot.adjustment && otherSlot.adjustment.priority === 4) continue;

          sameGradeCandidates.push({
            hostClassId: otherCls.id,
            hostSlot: otherSlot,
            teacherId: otherSlot.teacherId,
            sameSubject: otherSlot.subject === slot.subject
          });
        }

        // PRIORITY 1: Same-Grade Joined Period (Matching Subject & Same Wing)
        const p1Match = sameGradeCandidates.find((c) => c.sameSubject);
        if (p1Match) {
          const coverTeacher = teacherMap.get(p1Match.teacherId);
          const mergedList = [...teacherPeriodSections[p][p1Match.teacherId], classId];
          teacherPeriodSections[p][p1Match.teacherId] = mergedList;

          const reason = `Priority 1 (${wing}): Same-Grade Joined Period (Matching Subject: ${slot.subject})`;
          const adjInfo = {
            priority: 1,
            wing,
            type: 'JOINED_SAME_SUBJECT',
            coveringTeacherId: coverTeacher.id,
            coveringTeacherName: coverTeacher.name,
            absentTeacherId: absentTeacher.id,
            absentTeacherName: absentTeacher.name,
            mergedClasses: mergedList,
            subject: p1Match.hostSlot.subject,
            reason
          };

          effectiveByClass[classId][p].adjustment = adjInfo;
          effectiveByClass[p1Match.hostClassId][p].adjustment = { ...adjInfo, isHost: true };

          teacherDayDuties[coverTeacher.id][p] = {
            classes: mergedList,
            subject: p1Match.hostSlot.subject,
            status: 'JOINED_SHORTAGE',
            reason
          };

          logs.push({
            wing,
            period: p,
            absentTeacherId: absentTeacher.id,
            absentTeacherName: absentTeacher.name,
            statusSummary,
            affectedClassId: classId,
            originalSubject: slot.subject,
            mergedClasses: mergedList.map((c) => `Class ${c}`).join(' + '),
            coveringTeacherId: coverTeacher.id,
            coveringTeacherName: `${coverTeacher.name} (${coverTeacher.cadre})`,
            priority: 1,
            reason
          });
          continue;
        }

        // PRIORITY 2: Same-Grade Joined Period (Any Present Same-Grade Teacher in Same Wing)
        const p2Match = sameGradeCandidates[0];
        if (p2Match) {
          const coverTeacher = teacherMap.get(p2Match.teacherId);
          const mergedList = [...teacherPeriodSections[p][p2Match.teacherId], classId];
          teacherPeriodSections[p][p2Match.teacherId] = mergedList;

          const reason =
            p === 1
              ? `Priority 2 (${wing}): Same-Grade Joined Period (P1 Class Teacher Attendance & ${p2Match.hostSlot.subject})`
              : `Priority 2 (${wing}): Same-Grade Joined Period (Merged into ${p2Match.hostClassId} ${p2Match.hostSlot.subject})`;

          const adjInfo = {
            priority: 2,
            wing,
            type: 'JOINED_SAME_GRADE',
            coveringTeacherId: coverTeacher.id,
            coveringTeacherName: coverTeacher.name,
            absentTeacherId: absentTeacher.id,
            absentTeacherName: absentTeacher.name,
            mergedClasses: mergedList,
            subject: p2Match.hostSlot.subject,
            reason
          };

          effectiveByClass[classId][p].adjustment = adjInfo;
          effectiveByClass[p2Match.hostClassId][p].adjustment = { ...adjInfo, isHost: true };

          teacherDayDuties[coverTeacher.id][p] = {
            classes: mergedList,
            subject: p2Match.hostSlot.subject,
            status: 'JOINED_SHORTAGE',
            reason
          };

          logs.push({
            wing,
            period: p,
            absentTeacherId: absentTeacher.id,
            absentTeacherName: absentTeacher.name,
            statusSummary,
            affectedClassId: classId,
            originalSubject: slot.subject,
            mergedClasses: mergedList.map((c) => `Class ${c}`).join(' + '),
            coveringTeacherId: coverTeacher.id,
            coveringTeacherName: `${coverTeacher.name} (${coverTeacher.cadre})`,
            priority: 2,
            reason
          });
          continue;
        }

        // PRIORITY 3: Free / Reserve Teacher Arrangement (Same Cadre or SHARED ONLY; Subject-Matched or Reserve)
        const { isTeacherSubjectMatch } = global.SchoolData;
        const freeTeachers = teachers
          .filter(
            (t) =>
              (t.cadre === wing || t.cadre === 'SHARED') &&
              (t.isReserve || (isTeacherSubjectMatch && isTeacherSubjectMatch(t, slot.subject))) &&
              !isTeacherUnavailable(dayAtt[t.id], p) &&
              (!teacherPeriodSections[p][t.id] || teacherPeriodSections[p][t.id].length === 0)
          )
          .sort((a, b) => {
            const resDiff = (a.isReserve ? 0 : 1) - (b.isReserve ? 0 : 1);
            if (resDiff !== 0) return resDiff;
            const cadrePref = (a.cadre === wing ? 0 : 1) - (b.cadre === wing ? 0 : 1);
            if (cadrePref !== 0) return cadrePref;
            return (teacherDailyLoad[a.id] || 0) - (teacherDailyLoad[b.id] || 0);
          });

        if (freeTeachers.length > 0) {
          const subTeacher = freeTeachers[0];
          const prevLoad = teacherDailyLoad[subTeacher.id] || 0;
          teacherPeriodSections[p][subTeacher.id] = [classId];
          teacherDailyLoad[subTeacher.id] = prevLoad + 1;

          const reason = subTeacher.isReserve
            ? `Priority 3 (${wing} Reserve): ${subTeacher.dept}`
            : `Priority 3 (${subTeacher.cadre} Free Sub): Lowest Daily Load (${prevLoad} periods)`;

          effectiveByClass[classId][p].adjustment = {
            priority: 3,
            wing,
            type: 'ARRANGEMENT',
            isReserve: Boolean(subTeacher.isReserve),
            coveringTeacherId: subTeacher.id,
            coveringTeacherName: subTeacher.name,
            absentTeacherId: absentTeacher.id,
            absentTeacherName: absentTeacher.name,
            mergedClasses: [classId],
            subject: slot.subject,
            reason
          };

          teacherDayDuties[subTeacher.id][p] = {
            classes: [classId],
            subject: `${slot.subject} (${subTeacher.isReserve ? `${wing} Reserve` : 'Sub'})`,
            status: 'ARRANGEMENT',
            reason
          };

          logs.push({
            wing,
            period: p,
            absentTeacherId: absentTeacher.id,
            absentTeacherName: absentTeacher.name,
            statusSummary,
            affectedClassId: classId,
            originalSubject: slot.subject,
            mergedClasses: `Class ${classId}`,
            coveringTeacherId: subTeacher.id,
            coveringTeacherName: subTeacher.isReserve
              ? `${subTeacher.name} [${wing} Reserve]`
              : `${subTeacher.name} (${subTeacher.cadre})`,
            priority: 3,
            reason
          });
          continue;
        }

        // PRIORITY 4: Uncovered Hall Alert
        const reason = `Priority 4 (${wing}): No same-wing merge or free/reserve teacher available — Merge in Assembly Hall / Library`;
        effectiveByClass[classId][p].adjustment = {
          priority: 4,
          wing,
          type: 'HALL_ALERT',
          coveringTeacherId: null,
          coveringTeacherName: 'Assembly Hall / Library',
          absentTeacherId: absentTeacher.id,
          absentTeacherName: absentTeacher.name,
          mergedClasses: [classId],
          subject: slot.subject,
          reason
        };

        logs.push({
          wing,
          period: p,
          absentTeacherId: absentTeacher.id,
          absentTeacherName: absentTeacher.name,
          statusSummary,
          affectedClassId: classId,
          originalSubject: slot.subject,
          mergedClasses: `Class ${classId} (Hall/Library)`,
          coveringTeacherId: null,
          coveringTeacherName: 'UNCOVERED — Assembly Hall / Library',
          priority: 4,
          reason
        });
      }
    }

    return {
      logs,
      effectiveByClass,
      teacherDayDuties,
      teacherDailyLoad,
      teacherPeriodSections
    };
  }

  function isClass10BPtRuleActive() {
    return Date.now() <= new Date(2027, 2, 27, 23, 59, 59, 999).getTime();
  }

  function getClass10BPtTeacher(state) {
    const peMapping = (state.mappings || []).find(
      (m) => m.classId === '10-B' && /physical education/i.test(m.subject) && m.teacherId
    );
    if (peMapping) {
      const mapped = (state.teachers || []).find((t) => t.id === peMapping.teacherId);
      if (mapped) return mapped;
    }
    return (
      (state.teachers || []).find((t) => t.id === 'S01') ||
      (state.teachers || []).find((t) => /physical education/i.test(t.dept)) ||
      null
    );
  }

  global.SchoolShortage = {
    isTeacherUnavailable,
    getTeacherStatusSummary,
    isClass10BPtRuleActive,
    getClass10BPtTeacher,
    computeDailyAdjustments
  };
})(typeof window !== 'undefined' ? window : globalThis);
