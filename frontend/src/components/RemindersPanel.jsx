import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
    Bell,
    CalendarClock,
    Camera,
    ImageOff,
    Pencil,
    RefreshCw,
    Repeat,
    Trash2,
    X,
    AlertCircle,
    CheckCircle,
} from 'lucide-react';
import { reminderService } from '../services/reminderService';
import { VoiceNoteRecorder } from './VoiceNote';
import {
    browserTimezone,
    defaultNextSlot,
    describeDue,
    dueDateTimeAttr,
    fromInputs,
    nextDailyOccurrence,
    parseIso,
    toDateInput,
    toIsoWithOffset,
    toTimeInput,
} from '../utils/reminderTime';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_EXT = /\.(jpe?g|png|webp|gif)$/i;
const MAX_PHOTO_MB = 10;
const MAX_TEXT = 500;

const errorMessage = (e, fallback) => {
    const detail = e?.response?.data?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length) {
        const msgs = detail.map((d) => d?.msg).filter(Boolean).join(' ');
        if (msgs) return msgs;
    }
    if (e && !e.response) return "We couldn't reach Masthishq. Please check the internet connection and try again.";
    return fallback;
};

const checkPhoto = (file) => {
    const typeOk = file.type ? ALLOWED_TYPES.includes(file.type) : ALLOWED_EXT.test(file.name || '');
    if (!typeOk) return 'That file is not a photo we can use. Please choose a JPG, PNG, WEBP or GIF picture.';
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
        return `That photo is too large. Please choose one smaller than ${MAX_PHOTO_MB} MB.`;
    }
    return '';
};

const byDueAsc = (a, b) => {
    const da = parseIso(a.due_at)?.getTime() ?? Infinity;
    const db = parseIso(b.due_at)?.getTime() ?? Infinity;
    return da - db;
};
const byDueDesc = (a, b) => {
    const da = parseIso(a.due_at || a.created_at)?.getTime() ?? 0;
    const db = parseIso(b.due_at || b.created_at)?.getTime() ?? 0;
    return db - da;
};

/* ------------------------------------------------------------------ */
/* Form used for both "new reminder" and "edit reminder"               */
/* ------------------------------------------------------------------ */

const ReminderForm = ({ reminder = null, onSubmit, onDiscard }) => {
    const uid = useId();
    const isEdit = Boolean(reminder);

    // Starting values, worked out once.
    const [initial] = useState(() => {
        const due = parseIso(reminder?.due_at);
        const slot = due || (isEdit ? null : defaultNextSlot(new Date()));
        return {
            text: reminder?.text || '',
            repeat: reminder?.repeat === 'daily' ? 'daily' : 'none',
            date: slot ? toDateInput(slot) : '',
            time: slot ? toTimeInput(slot) : '',
        };
    });

    const [text, setText] = useState(initial.text);
    const [repeat, setRepeat] = useState(initial.repeat);
    const [dateStr, setDateStr] = useState(initial.date);
    const [timeStr, setTimeStr] = useState(initial.time);
    const [today] = useState(() => toDateInput(new Date()));

    const [imageFile, setImageFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [removeImage, setRemoveImage] = useState(false);
    const [photoError, setPhotoError] = useState('');

    const [voiceBlob, setVoiceBlob] = useState(null);
    const [removeVoice, setRemoveVoice] = useState(false);

    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const fileInputRef = useRef(null);
    const textRef = useRef(null);

    // Free the preview's memory when it changes or the form goes away.
    useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

    const existingPhoto = isEdit && reminder.image_url && !removeImage && !imageFile
        ? reminderService.resolveImageUrl(reminder.image_url)
        : null;

    const handlePhoto = (e) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // let the same file be chosen again later
        if (!file) return;
        const problem = checkPhoto(file);
        if (problem) {
            setPhotoError(problem);
            return;
        }
        setPhotoError('');
        setImageFile(file);
        setPreviewUrl(URL.createObjectURL(file));
        setRemoveImage(false);
    };

    const dropNewPhoto = () => {
        setImageFile(null);
        setPreviewUrl(null);
        setPhotoError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        const trimmed = text.trim();
        const hasVoice = Boolean(voiceBlob) || (isEdit && reminder.voice_url && !removeVoice);
        if (!trimmed && !hasVoice) {
            setError('Please write what the reminder should say, or record a voice note.');
            textRef.current?.focus();
            return;
        }

        const now = new Date();
        const timeChanged = repeat === 'daily'
            ? timeStr !== initial.time
            : dateStr !== initial.date || timeStr !== initial.time;
        const needsTime = !isEdit || timeChanged || repeat !== initial.repeat;

        let due = null;
        if (needsTime) {
            due = repeat === 'daily' ? nextDailyOccurrence(timeStr, now) : fromInputs(dateStr, timeStr);
            if (!due) {
                // Editing a reminder that never had an exact time: leaving it blank keeps it as it was.
                if (isEdit && !dateStr && !timeStr && repeat === initial.repeat) {
                    due = null;
                } else {
                    setError(repeat === 'daily' ? 'Please choose a time.' : 'Please choose a date and a time.');
                    return;
                }
            } else if (repeat === 'none' && due.getTime() <= now.getTime()) {
                setError('That time has already passed. Please choose a later time.');
                return;
            }
        }

        const values = {
            text: trimmed,
            repeat,
            dueTime: due ? toIsoWithOffset(due) : null,
            imageFile,
            removeImage: isEdit && removeImage,
            voiceBlob,
            removeVoice: isEdit && removeVoice && !voiceBlob,
        };

        if (isEdit) {
            const nothingChanged = trimmed === initial.text && !values.dueTime
                && repeat === initial.repeat && !imageFile && !values.removeImage
                && !voiceBlob && !values.removeVoice;
            if (nothingChanged) {
                onDiscard?.();
                return;
            }
            if (trimmed === initial.text) delete values.text;
        }

        setBusy(true);
        try {
            await onSubmit(values);
        } catch (err) {
            setError(errorMessage(err, 'Sorry, the reminder could not be saved. Please try again.'));
            setBusy(false);
        }
    };

    const showPreview = previewUrl || existingPhoto;

    return (
        <form className="rm-form" onSubmit={handleSubmit} noValidate aria-busy={busy}>
            {error && (
                <div className="rm-alert" role="alert">
                    <AlertCircle size={22} aria-hidden="true" />
                    <span>{error}</span>
                </div>
            )}

            <div className="rm-field">
                <label htmlFor={`${uid}-text`} className="rm-label">What should the reminder say?</label>
                <textarea
                    id={`${uid}-text`}
                    ref={textRef}
                    className="rm-input rm-textarea"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    maxLength={MAX_TEXT}
                    rows={2}
                    aria-describedby={`${uid}-text-hint`}
                    placeholder="e.g. Take your evening tablets with a glass of water"
                />
                <p id={`${uid}-text-hint`} className="rm-hint">Write it, record it in your own voice below, or both. A familiar voice is easier to follow.</p>
            </div>

            <div className="rm-field">
                <VoiceNoteRecorder
                    label="Voice note (optional)"
                    hint="It plays on their screen when the reminder goes off."
                    value={voiceBlob}
                    existingUrl={isEdit && reminder.voice_url && !removeVoice ? reminderService.resolveImageUrl(reminder.voice_url) : null}
                    onChange={(blob) => { setVoiceBlob(blob); if (blob) setRemoveVoice(false); }}
                    onRemoveExisting={() => setRemoveVoice(true)}
                />
                {isEdit && removeVoice && !voiceBlob && (
                    <p className="rm-photo-note">
                        The voice note will be removed when you press Save.{' '}
                        <button type="button" className="rm-link-btn" onClick={() => setRemoveVoice(false)}>Keep it</button>
                    </p>
                )}
            </div>

            <fieldset className="rm-field rm-fieldset">
                <legend className="rm-label">How often?</legend>
                <div className="rm-choices">
                    <label className={`rm-choice ${repeat === 'none' ? 'is-checked' : ''}`}>
                        <input
                            type="radio"
                            name={`${uid}-repeat`}
                            value="none"
                            checked={repeat === 'none'}
                            onChange={() => setRepeat('none')}
                        />
                        <CalendarClock size={20} aria-hidden="true" /> Once
                    </label>
                    <label className={`rm-choice ${repeat === 'daily' ? 'is-checked' : ''}`}>
                        <input
                            type="radio"
                            name={`${uid}-repeat`}
                            value="daily"
                            checked={repeat === 'daily'}
                            onChange={() => setRepeat('daily')}
                        />
                        <Repeat size={20} aria-hidden="true" /> Every day
                    </label>
                </div>
            </fieldset>

            <div className="rm-when">
                {repeat === 'none' && (
                    <div className="rm-field">
                        <label htmlFor={`${uid}-date`} className="rm-label">Date</label>
                        <input
                            id={`${uid}-date`}
                            type="date"
                            className="rm-input"
                            value={dateStr}
                            min={today}
                            onChange={(e) => setDateStr(e.target.value)}
                        />
                    </div>
                )}
                <div className="rm-field">
                    <label htmlFor={`${uid}-time`} className="rm-label">Time</label>
                    <input
                        id={`${uid}-time`}
                        type="time"
                        className="rm-input"
                        value={timeStr}
                        onChange={(e) => setTimeStr(e.target.value)}
                    />
                </div>
            </div>
            {isEdit && !reminder.due_at && reminder.due_time && (
                <p className="rm-hint">
                    No exact time was saved for this reminder (it was set as &ldquo;{reminder.due_time}&rdquo;).
                    Choose a date and time to fix it.
                </p>
            )}

            <div className="rm-field">
                <span className="rm-label" id={`${uid}-photo-label`}>Photo (optional)</span>
                <p className="rm-hint" id={`${uid}-photo-hint`}>
                    A picture can help, for example the tablet box. JPG, PNG, WEBP or GIF, up to {MAX_PHOTO_MB} MB.
                </p>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="rm-visually-hidden"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={handlePhoto}
                />

                {showPreview && (
                    <div className="rm-photo-preview">
                        <img src={previewUrl || existingPhoto} alt={previewUrl ? 'The photo you chose' : 'The current photo'} />
                        {previewUrl && <span className="rm-photo-note">New photo, saved when you press Save.</span>}
                    </div>
                )}
                {isEdit && removeImage && !imageFile && (
                    <p className="rm-photo-note">The photo will be removed when you press Save.</p>
                )}
                {photoError && (
                    <p className="rm-field-error" role="alert">
                        <AlertCircle size={18} aria-hidden="true" /> {photoError}
                    </p>
                )}

                <div className="rm-photo-actions" role="group" aria-labelledby={`${uid}-photo-label`}>
                    <button
                        type="button"
                        className="rm-btn rm-btn-secondary"
                        onClick={() => fileInputRef.current?.click()}
                        aria-describedby={`${uid}-photo-hint`}
                    >
                        <Camera size={20} aria-hidden="true" />
                        {showPreview ? 'Choose a different photo' : 'Add a photo'}
                    </button>
                    {previewUrl && (
                        <button type="button" className="rm-btn rm-btn-quiet" onClick={dropNewPhoto}>
                            <X size={20} aria-hidden="true" />
                            {isEdit && reminder.image_url ? 'Keep the old photo' : 'Remove this photo'}
                        </button>
                    )}
                    {existingPhoto && (
                        <button type="button" className="rm-btn rm-btn-quiet" onClick={() => setRemoveImage(true)}>
                            <ImageOff size={20} aria-hidden="true" /> Remove photo
                        </button>
                    )}
                    {isEdit && removeImage && !imageFile && (
                        <button type="button" className="rm-btn rm-btn-quiet" onClick={() => setRemoveImage(false)}>
                            Keep the photo
                        </button>
                    )}
                </div>
            </div>

            <div className="rm-form-actions">
                <button type="submit" className="rm-btn rm-btn-primary" disabled={busy}>
                    {busy ? (
                        <><RefreshCw size={20} className="rm-spin" aria-hidden="true" /> Saving…</>
                    ) : (
                        <><CheckCircle size={20} aria-hidden="true" /> {isEdit ? 'Save changes' : 'Save reminder'}</>
                    )}
                </button>
                {isEdit && (
                    <button type="button" className="rm-btn rm-btn-secondary" onClick={onDiscard} disabled={busy}>
                        Don&rsquo;t save
                    </button>
                )}
            </div>
        </form>
    );
};

/* ------------------------------------------------------------------ */
/* One reminder in the list                                            */
/* ------------------------------------------------------------------ */

const statusInfo = (reminder, now) => {
    if (reminder.status === 'cancelled') return { label: 'Cancelled', cls: 'cancelled' };
    if (reminder.status === 'notified') return { label: 'Sent', cls: 'sent' };
    const due = parseIso(reminder.due_at);
    if (due && reminder.repeat !== 'daily' && due.getTime() < now.getTime() - 60 * 1000) {
        return { label: 'Not sent yet', cls: 'late' };
    }
    return { label: 'Scheduled', cls: 'scheduled' };
};

const ReminderThumb = ({ url, text }) => {
    const [failed, setFailed] = useState(false);
    if (failed) {
        return (
            <div className="rm-thumb rm-thumb-missing" role="img" aria-label="Photo could not be loaded">
                <ImageOff size={26} aria-hidden="true" />
            </div>
        );
    }
    return (
        <a className="rm-thumb" href={url} target="_blank" rel="noopener noreferrer"
            aria-label={`Open the photo for “${text}” in a new tab`}>
            <img src={url} alt="" onError={() => setFailed(true)} />
        </a>
    );
};

const ReminderCard = ({ reminder, now, onSave, onCancelReminder }) => {
    const [mode, setMode] = useState('view'); // 'view' | 'edit' | 'confirm'
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const editBtnRef = useRef(null);
    const keepBtnRef = useRef(null);
    const refocusEditRef = useRef(false);
    const headingId = useId();

    const status = statusInfo(reminder, now);
    // Sent reminders can be edited too: giving one a new time sends it again (the server sets it back to pending).
    const canEdit = reminder.status === 'pending' || reminder.status === 'notified';
    const canCancel = reminder.status === 'pending';
    const photoUrl = reminderService.resolveImageUrl(reminder.image_url);
    const tz = browserTimezone();

    // Move focus to where the keyboard user expects it after the card changes mode.
    useEffect(() => {
        if (mode === 'confirm') keepBtnRef.current?.focus();
        if (mode === 'view' && refocusEditRef.current) {
            refocusEditRef.current = false;
            editBtnRef.current?.focus();
        }
    }, [mode]);

    const backToView = () => {
        refocusEditRef.current = true;
        setMode('view');
    };

    const handleSave = async (values) => {
        await onSave(reminder.id, values);
        setError('');
        backToView();
    };

    const confirmCancel = async () => {
        setBusy(true);
        setError('');
        try {
            await onCancelReminder(reminder.id);
        } catch (e) {
            setError(errorMessage(e, 'Sorry, the reminder could not be cancelled. Please try again.'));
            setBusy(false);
        }
    };

    return (
        <li className={`rm-card status-${status.cls}`}>
            <div className="rm-card-main">
                {photoUrl && <ReminderThumb url={photoUrl} text={reminder.text} />}
                <div className="rm-card-body">
                    <p className="rm-card-text" id={headingId}>{reminder.text}</p>
                    {reminder.voice_url && (
                        <audio
                            className="rm-card-audio"
                            controls
                            preload="none"
                            src={reminderService.resolveImageUrl(reminder.voice_url)}
                            aria-label={`Voice note for “${reminder.text}”`}
                        />
                    )}
                    {reminder.from_name && <p className="rm-card-from">From {reminder.from_name}</p>}
                    <div className="rm-card-meta">
                        <p className="rm-card-when">
                            {reminder.repeat === 'daily'
                                ? <Repeat size={18} aria-hidden="true" />
                                : <CalendarClock size={18} aria-hidden="true" />}
                            <time dateTime={dueDateTimeAttr(reminder)}>{describeDue(reminder, now)}</time>
                        </p>
                        <span className={`rm-badge ${status.cls}`}>{status.label}</span>
                        {reminder.acknowledged && <span className="rm-badge heard">Heard ✓</span>}
                    </div>
                    {reminder.timezone && reminder.timezone !== tz && (
                        <p className="rm-hint">Shown in your time. It was set in {reminder.timezone} time.</p>
                    )}
                </div>
            </div>

            {error && (
                <div className="rm-alert" role="alert">
                    <AlertCircle size={22} aria-hidden="true" />
                    <span>{error}</span>
                </div>
            )}

            {mode === 'edit' && (
                <div className="rm-card-edit">
                    <h4 className="rm-subheading">Change this reminder</h4>
                    {reminder.status === 'notified' && (
                        <p className="rm-hint rm-edit-note">
                            This reminder was already sent. Choose a new date and time to send it again.
                        </p>
                    )}
                    <ReminderForm reminder={reminder} onSubmit={handleSave} onDiscard={backToView} />
                </div>
            )}

            {mode === 'confirm' && (
                <div
                    className="rm-confirm"
                    role="group"
                    aria-labelledby={`${headingId}-confirm ${headingId}`}
                    onKeyDown={(e) => { if (e.key === 'Escape' && !busy) backToView(); }}
                >
                    <p id={`${headingId}-confirm`}>Cancel this reminder? It will not be sent.</p>
                    <div className="rm-form-actions">
                        <button type="button" className="rm-btn rm-btn-danger" onClick={confirmCancel} disabled={busy}>
                            <Trash2 size={20} aria-hidden="true" /> {busy ? 'Cancelling…' : 'Yes, cancel it'}
                        </button>
                        <button type="button" ref={keepBtnRef} className="rm-btn rm-btn-secondary" onClick={backToView} disabled={busy}>
                            No, keep it
                        </button>
                    </div>
                </div>
            )}

            {mode === 'view' && canEdit && (
                <div className="rm-card-actions">
                    <button type="button" ref={editBtnRef} className="rm-btn rm-btn-secondary" onClick={() => { setError(''); setMode('edit'); }} aria-describedby={headingId}>
                        <Pencil size={20} aria-hidden="true" /> {canCancel ? 'Edit' : 'Edit or send again'}
                    </button>
                    {canCancel && (
                        <button type="button" className="rm-btn rm-btn-quiet rm-btn-cancel" onClick={() => { setError(''); setMode('confirm'); }} aria-describedby={headingId}>
                            <Trash2 size={20} aria-hidden="true" /> Cancel reminder
                        </button>
                    )}
                </div>
            )}
        </li>
    );
};

/* ------------------------------------------------------------------ */
/* The panel                                                           */
/* ------------------------------------------------------------------ */

const RemindersPanel = () => {
    const [reminders, setReminders] = useState([]);
    const [loadState, setLoadState] = useState('loading'); // 'loading' | 'ready' | 'error'
    const [loadError, setLoadError] = useState('');
    const [notice, setNotice] = useState('');
    const [showCancelled, setShowCancelled] = useState(false);
    const [formKey, setFormKey] = useState(0);
    const [now, setNow] = useState(() => new Date());
    const listHeadingRef = useRef(null);
    const newHeadingRef = useRef(null);
    const cancelledId = useId();

    // Fetch every reminder (cancelled too) and sort them into sections here.
    const load = useCallback(() => reminderService.listReminders('all').then(
        (list) => {
            setReminders(Array.isArray(list) ? list : []);
            setLoadState('ready');
            setLoadError('');
            setNow(new Date());
        },
        (e) => {
            setLoadError(errorMessage(e, 'Sorry, we could not load the reminders.'));
            setLoadState('error');
        },
    ), []);

    useEffect(() => { load(); }, [load]);

    // Keep "Today" / "Tomorrow" labels right if the page stays open.
    useEffect(() => {
        const t = setInterval(() => setNow(new Date()), 60 * 1000);
        return () => clearInterval(t);
    }, []);

    const retry = () => {
        setLoadState('loading');
        load();
    };

    const upsert = (saved) => {
        if (!saved?.id) return;
        setReminders((prev) => {
            const exists = prev.some((r) => r.id === saved.id);
            return exists ? prev.map((r) => (r.id === saved.id ? saved : r)) : [...prev, saved];
        });
    };

    const handleCreate = async (values) => {
        setNotice('');
        const saved = await reminderService.createReminder(values);
        setNow(new Date());
        if (saved?.id) {
            upsert(saved);
        } else {
            load();
        }
        setNotice(saved ? `Reminder saved: ${describeDue(saved, new Date())}.` : 'Reminder saved.');
        setFormKey((k) => k + 1); // fresh, empty form
        newHeadingRef.current?.focus(); // keep keyboard users where they were
    };

    const handleSave = async (id, values) => {
        setNotice('');
        try {
            const saved = await reminderService.updateReminder(id, values);
            if (saved?.id) upsert(saved); else load();
            setNotice('Changes saved.');
        } catch (e) {
            if (e?.response?.status === 404) {
                load();
                setNotice('That reminder no longer exists. The list has been refreshed.');
            }
            throw e;
        }
    };

    const handleCancel = async (id) => {
        setNotice('');
        try {
            await reminderService.cancelReminder(id);
            setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, status: 'cancelled' } : r)));
            setNotice('Reminder cancelled. It will not be sent.');
        } catch (e) {
            if (e?.response?.status !== 404) throw e;
            load();
            setNotice('That reminder was already gone. The list has been refreshed.');
        }
        listHeadingRef.current?.focus();
    };

    const upcoming = reminders.filter((r) => r.status === 'pending').sort(byDueAsc);
    const past = reminders
        .filter((r) => r.status === 'notified' || (showCancelled && r.status === 'cancelled'))
        .sort(byDueDesc);
    const cancelledCount = reminders.filter((r) => r.status === 'cancelled').length;

    return (
        <div className="rm-panel">
            <header className="rm-head">
                <Bell size={28} aria-hidden="true" className="rm-head-icon" />
                <div>
                    <h2 className="rm-title">Reminders</h2>
                    <p>
                        Set a reminder, with a photo if it helps. At the time you choose, Masthishq sends it as a
                        notification to the devices in this care circle that have notifications turned on.
                    </p>
                </div>
            </header>

            <div className="rm-notice-slot" role="status" aria-live="polite">
                {notice && (
                    <div className="rm-notice">
                        <CheckCircle size={22} aria-hidden="true" />
                        <span>{notice}</span>
                        <button type="button" className="rm-icon-btn" onClick={() => setNotice('')} aria-label="Dismiss message">
                            <X size={20} aria-hidden="true" />
                        </button>
                    </div>
                )}
            </div>

            <section className="rm-section rm-card-like" aria-labelledby="rm-new-heading">
                <h3 id="rm-new-heading" className="rm-section-title" tabIndex={-1} ref={newHeadingRef}>New reminder</h3>
                <ReminderForm key={formKey} onSubmit={handleCreate} />
            </section>

            <section className="rm-section" aria-labelledby="rm-list-heading">
                <div className="rm-list-head">
                    <h3 id="rm-list-heading" className="rm-section-title" tabIndex={-1} ref={listHeadingRef}>
                        Coming up
                    </h3>
                    {loadState === 'ready' && (
                        <button type="button" className="rm-btn rm-btn-quiet" onClick={retry}>
                            <RefreshCw size={20} aria-hidden="true" /> Refresh
                        </button>
                    )}
                </div>

                {loadState === 'loading' && (
                    <p className="rm-empty" role="status">
                        <RefreshCw size={22} className="rm-spin" aria-hidden="true" /> Loading reminders…
                    </p>
                )}

                {loadState === 'error' && (
                    <div className="rm-alert" role="alert">
                        <AlertCircle size={22} aria-hidden="true" />
                        <span>{loadError}</span>
                        <button type="button" className="rm-btn rm-btn-secondary" onClick={retry}>Try again</button>
                    </div>
                )}

                {loadState === 'ready' && (
                    upcoming.length === 0 ? (
                        <p className="rm-empty">No reminders coming up. Add one above.</p>
                    ) : (
                        <ul className="rm-list">
                            {upcoming.map((r) => (
                                <ReminderCard key={r.id} reminder={r} now={now} onSave={handleSave} onCancelReminder={handleCancel} />
                            ))}
                        </ul>
                    )
                )}
            </section>

            {loadState === 'ready' && (past.length > 0 || cancelledCount > 0) && (
                <section className="rm-section" aria-labelledby="rm-past-heading">
                    <h3 id="rm-past-heading" className="rm-section-title">
                        {showCancelled ? 'Sent and cancelled' : 'Already sent'}
                    </h3>
                    {cancelledCount > 0 && (
                        <label className="rm-check" htmlFor={cancelledId}>
                            <input
                                id={cancelledId}
                                type="checkbox"
                                checked={showCancelled}
                                onChange={(e) => setShowCancelled(e.target.checked)}
                            />
                            Also show cancelled reminders ({cancelledCount})
                        </label>
                    )}
                    {past.length === 0 ? (
                        <p className="rm-empty">No reminders have been sent yet.</p>
                    ) : (
                        <ul className="rm-list">
                            {past.map((r) => (
                                <ReminderCard key={r.id} reminder={r} now={now} onSave={handleSave} onCancelReminder={handleCancel} />
                            ))}
                        </ul>
                    )}
                </section>
            )}

            <style>{`
                .rm-panel { max-width: 760px; margin: 0 auto; padding: 20px; color: #f8fafc; font-size: 1.1rem; line-height: 1.5; }
                .rm-head { display: flex; gap: 16px; align-items: flex-start; margin-bottom: 18px; }
                .rm-head-icon { color: #fbbf77; flex-shrink: 0; margin-top: 6px; }
                .rm-badge.heard { background: rgba(16,185,129,0.16); color: #6ee7b7; border-color: rgba(16,185,129,0.45); }
                .rm-card-audio { width: 100%; max-width: 360px; height: 40px; margin: 6px 0 2px; }
                .rm-card-from { margin: 2px 0 0; color: #c4b5fd; font-size: .95rem; font-weight: 600; }
                .rm-link-btn { background: none; border: 0; padding: 0; color: #c4b5fd; text-decoration: underline; cursor: pointer; font: inherit; }
                .rm-title { font-family: var(--font-display); font-weight: 500; font-size: 2.2rem; margin: 0 0 6px; line-height: 1.15; }
                .rm-head p { margin: 0; color: #cbd5e1; font-size: 1.05rem; }

                .rm-section { margin-bottom: 28px; }
                .rm-card-like { background: rgba(30, 41, 59, 0.55); border: 1px solid #334155; border-radius: 18px; padding: 22px 24px; }
                .rm-section-title { font-size: 1.35rem; font-weight: 600; margin: 0 0 16px; color: #f8fafc; }
                .rm-section-title:focus { outline: none; }
                .rm-section-title:focus-visible { outline: 3px solid #fbbf77; outline-offset: 4px; border-radius: 4px; }
                .rm-subheading { font-size: 1.15rem; margin: 0 0 12px; font-weight: 600; }
                .rm-list-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 4px; }
                .rm-list-head .rm-section-title { margin: 0 0 12px; }

                .rm-form { display: flex; flex-direction: column; gap: 18px; }
                .rm-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
                .rm-fieldset { border: none; margin: 0; padding: 0; }
                .rm-label { font-size: 1.1rem; font-weight: 600; color: #f1f5f9; padding: 0; }
                .rm-hint { margin: 0; color: #cbd5e1; font-size: 0.98rem; }
                .rm-input {
                    width: 100%; box-sizing: border-box; min-height: 54px;
                    background: #0f172a; color: #f8fafc; border: 2px solid #475569; border-radius: 12px;
                    padding: 12px 14px; font: inherit; font-size: 1.15rem; color-scheme: dark;
                }
                .rm-input::placeholder { color: #94a3b8; }
                .rm-input:hover { border-color: #64748b; }
                .rm-input:focus { border-color: #8b5cf6; outline: none; }
                .rm-input:focus-visible { outline: 3px solid #fbbf77; outline-offset: 2px; }
                .rm-textarea { resize: vertical; min-height: 84px; line-height: 1.45; }
                .rm-when { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }

                .rm-choices { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 8px; }
                .rm-choice {
                    position: relative; display: inline-flex; align-items: center; gap: 10px; min-height: 54px;
                    padding: 10px 22px; border-radius: 12px; border: 2px solid #475569; background: #0f172a;
                    color: #e2e8f0; cursor: pointer; font-weight: 600; font-size: 1.1rem;
                }
                .rm-choice input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
                .rm-choice:hover { border-color: #8b5cf6; }
                .rm-choice.is-checked { background: #8b5cf6; border-color: #8b5cf6; color: #ffffff; }
                .rm-choice:focus-within { outline: 3px solid #fbbf77; outline-offset: 2px; }

                .rm-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 52px;
                    padding: 10px 22px; border-radius: 12px; font: inherit; font-size: 1.08rem; font-weight: 600;
                    cursor: pointer; border: 2px solid transparent;
                }
                .rm-btn:focus-visible, .rm-icon-btn:focus-visible, .rm-thumb:focus-visible, .rm-check input:focus-visible {
                    outline: 3px solid #fbbf77; outline-offset: 2px;
                }
                .rm-btn:disabled { opacity: 0.6; cursor: default; }
                .rm-btn-primary { background: #8b5cf6; color: #ffffff; }
                .rm-btn-primary:hover:not(:disabled) { background: #7c3aed; }
                .rm-btn-secondary { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .rm-btn-secondary:hover:not(:disabled) { border-color: #8b5cf6; background: #273449; }
                .rm-btn-quiet { background: transparent; color: #ddd6fe; border-color: transparent; padding-left: 14px; padding-right: 14px; }
                .rm-btn-quiet:hover:not(:disabled) { background: rgba(139, 92, 246, 0.14); }
                .rm-btn-cancel { color: #fecaca; }
                .rm-btn-cancel:hover:not(:disabled) { background: rgba(239, 68, 68, 0.14); }
                .rm-btn-danger { background: #b91c1c; color: #ffffff; }
                .rm-btn-danger:hover:not(:disabled) { background: #991b1b; }
                .rm-icon-btn { margin-left: auto; background: transparent; border: none; color: inherit; cursor: pointer; min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; border-radius: 10px; }
                .rm-icon-btn:hover { background: rgba(255, 255, 255, 0.08); }

                .rm-form-actions, .rm-photo-actions, .rm-card-actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }

                .rm-photo-preview { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
                .rm-photo-preview img { max-width: min(100%, 280px); max-height: 220px; object-fit: cover; border-radius: 14px; border: 2px solid #8b5cf6; }
                .rm-photo-note { margin: 0; color: #fbbf77; font-size: 0.98rem; }
                .rm-field-error { margin: 0; color: #fecaca; display: flex; gap: 8px; align-items: flex-start; font-size: 1rem; }

                .rm-alert, .rm-notice {
                    display: flex; gap: 12px; align-items: center; flex-wrap: wrap; border-radius: 12px; padding: 12px 16px; font-size: 1.05rem;
                }
                .rm-alert { background: rgba(239, 68, 68, 0.14); border: 1px solid rgba(248, 113, 113, 0.6); color: #fee2e2; margin: 4px 0 12px; }
                .rm-alert span, .rm-notice span { flex: 1; min-width: 180px; }
                .rm-notice { background: rgba(16, 185, 129, 0.14); border: 1px solid rgba(52, 211, 153, 0.55); color: #d1fae5; margin-bottom: 18px; }
                .rm-notice-slot:empty { display: none; }

                .rm-empty { display: flex; gap: 10px; align-items: center; color: #cbd5e1; background: rgba(30, 41, 59, 0.35); border: 1px dashed #475569; border-radius: 14px; padding: 18px 20px; margin: 0; }
                .rm-check { display: flex; align-items: center; gap: 12px; min-height: 48px; cursor: pointer; color: #e2e8f0; margin-bottom: 10px; }
                .rm-check input { width: 24px; height: 24px; accent-color: #8b5cf6; flex-shrink: 0; }

                .rm-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
                .rm-card { background: rgba(30, 41, 59, 0.55); border: 1px solid #334155; border-radius: 16px; padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; }
                .rm-card.status-cancelled { opacity: 0.85; }
                .rm-card.status-cancelled .rm-card-text { text-decoration: line-through; text-decoration-color: #94a3b8; }
                .rm-card-main { display: flex; gap: 16px; align-items: flex-start; }
                .rm-card-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
                .rm-card-text { margin: 0; font-size: 1.2rem; font-weight: 600; color: #f8fafc; overflow-wrap: anywhere; }
                .rm-card-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
                .rm-card-when { margin: 0; display: flex; align-items: center; gap: 8px; color: #fbbf77; font-size: 1.08rem; font-weight: 500; }
                .rm-card-when svg { flex-shrink: 0; }
                .rm-thumb { flex-shrink: 0; width: 84px; height: 84px; border-radius: 12px; overflow: hidden; border: 2px solid #475569; display: block; background: #0f172a; }
                .rm-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
                .rm-thumb-missing { display: flex; align-items: center; justify-content: center; color: #94a3b8; }
                .rm-badge { flex-shrink: 0; font-size: 0.95rem; font-weight: 600; padding: 4px 12px; border-radius: 999px; border: 1px solid; white-space: nowrap; }
                .rm-badge.scheduled { background: rgba(139, 92, 246, 0.18); color: #ddd6fe; border-color: rgba(167, 139, 250, 0.6); }
                .rm-badge.sent { background: rgba(16, 185, 129, 0.16); color: #a7f3d0; border-color: rgba(52, 211, 153, 0.55); }
                .rm-badge.late { background: rgba(251, 191, 119, 0.16); color: #fde3c4; border-color: rgba(251, 191, 119, 0.6); }
                .rm-badge.cancelled { background: rgba(100, 116, 139, 0.2); color: #e2e8f0; border-color: #64748b; }
                .rm-edit-note { margin-bottom: 14px; }
                .rm-card-edit { border-top: 1px solid #334155; padding-top: 16px; }
                .rm-confirm { border-top: 1px solid #334155; padding-top: 14px; }
                .rm-confirm p { margin: 0 0 12px; font-weight: 600; font-size: 1.12rem; }

                .rm-visually-hidden { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

                @media (prefers-reduced-motion: no-preference) {
                    .rm-spin { animation: rm-spin 1s linear infinite; }
                    .rm-btn, .rm-choice, .rm-input { transition: background-color 0.15s, border-color 0.15s; }
                }
                @keyframes rm-spin { to { transform: rotate(360deg); } }

                @media (max-width: 640px) {
                    .rm-panel { padding: 12px 14px; }
                    .rm-title { font-size: 1.85rem; }
                    .rm-head-icon { display: none; }
                    .rm-card-like { padding: 18px 16px; }
                    .rm-choices { display: grid; grid-template-columns: 1fr 1fr; }
                    .rm-choice { justify-content: center; padding: 10px 12px; }
                    .rm-form-actions .rm-btn, .rm-photo-actions .rm-btn, .rm-card-actions .rm-btn { flex: 1 1 100%; }
                    .rm-card { padding: 14px; }
                    .rm-card-main { gap: 12px; }
                    .rm-thumb { width: 68px; height: 68px; }
                }
            `}</style>
        </div>
    );
};

export default RemindersPanel;
