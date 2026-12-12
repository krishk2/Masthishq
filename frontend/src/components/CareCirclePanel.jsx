import React, { useEffect, useState } from 'react';
import { Copy, Check, Users, LogOut, RefreshCw, KeyRound } from 'lucide-react';
import { authService } from '../services/authService';

/**
 * A care circle is the private group whose memories, reminders, tasks and
 * quiz results an account can see. Everyone starts in their own circle; a
 * caregiver joins a patient's circle by entering the patient's care code.
 */
const CareCirclePanel = ({ compact = false, onChanged }) => {
    const [circle, setCircle] = useState(null);
    const [error, setError] = useState('');
    const [code, setCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(false);

    const load = async () => {
        try {
            setCircle(await authService.getCircle());
            setError('');
        } catch (e) {
            setError(e.response?.data?.detail || 'Could not load your care circle.');
        }
    };

    useEffect(() => { load(); }, []);

    const run = async (action) => {
        setBusy(true);
        setError('');
        try {
            const next = await action();
            setCircle(next);
            setCode('');
            onChanged?.(next);
        } catch (e) {
            setError(e.response?.data?.detail || 'Something went wrong. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const copyCode = async () => {
        try {
            await navigator.clipboard.writeText(circle.care_code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch { /* clipboard blocked: the code is still visible */ }
    };

    const handleJoin = (e) => {
        e.preventDefault();
        if (!code.trim()) return;
        run(() => authService.joinCircle(code));
    };

    const handleLeave = () => {
        if (!confirm('Leave this care circle? You will go back to your own private circle and stop seeing its memories.')) return;
        run(() => authService.leaveCircle());
    };

    const handleRotate = () => {
        if (!confirm('Make a new care code? The current code stops working; people already in the circle stay in it.')) return;
        run(() => authService.rotateCareCode());
    };

    return (
        <div className={`circle-panel ${compact ? 'compact' : ''}`}>
            <div className="circle-head">
                <Users size={22} />
                <div>
                    <h2>Care Circle</h2>
                    <p>Only people in this circle can see its faces, objects, reminders, tasks and quiz results.</p>
                </div>
            </div>

            {error && <div className="circle-error">{error}</div>}

            {circle && (
                <>
                    <section className="circle-card">
                        <h3>Care code</h3>
                        <div className="code-row">
                            <span className="care-code">{circle.care_code}</span>
                            <button type="button" className="icon-btn" onClick={copyCode} title="Copy care code">
                                {copied ? <Check size={18} /> : <Copy size={18} />}
                            </button>
                        </div>
                        <p className="hint">Share it only with family and caregivers you trust. Anyone with this code can join.</p>
                        <button type="button" className="link-btn" onClick={handleRotate} disabled={busy}>
                            <RefreshCw size={14} /> Make a new code
                        </button>
                    </section>

                    <section className="circle-card">
                        <h3>Members</h3>
                        <ul className="member-list">
                            {circle.members.map((m, i) => (
                                <li key={i}>
                                    <span>{m.name}{m.is_you ? ' (you)' : ''}</span>
                                    <span className={`role-tag ${m.role}`}>{m.role}</span>
                                </li>
                            ))}
                        </ul>
                        {!circle.is_home_circle && (
                            <button type="button" className="leave-btn" onClick={handleLeave} disabled={busy}>
                                <LogOut size={16} /> Leave this circle
                            </button>
                        )}
                    </section>

                    <section className="circle-card">
                        <h3>Join another circle</h3>
                        <p className="hint">Caring for someone? Enter the care code from their Masthishq account.</p>
                        <form className="join-row" onSubmit={handleJoin}>
                            <KeyRound size={18} className="join-icon" />
                            <input
                                value={code}
                                onChange={(e) => setCode(e.target.value.toUpperCase())}
                                placeholder="e.g. 7KQ2MXPA"
                                maxLength={32}
                                autoComplete="off"
                                spellCheck={false}
                            />
                            <button type="submit" disabled={busy || !code.trim()}>Join</button>
                        </form>
                    </section>
                </>
            )}

            <style>{`
                .circle-panel { max-width: 640px; margin: 0 auto; padding: 20px; color: #f8fafc; }
                .circle-panel.compact { padding: 0; }
                .circle-head { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 20px; color: #a78bfa; }
                .circle-head h2 { margin: 0 0 4px; font-size: 1.4rem; color: #f8fafc; }
                .circle-head p { margin: 0; color: #94a3b8; font-size: 0.92rem; line-height: 1.45; }
                .circle-error { background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.4); color: #fecaca; padding: 10px 14px; border-radius: 10px; margin-bottom: 16px; font-size: 0.9rem; }
                .circle-card { background: rgba(30, 41, 59, 0.5); border: 1px solid #334155; border-radius: 16px; padding: 18px 20px; margin-bottom: 16px; }
                .circle-card h3 { margin: 0 0 12px; font-size: 0.8rem; letter-spacing: 0.08em; text-transform: uppercase; color: #94a3b8; }
                .code-row { display: flex; align-items: center; gap: 12px; }
                .care-code { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 1.8rem; letter-spacing: 0.18em; font-weight: 700; color: #f8fafc; }
                .icon-btn { background: #1e293b; border: 1px solid #334155; color: #cbd5e1; border-radius: 10px; padding: 8px; cursor: pointer; display: flex; }
                .icon-btn:hover { border-color: #8b5cf6; color: #f8fafc; }
                .hint { color: #94a3b8; font-size: 0.85rem; margin: 10px 0 0; line-height: 1.4; }
                .link-btn { margin-top: 12px; background: none; border: none; color: #a78bfa; display: inline-flex; gap: 6px; align-items: center; cursor: pointer; padding: 0; font-size: 0.85rem; }
                .member-list { list-style: none; margin: 0; padding: 0; }
                .member-list li { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #1e293b; }
                .member-list li:last-child { border-bottom: none; }
                .role-tag { font-size: 0.75rem; padding: 3px 10px; border-radius: 999px; background: #1e293b; color: #cbd5e1; text-transform: capitalize; }
                .role-tag.patient { color: #fcd34d; }
                .role-tag.caregiver { color: #c4b5fd; }
                .leave-btn { margin-top: 14px; display: inline-flex; gap: 8px; align-items: center; background: transparent; border: 1px solid #475569; color: #e2e8f0; border-radius: 10px; padding: 8px 14px; cursor: pointer; }
                .leave-btn:hover { border-color: #ef4444; color: #fecaca; }
                .join-row { display: flex; align-items: center; gap: 10px; margin-top: 12px; background: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 6px 6px 6px 12px; }
                .join-icon { color: #64748b; flex-shrink: 0; }
                .join-row input { flex: 1; min-width: 0; background: transparent; border: none; outline: none; color: #f8fafc; font-family: ui-monospace, monospace; letter-spacing: 0.12em; font-size: 1rem; }
                .join-row button { background: #8b5cf6; color: white; border: none; border-radius: 8px; padding: 8px 18px; cursor: pointer; font-weight: 600; }
                .join-row button:disabled { opacity: 0.5; cursor: default; }
                button:disabled { cursor: default; }
            `}</style>
        </div>
    );
};

export default CareCirclePanel;
