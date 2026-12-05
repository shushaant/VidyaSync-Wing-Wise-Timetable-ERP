# VidyaSync — Wing-wise Timetable ERP

A lightweight browser-based timetable planner for CBSE/ICSE middle (TGT, Classes 6–10) and senior (PGT Commerce/Humanities, Classes 11–12) wings.

## Use

Open `index.html` in a current browser. Timetables and staff coverage updates are saved in that browser's local storage.

- Select a wing and class, then choose **Generate timetable** or click a period to edit it manually.
- Add a class to **Joined with class** to create the matching period in both classes and publish it in the live joined-period panel.
- Record leave, late arrival, or early departure and choose a cover teacher to show coverage on matching periods.
- Import `.csv`, `.tsv`, or `.xlsx` spreadsheets. The first row must include `class`, `day`, `period`, `subject`, and `teacher`; optional columns are `room` and `joined_with`. Use weekday names Monday–Friday and period numbers 1–7.
- Export the timetable as CSV or 3x PNG/JPG, or use **Print** and choose **Save as PDF** in the browser's print dialog.

No server or build step is required.
