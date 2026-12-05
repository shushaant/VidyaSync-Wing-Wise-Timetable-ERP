/**
 * VidyaSync ERP v3 — Wing-Isolated & Two-Way Constraint Timetable Solver
 * Supports:
 *  - Independent TGT (6–10) or PGT (11–12) wing generation, or ALL
 *  - Strict Cadre Isolation (TGT -> TGT/SHARED, PGT -> PGT/SHARED)
 *  - Class-Referenced vs. Teacher-Referenced (maxPerDay, maxConsecutive, blockedSlots)
 *  - Pass 1: Period 1 Class Teacher Hard Lock
 *  - Pass 2: Permanent Optional / Stream Joined Periods
 *  - Pass 3: Heuristic Distribution (Periods 2–8)
 *  - Pass 4: Swap & Ejection-Chain Repair
 *  - Pass 5: Anti-Back-to-Back Polish
 */
(function (global) {
  'use strict';

  function isCadreCompatible(teacher, cls) {
    if (!teacher || !cls) return false;
    return teacher.cadre === cls.wing || teacher.cadre === 'SHARED';
  }

  function validateConstraints(classes, mappings, teachers, targetWing = 'ALL') {
    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    const classMap = new Map(classes.map((c) => [c.id, c]));
    const seenCT = new Map();

    for (const cls of classes) {
      if (!cls.classTeacherId) {
        return { ok: false, error: `Class ${cls.id} does not have an assigned Class Teacher.` };
      }
      if (seenCT.has(cls.classTeacherId)) {
        return {
          ok: false,
          error: `Duplicate Class Teacher: ${cls.classTeacherId} is assigned to both ${seenCT.get(cls.classTeacherId)} and ${cls.id}.`
        };
      }
      seenCT.set(cls.classTeacherId, cls.id);

      if (targetWing === 'ALL' || cls.wing === targetWing) {
        const ct = teacherMap.get(cls.classTeacherId);
        if (!isCadreCompatible(ct, cls)) {
          return {
            ok: false,
            error: `Cadre Mismatch: ${ct ? ct.name : cls.classTeacherId} (${ct?.cadre}) cannot be Class Teacher of ${cls.id} (${cls.wing} Wing).`
          };
        }
      }
    }

    for (const m of mappings) {
      if (!m.teacherId) continue; // skip unassigned mappings after teacher removal
      const cls = classMap.get(m.classId);
      if (!cls) continue;
      if (targetWing !== 'ALL' && cls.wing !== targetWing) continue;
      const t = teacherMap.get(m.teacherId);
      if (!isCadreCompatible(t, cls)) {
        return {
          ok: false,
          error: `Cadre Mismatch: ${t ? t.name : m.teacherId} (${t?.cadre}) cannot be mapped to ${cls.id} ${m.subject} (${cls.wing} Wing).`
        };
      }
    }

    return { ok: true };
  }

  function generateMasterTimetable(state, options = {}) {
    const { DAYS, PERIODS } = global.SchoolData;
    const { classes, mappings, teachers } = state;
    const targetWing = options.wing || 'ALL'; // 'TGT' | 'PGT' | 'ALL'
    const genMode = options.mode || state.generationMode || 'class'; // 'class' | 'teacher'

    const validation = validateConstraints(classes, mappings, teachers, targetWing);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    const teacherMap = new Map(teachers.map((t) => [t.id, t]));
    const targetClasses = targetWing === 'ALL' ? classes : classes.filter((c) => c.wing === targetWing);
    const targetClassIds = new Set(targetClasses.map((c) => c.id));

    // Preserve untouched wing if regenerating only one wing
    const timetable = {};
    const teacherBusy = {};
    for (const day of DAYS) {
      teacherBusy[day] = {};
      for (const p of PERIODS) teacherBusy[day][p] = {};
    }

    for (const cls of classes) {
      if (targetClassIds.has(cls.id)) {
        timetable[cls.id] = {};
        for (const day of DAYS) {
          timetable[cls.id][day] = {};
          for (const p of PERIODS) timetable[cls.id][day][p] = null;
        }
      } else if (state.masterTimetable && state.masterTimetable[cls.id]) {
        // Keep existing untouched wing and mark its teachers busy (especially SHARED specialists)
        timetable[cls.id] = JSON.parse(JSON.stringify(state.masterTimetable[cls.id]));
        for (const day of DAYS) {
          for (const p of PERIODS) {
            const slot = timetable[cls.id][day][p];
            if (slot && slot.teacherId) {
              teacherBusy[day][p][slot.teacherId] = cls.id;
            }
          }
        }
      } else {
        timetable[cls.id] = {};
        for (const day of DAYS) {
          timetable[cls.id][day] = {};
          for (const p of PERIODS) timetable[cls.id][day][p] = null;
        }
      }
    }

    // Track remaining periods for target wing
    const remaining = new Map();
    for (const m of mappings) {
      if (!targetClassIds.has(m.classId) || !m.teacherId) continue;
      remaining.set(`${m.classId}__${m.subject}`, {
        ...m,
        rem: m.periodsPerWeek
      });
    }

    // PASS 1: Period 1 Class Teacher Hard Lock (Mon-Sat)
    for (const cls of targetClasses) {
      for (const day of DAYS) {
        timetable[cls.id][day][1] = {
          subject: cls.classTeacherSubject,
          teacherId: cls.classTeacherId,
          isClassTeacherPeriod: true,
          isPermanentJoined: false,
          joinedWith: []
        };
        teacherBusy[day][1][cls.classTeacherId] = cls.id;
      }
      const key = `${cls.id}__${cls.classTeacherSubject}`;
      if (remaining.has(key)) {
        const entry = remaining.get(key);
        entry.rem = Math.max(0, entry.rem - DAYS.length);
      }
    }

    // Teacher-First constraint helpers
    function isTeacherBlocked(teacherId, day, p) {
      if (genMode !== 'teacher') return false;
      const t = teacherMap.get(teacherId);
      if (!t || !Array.isArray(t.blockedSlots)) return false;
      return t.blockedSlots.includes(`${day}:${p}`);
    }

    function getTeacherConstraintPenalty(curBusy, teacherId, day, p) {
      const t = teacherMap.get(teacherId);
      let dayLoad = 0;
      for (const pr of PERIODS) if (curBusy[day][pr][teacherId]) dayLoad++;

      let penalty = dayLoad * 8;
      if (genMode === 'teacher' && t) {
        const maxDay = Number(t.maxPerDay || 6);
        if (dayLoad >= maxDay) penalty += 2500;

        // Check consecutive periods around p
        const maxCons = Number(t.maxConsecutive || 3);
        let streak = 1;
        for (let k = p - 1; k >= 1 && curBusy[day][k][teacherId]; k--) streak++;
        for (let k = p + 1; k <= 8 && curBusy[day][k][teacherId]; k++) streak++;
        if (streak > maxCons) penalty += 1500;
      }
      return penalty;
    }

    // PASS 2 + 3 + 4: Multi-Attempt Solver
    const joinGroups = new Map();
    for (const entry of remaining.values()) {
      if (entry.isPermanentJoined && entry.rem > 0) {
        const cls = classes.find((c) => c.id === entry.classId);
        const gKey = entry.joinGroup || `${cls.grade}__${entry.subject}__${entry.teacherId}`;
        if (!joinGroups.has(gKey)) joinGroups.set(gKey, []);
        joinGroups.get(gKey).push(entry);
      }
    }

    const baseTimetableAfterP1 = JSON.parse(JSON.stringify(timetable));
    const baseBusyAfterP1 = JSON.parse(JSON.stringify(teacherBusy));
    const baseRemainingSnapshot = Array.from(remaining.values()).map((e) => ({ ...e }));

    let bestTimetable = null;
    let bestTeacherBusy = null;
    let bestUnplaced = null;

    const MAX_ATTEMPTS = 50;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const curTT = attempt === 0 ? timetable : JSON.parse(JSON.stringify(baseTimetableAfterP1));
      const curBusy = attempt === 0 ? teacherBusy : JSON.parse(JSON.stringify(baseBusyAfterP1));
      const curRem = new Map(baseRemainingSnapshot.map((e) => [`${e.classId}__${e.subject}`, { ...e }]));

      const curCountSubject = (cid, day, subj) => {
        let c = 0;
        for (const p of PERIODS) if (curTT[cid][day][p]?.subject === subj) c++;
        return c;
      };
      const curIsB2B = (cid, day, p, subj) =>
        (p > 1 && curTT[cid][day][p - 1]?.subject === subj) ||
        (p < 8 && curTT[cid][day][p + 1]?.subject === subj);

      // PASS 2: Permanent Optional / Stream Joined Periods
      for (const [, groupEntries] of joinGroups.entries()) {
        const mappedEntries = groupEntries.map((g) => curRem.get(`${g.classId}__${g.subject}`));
        const targetCount = Math.min(...mappedEntries.map((e) => e.rem));
        if (targetCount <= 0) continue;
        const teacherId = mappedEntries[0].teacherId;
        const subject = mappedEntries[0].subject;
        const classIds = mappedEntries.map((e) => e.classId);

        for (let i = 0; i < targetCount; i++) {
          let bestSlot = null;
          let bestScore = Infinity;

          for (const day of DAYS) {
            for (const p of PERIODS) {
              if (p === 1) continue;
              if (curBusy[day][p][teacherId]) continue;
              if (isTeacherBlocked(teacherId, day, p)) continue;

              let allFree = true;
              let b2bPenalty = 0;
              let daySpreadPenalty = 0;
              for (const cid of classIds) {
                if (curTT[cid][day][p] !== null) {
                  allFree = false;
                  break;
                }
                if (curIsB2B(cid, day, p, subject)) b2bPenalty += 1000;
                daySpreadPenalty += curCountSubject(cid, day, subject) * 120;
              }
              if (!allFree) continue;

              const jitter = attempt === 0 ? 0 : Math.random() * 40;
              const tPen = getTeacherConstraintPenalty(curBusy, teacherId, day, p);
              const score = b2bPenalty + daySpreadPenalty + tPen + jitter;
              if (score < bestScore) {
                bestScore = score;
                bestSlot = { day, p };
              }
            }
          }

          if (bestSlot) {
            const { day, p } = bestSlot;
            for (const cid of classIds) {
              curTT[cid][day][p] = {
                subject,
                teacherId,
                isClassTeacherPeriod: false,
                isPermanentJoined: true,
                joinedWith: classIds.filter((id) => id !== cid)
              };
            }
            curBusy[day][p][teacherId] = classIds.join('+');
            for (const e of mappedEntries) e.rem = Math.max(0, e.rem - 1);
          }
        }
      }

      // PASS 3: Remaining Weekly Periods (Periods 2-8)
      const teacherRemCount = {};
      const pendingTasks = [];
      for (const e of curRem.values()) {
        for (let k = 0; k < e.rem; k++) {
          pendingTasks.push({ classId: e.classId, subject: e.subject, teacherId: e.teacherId });
          teacherRemCount[e.teacherId] = (teacherRemCount[e.teacherId] || 0) + 1;
        }
      }

      pendingTasks.forEach((t) => {
        const tObj = teacherMap.get(t.teacherId);
        const blockedBoost = genMode === 'teacher' && tObj?.blockedSlots?.length ? tObj.blockedSlots.length * 15 : 0;
        t.priority = (teacherRemCount[t.teacherId] || 0) * 10 + blockedBoost + (attempt === 0 ? 0 : Math.random() * 25);
      });
      pendingTasks.sort((a, b) => b.priority - a.priority);

      const unplaced = [];
      for (const chosen of pendingTasks) {
        const { classId, subject, teacherId } = chosen;
        let bestSlot = null;
        let bestScore = Infinity;

        for (const day of DAYS) {
          for (const p of PERIODS) {
            if (p === 1) continue;
            if (curTT[classId][day][p] !== null) continue;
            if (curBusy[day][p][teacherId]) continue;
            if (isTeacherBlocked(teacherId, day, p)) continue;

            const b2b = curIsB2B(classId, day, p, subject) ? 1000 : 0;
            const dayCount = curCountSubject(classId, day, subject) * 100;
            const tPen = getTeacherConstraintPenalty(curBusy, teacherId, day, p);
            const jitter = attempt === 0 ? 0 : Math.random() * 12;
            const score = b2b + dayCount + tPen + jitter;

            if (score < bestScore) {
              bestScore = score;
              bestSlot = { day, p };
            }
          }
        }

        if (bestSlot) {
          const { day, p } = bestSlot;
          curTT[classId][day][p] = {
            subject,
            teacherId,
            isClassTeacherPeriod: false,
            isPermanentJoined: false,
            joinedWith: []
          };
          curBusy[day][p][teacherId] = classId;
        } else {
          unplaced.push(chosen);
        }
      }

      // PASS 4: Same-class swap + Cross-class swap + Ejection Chain
      let pending = unplaced;
      for (let round = 0; round < 3 && pending.length > 0; round++) {
        const nextPending = [];
        for (const task of pending) {
          const { classId, subject, teacherId } = task;
          let placed = false;

          for (const dEmpty of DAYS) {
            if (placed) break;
            for (const pEmpty of PERIODS) {
              if (pEmpty === 1 || placed) continue;
              if (curTT[classId][dEmpty][pEmpty] !== null) continue;

              if (!curBusy[dEmpty][pEmpty][teacherId] && !isTeacherBlocked(teacherId, dEmpty, pEmpty)) {
                curTT[classId][dEmpty][pEmpty] = {
                  subject, teacherId, isClassTeacherPeriod: false, isPermanentJoined: false, joinedWith: []
                };
                curBusy[dEmpty][pEmpty][teacherId] = classId;
                placed = true;
                break;
              }

              // 4A: Same-class swap
              for (const dSwap of DAYS) {
                if (placed) break;
                for (const pSwap of PERIODS) {
                  if (pSwap === 1 || placed) continue;
                  const existing = curTT[classId][dSwap][pSwap];
                  if (!existing || existing.isPermanentJoined || existing.isClassTeacherPeriod) continue;
                  const otherTeacher = existing.teacherId;
                  if (
                    !curBusy[dSwap][pSwap][teacherId] &&
                    !isTeacherBlocked(teacherId, dSwap, pSwap) &&
                    !curBusy[dEmpty][pEmpty][otherTeacher] &&
                    !isTeacherBlocked(otherTeacher, dEmpty, pEmpty)
                  ) {
                    curTT[classId][dEmpty][pEmpty] = existing;
                    delete curBusy[dSwap][pSwap][otherTeacher];
                    curBusy[dEmpty][pEmpty][otherTeacher] = classId;
                    curTT[classId][dSwap][pSwap] = {
                      subject, teacherId, isClassTeacherPeriod: false, isPermanentJoined: false, joinedWith: []
                    };
                    curBusy[dSwap][pSwap][teacherId] = classId;
                    placed = true;
                  }
                }
              }

              // 4B: Cross-class 1-hop swap (within targetClasses only)
              if (!placed) {
                const busyCid = curBusy[dEmpty][pEmpty][teacherId];
                if (busyCid && targetClassIds.has(busyCid)) {
                  const busySlot = curTT[busyCid]?.[dEmpty]?.[pEmpty];
                  if (busySlot && !busySlot.isPermanentJoined && !busySlot.isClassTeacherPeriod) {
                    for (const d2 of DAYS) {
                      if (placed) break;
                      for (const p2 of PERIODS) {
                        if (p2 === 1 || (d2 === dEmpty && p2 === pEmpty) || placed) continue;
                        const cand = curTT[busyCid][d2][p2];
                        if (cand === null && !curBusy[d2][p2][teacherId] && !isTeacherBlocked(teacherId, d2, p2)) {
                          curTT[busyCid][d2][p2] = busySlot;
                          curTT[busyCid][dEmpty][pEmpty] = null;
                          curBusy[d2][p2][teacherId] = busyCid;
                          curBusy[dEmpty][pEmpty][teacherId] = classId;
                          curTT[classId][dEmpty][pEmpty] = {
                            subject, teacherId, isClassTeacherPeriod: false, isPermanentJoined: false, joinedWith: []
                          };
                          placed = true;
                        } else if (cand && !cand.isPermanentJoined && !cand.isClassTeacherPeriod && cand.teacherId !== teacherId) {
                          const tCand = cand.teacherId;
                          if (
                            !curBusy[d2][p2][teacherId] &&
                            !isTeacherBlocked(teacherId, d2, p2) &&
                            !curBusy[dEmpty][pEmpty][tCand] &&
                            !isTeacherBlocked(tCand, dEmpty, pEmpty)
                          ) {
                            curTT[busyCid][d2][p2] = busySlot;
                            curTT[busyCid][dEmpty][pEmpty] = cand;
                            curBusy[d2][p2][teacherId] = busyCid;
                            curBusy[dEmpty][pEmpty][tCand] = busyCid;
                            curTT[classId][dEmpty][pEmpty] = {
                              subject, teacherId, isClassTeacherPeriod: false, isPermanentJoined: false, joinedWith: []
                            };
                            curBusy[dEmpty][pEmpty][teacherId] = classId;
                            placed = true;
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
          if (!placed) nextPending.push(task);
        }
        pending = nextPending;
      }

      // 4C: Ejection Chain
      if (pending.length > 0) {
        let kicks = 0;
        const maxKicks = 250;
        while (pending.length > 0 && kicks < maxKicks) {
          kicks++;
          const task = pending.shift();
          const { classId, subject, teacherId } = task;
          let placed = false;

          for (const d of DAYS) {
            if (placed) break;
            for (const p of PERIODS) {
              if (p === 1) continue;
              if (curTT[classId][d][p] === null && !curBusy[d][p][teacherId] && !isTeacherBlocked(teacherId, d, p)) {
                curTT[classId][d][p] = {
                  subject, teacherId, isClassTeacherPeriod: false, isPermanentJoined: false, joinedWith: []
                };
                curBusy[d][p][teacherId] = classId;
                placed = true;
                break;
              }
            }
          }
          if (placed) continue;

          const candidates = [];
          for (const dSwap of DAYS) {
            for (const pSwap of PERIODS) {
              if (pSwap === 1) continue;
              const ex = curTT[classId][dSwap][pSwap];
              if (ex && !ex.isPermanentJoined && !ex.isClassTeacherPeriod && !curBusy[dSwap][pSwap][teacherId] && !isTeacherBlocked(teacherId, dSwap, pSwap)) {
                candidates.push({ dSwap, pSwap, ex });
              }
            }
          }

          if (candidates.length > 0 && Math.random() < 0.5) {
            const pick = candidates[Math.floor(Math.random() * candidates.length)];
            const { dSwap, pSwap, ex } = pick;
            delete curBusy[dSwap][pSwap][ex.teacherId];
            curTT[classId][dSwap][pSwap] = {
              subject, teacherId, isClassTeacherPeriod: false, isPermanentJoined: false, joinedWith: []
            };
            curBusy[dSwap][pSwap][teacherId] = classId;
            pending.push({ classId, subject: ex.subject, teacherId: ex.teacherId });
          } else {
            let crossKicked = false;
            for (const dEmpty of DAYS) {
              if (crossKicked) break;
              for (const pEmpty of PERIODS) {
                if (pEmpty === 1 || curTT[classId][dEmpty][pEmpty] !== null) continue;
                const busyCid = curBusy[dEmpty][pEmpty][teacherId];
                if (busyCid && targetClassIds.has(busyCid) && !isTeacherBlocked(teacherId, dEmpty, pEmpty)) {
                  const busySlot = curTT[busyCid]?.[dEmpty]?.[pEmpty];
                  if (busySlot && !busySlot.isPermanentJoined && !busySlot.isClassTeacherPeriod) {
                    curTT[busyCid][dEmpty][pEmpty] = null;
                    curTT[classId][dEmpty][pEmpty] = {
                      subject, teacherId, isClassTeacherPeriod: false, isPermanentJoined: false, joinedWith: []
                    };
                    curBusy[dEmpty][pEmpty][teacherId] = classId;
                    pending.push({ classId: busyCid, subject: busySlot.subject, teacherId: busySlot.teacherId });
                    crossKicked = true;
                    break;
                  }
                }
              }
            }
            if (!crossKicked) pending.push(task);
          }
        }
      }

      if (!bestUnplaced || pending.length < bestUnplaced.length) {
        bestTimetable = curTT;
        bestTeacherBusy = curBusy;
        bestUnplaced = pending;
      }
      if (bestUnplaced.length === 0) break;
    }

    for (const cls of classes) timetable[cls.id] = bestTimetable[cls.id];
    for (const day of DAYS) for (const p of PERIODS) teacherBusy[day][p] = bestTeacherBusy[day][p];
    const stillUnplaced = bestUnplaced || [];

    // PASS 5: Anti-Back-to-Back Polish Pass on targetClasses
    const isB2BFinal = (cid, day, p, subj) =>
      (p > 1 && timetable[cid][day][p - 1]?.subject === subj) ||
      (p < 8 && timetable[cid][day][p + 1]?.subject === subj);

    for (const cls of targetClasses) {
      for (const day of DAYS) {
        for (const p of PERIODS) {
          if (p <= 2) continue;
          const cur = timetable[cls.id][day][p];
          const prev = timetable[cls.id][day][p - 1];
          if (!cur || !prev || cur.subject !== prev.subject || cur.isPermanentJoined) continue;

          let swapped = false;
          for (const d2 of DAYS) {
            if (swapped) break;
            for (const p2 of PERIODS) {
              if (p2 === 1 || (d2 === day && p2 === p)) continue;
              const cand = timetable[cls.id][d2][p2];
              if (!cand || cand.isPermanentJoined || cand.subject === cur.subject) continue;

              const tCur = cur.teacherId;
              const tCand = cand.teacherId;
              const tCurFreeAt2 = (tCur === tCand || !teacherBusy[d2][p2][tCur]) && !isTeacherBlocked(tCur, d2, p2);
              const tCandFreeAt1 = (tCur === tCand || !teacherBusy[day][p][tCand]) && !isTeacherBlocked(tCand, day, p);
              if (!tCurFreeAt2 || !tCandFreeAt1) continue;
              if (isB2BFinal(cls.id, day, p, cand.subject) || isB2BFinal(cls.id, d2, p2, cur.subject)) continue;

              timetable[cls.id][day][p] = cand;
              timetable[cls.id][d2][p2] = cur;
              delete teacherBusy[day][p][tCur];
              delete teacherBusy[d2][p2][tCand];
              teacherBusy[day][p][tCand] = cls.id;
              teacherBusy[d2][p2][tCur] = cls.id;
              swapped = true;
              break;
            }
          }
        }
      }
    }

    // Compute stats across all classes
    let totalSlots = 0;
    let filledSlots = 0;
    let backToBackCount = 0;
    let permanentJoinSlots = 0;
    let p1LockedCount = 0;

    for (const cls of classes) {
      for (const day of DAYS) {
        for (const p of PERIODS) {
          totalSlots++;
          const slot = timetable[cls.id][day][p];
          if (slot) {
            filledSlots++;
            if (p === 1 && slot.isClassTeacherPeriod) p1LockedCount++;
            if (slot.isPermanentJoined) permanentJoinSlots++;
            if (p > 1 && timetable[cls.id][day][p - 1]?.subject === slot.subject) backToBackCount++;
          }
        }
      }
    }

    return {
      ok: true,
      timetable,
      stats: {
        totalClasses: classes.length,
        totalTeachers: teacherMap.size,
        totalSlots,
        filledSlots,
        unplacedCount: stillUnplaced.length,
        p1LockedCount,
        permanentJoinSlots,
        backToBackCount,
        wingGenerated: targetWing,
        mode: genMode,
        generatedAt: new Date().toISOString()
      }
    };
  }

  global.SchoolSolver = {
    isCadreCompatible,
    validateConstraints,
    generateMasterTimetable
  };
})(typeof window !== 'undefined' ? window : globalThis);
