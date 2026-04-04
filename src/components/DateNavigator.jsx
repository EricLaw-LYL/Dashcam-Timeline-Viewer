import { useState, useRef, useEffect } from 'react';
import { DayPicker } from 'react-day-picker';
import { format, parse } from 'date-fns';

// Convert "YYYYMMDD" string to a Date object
function toDate(dateStr) {
  return parse(dateStr, 'yyyyMMdd', new Date());
}

// Format "YYYYMMDD" to "MMM d, yyyy"
function formatDate(dateStr) {
  return format(toDate(dateStr), 'MMM d, yyyy');
}

export default function DateNavigator({ dates, selectedDate, onDateChange }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const popupRef = useRef(null);
  const toggleRef = useRef(null);

  const idx = dates.indexOf(selectedDate);
  const prevDate = idx > 0 ? dates[idx - 1] : null;
  const nextDate = idx < dates.length - 1 ? dates[idx + 1] : null;

  // Close when clicking outside the popup or its toggle button
  useEffect(() => {
    if (!calendarOpen) return;
    function handleClick(e) {
      if (
        popupRef.current && !popupRef.current.contains(e.target) &&
        toggleRef.current && !toggleRef.current.contains(e.target)
      ) {
        setCalendarOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [calendarOpen]);

  const footageDates = dates.map(toDate);

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-4 py-2 sm:py-3 px-2 sm:px-4 bg-gray-900 border-b border-gray-800 relative">
      {/* Prev */}
      <button
        onClick={() => prevDate && onDateChange(prevDate)}
        disabled={!prevDate}
        className="text-gray-400 hover:text-white disabled:text-gray-700 text-lg sm:text-xl w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center transition-colors"
        title={prevDate ? formatDate(prevDate) : 'No earlier dates'}
      >
        ‹
      </button>

      {/* Date label — click to open calendar */}
      <button
        ref={toggleRef}
        onClick={() => setCalendarOpen((o) => !o)}
        className="text-white font-semibold text-sm sm:text-lg hover:text-purple-400 transition-colors min-w-0 sm:min-w-40 max-w-[62vw] sm:max-w-none px-2 text-center truncate"
      >
        {selectedDate ? formatDate(selectedDate) : '—'}
      </button>

      {/* Next */}
      <button
        onClick={() => nextDate && onDateChange(nextDate)}
        disabled={!nextDate}
        className="text-gray-400 hover:text-white disabled:text-gray-700 text-lg sm:text-xl w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center transition-colors"
        title={nextDate ? formatDate(nextDate) : 'No later dates'}
      >
        ›
      </button>

      {/* Calendar popup */}
      {calendarOpen && (
        <div ref={popupRef} className="absolute top-full mt-2 z-50 shadow-2xl">
          <DayPicker
            mode="single"
            selected={selectedDate ? toDate(selectedDate) : undefined}
            defaultMonth={selectedDate ? toDate(selectedDate) : undefined}
            onSelect={(date) => {
              if (!date) return;
              const str = format(date, 'yyyyMMdd');
              if (dates.includes(str)) {
                onDateChange(str);
                setCalendarOpen(false);
              }
            }}
            disabled={(date) => {
              const str = format(date, 'yyyyMMdd');
              return !dates.includes(str);
            }}
            modifiers={{ hasFootage: footageDates }}
            modifiersClassNames={{ hasFootage: 'has-footage' }}
          />
        </div>
      )}
    </div>
  );
}
