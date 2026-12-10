import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import jsQR from 'jsqr';
import { api } from '../api.js';

export default function OrganizerCheckIn() {
  const [searchParams] = useSearchParams();
  const initialEventId = searchParams.get('eventId') || '';

  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(initialEventId);
  const [manualInput, setManualInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScannedRef = useRef({ code: '', at: 0 });

  useEffect(() => {
    api('/events/mine')
      .then((data) => {
        setEvents((data.events || []).filter((e) => e.status !== 'cancelled'));
      })
      .catch(() => {});
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const verifyPayload = useCallback(
    async ({ qrData, dryRun = false }) => {
      const trimmed = (qrData || '').trim();
      if (!trimmed) return;
      setVerifying(true);
      setResult(null);
      try {
        const res = await api('/tickets/verify', {
          method: 'POST',
          body: {
            qrData: trimmed,
            eventId: selectedEventId || undefined,
            dryRun,
          },
        });
        setResult({ ok: true, ...res });
        setHistory((prev) => [
          {
            id: `${Date.now()}-${Math.random()}`,
            ok: true,
            message: res.message,
            ticketId: res.ticket?.ticketId,
            attendeeName: res.ticket?.attendee?.name,
            eventTitle: res.ticket?.event?.title,
            time: new Date().toLocaleTimeString(),
          },
          ...prev.slice(0, 14),
        ]);
      } catch (err) {
        const existingTicket = err.details?.ticket || null;
        setResult({
          ok: false,
          message: err.message,
          ticket: existingTicket,
          status: err.status,
        });
        setHistory((prev) => [
          {
            id: `${Date.now()}-${Math.random()}`,
            ok: false,
            message: err.message,
            ticketId: existingTicket?.ticketId || trimmed.slice(0, 24),
            attendeeName: existingTicket?.attendee?.name,
            eventTitle: existingTicket?.event?.title,
            time: new Date().toLocaleTimeString(),
          },
          ...prev.slice(0, 14),
        ]);
      } finally {
        setVerifying(false);
      }
    },
    [selectedEventId]
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });

      if (code?.data) {
        const now = Date.now();
        if (
          code.data !== lastScannedRef.current.code ||
          now - lastScannedRef.current.at > 4000
        ) {
          lastScannedRef.current = { code: code.data, at: now };
          verifyPayload({ qrData: code.data, dryRun: false });
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, [verifyPayload]);

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is unavailable in this browser. Use QR image upload or manual Ticket ID lookup below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      }, 60);
    } catch {
      setCameraError(
        'Could not access camera. Allow camera permission or use QR image upload / manual Ticket ID lookup.'
      );
      stopCamera();
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code?.data) {
          verifyPayload({ qrData: code.data, dryRun: false });
        } else {
          setCameraError('No readable QR code found in the selected image.');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const submitManual = (dryRun) => (e) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    verifyPayload({ qrData: manualInput, dryRun });
  };

  return (
    <div className="dashboard">
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">ADMISSION CONTROL</p>
          <h1>QR Ticket Verification</h1>
          <p className="muted">Scan attendee QR passes with your camera or verify by Ticket ID.</p>
        </div>
        <div className="actions">
          {selectedEventId && (
            <Link to={`/organizer/events/${selectedEventId}/attendees`} className="btn secondary">
              View Attendee List
            </Link>
          )}
          <Link to="/my-events" className="btn secondary">
            My Events
          </Link>
        </div>
      </div>

      <div className="card scope-card">
        <label className="field-group">
          <span>Filter verification to event (recommended)</span>
          <select value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)}>
            <option value="">All my hosted events</option>
            {events.map((ev) => (
              <option key={ev._id} value={ev._id}>
                {ev.title} — {new Date(ev.date).toLocaleDateString()}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="checkin-grid">
        <section className="card scanner-card">
          <h2>Camera QR Scanner</h2>
          <p className="muted">Point your webcam or device camera at the attendee’s QR code.</p>

          {cameraError && <p className="error">{cameraError}</p>}

          <div className="scanner-viewport">
            {scanning ? (
              <video ref={videoRef} className="scanner-video" muted playsInline />
            ) : (
              <div className="scanner-placeholder">
                <span>📷</span>
                <p className="muted">Camera inactive</p>
              </div>
            )}
            <canvas ref={canvasRef} hidden />
          </div>

          <div className="actions">
            {!scanning ? (
              <button type="button" className="btn" onClick={startCamera}>
                Start Camera Scanner
              </button>
            ) : (
              <button type="button" className="btn danger" onClick={stopCamera}>
                Stop Camera
              </button>
            )}
            <label className="btn secondary file-btn">
              Scan QR Image
              <input type="file" accept="image/*" onChange={handleImageUpload} hidden />
            </label>
          </div>
        </section>

        <section className="card manual-card">
          <h2>Manual Ticket Lookup</h2>
          <p className="muted">
            Fallback when camera access is unavailable. Enter a Ticket ID (e.g., <code>TKT-...</code>) or verification token.
          </p>

          <form onSubmit={submitManual(false)} className="manual-form">
            <label className="field-group">
              <span>Ticket ID or verification payload</span>
              <input
                placeholder="TKT-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                required
              />
            </label>
            <div className="actions">
              <button type="submit" className="btn" disabled={verifying}>
                {verifying ? 'Verifying…' : 'Verify & Check In'}
              </button>
              <button
                type="button"
                className="btn secondary"
                disabled={verifying || !manualInput.trim()}
                onClick={submitManual(true)}
              >
                Check Validity Only
              </button>
            </div>
          </form>

          {result && (
            <div
              className={`verify-result ${result.ok ? 'verify-ok' : 'verify-fail'}`}
              role="status"
            >
              <strong>{result.ok ? '✓ ' : '✕ '}{result.message}</strong>
              {result.ticket && (
                <div className="verify-details">
                  <div>Attendee: <strong>{result.ticket.attendee?.name || '—'}</strong> ({result.ticket.attendee?.email || '—'})</div>
                  <div>Event: <strong>{result.ticket.event?.title || '—'}</strong></div>
                  <div>Ticket ID: <span className="ticket-id">{result.ticket.ticketId}</span></div>
                  <div>Status: <strong>{result.ticket.status}</strong></div>
                  {result.ticket.checkedInAt && (
                    <div>Checked in at: {new Date(result.ticket.checkedInAt).toLocaleString()}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="card history-card">
        <h2>Session Verification Log</h2>
        {history.length === 0 ? (
          <p className="muted">No tickets scanned in this session yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Ticket ID</th>
                  <th>Attendee</th>
                  <th>Event</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td>{item.time}</td>
                    <td className="ticket-id">{item.ticketId}</td>
                    <td>{item.attendeeName || '—'}</td>
                    <td>{item.eventTitle || '—'}</td>
                    <td>
                      <span className={`status ${item.ok ? 'status-upcoming' : 'status-cancelled'}`}>
                        {item.message}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
