import { useEffect, useState } from "react";
import { formatPaise } from "../lib/cabins";
import { deskPassPrices } from "../lib/desk-pass-prices";

const seatCodes = Array.from({ length: 13 }, (_, i) => "S" + String(i + 1).padStart(2, "0"));
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const eventTime = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const weekdayHeadings = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dateAt = (date: string) => new Date(date + "T00:00:00Z");
const weekRangeLabel = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const weekDayLabel = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const isSunday = (date: string) => dateAt(date).getUTCDay() === 0;
const seatNumber = (code: string) => Number(code.slice(1));
const addDays = (date: string, days: number) => {
  const value = dateAt(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

type CalendarEvent = { date: string; title: string; startsAt: string; endsAt: string; blocksDesk: boolean };
export type DeskTerm = keyof typeof deskPassPrices;
const passOptions = [["day", "Day Pass"], ["week", "Week Pass"], ["month", "Month Pass"], ["bronze", "Bronze Pass"]] as const;

function endOfTerm(start: string, months: number) {
  const date = dateAt(start);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
  date.setUTCDate(Math.min(day, monthEnd.getUTCDate()) - 1);
  return date.toISOString().slice(0, 10);
}
function DeskTermCalendars({ start, end }: { start: string; end: string }) {
  const months: string[] = [];
  for (let key = start.slice(0, 7); key <= end.slice(0, 7); key = addDays(key + "-28", 4).slice(0, 7)) months.push(key);
  return <section className="desk-term" aria-label="Pass calendars">
    <h4>Your pass dates</h4>
    <p>Sundays are closed and have no desk reservation.</p>
    <div className="desk-term-months">{months.map(month => {
      const first = month + "-01";
      const next = addDays(month + "-28", 4).slice(0, 7) + "-01";
      const days = Number(addDays(next, -1).slice(-2));
      const padding = (dateAt(first).getUTCDay() + 6) % 7;
      return <section key={month} className="desk-term-month" aria-label={monthLabel.format(dateAt(first))}>
        <h5>{monthLabel.format(dateAt(first))}</h5>
        <div className="desk-term-grid">
          {weekdayHeadings.map(day => <span key={day}>{day}</span>)}
          {Array.from({ length: padding }, (_, index) => <span key={index} aria-hidden="true" />)}
          {Array.from({ length: days }, (_, index) => {
            const day = addDays(first, index);
            const inTerm = day >= start && day <= end;
            const closed = isSunday(day);
            return <time key={day} dateTime={day} data-covered={inTerm || undefined} data-closed={closed || undefined}
              data-boundary={day === start || day === end || undefined}
              aria-label={dayLabel.format(dateAt(day)) + (inTerm ? ", in pass term" : "") + (closed ? ", closed" : "")}>{index + 1}</time>;
          })}
        </div>
      </section>;
    })}</div>
  </section>;
}

type Props = {
  today: string;
  initialUnit?: DeskTerm;
  bronzeAvailable?: boolean;
  busy: boolean;
  request: <T>(input: object) => Promise<T>;
  onQuote: (chair: string, unit: DeskTerm, start: string) => void;
};

export function DeskAvailabilityCalendar({ today, initialUnit = "day", bronzeAvailable = false, busy, request, onQuote }: Props) {
  const end = addDays(today, 30);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [date, setDate] = useState("");
  const [chosenChair, setChosenChair] = useState("");
  const [unit, setUnit] = useState<DeskTerm>(initialUnit);
  const [events, setEvents] = useState<CalendarEvent[]>();
  const [availability, setAvailability] = useState<{ key: string; chairs: string[] }>();
  const [eventError, setEventError] = useState("");
  const [seatError, setSeatError] = useState("");
  const [retry, setRetry] = useState(0);
  const selection = unit + ":" + date;
  const chairs = availability?.key === selection ? availability.chairs : undefined;
  const autoChair = unit === "day" || unit === "bronze" ? seatCodes.find(code => chairs?.includes(code)) : undefined;
  const chair = chairs?.includes(chosenChair) ? chosenChair : autoChair ?? "";
  const weekDays = date && unit === "week" ? Array.from({ length: 7 }, (_, offset) => addDays(date, offset)) : [];
  const lastPassDay = !date || unit === "day" ? date : unit === "week" ? addDays(date, 6)
    : endOfTerm(date, unit === "bronze" ? 3 : 1);
  const selectedEvents = events?.filter(event => event.date === date
    || (event.blocksDesk && event.date > date && !!date && event.date <= lastPassDay)) ?? [];

  useEffect(() => {
    let active = true;
    setEventError("");
    void request<{ events: CalendarEvent[] }>({ action: "desk_calendar", from: today, to: end })
      .then(result => { if (active) setEvents(result.events); })
      .catch(() => { if (active) setEventError("The event calendar could not load."); });
    return () => { active = false; };
  }, [today, end, request, retry]);

  useEffect(() => {
    if (!date) return;
    let active = true;
    setSeatError("");
    void request<{ chairs: string[] }>({ action: "desk_calendar_chairs", start: date, unit })
      .then(result => { if (active) setAvailability({ key: selection, chairs: result.chairs }); })
      .catch(() => { if (active) setSeatError("Desk availability could not load."); });
    return () => { active = false; };
  }, [date, unit, request, retry, selection]);

  const visibleDays = Array.from({ length: 31 }, (_, i) => addDays(today, i)).filter(day => day.startsWith(month));
  const firstDay = visibleDays[0];
  const padding = (dateAt(firstDay ?? today).getUTCDay() + 6) % 7;
  const previousMonth = addDays(month + "-01", -1).slice(0, 7);
  const nextMonth = addDays(month + "-28", 4).slice(0, 7);
  const ready = !!events && !!chairs?.includes(chair) && !eventError && !seatError;

  return <form className="desk-calendar-layout" data-pass={unit} onSubmit={event => {
    event.preventDefault();
    if (ready) onQuote(chair, unit, date);
  }}>
    <div className="desk-calendar-panel">
      <h3>Choose a start date</h3>
      <p>Ground floor · Mon–Sat, 9 am–5 pm IST · Book up to 30 days ahead</p>
      <fieldset>
        <legend>Desk pass</legend>
        <div className="desk-calendar-controls">
          {passOptions.filter(([value]) => value !== "bronze" || bronzeAvailable || initialUnit === "bronze").map(([value, label]) =>
            <button key={value} type="button" aria-pressed={unit === value} disabled={busy} onClick={() => { if (unit !== value) { setAvailability(undefined); setUnit(value); setChosenChair(""); } }}>{label}</button>)}
        </div>
        {unit === "month" && <p>One month from your selected start date.</p>}
        {unit === "bronze" && <p>One seat for three months from your selected start date.</p>}
      </fieldset>
      <div className="desk-calendar-month">
        <button type="button" disabled={busy || previousMonth < today.slice(0, 7)} onClick={() => setMonth(previousMonth)}>Previous <span className="sr-only">month</span></button>
        <strong>{monthLabel.format(dateAt(month + "-01"))}</strong>
        <button type="button" disabled={busy || nextMonth > end.slice(0, 7)} onClick={() => setMonth(nextMonth)}>Next <span className="sr-only">month</span></button>
      </div>
      <div className="desk-calendar-grid" aria-label="Booking calendar">
        {weekdayHeadings.map(day => <span key={day}>{day}</span>)}
        {Array.from({ length: padding }, (_, i) => <span key={i} aria-hidden="true" />)}
        {visibleDays.map(day => {
          const dayEvents = events?.filter(event => event.date === day) ?? [];
          const sunday = isSunday(day);
          const inWeek = weekDays.includes(day);
          const state = dayEvents.length ? "Event" : sunday ? "Closed" : "";
          return <button type="button" key={day} aria-label={dayLabel.format(dateAt(day)) + (state ? ", " + state : "")}
            aria-pressed={date === day || inWeek} data-week-date={inWeek && date !== day || undefined} data-term-date={date && day > date && day <= lastPassDay || undefined} data-event={dayEvents.length > 0} disabled={busy || (sunday && !dayEvents.length)}
            onClick={() => { if (day !== date) { setAvailability(undefined); setDate(day); setChosenChair(""); } }}>
            {Number(day.slice(-2))}<small>{state}</small>
          </button>;
        })}
      </div>
      {!!weekDays.length && <div className="desk-calendar-week">
        <p>Seven-day pass · Desk reservations Monday to Saturday</p>
        <ol aria-label="Week Pass dates">
          {weekDays.map((day, index) => <li key={day} data-closed={isSunday(day) || undefined} data-first={index === 0 || undefined}>
            <time dateTime={day}>{weekDayLabel.format(dateAt(day))}</time>
            <small>{isSunday(day) ? "No desk reservation" : index === 0 ? "Starts" : index === 6 ? "Ends" : "Desk access"}</small>
          </li>)}
        </ol>
      </div>}
      {date && (unit === "month" || unit === "bronze") && <DeskTermCalendars start={date} end={lastPassDay} />}
      {selectedEvents.map(event => <div className="desk-calendar-event" key={event.date + event.startsAt + event.endsAt}>
        <strong>{event.title}</strong>
        <p>{event.date !== date && dayLabel.format(dateAt(event.date)) + " · "}Ground floor · {eventTime.format(new Date(event.startsAt))}–{eventTime.format(new Date(event.endsAt))} IST · Confirmed</p>
        <p>{event.blocksDesk ? "Ground-floor desks are closed for this day." : "This event falls outside desk reservation hours."}</p>
      </div>)}
      {(eventError || seatError) && <div role="alert"><p>{eventError || seatError}</p><button type="button" onClick={() => setRetry(value => value + 1)}>Retry availability</button></div>}
    </div>
    <aside className="desk-calendar-panel desk-calendar-summary">
      <h3>Your booking</h3>
      <dl>
        <div><dt>{unit === "day" ? "Reservation" : "Pass dates"}</dt>
          <dd>{date && unit !== "day" ? weekRangeLabel.formatRange(dateAt(date), dateAt(lastPassDay)) : date ? dayLabel.format(dateAt(date)) : "Choose a date"}</dd></div>
        <div><dt>Total</dt><dd>{formatPaise(deskPassPrices[unit])}</dd></div>
        <div><dt>Selected seat</dt><dd>{chair ? "S" + seatNumber(chair) + " · Ground floor" : unit === "day" || unit === "bronze" ? "Assigned when available" : "Choose a seat"}</dd></div>
        <div><dt>Reserved fallback</dt><dd>{chair ? "F" + seatNumber(chair) + " · First floor" : "Shown after selection"}</dd></div>
      </dl>
      {!!date && <fieldset>
        <legend>Ground floor · S1–S13</legend>
        {autoChair && <p role="status">{chair === chosenChair ? "Seat selected." : `Seat S${seatNumber(chair)} selected automatically.`} You can choose another available seat.</p>}
        <div className="desk-calendar-controls">
          {seatCodes.map(code => <button key={code} type="button" aria-pressed={chair === code}
            disabled={busy || !chairs?.includes(code)} onClick={() => setChosenChair(code)}>S{seatNumber(code)}</button>)}
        </div>
        {!chairs && !seatError && <p role="status">Checking seat availability…</p>}
        {chairs?.length === 0 && <p role="status">No ground-floor seats are available for this pass from the selected date.</p>}
      </fieldset>}
      {(unit === "day" || unit === "week" || unit === "month") && date === today && <p>Before opening, your first session starts at 9 am. After opening, it starts at the next 15-minute slot after payment. The last start is 4:45 pm IST.</p>}
      <p>Your matching first-floor seat is reserved for relocation. If you need to move, we’ll tell you. Your booking and hours stay the same.</p>
      <details>
        <summary>See all 13 seat pairs</summary>
        <ul className="desk-calendar-pairs">{seatCodes.map(code =>
          <li key={code}>S{seatNumber(code)} → F{seatNumber(code)}</li>)}</ul>
      </details>
      <button type="submit" className="button button-primary" disabled={busy || !ready}>Review and pay</button>
    </aside>
  </form>;
}
