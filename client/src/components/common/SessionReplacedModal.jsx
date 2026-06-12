/**
 * SessionReplacedModal
 * Ditampilkan saat akun login dari device lain dan sesi ini digeser.
 */
export default function SessionReplacedModal({ onClose }) {
  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'rgba(0,0,0,0.65)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 9999,
      backdropFilter: 'blur(6px)',
      animation: 'fadeIn 0.2s ease'
    }}>
      <div style={{
        background: 'var(--surface-container-lowest)',
        borderRadius: 'var(--radius-xl)',
        padding: '40px 32px',
        width: '100%',
        maxWidth: '380px',
        textAlign: 'center',
        boxShadow: '0 24px 60px rgba(0,32,30,0.25)',
        animation: 'slideUp 0.2s ease'
      }}>
        {/* Icon */}
        <div style={{
          width: '64px', height: '64px',
          borderRadius: '50%',
          background: 'var(--error-container)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 20px'
        }}>
          <span className="material-symbols-outlined" style={{
            fontSize: '32px',
            color: 'var(--error)',
            fontVariationSettings: "'FILL' 1"
          }}>
            devices_other
          </span>
        </div>

        {/* Title */}
        <h3 style={{
          fontSize: '18px',
          fontWeight: 700,
          color: 'var(--on-surface)',
          marginBottom: '12px',
          letterSpacing: '-0.01em'
        }}>
          Sesi Berakhir
        </h3>

        {/* Message */}
        <p style={{
          fontSize: '16px',
          color: 'var(--on-surface-variant)',
          lineHeight: 1.7,
          marginBottom: '28px'
        }}>
          Akun ini telah digunakan untuk masuk dari <strong>perangkat lain</strong>.
          Satu akun hanya dapat digunakan pada satu perangkat secara bersamaan.
        </p>

        {/* Info box */}
        <div style={{
          background: 'var(--surface-container-low)',
          borderRadius: 'var(--radius-md)',
          padding: '12px 16px',
          marginBottom: '24px',
          textAlign: 'left',
          display: 'flex',
          gap: '10px',
          alignItems: 'flex-start'
        }}>
          <span className="material-symbols-outlined" style={{
            fontSize: '18px', color: 'var(--on-surface-variant)', flexShrink: 0, marginTop: '1px'
          }}>
            info
          </span>
          <p style={{ fontSize: '16px', color: 'var(--on-surface-variant)', lineHeight: 1.6, margin: 0 }}>
            Jika bukan Anda yang login, segera hubungi administrator untuk mereset password.
          </p>
        </div>

        {/* Button */}
        <button
          onClick={onClose}
          className="btn btn-primary"
          style={{
            width: '100%',
            padding: '12px',
            fontSize: '16px',
            borderRadius: 'var(--radius-md)',
            justifyContent: 'center'
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>login</span>
          Kembali ke Halaman Login
        </button>
      </div>
    </div>
  );
}
