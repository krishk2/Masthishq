import React, { useEffect, useRef, useState } from 'react';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let gisPromise = null;

// Load Google Identity Services once per page.
const loadGis = () => {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!gisPromise) {
        gisPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = GIS_SRC;
            script.async = true;
            script.defer = true;
            script.onload = () => resolve();
            script.onerror = () => { gisPromise = null; reject(new Error('Could not load Google sign-in.')); };
            document.head.appendChild(script);
        });
    }
    return gisPromise;
};

/**
 * Renders Google's own "Sign in with Google" button. On success it calls
 * onCredential(idToken); the server verifies the token, so no Google
 * password or client secret ever touches this app.
 */
const GoogleSignInButton = ({ clientId, onCredential, onError, text = 'signin_with' }) => {
    const ref = useRef(null);
    const callbackRef = useRef(onCredential);
    const errorRef = useRef(onError);
    const [failed, setFailed] = useState(false);

    // Google keeps the callback from initialize(); route it to the latest handlers.
    useEffect(() => {
        callbackRef.current = onCredential;
        errorRef.current = onError;
    }, [onCredential, onError]);

    useEffect(() => {
        let cancelled = false;
        loadGis()
            .then(() => {
                if (cancelled || !ref.current) return;
                window.google.accounts.id.initialize({
                    client_id: clientId,
                    callback: (response) => callbackRef.current?.(response.credential),
                    ux_mode: 'popup',
                    auto_select: false,
                    cancel_on_tap_outside: true,
                });
                ref.current.innerHTML = '';
                window.google.accounts.id.renderButton(ref.current, {
                    type: 'standard',
                    theme: 'filled_black',
                    size: 'large',
                    shape: 'pill',
                    text,
                    width: Math.min(ref.current.offsetWidth || 320, 400),
                });
            })
            .catch((e) => {
                if (cancelled) return;
                setFailed(true);
                errorRef.current?.(e.message);
            });
        return () => { cancelled = true; };
    }, [clientId, text]);

    if (failed) return null;
    return <div ref={ref} style={{ width: '100%', display: 'flex', justifyContent: 'center', minHeight: 44 }} />;
};

export default GoogleSignInButton;
