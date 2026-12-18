import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, Camera, Check, CheckCircle, ImagePlus, Package, RefreshCw, SwitchCamera, User, UserPlus } from 'lucide-react';
import { memoryService } from '../services/memoryService';
import { DictateButton, VoiceNoteRecorder } from './VoiceNote';
import { dictationSupported } from '../utils/dictation';
import { FACE_ADVICE, checkFaceForPhoto, checkPhotoBlob, loadFaceDetector } from '../services/faceDetector';

const LIVE_HINTS = {
    loading: 'Getting the face guide ready…',
    none: 'Looking for a face…',
    many: 'Only one person in the picture, please',
    small: 'Come a little closer',
    ok: 'Good. Take the photo now',
};

const RELATIONS = ['Son', 'Daughter', 'Wife', 'Husband', 'Grandchild', 'Brother', 'Sister', 'Friend', 'Neighbour', 'Doctor', 'Nurse'];
const MAX_PHOTO_MB = 12;

/**
 * Caregiver enrolment, photo first: take or pick a photo, then answer a few
 * quick questions (by voice if they like). Works for people and for objects.
 */
const QuickEnroll = () => {
    const [kind, setKind] = useState('person'); // 'person' | 'object'
    const [step, setStep] = useState('photo'); // 'photo' | 'details' | 'done'
    const [photo, setPhoto] = useState(null); // Blob
    const [saved, setSaved] = useState(null);
    const [people, setPeople] = useState([]);
    const [objects, setObjects] = useState([]);

    const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
    useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

    const loadList = useCallback(() => {
        memoryService.listMemories()
            .then((res) => {
                setPeople(res?.faces || []);
                setObjects(res?.objects || []);
            })
            .catch(() => {});
    }, []);
    useEffect(() => { loadList(); }, [loadList]);

    const restart = (nextKind = kind) => {
        setKind(nextKind);
        setPhoto(null);
        setSaved(null);
        setStep('photo');
    };

    const listed = kind === 'person' ? people : objects;

    return (
        <section className="qe" aria-labelledby="qe-title">
            <header className="qe-head">
                <div>
                    <h2 id="qe-title">{kind === 'person' ? 'Add someone they know' : 'Add something they use'}</h2>
                    <p>Start with a photo, then answer a couple of quick questions. You can speak instead of typing.</p>
                </div>
                <div className="qe-kind" role="radiogroup" aria-label="What are you adding?">
                    <button type="button" role="radio" aria-checked={kind === 'person'} className={kind === 'person' ? 'is-on' : ''} onClick={() => restart('person')}>
                        <User size={18} aria-hidden="true" /> A person
                    </button>
                    <button type="button" role="radio" aria-checked={kind === 'object'} className={kind === 'object' ? 'is-on' : ''} onClick={() => restart('object')}>
                        <Package size={18} aria-hidden="true" /> An object
                    </button>
                </div>
            </header>

            <ol className="qe-steps" aria-label="Progress">
                {['Photo', 'Details', 'Saved'].map((label, i) => {
                    const idx = ['photo', 'details', 'done'].indexOf(step);
                    return (
                        <li key={label} className={i < idx ? 'is-done' : i === idx ? 'is-now' : ''} aria-current={i === idx ? 'step' : undefined}>
                            <span>{i < idx ? <Check size={14} aria-hidden="true" /> : i + 1}</span>{label}
                        </li>
                    );
                })}
            </ol>

            {step === 'photo' && (
                <PhotoStep kind={kind} onPhoto={(blob) => { setPhoto(blob); setStep('details'); }} />
            )}

            {step === 'details' && photo && (
                <DetailsStep
                    kind={kind}
                    photoUrl={photoUrl}
                    photo={photo}
                    onBack={() => { setPhoto(null); setStep('photo'); }}
                    onSaved={(info) => { setSaved(info); setStep('done'); loadList(); }}
                />
            )}

            {step === 'done' && saved && (
                <div className="qe-done" role="status">
                    <div className="qe-done-photo">
                        <img src={photoUrl} alt="" />
                        <span className="qe-done-check"><CheckCircle size={30} aria-hidden="true" /></span>
                    </div>
                    <h3>{kind === 'person' ? `${saved.name} has been added` : `The ${saved.name} has been added`}</h3>
                    <p>
                        {kind === 'person'
                            ? `When ${saved.name} visits, the assistant can now tell who they are${saved.relation ? ` (${saved.relation.toLowerCase()})` : ''}.`
                            : `The assistant can now recognise the ${saved.name} and say where it is kept.`}
                    </p>
                    <div className="qe-row">
                        <button type="button" className="qe-btn qe-primary" onClick={() => restart(kind)}>
                            <UserPlus size={20} aria-hidden="true" /> Add another {kind === 'person' ? 'person' : 'object'}
                        </button>
                        <button type="button" className="qe-btn" onClick={() => restart(kind === 'person' ? 'object' : 'person')}>
                            Add {kind === 'person' ? 'an object' : 'a person'} instead
                        </button>
                    </div>
                </div>
            )}

            {listed.length > 0 && (
                <div className="qe-known">
                    <h3>{kind === 'person' ? 'People already added' : 'Objects already added'} <small>({listed.length})</small></h3>
                    <div className="snap-row" role="list">
                        {listed.map((m) => (
                            <div key={m.id} className="qe-chip" role="listitem">
                                <span className="qe-chip-av" aria-hidden="true">{(m.name || '?').charAt(0).toUpperCase()}</span>
                                <span>
                                    <strong>{m.name}</strong>
                                    <small>{kind === 'person' ? [m.relation, m.age ? `${m.age} yrs` : null].filter(Boolean).join(' · ') : (m.notes || '').slice(0, 40)}</small>
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <style>{QE_CSS}</style>
        </section>
    );
};

/* ------------------------------------------------------------------ */

const PhotoStep = ({ kind, onPhoto }) => {
    const [camera, setCamera] = useState(false);
    const [facing, setFacing] = useState('environment');
    const [error, setError] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const [checking, setChecking] = useState(false);
    const [warning, setWarning] = useState(null); // { status, blob, url }
    const [liveHint, setLiveHint] = useState(null);
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const fileRef = useRef(null);

    const stopCamera = () => {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
    };
    useEffect(() => () => stopCamera(), []);
    useEffect(() => () => { if (warning?.url) URL.revokeObjectURL(warning.url); }, [warning]);

    // Fetch the face guide as soon as someone starts adding a person.
    useEffect(() => {
        if (kind === 'person') loadFaceDetector().catch(() => {});
    }, [kind]);

    // Live guidance over the camera, about twice a second. liveHint stays null
    // while the guide loads; 'off' if it can't run (the photo is still checked).
    useEffect(() => {
        if (!camera || kind !== 'person') return undefined;
        let stopped = false;
        let timer = null;
        const tick = async () => {
            const video = videoRef.current;
            if (stopped) return;
            if (video?.videoWidth) {
                try {
                    const { status } = await checkFaceForPhoto(video);
                    if (!stopped) setLiveHint(status);
                } catch {
                    if (!stopped) setLiveHint('off');
                    return;
                }
            }
            if (!stopped) timer = setTimeout(tick, 450);
        };
        tick();
        return () => { stopped = true; clearTimeout(timer); setLiveHint(null); };
    }, [camera, kind]);
    const shownHint = camera && kind === 'person' ? (liveHint || 'loading') : null;

    // People's photos are checked for one clear face before the details step.
    const acceptPhoto = async (blob) => {
        if (kind !== 'person') { onPhoto(blob); return; }
        setChecking(true);
        const result = await checkPhotoBlob(blob);
        setChecking(false);
        if (!result || result.status === 'ok') { onPhoto(blob); return; }
        setWarning({ status: result.status, blob, url: URL.createObjectURL(blob) });
    };

    useEffect(() => {
        if (!camera) { stopCamera(); return undefined; }
        let cancelled = false;
        (async () => {
            try {
                stopCamera();
                const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } } });
                if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
                streamRef.current = stream;
                if (videoRef.current) videoRef.current.srcObject = stream;
            } catch {
                setError('The camera could not be opened. Allow camera access in the browser, or upload a photo instead.');
                setCamera(false);
            }
        })();
        return () => { cancelled = true; };
    }, [camera, facing]);

    const takeShot = () => {
        const video = videoRef.current;
        if (!video || !video.videoWidth) return;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (facing === 'user') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
        ctx.drawImage(video, 0, 0);
        canvas.toBlob((blob) => {
            if (blob) { stopCamera(); setCamera(false); acceptPhoto(blob); }
        }, 'image/jpeg', 0.92);
    };

    const acceptFile = (file) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) { setError('That file is not a photo. Please choose a JPG, PNG or WEBP picture.'); return; }
        if (file.size > MAX_PHOTO_MB * 1024 * 1024) { setError(`That photo is larger than ${MAX_PHOTO_MB} MB. Please choose a smaller one.`); return; }
        setError('');
        acceptPhoto(file);
    };

    if (checking) {
        return (
            <div className="qe-photo">
                <div className="qe-checking" role="status"><span className="qe-spin" aria-hidden="true" /> Checking the photo for a clear face…</div>
            </div>
        );
    }

    if (warning) {
        const retry = () => { setWarning(null); };
        return (
            <div className="qe-photo">
                <div className="qe-warn" role="alert">
                    <img src={warning.url} alt="The photo you chose" />
                    <div>
                        <p><AlertCircle size={20} aria-hidden="true" /> {FACE_ADVICE[warning.status]}</p>
                        <div className="qe-row">
                            <button type="button" className="qe-btn qe-primary" onClick={retry}>
                                <RefreshCw size={18} aria-hidden="true" /> Choose another photo
                            </button>
                            {warning.status !== 'none' && (
                                <button type="button" className="qe-btn" onClick={() => { const { blob } = warning; setWarning(null); onPhoto(blob); }}>
                                    {warning.status === 'many' ? 'Use it: the biggest face is them' : 'Use it anyway'}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="qe-photo">
            {error && <p className="qe-error" role="alert"><AlertCircle size={20} aria-hidden="true" /> {error}</p>}
            {camera ? (
                <div className="qe-cam">
                    <video ref={videoRef} autoPlay playsInline muted className={facing === 'user' ? 'is-mirror' : ''} />
                    {kind === 'person' && <div className={`qe-oval ${shownHint === 'ok' ? 'is-ok' : ''}`} aria-hidden="true" />}
                    {LIVE_HINTS[shownHint] && (
                        <div className={`qe-live-hint ${shownHint === 'ok' ? 'is-ok' : ''}`} role="status" aria-live="polite">{LIVE_HINTS[shownHint]}</div>
                    )}
                    <div className="qe-cam-bar">
                        <button type="button" className="qe-btn" onClick={() => setCamera(false)}>Cancel</button>
                        <button type="button" className="qe-shutter" onClick={takeShot} aria-label="Take the photo"><span /></button>
                        <button type="button" className="qe-btn" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} aria-label="Switch camera">
                            <SwitchCamera size={20} aria-hidden="true" />
                        </button>
                    </div>
                </div>
            ) : (
                <div
                    className={`qe-drop ${dragOver ? 'is-over' : ''}`}
                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => { e.preventDefault(); setDragOver(false); acceptFile(e.dataTransfer.files?.[0]); }}
                >
                    <div className="qe-drop-art" aria-hidden="true">{kind === 'person' ? <User size={46} /> : <Package size={46} />}</div>
                    <p className="qe-drop-title">
                        {kind === 'person' ? 'A clear photo of their face, looking at the camera' : 'A clear photo of the object, on a plain background'}
                    </p>
                    <div className="qe-row qe-center">
                        <button type="button" className="qe-btn qe-primary qe-big" onClick={() => { setError(''); setCamera(true); }}>
                            <Camera size={22} aria-hidden="true" /> Take a photo
                        </button>
                        <button type="button" className="qe-btn qe-big" onClick={() => fileRef.current?.click()}>
                            <ImagePlus size={22} aria-hidden="true" /> Choose from gallery
                        </button>
                    </div>
                    <p className="qe-drop-hint">or drag a photo here</p>
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { acceptFile(e.target.files?.[0]); e.target.value = ''; }} />
                </div>
            )}
        </div>
    );
};

/* ------------------------------------------------------------------ */

const appendDictation = (base, spoken) => (base ? `${base.replace(/\s+$/, '')} ${spoken}` : spoken);

const DetailsStep = ({ kind, photo, photoUrl, onBack, onSaved }) => {
    const [name, setName] = useState('');
    const [age, setAge] = useState('');
    const [relation, setRelation] = useState('');
    const [otherRelation, setOtherRelation] = useState(false);
    const [about, setAbout] = useState('');
    const [where, setWhere] = useState('');
    const [voice, setVoice] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const nameRef = useRef(null);

    // Dictation appends to whatever was typed before it started.
    const baseRef = useRef({});
    const dictate = (field, setter, current) => ({
        onText: (spoken) => {
            if (baseRef.current[field] === undefined) baseRef.current[field] = current;
            setter(appendDictation(baseRef.current[field], spoken));
        },
        onDone: () => { delete baseRef.current[field]; },
    });

    useEffect(() => { nameRef.current?.focus(); }, []);

    const save = async (e) => {
        e.preventDefault();
        setError('');
        const cleanName = name.trim().replace(/[.!?]+$/, '');
        if (!cleanName) { setError(kind === 'person' ? 'Please give their name.' : 'Please give the object a name.'); nameRef.current?.focus(); return; }
        const ageNum = age ? parseInt(age, 10) : null;
        if (age && (!ageNum || ageNum < 1 || ageNum > 120)) { setError('Please enter an age between 1 and 120, or leave it empty.'); return; }

        setBusy(true);
        try {
            if (kind === 'person') {
                await memoryService.rememberPerson({
                    name: cleanName,
                    relation: relation.trim() || 'Acquaintance',
                    age: ageNum || undefined,
                    notes: about.trim(),
                    imageBlob: photo,
                    audioBlob: voice,
                });
            } else {
                const notes = [where.trim() && `Usually kept ${where.trim().replace(/^(usually )?kept /i, '')}.`, about.trim()]
                    .filter(Boolean).join(' ');
                await memoryService.rememberObject({ name: cleanName, notes, imageBlob: photo });
            }
            onSaved({ name: cleanName, relation: relation.trim() });
        } catch (err) {
            const detail = err?.response?.data?.detail;
            setError(typeof detail === 'string' ? detail
                : err?.response ? 'It could not be saved. If it is a person, make sure one face is clearly visible.'
                    : "We couldn't reach Masthishq. Please check the internet connection.");
            setBusy(false);
        }
    };

    const canDictate = dictationSupported();

    return (
        <form className="qe-details" onSubmit={save} noValidate aria-busy={busy}>
            <div className="qe-preview">
                <img src={photoUrl} alt="The photo you chose" />
                <button type="button" className="qe-btn qe-small" onClick={onBack}><RefreshCw size={16} aria-hidden="true" /> Change photo</button>
            </div>

            <div className="qe-fields">
                {error && <p className="qe-error" role="alert"><AlertCircle size={20} aria-hidden="true" /> {error}</p>}

                <div className="qe-field">
                    <label htmlFor="qe-name">{kind === 'person' ? 'What is their name?' : 'What is it called?'}</label>
                    <div className="qe-with-mic">
                        <input id="qe-name" ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off"
                            placeholder={kind === 'person' ? 'e.g. Priya' : 'e.g. Reading glasses'} />
                        {canDictate && <DictateButton label="Say it" {...dictate('name', setName, name)} />}
                    </div>
                </div>

                {kind === 'person' ? (
                    <>
                        <div className="qe-field qe-age">
                            <label htmlFor="qe-age">How old are they? <small>(optional)</small></label>
                            <input id="qe-age" inputMode="numeric" pattern="[0-9]*" maxLength={3} value={age}
                                onChange={(e) => setAge(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 34" />
                        </div>

                        <fieldset className="qe-field">
                            <legend>Who are they to your loved one? <small>(optional)</small></legend>
                            <div className="qe-chips">
                                {RELATIONS.map((r) => (
                                    <button key={r} type="button" className={relation === r && !otherRelation ? 'is-on' : ''}
                                        aria-pressed={relation === r && !otherRelation}
                                        onClick={() => { setOtherRelation(false); setRelation(relation === r ? '' : r); }}>
                                        {r}
                                    </button>
                                ))}
                                <button type="button" className={otherRelation ? 'is-on' : ''} aria-pressed={otherRelation}
                                    onClick={() => { setOtherRelation(!otherRelation); setRelation(''); }}>Other…</button>
                            </div>
                            {otherRelation && (
                                <input className="qe-other" value={relation} onChange={(e) => setRelation(e.target.value)} placeholder="e.g. Cousin, Driver, Old classmate" aria-label="Relationship" />
                            )}
                        </fieldset>
                    </>
                ) : (
                    <div className="qe-field">
                        <label htmlFor="qe-where">Where is it usually kept?</label>
                        <div className="qe-with-mic">
                            <input id="qe-where" value={where} onChange={(e) => setWhere(e.target.value)} placeholder="e.g. on the bedside table" />
                            {canDictate && <DictateButton label="Say it" {...dictate('where', setWhere, where)} />}
                        </div>
                    </div>
                )}

                <div className="qe-field">
                    <label htmlFor="qe-about">
                        {kind === 'person' ? 'Tell us a little about them' : 'Anything else to remember about it?'} <small>(optional)</small>
                    </label>
                    <textarea id="qe-about" rows={3} value={about} onChange={(e) => setAbout(e.target.value)}
                        placeholder={kind === 'person'
                            ? 'e.g. Lives in Pune, visits every Sunday, loves old Kishore Kumar songs'
                            : 'e.g. The blue case is for reading, the brown one for outdoors'} />
                    {canDictate && (
                        <DictateButton label={kind === 'person' ? 'Describe them by voice' : 'Describe it by voice'} {...dictate('about', setAbout, about)} />
                    )}
                </div>

                {kind === 'person' && (
                    <div className="qe-field">
                        <VoiceNoteRecorder
                            label="Their own voice (optional)"
                            hint="Ask them to say hello. It plays when your loved one sees them on camera."
                            value={voice}
                            onChange={setVoice}
                            maxSeconds={30}
                        />
                    </div>
                )}

                <div className="qe-row">
                    <button type="button" className="qe-btn" onClick={onBack} disabled={busy}><ArrowLeft size={18} aria-hidden="true" /> Back</button>
                    <button type="submit" className="qe-btn qe-primary qe-big" disabled={busy}>
                        {busy ? <><RefreshCw size={20} className="qe-spin" aria-hidden="true" /> Saving…</> : <><Check size={20} aria-hidden="true" /> Save</>}
                    </button>
                </div>
            </div>
        </form>
    );
};

const QE_CSS = `
.qe { max-width: 980px; margin: 0 auto; padding: 8px 4px 40px; color: #f1f5f9; font-size: 1.05rem; }
.qe button, .qe input, .qe textarea { font: inherit; }
.qe :focus-visible { outline: 3px solid #fbbf24; outline-offset: 2px; }
.qe-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; flex-wrap: wrap; margin-bottom: 18px; }
.qe-head h2 { margin: 0 0 6px; font-size: clamp(1.6rem, 3vw, 2.2rem); font-weight: 600; }
.qe-head p { margin: 0; color: #94a3b8; max-width: 520px; }
.qe-kind { display: inline-flex; padding: 4px; border-radius: 999px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); }
.qe-kind button { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 18px; border-radius: 999px; border: 0; background: none; color: #cbd5e1; cursor: pointer; font-weight: 600; }
.qe-kind button.is-on { background: linear-gradient(90deg, #8b5cf6, #6366f1); color: #fff; box-shadow: 0 6px 18px rgba(139,92,246,0.35); }
.qe-steps { list-style: none; display: flex; gap: 10px; padding: 0; margin: 0 0 22px; }
.qe-steps li { flex: 1; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; background: rgba(255,255,255,0.03); color: #64748b; font-weight: 600; border: 1px solid transparent; transition: all .3s; }
.qe-steps li span { width: 26px; height: 26px; border-radius: 99px; display: grid; place-items: center; background: rgba(255,255,255,0.08); font-size: .85rem; }
.qe-steps li.is-now { color: #fff; border-color: rgba(167,139,250,0.5); background: rgba(139,92,246,0.12); }
.qe-steps li.is-now span { background: #8b5cf6; }
.qe-steps li.is-done { color: #6ee7b7; }
.qe-steps li.is-done span { background: #10b981; color: #022c22; }
.qe-row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
.qe-center { justify-content: center; }
.qe-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 0 18px; border-radius: 14px; cursor: pointer; font-weight: 600; color: #f1f5f9; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.14); transition: transform .15s, background .2s; }
.qe-btn:hover:not(:disabled) { background: rgba(255,255,255,0.12); }
.qe-btn:disabled { opacity: .6; cursor: default; }
.qe-primary { background: linear-gradient(90deg, #8b5cf6, #6366f1); border: 0; box-shadow: 0 8px 22px rgba(139,92,246,0.35); }
.qe-primary:hover:not(:disabled) { transform: translateY(-1px); background: linear-gradient(90deg, #9b6cff, #7376ff); }
.qe-big { min-height: 58px; padding: 0 24px; font-size: 1.1rem; }
.qe-small { min-height: 38px; padding: 0 12px; font-size: .9rem; }
.qe-error { display: flex; gap: 10px; align-items: flex-start; margin: 0 0 14px; padding: 12px 14px; border-radius: 14px; background: rgba(239,68,68,0.12); border: 1px solid rgba(248,113,113,0.45); color: #fecaca; }
.qe-drop { border: 2px dashed rgba(167,139,250,0.4); border-radius: 26px; padding: 40px 20px; text-align: center; background: radial-gradient(circle at 50% 0%, rgba(139,92,246,0.14), transparent 70%); transition: border-color .2s, background .2s; }
.qe-drop.is-over { border-color: #a78bfa; background: rgba(139,92,246,0.15); }
.qe-drop-art { width: 92px; height: 92px; margin: 0 auto 14px; border-radius: 28px; display: grid; place-items: center; color: #ddd6fe; background: rgba(139,92,246,0.18); animation: qeFloat 4s ease-in-out infinite; }
.qe-drop-title { font-size: 1.2rem; font-weight: 600; margin: 0 0 20px; }
.qe-drop-hint { color: #64748b; margin: 14px 0 0; font-size: .95rem; }
.qe-cam { position: relative; border-radius: 26px; overflow: hidden; background: #000; max-width: 640px; margin: 0 auto; aspect-ratio: 4 / 3; }
.qe-cam video { width: 100%; height: 100%; object-fit: cover; display: block; }
.qe-cam video.is-mirror { transform: scaleX(-1); }
.qe-oval { position: absolute; left: 50%; top: 46%; width: 46%; aspect-ratio: 3 / 4; transform: translate(-50%, -50%); border: 3px dashed rgba(255,255,255,0.7); border-radius: 50%; box-shadow: 0 0 0 999px rgba(0,0,0,0.25); }
.qe-oval.is-ok { border: 3px solid #34d399; }
.qe-live-hint { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); padding: 8px 16px; border-radius: 999px; background: rgba(0,0,0,0.65); color: #fff; font-weight: 600; font-size: 1rem; white-space: nowrap; }
.qe-live-hint.is-ok { background: rgba(5,150,105,0.9); }
.qe-checking { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 48px 16px; font-size: 1.1rem; color: inherit; }
.qe-spin { width: 22px; height: 22px; border-radius: 50%; border: 3px solid rgba(255,255,255,0.25); border-top-color: #a78bfa; animation: qe-spin 0.9s linear infinite; }
@keyframes qe-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .qe-spin { animation-duration: 2.5s; } }
.qe-warn { display: flex; gap: 20px; align-items: flex-start; flex-wrap: wrap; padding: 18px; border-radius: 20px; background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.4); }
.qe-warn img { width: 140px; height: 140px; object-fit: cover; border-radius: 16px; }
.qe-warn > div { flex: 1 1 240px; }
.qe-warn p { display: flex; gap: 10px; align-items: flex-start; margin: 0 0 14px; font-size: 1.05rem; line-height: 1.45; }
.qe-cam-bar { position: absolute; inset: auto 0 0 0; display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; background: linear-gradient(transparent, rgba(0,0,0,0.7)); }
.qe-shutter { width: 76px; height: 76px; border-radius: 99px; border: 4px solid #fff; background: none; padding: 5px; cursor: pointer; }
.qe-shutter span { display: block; width: 100%; height: 100%; border-radius: 99px; background: #fff; transition: transform .1s; }
.qe-shutter:active span { transform: scale(.88); }
.qe-details { display: grid; grid-template-columns: 300px 1fr; gap: 28px; align-items: start; animation: qeIn .35s ease; }
.qe-preview { position: sticky; top: 12px; display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.qe-preview img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 22px; box-shadow: 0 20px 50px rgba(0,0,0,0.4); }
.qe-fields { display: flex; flex-direction: column; gap: 20px; }
.qe-field { display: flex; flex-direction: column; gap: 8px; border: 0; padding: 0; margin: 0; min-width: 0; }
.qe-field label, .qe-field legend { font-weight: 700; font-size: 1.08rem; padding: 0; }
.qe-field small { color: #94a3b8; font-weight: 500; }
.qe-field input, .qe-field textarea { width: 100%; box-sizing: border-box; padding: 14px 16px; border-radius: 14px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.14); color: #fff; font-size: 1.1rem; }
.qe-field input:focus, .qe-field textarea:focus { border-color: #a78bfa; background: rgba(139,92,246,0.08); outline: none; }
.qe-field textarea { resize: vertical; min-height: 96px; }
.qe-age input { max-width: 140px; }
.qe-with-mic { display: flex; gap: 10px; align-items: flex-start; flex-wrap: wrap; }
.qe-with-mic input { flex: 1; min-width: 200px; }
.qe-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.qe-chips button { min-height: 42px; padding: 0 16px; border-radius: 999px; cursor: pointer; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.14); color: #e2e8f0; font-weight: 600; transition: all .15s; }
.qe-chips button:hover { border-color: #a78bfa; }
.qe-chips button.is-on { background: #8b5cf6; border-color: #8b5cf6; color: #fff; }
.qe-other { margin-top: 6px; }
.qe-done { text-align: center; padding: 34px 20px; border-radius: 26px; background: radial-gradient(circle at 50% 0%, rgba(16,185,129,0.16), transparent 70%); border: 1px solid rgba(16,185,129,0.3); animation: qeIn .35s ease; }
.qe-done-photo { position: relative; width: 150px; margin: 0 auto 16px; }
.qe-done-photo img { width: 150px; height: 150px; object-fit: cover; border-radius: 999px; border: 4px solid #10b981; }
.qe-done-check { position: absolute; right: 0; bottom: 4px; color: #10b981; background: #0f172a; border-radius: 99px; display: grid; }
.qe-done h3 { font-size: 1.7rem; margin: 0 0 8px; }
.qe-done p { color: #cbd5e1; margin: 0 auto 22px; max-width: 520px; }
.qe-done .qe-row { justify-content: center; }
.qe-known { margin-top: 34px; }
.qe-known h3 { font-size: 1.15rem; margin: 0 0 12px; font-family: var(--font-body); font-weight: 700; }
.qe-known h3 small { color: #64748b; font-weight: 500; }
.qe-chip { display: flex; align-items: center; gap: 12px; min-width: 200px; padding: 12px 16px; border-radius: 18px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); }
.qe-chip-av { width: 42px; height: 42px; border-radius: 99px; display: grid; place-items: center; font-weight: 700; background: linear-gradient(135deg, #8b5cf6, #3b82f6); }
.qe-chip strong { display: block; }
.qe-chip small { color: #94a3b8; }
.qe-spin { animation: qeSpin 1s linear infinite; }
@keyframes qeSpin { to { transform: rotate(360deg); } }
@keyframes qeIn { from { opacity: 0; transform: translateY(10px); } }
@keyframes qeFloat { 50% { transform: translateY(-6px); } }
@media (max-width: 760px) {
  .qe-details { grid-template-columns: 1fr; }
  .qe-preview { position: static; flex-direction: row; align-items: center; }
  .qe-preview img { width: 110px; }
  .qe-steps li { padding: 8px 10px; font-size: .9rem; }
}
@media (prefers-reduced-motion: reduce) { .qe-drop-art, .qe-details, .qe-done, .qe-spin { animation: none; } }
`;

export default QuickEnroll;
