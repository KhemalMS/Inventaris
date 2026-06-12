import { useState, useEffect, useRef, useCallback } from 'react';

const IDLE_TIMEOUT = 3 * 60 * 1000;    // 3 menit tidak aktif → logout
const WARN_BEFORE  = 30 * 1000;         // peringatan 30 detik sebelum logout
const DEBOUNCE_MS  = 300;               // debounce activity handler agar tidak fire setiap px

// Dikurangi dari 7 → 4 listener: mousemove dicakup mousedown/click, wheel dicakup scroll
const ACTIVITY_EVENTS = [
  'mousedown', 'keydown',
  'scroll', 'touchstart',
];

/**
 * useIdleTimer
 * Mendeteksi tidak adanya aktivitas selama `IDLE_TIMEOUT` ms.
 * Menampilkan peringatan `WARN_BEFORE` ms sebelum logout.
 *
 * @param {Function} onLogout - dipanggil saat timer habis
 * @returns {{ showWarning, secondsLeft, resetTimer }}
 */
export function useIdleTimer(onLogout) {
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(30);

  const idleTimer         = useRef(null);
  const warnTimer         = useRef(null);
  const countdownInterval = useRef(null);
  const debounceTimer     = useRef(null); // debounce untuk activity handler

  const clearAllTimers = () => {
    clearTimeout(idleTimer.current);
    clearTimeout(warnTimer.current);
    clearInterval(countdownInterval.current);
  };

  const startCountdown = useCallback(() => {
    setSecondsLeft(Math.floor(WARN_BEFORE / 1000));
    countdownInterval.current = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          clearInterval(countdownInterval.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  const resetTimer = useCallback(() => {
    clearAllTimers();
    setShowWarning(false);
    setSecondsLeft(Math.floor(WARN_BEFORE / 1000));

    // Mulai timer peringatan
    warnTimer.current = setTimeout(() => {
      setShowWarning(true);
      startCountdown();

      // Timer logout setelah peringatan
      idleTimer.current = setTimeout(() => {
        clearAllTimers();
        onLogout();
      }, WARN_BEFORE);
    }, IDLE_TIMEOUT - WARN_BEFORE);
  }, [onLogout, startCountdown]);

  // Pasang event listeners dengan debounce agar tidak fire setiap pixel gerakan mouse
  useEffect(() => {
    resetTimer();

    const handleActivity = () => {
      // Debounce: skip jika sudah ada debounce timer aktif, reset ulang timer idle
      if (debounceTimer.current) return;
      debounceTimer.current = setTimeout(() => {
        debounceTimer.current = null;
        resetTimer();
      }, DEBOUNCE_MS);
    };

    ACTIVITY_EVENTS.forEach(event =>
      window.addEventListener(event, handleActivity, { passive: true })
    );

    return () => {
      clearAllTimers();
      clearTimeout(debounceTimer.current);
      ACTIVITY_EVENTS.forEach(event =>
        window.removeEventListener(event, handleActivity)
      );
    };
  }, [resetTimer]);

  return { showWarning, secondsLeft, resetTimer };
}
