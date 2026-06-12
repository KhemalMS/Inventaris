/**
 * IdleWarningModal
 * Muncul 30 detik sebelum auto-logout karena tidak ada aktivitas.
 */
export default function IdleWarningModal({ secondsLeft, onStayLoggedIn }) {
  const radius = 20;
  const circ   = 2 * Math.PI * radius;
  const total  = 30;
  const dashOffset = circ - (circ * secondsLeft) / total;
  const isUrgent = secondsLeft <= 10;

  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 9999,
      backdropFilter: 'blur(4px)',
      animation: 'fadeIn 0.2s ease'
    }}>
      <div style={{
        background: 'var(--surface-container-lowest)',
        borderRadius: 'var(--radius-xl)',
        padding: '40px 32px',
        width: '100%',
        maxWidth: '380px',
        textAlign: 'center',
        boxShadow: '0 24px 60px rgba(0,32,30,0.2)',
        animation: 'slideUp 0.2s ease'
      }}>
        {/* Countdown circle */}
        <div style={{ position: 'relative', display: 'inline-flex', marginBottom: '20px' }}>
          <svg width="80" height="80" style={{ transform: 'rotate(-90deg)' }}>
            {/* Track */}
            <circle
              cx="40" cy="40" r={radius}
              fill="none"
              stroke="var(--surface-container)"
              strokeWidth="5"
            />
            {/* Progress */}
            <circle
              cx="40" cy="40" r={radius}
              fill="none"
              stroke={isUrgent ? 'var(--error)' : 'var(--primary)'}
              strokeWidth="5"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s ease' }}
            />
          </svg>
          {/* Number in center */}
          <div style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '22px',
            fontWeight: 800,
            color: isUrgent ? 'var(--error)' : 'var(--primary)',
            transition: 'color 0.3s'
          }}>
            {secondsLeft}
          </div>
        </div>

        {/* Icon */}
        <div style={{
          width: '48px', height: '48px',
          borderRadius: '50%',
          background: isUrgent ? 'var(--error-container)' : 'rgba(0,103,99,0.08)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 16px'
        }}>
          <span className="material-symbols-outlined" style={{
            fontSize: '24px',
            color: isUrgent ? 'var(--error)' : 'var(--primary)',
            fontVariationSettings: "'FILL' 1"
          }}>
            {isUrgent ? 'warning' : 'lock_clock'}
          </span>
        </div>

        {/* Text */}
        <h3 style={{
          fontSize: '17px',
          fontWeight: 700,
          color: 'var(--on-surface)',
          marginBottom: '8px',
          letterSpacing: '-0.01em'
        }}>
          Sesi Akan Berakhir
        </h3>
        <p style={{
          fontSize: '16px',
          color: 'var(--on-surface-variant)',
          lineHeight: 1.6,
          marginBottom: '28px'
        }}>
          Anda tidak aktif selama beberapa saat.<br />
          Sesi akan otomatis berakhir dalam{' '}
          <strong style={{ color: isUrgent ? 'var(--error)' : 'var(--on-surface)' }}>
            {secondsLeft} detik
          </strong>.
        </p>

        {/* Button */}
        <button
          onClick={onStayLoggedIn}
          className="btn btn-primary"
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '16px',
            borderRadius: 'var(--radius-md)',
            justifyContent: 'center'
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>refresh</span>
          Tetap Masuk
        </button>
      </div>
    </div>
  );
}
