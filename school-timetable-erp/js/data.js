/**
 * VidyaSync ERP v4 — TGT (Classes 6–10) & PGT (Classes 11–12 Commerce & Humanities ONLY)
 * NO Science stream in Classes 11–12.
 * 28 Classes (20 TGT + 8 PGT Commerce/Humanities), 40 Faculty (24 TGT + 14 PGT + 2 SHARED).
 */
(function (global) {
  'use strict';

  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_NAMES = {
    Mon: 'Monday',
    Tue: 'Tuesday',
    Wed: 'Wednesday',
    Thu: 'Thursday',
    Fri: 'Friday',
    Sat: 'Saturday'
  };
  const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];

  const DEFAULT_WING_TIMINGS = {
    TGT: {
      name: 'Secondary Wing (TGT: Classes 6–10)',
      lunchAfterPeriod: 4,
      lunchLabel: '10:40 - 11:10',
      periods: {
        1: '08:00 - 08:40',
        2: '08:40 - 09:20',
        3: '09:20 - 10:00',
        4: '10:00 - 10:40',
        5: '11:10 - 11:50',
        6: '11:50 - 12:30',
        7: '12:30 - 01:10',
        8: '01:10 - 01:50'
      }
    },
    PGT: {
      name: 'Senior Secondary Wing (PGT: Classes 11–12 Commerce & Humanities)',
      lunchAfterPeriod: 4,
      lunchLabel: '10:50 - 11:25',
      periods: {
        1: '08:00 - 08:42',
        2: '08:42 - 09:24',
        3: '09:24 - 10:06',
        4: '10:06 - 10:50',
        5: '11:25 - 12:07',
        6: '12:07 - 12:49',
        7: '12:49 - 01:30',
        8: '01:30 - 02:10'
      }
    }
  };

  const DEPARTMENTS = [
    'Mathematics',
    'Science',
    'Social Science',
    'English',
    'Hindi',
    'Sanskrit',
    'IT / Computer Applications',
    'Accountancy',
    'Business Studies',
    'Economics',
    'Applied / Core Mathematics',
    'Informatics Practices',
    'History',
    'Political Science',
    'Geography',
    'Sociology',
    'Physical Education',
    'Beauty',
    'Home Science',
    'Reserve / Relief (No Fixed Subject)'
  ];

  const DEFAULT_SUBJECT_CATALOG = [
    'Beauty',
    'Home Science',
    'English',
    'Mathematics',
    'Science',
    'Social Science',
    'Hindi/Sanskrit',
    'Hindi',
    'Sanskrit',
    'IT / Computer Applications',
    'Physical Education',
    'Accountancy',
    'Business Studies',
    'Economics',
    'Applied/Core Math or IP',
    'History',
    'Political Science',
    'Geography',
    'Sociology / Hindi'
  ];

  // 40 Faculty Members: 24 TGT (22 Regular + 2 TGT Reserve), 14 PGT Commerce/Humanities (12 Regular + 2 PGT Reserve), 2 SHARED
  const DEFAULT_TEACHERS = [
    // ===================== TGT WING (Classes 6–10) — 24 Teachers =====================
    { id: 'T01', name: 'Mr. R.K. Sharma', dept: 'Mathematics', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T02', name: 'Mrs. Sunita Nair', dept: 'Mathematics', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T03', name: 'Mr. Vivek Kulkarni', dept: 'Mathematics', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T04', name: 'Ms. Ananya Roy', dept: 'Mathematics', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T05', name: 'Mr. Deepak Joshi', dept: 'Mathematics', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },

    { id: 'T06', name: 'Mrs. Meena Iyer', dept: 'Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T07', name: 'Mr. Rajesh Menon', dept: 'Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T08', name: 'Ms. Priya Deshmukh', dept: 'Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T09', name: 'Mr. Sanjay Tiwari', dept: 'Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },

    { id: 'T10', name: 'Mrs. Nandini Sen', dept: 'English', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T11', name: 'Mr. Thomas Kurian', dept: 'English', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T12', name: 'Ms. Rhea Chatterjee', dept: 'English', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T13', name: 'Mrs. Alka Srivastava', dept: 'English', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T14', name: 'Mr. Rohan Malhotra', dept: 'English', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },

    { id: 'T15', name: 'Mrs. Asha Tripathi', dept: 'Hindi', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T16', name: 'Pt. Harishchandra Dubey', dept: 'Sanskrit', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T17', name: 'Mrs. Geeta Pandey', dept: 'Hindi', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },

    { id: 'T18', name: 'Mr. Ashok Chauhan', dept: 'Social Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T19', name: 'Mrs. Vandana Singh', dept: 'Social Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T20', name: 'Ms. Swati Joshi', dept: 'Social Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T21', name: 'Mr. Manoj Bhatnagar', dept: 'Social Science', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },

    { id: 'T22', name: 'Mr. Pranav Kulkarni', dept: 'IT / Computer Applications', cadre: 'TGT', isReserve: false, maxPerDay: 6, maxConsecutive: 4, blockedSlots: [] },
    { id: 'T23', name: 'Ms. Meera Deshpande', dept: 'Reserve / Relief (No Fixed Subject)', cadre: 'TGT', isReserve: true, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'T24', name: 'Mr. Harishankar Verma', dept: 'Reserve / Relief (No Fixed Subject)', cadre: 'TGT', isReserve: true, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },

    // ===================== PGT WING (Classes 11–12 Commerce & Humanities ONLY) — 14 Teachers =====================
    { id: 'P01', name: 'Mr. Suresh Agrawal', dept: 'Accountancy', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P02', name: 'CA Rajeshwari Iyer', dept: 'Accountancy', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P03', name: 'Mrs. Neha Jindal', dept: 'Business Studies', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P04', name: 'Dr. Seema Bhargava', dept: 'Economics', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P05', name: 'Mr. Kunal Sengupta', dept: 'Economics', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P06', name: 'Mrs. Pooja Bansal', dept: 'Applied / Core Mathematics', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P07', name: 'Mr. Amitabh Mukherjee', dept: 'Political Science', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P08', name: 'Dr. Rekha Chaturvedi', dept: 'History', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P09', name: 'Mr. Pankaj Saxena', dept: 'Geography', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P10', name: 'Ms. Shalini Mishra', dept: 'Sociology', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P11', name: 'Ms. Aparna Bose', dept: 'English', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P12', name: 'Mrs. Shweta Menon', dept: 'English', cadre: 'PGT', isReserve: false, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P13', name: 'Mr. Devendra Shukla', dept: 'Reserve / Relief (No Fixed Subject)', cadre: 'PGT', isReserve: true, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },
    { id: 'P14', name: 'Ms. Ritika Anand', dept: 'Reserve / Relief (No Fixed Subject)', cadre: 'PGT', isReserve: true, maxPerDay: 6, maxConsecutive: 3, blockedSlots: [] },

    // ===================== SHARED SPECIALISTS (TGT + PGT) — 3 Teachers =====================
    { id: 'S01', name: 'Mr. Vikram Rathore', dept: 'Physical Education', cadre: 'SHARED', isReserve: false, maxPerDay: 7, maxConsecutive: 4, blockedSlots: [] },
    { id: 'S02', name: 'Ms. Divya Krishnan', dept: 'Informatics Practices', cadre: 'SHARED', isReserve: false, maxPerDay: 7, maxConsecutive: 4, blockedSlots: [] },
    { id: 'S03', name: 'Ms. Kiran Bala', dept: 'Physical Education', cadre: 'SHARED', isReserve: false, maxPerDay: 7, maxConsecutive: 4, blockedSlots: [] }
  ];

  // 28 Classes: 20 TGT (6-A to 10-D) + 8 PGT (11-A to 12-D Commerce & Humanities ONLY)
  const DEFAULT_CLASSES = [
    // TGT Wing
    { id: '6-A', grade: 6, section: 'A', wing: 'TGT', stream: 'Middle', classTeacherId: 'T10', classTeacherSubject: 'English' },
    { id: '6-B', grade: 6, section: 'B', wing: 'TGT', stream: 'Middle', classTeacherId: 'T06', classTeacherSubject: 'Science' },
    { id: '6-C', grade: 6, section: 'C', wing: 'TGT', stream: 'Middle', classTeacherId: 'T15', classTeacherSubject: 'Hindi/Sanskrit' },
    { id: '6-D', grade: 6, section: 'D', wing: 'TGT', stream: 'Middle', classTeacherId: 'T18', classTeacherSubject: 'Social Science' },

    { id: '7-A', grade: 7, section: 'A', wing: 'TGT', stream: 'Middle', classTeacherId: 'T04', classTeacherSubject: 'Mathematics' },
    { id: '7-B', grade: 7, section: 'B', wing: 'TGT', stream: 'Middle', classTeacherId: 'T11', classTeacherSubject: 'English' },
    { id: '7-C', grade: 7, section: 'C', wing: 'TGT', stream: 'Middle', classTeacherId: 'T07', classTeacherSubject: 'Science' },
    { id: '7-D', grade: 7, section: 'D', wing: 'TGT', stream: 'Middle', classTeacherId: 'T19', classTeacherSubject: 'Social Science' },

    { id: '8-A', grade: 8, section: 'A', wing: 'TGT', stream: 'Middle', classTeacherId: 'T05', classTeacherSubject: 'Mathematics' },
    { id: '8-B', grade: 8, section: 'B', wing: 'TGT', stream: 'Middle', classTeacherId: 'T12', classTeacherSubject: 'English' },
    { id: '8-C', grade: 8, section: 'C', wing: 'TGT', stream: 'Middle', classTeacherId: 'T08', classTeacherSubject: 'Science' },
    { id: '8-D', grade: 8, section: 'D', wing: 'TGT', stream: 'Middle', classTeacherId: 'T20', classTeacherSubject: 'Social Science' },

    { id: '9-A', grade: 9, section: 'A', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T02', classTeacherSubject: 'Mathematics' },
    { id: '9-B', grade: 9, section: 'B', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T13', classTeacherSubject: 'English' },
    { id: '9-C', grade: 9, section: 'C', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T09', classTeacherSubject: 'Science' },
    { id: '9-D', grade: 9, section: 'D', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T21', classTeacherSubject: 'Social Science' },

    { id: '10-A', grade: 10, section: 'A', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T01', classTeacherSubject: 'Mathematics' },
    { id: '10-B', grade: 10, section: 'B', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T03', classTeacherSubject: 'Mathematics' },
    { id: '10-C', grade: 10, section: 'C', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T14', classTeacherSubject: 'English' },
    { id: '10-D', grade: 10, section: 'D', wing: 'TGT', stream: 'Secondary', classTeacherId: 'T17', classTeacherSubject: 'Hindi/Sanskrit' },

    // PGT Wing — Commerce & Humanities / Arts ONLY (NO Science Stream)
    { id: '11-A', grade: 11, section: 'A', wing: 'PGT', stream: 'Commerce (Maths / IP)', classTeacherId: 'P02', classTeacherSubject: 'Accountancy' },
    { id: '11-B', grade: 11, section: 'B', wing: 'PGT', stream: 'Commerce (PE / Hindi)', classTeacherId: 'P05', classTeacherSubject: 'Economics' },
    { id: '11-C', grade: 11, section: 'C', wing: 'PGT', stream: 'Humanities (Geo)', classTeacherId: 'P09', classTeacherSubject: 'Geography' },
    { id: '11-D', grade: 11, section: 'D', wing: 'PGT', stream: 'Humanities (Soc)', classTeacherId: 'P10', classTeacherSubject: 'Sociology / Hindi' },

    { id: '12-A', grade: 12, section: 'A', wing: 'PGT', stream: 'Commerce (Maths / IP)', classTeacherId: 'P01', classTeacherSubject: 'Accountancy' },
    { id: '12-B', grade: 12, section: 'B', wing: 'PGT', stream: 'Commerce (PE / Hindi)', classTeacherId: 'P03', classTeacherSubject: 'Business Studies' },
    { id: '12-C', grade: 12, section: 'C', wing: 'PGT', stream: 'Humanities (Geo)', classTeacherId: 'P08', classTeacherSubject: 'History' },
    { id: '12-D', grade: 12, section: 'D', wing: 'PGT', stream: 'Humanities (Soc)', classTeacherId: 'P07', classTeacherSubject: 'Political Science' }
  ];

  function buildDefaultMappings() {
    const mappings = [];
    const add = (classId, subject, teacherId, periodsPerWeek, isPermanentJoined = false, joinGroup = null) => {
      mappings.push({
        id: `${classId}__${subject}`,
        classId,
        subject,
        teacherId,
        periodsPerWeek,
        isPermanentJoined,
        joinGroup
      });
    };

    // ===================== TGT WING MAPPINGS (Classes 6–10) =====================
    const g6Math = { '6-A': 'T04', '6-B': 'T04', '6-C': 'T05', '6-D': 'T05' };
    const g6Eng = { '6-A': 'T10', '6-B': 'T10', '6-C': 'T11', '6-D': 'T11' };
    const g6Sci = { '6-A': 'T06', '6-B': 'T06', '6-C': 'T07', '6-D': 'T07' };
    const g6Soc = { '6-A': 'T18', '6-B': 'T18', '6-C': 'T19', '6-D': 'T18' };
    ['6-A', '6-B', '6-C', '6-D'].forEach((cid) => {
      const isJoinedLang = cid === '6-A' || cid === '6-B';
      const csPair = cid === '6-A' || cid === '6-B' ? '6-AB-CS' : '6-CD-CS';
      const pePair = cid === '6-A' || cid === '6-B' ? '6-AB-PE' : '6-CD-PE';
      add(cid, 'English', g6Eng[cid], 7);
      add(cid, 'Mathematics', g6Math[cid], 8);
      add(cid, 'Science', g6Sci[cid], 7);
      add(cid, 'Social Science', g6Soc[cid], 7);
      add(cid, 'Hindi/Sanskrit', 'T15', 7, isJoinedLang, isJoinedLang ? '6-AB-LANG' : null);
      add(cid, 'IT / Computer Applications', 'T22', 6, true, csPair);
      add(cid, 'Physical Education', 'S03', 6, true, pePair);
    });

    ['7-A', '7-B', '7-C', '7-D'].forEach((cid) => {
      const langPair = cid === '7-A' || cid === '7-B' ? '7-AB-LANG' : '7-CD-LANG';
      const csPair = cid === '7-A' || cid === '7-B' ? '7-AB-CS' : '7-CD-CS';
      const pePair = cid === '7-A' || cid === '7-B' ? '7-AB-PE' : '7-CD-PE';
      const hinT = cid === '7-A' || cid === '7-B' ? 'T16' : 'T17';
      const mathT = cid === '7-A' || cid === '7-B' ? 'T04' : 'T01';
      const engT = cid === '7-A' || cid === '7-B' ? 'T11' : 'T10';
      const sciT = cid === '7-A' || cid === '7-B' || cid === '7-C' ? 'T07' : 'T06';
      const socT = cid === '7-A' || cid === '7-B' ? 'T19' : cid === '7-C' ? 'T20' : 'T19';
      add(cid, 'English', engT, 7);
      add(cid, 'Mathematics', mathT, 8);
      add(cid, 'Science', sciT, 7);
      add(cid, 'Social Science', socT, 7);
      add(cid, 'Hindi/Sanskrit', hinT, 7, true, langPair);
      add(cid, 'IT / Computer Applications', 'S02', 6, true, csPair);
      add(cid, 'Physical Education', 'S03', 6, true, pePair);
    });

    ['8-A', '8-B', '8-C', '8-D'].forEach((cid) => {
      const langPair = cid === '8-A' || cid === '8-B' ? '8-AB-LANG' : '8-CD-LANG';
      const csPair = cid === '8-A' || cid === '8-B' ? '8-AB-CS' : '8-CD-CS';
      const pePair = cid === '8-A' || cid === '8-B' ? '8-AB-PE' : '8-CD-PE';
      const hinT = cid === '8-A' || cid === '8-B' ? 'T15' : 'T16';
      const mathT = cid === '8-A' || cid === '8-B' ? 'T05' : 'T02';
      const engT = cid === '8-A' || cid === '8-B' ? 'T12' : 'T13';
      const sciT = cid === '8-A' || cid === '8-B' ? 'T08' : cid === '8-C' ? 'T08' : 'T09';
      const socT = cid === '8-D' ? 'T20' : cid === '8-C' ? 'T21' : 'T18';
      add(cid, 'English', engT, 7);
      add(cid, 'Mathematics', mathT, 8);
      add(cid, 'Science', sciT, 7);
      add(cid, 'Social Science', socT, 7);
      add(cid, 'Hindi/Sanskrit', hinT, 7, true, langPair);
      add(cid, 'IT / Computer Applications', 'T22', 6, true, csPair);
      add(cid, 'Physical Education', 'S03', 6, true, pePair);
    });

    ['9-A', '9-B', '9-C', '9-D'].forEach((cid) => {
      const langPair = cid === '9-A' || cid === '9-B' ? '9-AB-LANG' : '9-CD-LANG';
      const csPair = cid === '9-A' || cid === '9-B' ? '9-AB-CS' : '9-CD-CS';
      const pePair = cid === '9-A' || cid === '9-B' ? '9-AB-PE' : '9-CD-PE';
      const hinT = cid === '9-A' || cid === '9-B' ? 'T16' : 'T17';
      const mathT = cid === '9-A' || cid === '9-B' ? 'T02' : 'T03';
      const engT = cid === '9-A' || cid === '9-B' ? 'T13' : 'T14';
      const sciT = cid === '9-A' || cid === '9-B' ? 'T09' : cid === '9-C' ? 'T09' : 'T06';
      const socT = cid === '9-A' || cid === '9-B' ? 'T21' : 'T20';
      add(cid, 'English', engT, 7);
      add(cid, 'Mathematics', mathT, 8);
      add(cid, 'Science', sciT, 7);
      add(cid, 'Social Science', socT, 7);
      add(cid, 'Hindi/Sanskrit', hinT, 7, true, langPair);
      add(cid, 'IT / Computer Applications', 'S02', 6, true, csPair);
      add(cid, 'Physical Education', 'S01', 6, true, pePair);
    });

    ['10-A', '10-B', '10-C', '10-D'].forEach((cid) => {
      const isJoinedLang = cid === '10-A' || cid === '10-B';
      const csPair = cid === '10-A' || cid === '10-B' ? '10-AB-CS' : '10-CD-CS';
      const pePair = cid === '10-A' || cid === '10-B' ? '10-AB-PE' : '10-CD-PE';
      const hinT = cid === '10-A' || cid === '10-B' ? 'T15' : 'T17';
      const mathT = cid === '10-A' ? 'T01' : cid === '10-B' ? 'T03' : 'T01';
      const engT = cid === '10-A' || cid === '10-B' ? 'T12' : 'T14';
      const sciT = cid === '10-A' || cid === '10-B' ? 'T08' : 'T09';
      const socT = cid === '10-A' ? 'T19' : cid === '10-B' ? 'T18' : 'T21';
      add(cid, 'English', engT, 7);
      add(cid, 'Mathematics', mathT, 8);
      add(cid, 'Science', sciT, 7);
      add(cid, 'Social Science', socT, 7);
      add(cid, 'Hindi/Sanskrit', hinT, 7, isJoinedLang, isJoinedLang ? '10-AB-LANG' : null);
      add(cid, 'IT / Computer Applications', 'T22', 6, true, csPair);
      add(cid, 'Physical Education', 'S01', 6, true, pePair);
    });

    // ===================== PGT WING MAPPINGS (Commerce & Humanities ONLY) =====================
    // 11-A Commerce (Maths / IP)
    add('11-A', 'Accountancy', 'P02', 10);
    add('11-A', 'Business Studies', 'P03', 10);
    add('11-A', 'Economics', 'P05', 10, true, '11-AB-ECON');
    add('11-A', 'Applied/Core Math or IP', 'P06', 10);
    add('11-A', 'English', 'P11', 8);

    // 11-B Commerce (PE / Hindi)
    add('11-B', 'Accountancy', 'P02', 10);
    add('11-B', 'Business Studies', 'P03', 10);
    add('11-B', 'Economics', 'P05', 10, true, '11-AB-ECON');
    add('11-B', 'Physical Education / Hindi', 'S01', 10, true, '11-BD-PE');
    add('11-B', 'English', 'P11', 8);

    // 11-C Humanities (Geo)
    add('11-C', 'History', 'P08', 10);
    add('11-C', 'Political Science', 'P07', 10);
    add('11-C', 'Geography', 'P09', 10);
    add('11-C', 'Economics', 'P04', 10);
    add('11-C', 'English', 'P11', 8);

    // 11-D Humanities (Soc / PE)
    add('11-D', 'History', 'P08', 10);
    add('11-D', 'Political Science', 'P07', 10);
    add('11-D', 'Sociology / Hindi', 'P10', 10);
    add('11-D', 'Physical Education', 'S01', 10, true, '11-BD-PE');
    add('11-D', 'English', 'P11', 8);

    // 12-A Commerce (Maths / IP)
    add('12-A', 'Accountancy', 'P01', 10);
    add('12-A', 'Business Studies', 'P03', 10);
    add('12-A', 'Economics', 'P04', 10, true, '12-AB-ECON');
    add('12-A', 'Applied/Core Math or IP', 'P06', 10);
    add('12-A', 'English', 'P12', 8);

    // 12-B Commerce (PE / Hindi)
    add('12-B', 'Accountancy', 'P01', 10);
    add('12-B', 'Business Studies', 'P03', 10);
    add('12-B', 'Economics', 'P04', 10, true, '12-AB-ECON');
    add('12-B', 'Physical Education / Hindi', 'S02', 10, true, '12-BD-OPT');
    add('12-B', 'English', 'P12', 8);

    // 12-C Humanities (Geo)
    add('12-C', 'History', 'P08', 10);
    add('12-C', 'Political Science', 'P07', 10);
    add('12-C', 'Geography', 'P09', 10);
    add('12-C', 'Economics', 'P05', 10);
    add('12-C', 'English', 'P12', 8);

    // 12-D Humanities (Soc / PE)
    add('12-D', 'History', 'P08', 10);
    add('12-D', 'Political Science', 'P07', 10);
    add('12-D', 'Sociology / Hindi', 'P10', 10);
    add('12-D', 'Physical Education', 'S02', 10, true, '12-BD-OPT');
    add('12-D', 'English', 'P12', 8);

    return mappings;
  }

  function getStreamDefaultSubjects(stream, classTeacherId, classTeacherSubject) {
    if (stream === 'Middle' || stream === 'Secondary') {
      const base = [
        { subject: 'English', teacherId: 'T10', periodsPerWeek: 7, isPermanentJoined: false },
        { subject: 'Mathematics', teacherId: 'T01', periodsPerWeek: 8, isPermanentJoined: false },
        { subject: 'Science', teacherId: 'T06', periodsPerWeek: 7, isPermanentJoined: false },
        { subject: 'Social Science', teacherId: 'T18', periodsPerWeek: 7, isPermanentJoined: false },
        { subject: 'Hindi/Sanskrit', teacherId: 'T15', periodsPerWeek: 7, isPermanentJoined: false },
        { subject: 'IT / Computer Applications', teacherId: 'T22', periodsPerWeek: 6, isPermanentJoined: false },
        { subject: 'Physical Education', teacherId: 'S01', periodsPerWeek: 6, isPermanentJoined: false }
      ];
      return base.map((s) => (s.subject === classTeacherSubject ? { ...s, teacherId: classTeacherId } : s));
    }
    if (stream.startsWith('Commerce')) {
      return [
        { subject: classTeacherSubject || 'Accountancy', teacherId: classTeacherId, periodsPerWeek: 10, isPermanentJoined: false },
        { subject: 'Business Studies', teacherId: 'P03', periodsPerWeek: 10, isPermanentJoined: false },
        { subject: 'Economics', teacherId: 'P04', periodsPerWeek: 10, isPermanentJoined: false },
        { subject: 'Applied/Core Math or IP', teacherId: 'P06', periodsPerWeek: 10, isPermanentJoined: false },
        { subject: 'English', teacherId: 'P11', periodsPerWeek: 8, isPermanentJoined: false }
      ];
    }
    // Humanities
    return [
      { subject: classTeacherSubject || 'History', teacherId: classTeacherId, periodsPerWeek: 10, isPermanentJoined: false },
      { subject: 'Political Science', teacherId: 'P07', periodsPerWeek: 10, isPermanentJoined: false },
      { subject: 'Geography', teacherId: 'P09', periodsPerWeek: 10, isPermanentJoined: false },
      { subject: 'Economics', teacherId: 'P05', periodsPerWeek: 10, isPermanentJoined: false },
      { subject: 'English', teacherId: 'P12', periodsPerWeek: 8, isPermanentJoined: false }
    ];
  }

  function isTeacherSubjectMatch(teacher, subject) {
    if (!teacher || !subject) return false;
    const dept = String(teacher.dept || '').toLowerCase().trim();
    const subj = String(subject || '').toLowerCase().trim();
    if (!dept || !subj) return false;
    if (dept === subj) return true;
    if (subj.includes(dept) || dept.includes(subj)) return true;

    const aliases = [
      ['hindi', 'hindi/sanskrit'],
      ['sanskrit', 'hindi/sanskrit'],
      ['applied / core mathematics', 'applied/core math or ip'],
      ['applied / core mathematics', 'mathematics'],
      ['informatics practices', 'applied/core math or ip'],
      ['informatics practices', 'it / computer applications'],
      ['it / computer applications', 'informatics practices'],
      ['sociology', 'sociology / hindi'],
      ['physical education', 'physical education / hindi']
    ];
    return aliases.some(([a, b]) => (dept === a && subj === b) || (dept === b && subj === a));
  }

  global.SchoolData = {
    DAYS,
    DAY_NAMES,
    PERIODS,
    DEFAULT_WING_TIMINGS,
    DEPARTMENTS,
    DEFAULT_SUBJECT_CATALOG,
    DEFAULT_TEACHERS,
    DEFAULT_CLASSES,
    buildDefaultMappings,
    getStreamDefaultSubjects,
    isTeacherSubjectMatch
  };
})(typeof window !== 'undefined' ? window : globalThis);
