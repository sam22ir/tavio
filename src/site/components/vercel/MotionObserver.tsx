'use client';

import { useEffect } from 'react';

/**
 * Lightweight scroll reveal observer adhering to Taste Skill motion rules:
 * - One-shot entrance (never loops or replays)
 * - Transform and opacity only
 * - Immediately activates elements above fold
 * - Graceful fallback if scripting or intersection observer is absent
 */
export function MotionObserver() {
  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>('[data-reveal]');
    if (!targets.length) return;

    if (!('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-in'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        }
      },
      {
        rootMargin: '0px 0px -8% 0px',
        threshold: 0.05,
      }
    );

    targets.forEach((el) => {
      // If already in viewport on mount, trigger reveal
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) {
        el.classList.add('is-in');
      } else {
        observer.observe(el);
      }
    });

    // Safety timeout: ensure everything visible has .is-in
    const timer = setTimeout(() => {
      targets.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight && rect.bottom > 0) {
          el.classList.add('is-in');
        }
      });
    }, 1500);

    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  return null;
}
