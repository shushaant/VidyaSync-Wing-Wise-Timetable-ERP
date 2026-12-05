const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const PERIODS = ["08:00", "08:50", "09:40", "10:45", "11:35", "12:25", "13:15"];
const CLASS_GROUPS = {
  Middle: ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10"],
  Senior: ["Class 11 Commerce", "Class 11 Humanities", "Class 12 Commerce", "Class 12 Humanities"]
};
const SUBJECTS = {
  Middle: ["English", "Mathematics", "Science", "Social Science", "Hindi", "Computer Science", "Physical Education", "Art"],
  SeniorCommerce: ["English", "Accountancy", "Business Studies", "Economics", "Mathematics", "Physical Education", "Computer Applications"],
  SeniorHumanities: ["English", "History", "Political Science", "Sociology", "Economics", "Geography", "Physical Education"]
};
const TEACHERS = [
  "A. Sharma", "R. Mehta", "P. Nair", "S. Kapoor", "N. Verma", "M. Das", "K. Singh", "T. Rao",
  "J. Thomas", "V. Iyer", "D. Khan", "L. Bose", "C. Patel", "H. Roy", "G. Menon", "F. Ali"
];
const STORAGE_KEY = "vidyasync-timetable-v1";
const state = loadState();
let activeCell = null;
let toastTimer;

const byId = (id) => document.getElementById(id);
const wingSelect = byId("wing-select");
const classSelect = byId("class-select");

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return {
      schedule: saved.schedule && typeof saved.schedule === "object" ? saved.schedule : {},
      coverage: Array.isArray(saved.coverage) ? saved.coverage : [],
      wing: saved.wing === "Senior" ? "Senior" : "Middle",
      selectedClass: typeof saved.selectedClass === "string" ? saved.selectedClass : "Class 6"
    };
  } catch {
    return { schedule: {}, coverage: [], wing: "Middle", selectedClass: "Class 6" };
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function keyFor(className, day, period) {
  return `${className}|${day}|${period}`;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showToast(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
}

function fillOptions(select, values, selected) {
  select.replaceChildren(...values.map((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    option.selected = value === selected;
    return option;
  }));
}

function availableTeachers() {
  const scheduled = Object.values(state.schedule).map((item) => item.teacher).filter(Boolean);
  return [...new Set([...TEACHERS, ...scheduled])];
}

function populateSelectors() {
  const selectedTeacher = byId("teacher-select")?.value;
  const selectedCover = byId("cover-teacher")?.value;
  wingSelect.value = state.wing;
  const classes = CLASS_GROUPS[state.wing];
  if (!classes.includes(state.selectedClass)) state.selectedClass = classes[0];
  fillOptions(classSelect, classes, state.selectedClass);
  const teachers = availableTeachers();
  const teacher = teachers.includes(selectedTeacher) ? selectedTeacher : teachers[0];
  const covers = teachers.filter((name) => name !== teacher);
  fillOptions(byId("teacher-select"), teachers, teacher);
  fillOptions(byId("cover-teacher"), covers, covers.includes(selectedCover) ? selectedCover : covers[0]);
  fillOptions(byId("event-day"), DAYS, DAYS[0]);
  fillOptions(byId("event-period"), PERIODS.map((time, index) => `Period ${index + 1} · ${time}`), "Period 1 · 08:00");
}

function currentWing() {
  return CLASS_GROUPS.Middle.includes(state.selectedClass) ? "Middle" : "Senior";
}

function coverageFor(className, day, period, teacher) {
  return state.coverage.find((item) => item.day === day && item.period === period && item.teacher === teacher);
}

function renderTimetable() {
  const joinedOnly = byId("joined-only").checked;
  const head = byId("timetable-head");
  const body = byId("timetable-body");
  const headerRow = document.createElement("tr");
  headerRow.append(makeElement("th", "", "WEEKDAY"));
  PERIODS.forEach((time, index) => {
    const header = document.createElement("th");
    header.append(makeElement("span", "period-index", `PERIOD ${index + 1}`), document.createElement("br"), document.createTextNode(time));
    headerRow.append(header);
  });
  head.replaceChildren(headerRow);
  body.replaceChildren();
  DAYS.forEach((day) => {
    const row = document.createElement("tr");
    const dayCell = document.createElement("td");
    dayCell.append(makeElement("div", "day-name", day), makeElement("div", "day-date", "Weekday"));
    row.append(dayCell);
    PERIODS.forEach((time, period) => {
      const item = state.schedule[keyFor(state.selectedClass, day, period)] || {};
      const td = document.createElement("td");
      if (joinedOnly && !item.joinedWith) {
        td.append(makeElement("div", "period-cell filtered-empty"));
        row.append(td);
        return;
      }
      const coverage = item.teacher && coverageFor(state.selectedClass, day, period, item.teacher);
      const teacher = coverage ? coverage.coverTeacher : item.teacher;
      const cell = makeElement("div", `period-cell${item.subject ? "" : " empty"}`);
      cell.dataset.day = day;
      cell.dataset.period = period;
      cell.title = `Edit ${day}, period ${period + 1}`;
      if (item.subject) {
        cell.append(makeElement("div", "period-subject", item.subject));
        cell.append(makeElement("div", "period-teacher", teacher || ""));
        if (item.room) cell.append(makeElement("div", "period-room", item.room));
        const flags = makeElement("div", "period-flags");
        if (item.joinedWith) flags.append(makeElement("span", "mini-tag joined-tag", `JOINED · ${item.joinedWith}`));
        if (coverage) flags.append(makeElement("span", "mini-tag cover-tag", `${coverage.type} · ${coverage.coverTeacher}`));
        cell.append(flags);
      } else {
        cell.textContent = "+";
      }
      cell.addEventListener("click", () => openEditor(day, period));
      td.append(cell);
      row.append(td);
    });
    body.append(row);
  });
  const status = byId("schedule-status");
  status.replaceChildren(document.createTextNode(Object.keys(state.schedule).length ? "In progress " : "Ready "));
  status.append(makeElement("small", "", "Saved in browser"));
}

function renderJoined() {
  const seen = new Set();
  const entries = Object.entries(state.schedule).map(([key, item]) => ({ key, ...item })).filter((item) => {
    if (!item.joinedWith) return false;
    const [className, day, period] = item.key.split("|");
    const pair = [className, item.joinedWith].sort().join("↔");
    const identity = `${day}|${period}|${pair}`;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
  byId("joined-count").textContent = entries.length;
  const list = byId("joined-list");
  list.replaceChildren();
  if (!entries.length) {
    list.append(makeElement("p", "empty-state", "No joined periods yet. Edit a timetable period and add a class to share the session."));
    return;
  }
  entries.slice(0, 8).forEach((item) => {
    const [className, day, period] = item.key.split("|");
    const article = makeElement("article", "joined-item");
    article.append(makeElement("span", "joined-icon", "↔"));
    const details = document.createElement("div");
    details.append(makeElement("div", "item-title", item.subject || "Shared learning"));
    details.append(makeElement("div", "item-meta", `${day} · Period ${Number(period) + 1} · ${item.teacher || "Teacher TBD"}`));
    article.append(details, makeElement("span", "item-class", `${className} + ${item.joinedWith}`));
    list.append(article);
  });
}

function renderCoverage() {
  const count = byId("coverage-count");
  count.replaceChildren(document.createTextNode(`${state.coverage.length} `), makeElement("small", "", "substitutions"));
  const list = byId("coverage-list");
  list.replaceChildren();
  if (!state.coverage.length) {
    list.append(makeElement("p", "empty-state", "No active coverage updates. Add a staff change above."));
    return;
  }
  state.coverage.slice().reverse().forEach((item, index) => {
    const article = makeElement("article", "coverage-item");
    const details = document.createElement("div");
    details.append(makeElement("div", "item-title", `${item.teacher} → ${item.coverTeacher}`));
    details.append(makeElement("div", "item-meta", `${item.type} · ${item.day} · Period ${item.period + 1}`));
    const button = makeElement("button", "remove-cover", "×");
    button.type = "button";
    button.dataset.remove = state.coverage.length - index - 1;
    button.setAttribute("aria-label", "Remove cover assignment");
    article.append(details, button);
    list.append(article);
  });
  byId("coverage-list").querySelectorAll("[data-remove]").forEach((button) => button.addEventListener("click", () => {
    state.coverage.splice(Number(button.dataset.remove), 1);
    persist();
    renderAll();
  }));
}

function renderAll() {
  renderTimetable();
  renderJoined();
  renderCoverage();
}

function openEditor(day, period) {
  activeCell = { day, period };
  const item = state.schedule[keyFor(state.selectedClass, day, period)] || {};
  byId("dialog-title").textContent = `${state.selectedClass} · ${day}, period ${period + 1}`;
  byId("edit-subject").value = item.subject || "";
  byId("edit-teacher").value = item.teacher || "";
  byId("edit-room").value = item.room || "";
  byId("edit-joined").value = item.joinedWith || "";
  byId("period-dialog").showModal();
  byId("edit-subject").focus();
}

function saveEditor() {
  if (!activeCell) return false;
  const { day, period } = activeCell;
  const currentKey = keyFor(state.selectedClass, day, period);
  const previous = state.schedule[currentKey];
  const subject = byId("edit-subject").value.trim();
  const teacher = byId("edit-teacher").value.trim();
  const item = {
    subject,
    teacher,
    room: byId("edit-room").value.trim(),
    joinedWith: byId("edit-joined").value.trim()
  };
  const allClasses = Object.values(CLASS_GROUPS).flat();
  if (item.joinedWith && !allClasses.includes(item.joinedWith)) {
    showToast("Choose a class from the Middle or Senior wing for the joined period.");
    return false;
  }
  if (item.joinedWith === state.selectedClass) {
    showToast("A class cannot join a period with itself.");
    return false;
  }
  const pairedKey = item.joinedWith && keyFor(item.joinedWith, day, period);
  const pairedItem = pairedKey && state.schedule[pairedKey];
  if (pairedItem && (pairedItem.subject || pairedItem.teacher) && pairedItem.joinedWith !== state.selectedClass) {
    showToast(`${item.joinedWith} already has a different period at this time.`);
    return false;
  }
  const conflict = Object.entries(state.schedule).find(([key, other]) => {
    if (key === keyFor(state.selectedClass, day, period) || other.teacher !== teacher) return false;
    const [otherClass, otherDay, otherPeriod] = key.split("|");
    if (otherDay !== day || Number(otherPeriod) !== period) return false;
    return !(item.joinedWith === otherClass && (!other.joinedWith || other.joinedWith === state.selectedClass));
  });
  if (conflict && teacher) {
    showToast(`${teacher} is already assigned to ${conflict[0].split("|")[0]} at this time.`);
    return false;
  }
  if (previous?.joinedWith && previous.joinedWith !== item.joinedWith) {
    const formerPair = state.schedule[keyFor(previous.joinedWith, day, period)];
    if (formerPair?.joinedWith === state.selectedClass) {
      if (!subject && !teacher) delete state.schedule[keyFor(previous.joinedWith, day, period)];
      else formerPair.joinedWith = "";
    }
  }
  if (subject || teacher) state.schedule[currentKey] = item;
  else delete state.schedule[currentKey];
  if (item.joinedWith && (subject || teacher)) {
    state.schedule[pairedKey] = {
      subject, teacher, room: item.room, joinedWith: state.selectedClass
    };
  }
  persist();
  populateSelectors();
  renderAll();
  return true;
}

function generateTimetable() {
  const className = state.selectedClass;
  const wing = currentWing();
  const subjects = wing === "Middle" ? SUBJECTS.Middle
    : className.includes("Commerce") ? SUBJECTS.SeniorCommerce : SUBJECTS.SeniorHumanities;
  Object.entries(state.schedule).forEach(([key, item]) => {
    if (!key.startsWith(`${className}|`) || !item.joinedWith) return;
    const [_, day, period] = key.split("|");
    const paired = state.schedule[keyFor(item.joinedWith, day, Number(period))];
    if (paired?.joinedWith === className) paired.joinedWith = "";
  });
  let assigned = 0;
  DAYS.forEach((day, dayIndex) => PERIODS.forEach((_, period) => {
    const key = keyFor(className, day, period);
    const subject = subjects[(dayIndex * 2 + period) % subjects.length];
    const unavailable = new Set(Object.entries(state.schedule)
      .filter(([otherKey]) => otherKey !== key && otherKey.endsWith(`|${day}|${period}`))
      .map(([, item]) => item.teacher));
    const start = (dayIndex + period) % TEACHERS.length;
    const teacher = [...TEACHERS.slice(start), ...TEACHERS.slice(0, start)].find((name) => !unavailable.has(name));
    if (!teacher) {
      delete state.schedule[key];
      return;
    }
    state.schedule[key] = { subject, teacher, room: `Room ${101 + ((dayIndex + period) % 12)}`, joinedWith: "" };
    assigned += 1;
  }));
  persist();
  renderAll();
  showToast(`Generated ${assigned} periods for ${className}. Edit any cell to customize.`);
}

function escapeCsv(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const rows = [["class", "wing", "day", "period", "subject", "teacher", "room", "joined_with"]];
  Object.entries(state.schedule).forEach(([key, item]) => {
    const [className, day, period] = key.split("|");
    if (CLASS_GROUPS[state.wing].includes(className)) {
      rows.push([className, state.wing, day, Number(period) + 1, item.subject, item.teacher, item.room, item.joinedWith]);
    }
  });
  const csv = `\ufeff${rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n")}`;
  downloadFile("vidyasync-timetable.csv", csv, "text/csv;charset=utf-8");
}

function drawExport(format) {
  const className = state.selectedClass;
  const width = 1400;
  const scale = 3;
  const rowHeight = 112;
  const headerHeight = 160;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = (headerHeight + rowHeight * DAYS.length) * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#f7f8fc";
  ctx.fillRect(0, 0, width, canvas.height / scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(20, 20, width - 40, canvas.height / scale - 40);
  ctx.fillStyle = "#6758dc";
  ctx.fillRect(48, 47, 42, 42);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText("V", 62, 76);
  ctx.fillStyle = "#1d2940";
  ctx.font = "bold 25px sans-serif";
  ctx.fillText("VidyaSync · Weekly timetable", 105, 65);
  ctx.fillStyle = "#748099";
  ctx.font = "15px sans-serif";
  ctx.fillText(`${className}  |  ${currentWing()} Wing  |  Monday – Friday`, 105, 91);
  const gridX = 48;
  const gridY = 130;
  const dayWidth = 145;
  const colWidth = (width - 96 - dayWidth) / PERIODS.length;
  ctx.fillStyle = "#f0efff";
  ctx.fillRect(gridX, gridY, width - 96, 42);
  ctx.fillStyle = "#5f58a7";
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("WEEKDAY", gridX + 12, gridY + 25);
  PERIODS.forEach((time, index) => ctx.fillText(`PERIOD ${index + 1}  ${time}`, gridX + dayWidth + index * colWidth + 8, gridY + 25));
  DAYS.forEach((day, dayIndex) => {
    const y = gridY + 42 + dayIndex * rowHeight;
    ctx.fillStyle = dayIndex % 2 ? "#fcfcfe" : "#ffffff";
    ctx.fillRect(gridX, y, width - 96, rowHeight);
    ctx.strokeStyle = "#e8ecf3";
    ctx.lineWidth = 1;
    ctx.strokeRect(gridX, y, width - 96, rowHeight);
    ctx.fillStyle = "#4a5871";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(day, gridX + 10, y + 30);
    PERIODS.forEach((_, period) => {
      const x = gridX + dayWidth + period * colWidth;
      const item = state.schedule[keyFor(className, day, period)] || {};
      ctx.strokeStyle = "#edf0f5";
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rowHeight); ctx.stroke();
      if (!item.subject) return;
      ctx.fillStyle = "#f7f6ff";
      ctx.fillRect(x + 5, y + 7, colWidth - 10, rowHeight - 14);
      ctx.fillStyle = "#36435b";
      ctx.font = "bold 11px sans-serif";
      ctx.fillText(item.subject.slice(0, 21), x + 10, y + 27);
      ctx.fillStyle = "#8691a6";
      ctx.font = "10px sans-serif";
      ctx.fillText((item.teacher || "").slice(0, 22), x + 10, y + 46);
      if (item.room) ctx.fillText(item.room, x + 10, y + 64);
      if (item.joinedWith) {
        ctx.fillStyle = "#b27523";
        ctx.font = "bold 8px sans-serif";
        ctx.fillText(`JOINED · ${item.joinedWith}`.slice(0, 25), x + 10, y + 83);
      }
      const coverage = item.teacher && coverageFor(className, day, period, item.teacher);
      if (coverage) {
        ctx.fillStyle = "#16835d";
        ctx.font = "bold 8px sans-serif";
        ctx.fillText(`COVER · ${coverage.coverTeacher}`, x + 10, y + 99);
      }
    });
  });
  canvas.toBlob((blob) => {
    if (!blob) return showToast("Image export failed in this browser.");
    const extension = format === "image/jpeg" ? "jpg" : "png";
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${className.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-timetable-3x.${extension}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, format, format === "image/jpeg" ? 0.94 : undefined);
}

function parseDelimited(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') {
      cell += '"'; index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(cell); cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else {
      cell += char;
    }
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((entry) => entry.some((value) => value.trim()));
}

async function inflateEntry(buffer, method, start, length) {
  const data = buffer.slice(start, start + length);
  if (method === 0) return data;
  if (method !== 8 || typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot decompress this Excel workbook. Save it as CSV and import again.");
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).arrayBuffer();
}

async function readZipEntries(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error("Excel files must be smaller than 20 MB.");
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder();
  let end = -1;
  for (let offset = Math.max(0, bytes.length - 65557); offset <= bytes.length - 22; offset += 1) {
    if (view.getUint32(offset, true) === 0x06054b50) end = offset;
  }
  if (end < 0) throw new Error("That file isn't a valid .xlsx workbook.");
  const total = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  let uncompressedTotal = 0;
  const entries = new Map();
  for (let index = 0; index < total; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error("Could not read the Excel workbook directory.");
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    uncompressedTotal += view.getUint32(cursor + 24, true);
    if (uncompressedTotal > 50 * 1024 * 1024) throw new Error("Uncompressed Excel workbook data is too large to import.");
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    entries.set(name, await inflateEntry(buffer, method, dataStart, compressedSize));
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function parseXlsxRows(entries) {
  const decoder = new TextDecoder();
  const stringsXml = entries.get("xl/sharedStrings.xml");
  const sharedStrings = stringsXml ? [...decoder.decode(stringsXml).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si\s*>/g)]
    .map(([, item]) => [...item.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t\s*>/g)].map(([, text]) => decodeXmlText(text)).join("")) : [];
  const sheet = entries.get("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("No first worksheet was found in the Excel file.");
  const sheetXml = decoder.decode(sheet);
  const columnIndex = (reference) => {
    const letters = reference.match(/[A-Z]+/i)?.[0] || "A";
    return [...letters.toUpperCase()].reduce((value, char) => value * 26 + char.charCodeAt(0) - 64, 0) - 1;
  };
  const attribute = (attributes, name) => attributes.match(new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)')`))?.slice(1).find(Boolean) || "";
  return [...sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row\s*>/g)].map(([, row]) => {
    const values = [];
    for (const [, attributes, content = ""] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c\s*>)/g)) {
      const index = columnIndex(attribute(attributes, "r") || "A");
      const type = attribute(attributes, "t");
      const value = content.match(/<v\b[^>]*>([\s\S]*?)<\/v\s*>/i)?.[1]
        ?? [...content.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t\s*>/gi)].map(([, text]) => text).join("");
      values[index] = type === "s" ? sharedStrings[Number(value)] || "" : decodeXmlText(value);
    }
    return values.map((value) => value || "");
  }).filter((row) => row.some((value) => String(value).trim()));
}

function decodeXmlText(value) {
  return String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(
    /&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos);/gi,
    (entity, value) => {
      if (value[0] === "#") {
        const code = value[1].toLowerCase() === "x" ? Number.parseInt(value.slice(2), 16) : Number(value.slice(1));
        return code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }
      return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[value.toLowerCase()];
    }
  );
}

function normalizeHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function importRows(rows) {
  if (rows.length < 2) throw new Error("The spreadsheet needs a header row and at least one timetable row.");
  const headers = rows[0].map(normalizeHeader);
  const aliases = {
    class: ["class", "classname", "section"], day: ["day", "weekday"], period: ["period", "periodno", "slot"],
    subject: ["subject", "course"], teacher: ["teacher", "staff", "teachername"], room: ["room", "classroom"],
    joined: ["joinedwith", "joinedclass", "jointclass", "joined"]
  };
  const columns = Object.fromEntries(Object.entries(aliases).map(([field, names]) => [
    field, headers.findIndex((header) => names.includes(header))
  ]));
  for (const required of ["class", "day", "period", "subject", "teacher"]) {
    if (columns[required] < 0) throw new Error(`Missing required column: ${required}.`);
  }
  let imported = 0;
  const importedClasses = [];
  rows.slice(1).forEach((row) => {
    const value = (field) => columns[field] < 0 ? "" : String(row[columns[field]] || "").trim();
    const className = value("class");
    const day = DAYS.find((item) => item.toLowerCase() === value("day").toLowerCase());
    const periodValue = Number(value("period"));
    const period = Number.isInteger(periodValue) && periodValue >= 1 && periodValue <= PERIODS.length
      ? periodValue - 1
      : Number.isInteger(periodValue) && periodValue >= 0 && periodValue < PERIODS.length ? periodValue : -1;
    if (!className || !day || period < 0 || !value("subject") || !value("teacher")) return;
    state.schedule[keyFor(className, day, period)] = {
      subject: value("subject"), teacher: value("teacher"), room: value("room"), joinedWith: value("joined")
    };
    importedClasses.push(className);
    imported += 1;
  });
  if (!imported) throw new Error("No valid timetable rows were found. Check class, day, period, subject, and teacher values.");
  if (!importedClasses.includes(state.selectedClass)) {
    const importedClass = importedClasses.find((name) => Object.values(CLASS_GROUPS).some((classes) => classes.includes(name)));
    if (importedClass) {
      state.selectedClass = importedClass;
      state.wing = CLASS_GROUPS.Middle.includes(importedClass) ? "Middle" : "Senior";
    }
  }
  persist();
  populateSelectors();
  renderAll();
  return imported;
}

async function handleImport(file) {
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error("Import files must be smaller than 20 MB.");
    let rows;
    if (file.name.toLowerCase().endsWith(".xlsx")) {
      rows = parseXlsxRows(await readZipEntries(file));
    } else {
      const text = await file.text();
      const delimiter = file.name.toLowerCase().endsWith(".tsv") || text.split(/\r?\n/, 1)[0].includes("\t") ? "\t" : ",";
      rows = parseDelimited(text.replace(/^\uFEFF/, ""), delimiter);
    }
    const count = importRows(rows);
    showToast(`Imported ${count} timetable periods.`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Could not import that file.");
  } finally {
    byId("import-file").value = "";
  }
}

wingSelect.addEventListener("change", () => {
  state.wing = wingSelect.value;
  state.selectedClass = CLASS_GROUPS[state.wing][0];
  persist();
  populateSelectors();
  renderAll();
});
classSelect.addEventListener("change", () => {
  state.selectedClass = classSelect.value;
  persist();
  renderAll();
});
byId("joined-only").addEventListener("change", renderTimetable);
byId("generate-button").addEventListener("click", generateTimetable);
byId("export-csv").addEventListener("click", exportCsv);
byId("export-png").addEventListener("click", () => drawExport("image/png"));
byId("export-jpg").addEventListener("click", () => drawExport("image/jpeg"));
byId("print-button").addEventListener("click", () => window.print());
byId("import-button").addEventListener("click", () => byId("import-file").click());
byId("import-file").addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (file) handleImport(file);
});
byId("teacher-select").addEventListener("change", () => {
  const covers = availableTeachers().filter((teacher) => teacher !== byId("teacher-select").value);
  const previous = byId("cover-teacher").value;
  fillOptions(byId("cover-teacher"), covers, covers.includes(previous) ? previous : covers[0]);
});
byId("period-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (saveEditor()) byId("period-dialog").close();
});
byId("close-dialog").addEventListener("click", () => byId("period-dialog").close());
byId("clear-period").addEventListener("click", () => {
  if (activeCell) {
    const key = keyFor(state.selectedClass, activeCell.day, activeCell.period);
    const item = state.schedule[key];
    if (item?.joinedWith) {
      const pairedKey = keyFor(item.joinedWith, activeCell.day, activeCell.period);
      if (state.schedule[pairedKey]?.joinedWith === state.selectedClass) delete state.schedule[pairedKey];
    }
    delete state.schedule[key];
  }
  persist();
  renderAll();
  byId("period-dialog").close();
});
byId("coverage-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const period = Number(byId("event-period").value.match(/Period (\d+)/)?.[1]) - 1;
  const teacher = byId("teacher-select").value;
  const coverTeacher = byId("cover-teacher").value;
  if (teacher === coverTeacher) return showToast("Choose a different cover teacher.");
  const day = byId("event-day").value;
  const occupied = Object.entries(state.schedule).find(([key, item]) =>
    item.teacher === coverTeacher && key.endsWith(`|${day}|${period}`));
  if (occupied) return showToast(`${coverTeacher} is already teaching ${occupied[0].split("|")[0]} at this time.`);
  const duplicate = state.coverage.find((item) =>
    item.teacher === teacher && item.day === day && item.period === period);
  const assignment = {
    teacher, coverTeacher, type: byId("event-type").value, day: byId("event-day").value, period
  };
  if (duplicate) Object.assign(duplicate, assignment);
  else state.coverage.push(assignment);
  persist();
  renderAll();
  showToast(`Cover assigned for ${teacher} · period ${period + 1}.`);
});

byId("today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date());
populateSelectors();
renderAll();
