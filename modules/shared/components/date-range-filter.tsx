"use client";

import { useState } from "react";
import { CalendarDate, parseDate } from "@internationalized/date";
import type { CalendarDate as CalendarDateValue } from "@internationalized/date";
import { DateRangeCalendar } from "@/components/base/date-picker/date-calendar";
import { Button } from "@/components/base/buttons/button";
import { Select, SelectItem } from "@/components/base/select/select";
import { cx } from "@/utils/cx";
import "./date-range-filter.css";

const calendarYears = ["2025", "2026", "2027", "2028"];
const minimumCalendarDate = new CalendarDate(2025, 1, 1);
const maximumCalendarDate = new CalendarDate(2028, 12, 31);

function todayInReportZone() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}-${parts.find(part => part.type === "day")?.value}`;
}

function formatRange(startDate: string, endDate: string) {
  if (!startDate && !endDate) return "All dates";
  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const start = startDate ? formatter.format(parseDate(startDate).toDate("UTC")) : "Any date";
  const end = endDate ? formatter.format(parseDate(endDate).toDate("UTC")) : "Any date";
  return `${start} – ${end}`;
}

export function DateRangeFilter({
  startDate,
  endDate,
  onChange,
  label = "Date range",
  className,
}: {
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
  label?: string;
  className?: string;
}) {
  const [calendarFocus, setCalendarFocus] = useState<CalendarDateValue>(() => parseDate(todayInReportZone()));
  const calendarRange = startDate && endDate
    ? { start: parseDate(startDate), end: parseDate(endDate) }
    : null;

  return <section className={cx("list-filter-date-range", className)} aria-label={`${label} filter`}>
    <div className="list-filter-date-range-heading">
      <div><strong>{label}</strong><span>{formatRange(startDate, endDate)}</span></div>
      <div className="list-filter-date-range-controls">
        <Select aria-label="Calendar year" selectedKey={String(calendarFocus.year)} className="list-filter-calendar-year" triggerClassName="list-filter-calendar-year-trigger" onSelectionChange={key => setCalendarFocus(parseDate(`${String(key)}-${String(calendarFocus.month).padStart(2, "0")}-01`))}>
          {calendarYears.map(year => <SelectItem key={year} id={year}>{year}</SelectItem>)}
        </Select>
        <Button variant="ghost" size="small" disabled={!startDate && !endDate} onClick={() => onChange("", "")}>All dates</Button>
      </div>
    </div>
    <DateRangeCalendar
      aria-label={`Choose ${label.toLowerCase()}`}
      visibleMonths={1}
      minValue={minimumCalendarDate}
      maxValue={maximumCalendarDate}
      value={calendarRange}
      focusedValue={calendarFocus}
      onFocusChange={setCalendarFocus}
      onChange={value => {
        if (!value) return;
        const start = new CalendarDate(value.start.year, value.start.month, value.start.day).toString();
        const end = new CalendarDate(value.end.year, value.end.month, value.end.day).toString();
        setCalendarFocus(value.start);
        onChange(start, end);
      }}
    />
  </section>;
}

export function isWithinDateRange(value: string, startDate: string, endDate: string) {
  if (!startDate && !endDate) return true;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const key = `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}-${parts.find(part => part.type === "day")?.value}`;
  return (!startDate || key >= startDate) && (!endDate || key <= endDate);
}
