import { useState } from 'react';

/**
 * يقرأ توكن الرابط من الجزء # (لا يصل إلى الخادم ولا يظهر في Referer) ثم يمسحه من شريط العنوان.
 * Reads the one-time token from the URL fragment, then clears it from the address bar.
 */
export const readHashToken = (): string | null => {
  const m = /(?:^#|&)token=([A-Za-z0-9_-]{20,100})(?:&|$)/.exec(window.location.hash);
  return m ? m[1]! : null;
};

export const useHashToken = (): string | null => {
  const [token] = useState(() => {
    const value = readHashToken();
    if (value) window.history.replaceState(window.history.state, '', window.location.pathname);
    return value;
  });
  return token;
};
