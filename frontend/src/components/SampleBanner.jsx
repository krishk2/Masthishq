import React from 'react';
import { ArrowLeftRight, Sparkles, UserPlus } from 'lucide-react';

const clearsAt = (iso) => {
    const when = new Date(iso);
    if (Number.isNaN(when.getTime())) return '';
    const sameDay = when.toDateString() === new Date().toDateString();
    const time = when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return sameDay ? `today at ${time}` : `tomorrow at ${time}`;
};

/**
 * Shown while someone explores the sample family: whose view this is, when the
 * sample is cleared, and a one-tap switch to the other side of the family.
 */
const SampleBanner = ({ sample, role, onSwitch, onCreateAccount }) => {
    if (!sample) return null;
    const other = role === 'caregiver' ? 'patient' : 'caregiver';
    return (
        <div className="sb" role="region" aria-label="Sample family">
            <span className="sb-tag"><Sparkles size={15} aria-hidden="true" /> Sample family</span>
            <span className="sb-text">
                You are {role === 'caregiver' ? 'Priya, the caregiver' : 'Asha, who the app helps'}.
                Everything here is made up and is cleared {clearsAt(sample.expires_at)}.
            </span>
            <span className="sb-actions">
                <button type="button" className="sb-btn" onClick={() => onSwitch(other)}>
                    <ArrowLeftRight size={16} aria-hidden="true" />
                    {other === 'caregiver' ? "See Priya's view (caregiver)" : "See Asha's view"}
                </button>
                <button type="button" className="sb-btn sb-primary" onClick={onCreateAccount}>
                    <UserPlus size={16} aria-hidden="true" /> Create my own account
                </button>
            </span>
            <style>{`
                .sb { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 10px 18px;
                      background: linear-gradient(90deg, rgba(251,191,119,0.16), rgba(139,92,246,0.14));
                      border-bottom: 1px solid rgba(251,191,119,0.35); color: #f4f4f5; font-size: 0.95rem; }
                .sb-tag { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: #fbbf77; }
                .sb-text { flex: 1 1 280px; color: #e4e4e7; }
                .sb-actions { display: flex; flex-wrap: wrap; gap: 8px; }
                .sb-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 8px 14px;
                          border-radius: 10px; border: 1px solid rgba(255,255,255,0.25); background: rgba(0,0,0,0.25);
                          color: #fff; font-weight: 600; font-size: 0.92rem; cursor: pointer; }
                .sb-btn:hover { background: rgba(255,255,255,0.08); }
                .sb-btn:focus-visible { outline: 2px solid #fbbf77; outline-offset: 2px; }
                .sb-primary { background: #7c3aed; border-color: #7c3aed; }
                .sb-primary:hover { background: #6d28d9; }
                @media (max-width: 640px) { .sb-actions { width: 100%; } .sb-btn { flex: 1 1 auto; justify-content: center; } }
            `}</style>
        </div>
    );
};

export default SampleBanner;
