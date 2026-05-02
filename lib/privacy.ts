// Fix #5: Corrected blur/unblur logic.
// Blur state is controlled entirely through React state (setBlurState).
export function autoClearClipboard(textToCopy: string, timeoutMs: number = 30000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined') {
      reject(new Error('Not in browser context'));
      return;
    }

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(textToCopy).then(() => {
        setTimeout(() => {
          navigator.clipboard.writeText('').catch(() => {});
        }, timeoutMs);
        resolve();
      }).catch(reject);
    } else {
      // Fallback for non-secure contexts (http / older browsers)
      try {
        const textarea = document.createElement('textarea');
        textarea.value = textToCopy;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const success = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (success) {
          setTimeout(() => {
            try {
              const t2 = document.createElement('textarea');
              t2.value = '';
              t2.style.position = 'fixed';
              t2.style.opacity = '0';
              document.body.appendChild(t2);
              t2.focus();
              t2.select();
              document.execCommand('copy');
              document.body.removeChild(t2);
            } catch { /* ignore clear error */ }
          }, timeoutMs);
          resolve();
        } else {
          reject(new Error('Copy command failed'));
        }
      } catch (err) {
        reject(err);
      }
    }
  });
}

export function setupTabBlur(_elementId: string, setBlurState: (isBlurred: boolean) => void) {
  if (typeof document === 'undefined') return () => {};

  const handleVisibilityChange = () => {
    if (document.hidden) {
      setBlurState(true);
    } else {
      // Fix #5: Unblur when user returns to tab (was incorrectly re-blurring)
      setBlurState(false);
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  return () => {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}
