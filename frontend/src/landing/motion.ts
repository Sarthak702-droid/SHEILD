import {useLayoutEffect, type RefObject} from 'react';
import gsap from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

/* Prepare every path in a drawn icon group so it starts invisible (full dash offset).
   Sketch paths carry pathLength="1", so no getTotalLength() measurement (and no layout) is needed.
   gsap.set records inside the active context, so ctx.revert() clears it. */
function prime(group: Element) {
  const paths = group.querySelectorAll<SVGPathElement>('path');
  gsap.set(paths, {strokeDasharray: 1, strokeDashoffset: 1});
  return paths;
}

function draw(paths: NodeListOf<SVGPathElement> | SVGPathElement[], vars: gsap.TweenVars = {}) {
  return gsap.to(paths, {strokeDashoffset: 0, ease: 'power1.inOut', duration: 0.9, stagger: 0.03, ...vars});
}

export function useLandingMotion(scope: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = scope.current;
    if (!root) return;
    const mm = gsap.matchMedia();

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const lenis = new Lenis({lerp: 0.11, wheelMultiplier: 1, smoothWheel: true});
      lenis.on('scroll', ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      // Anchor links scroll through Lenis so the easing matches wheel scrolling.
      const onAnchor = (e: MouseEvent) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
        if (!a) return;
        const href = a.getAttribute('href') ?? '';
        const id = href.slice(1);
        if (!id) return;
        const target = document.getElementById(id);
        if (!target) return;
        e.preventDefault();
        lenis.scrollTo(target, {offset: -72, duration: 1.1});
        history.pushState(null, '', href);
        // Native fragment navigation moves the focus start point; replicate it for the skip link and nav.
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({preventScroll: true});
      };
      root.addEventListener('click', onAnchor);

      const ctx = gsap.context(() => {
        const ease = 'power3.out';

        // Hero: eyebrow, headline words, lede, actions, proof strip, then the dossier settles in.
        gsap
          .timeline({defaults: {ease}})
          .from('.hero-eyebrow', {y: 10, opacity: 0.15, duration: 0.4})
          .from('.hero-title .word', {y: '110%', opacity: 0.15, duration: 0.7, stagger: 0.045})
          .from('.hero-lede', {y: 12, opacity: 0.15, duration: 0.5}, '-=0.45')
          .from('.hero-actions > *', {y: 10, opacity: 0.15, duration: 0.4, stagger: 0.06}, '-=0.35')
          .from('.hero-proof li', {y: 8, opacity: 0.15, duration: 0.35, stagger: 0.05}, '-=0.25')
          .from('.hero-dossier', {y: 24, autoAlpha: 0, duration: 0.8}, '-=0.5');

        // Header flips from dark to light once the hero scrolls away.
        ScrollTrigger.create({
          trigger: '.hero',
          start: 'bottom 72px',
          onEnter: () => root.classList.add('past-hero'),
          onLeaveBack: () => root.classList.remove('past-hero'),
        });

        // Header: reading-progress line and the dot under the section currently in view.
        gsap.to('.site-progress', {scaleX: 1, ease: 'none', scrollTrigger: {trigger: root, start: 'top top', end: 'bottom bottom', scrub: 0.3}});
        root.querySelectorAll<HTMLAnchorElement>('.site-nav a[data-section]').forEach((a) => {
          const section = document.getElementById(a.dataset.section!);
          if (!section) return;
          ScrollTrigger.create({
            trigger: section,
            start: 'top 45%',
            end: 'bottom 45%',
            onToggle: (st) => (st.isActive ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')),
          });
        });

        // Section reveals.
        // Opacity only (not visibility) so hidden headings stay in the accessibility tree.
        gsap.set('[data-reveal]', {y: 26, opacity: 0});
        ScrollTrigger.batch('[data-reveal]', {
          start: 'top 88%',
          once: true,
          onEnter: (items) => gsap.to(items, {y: 0, opacity: 1, ease, duration: 0.7, stagger: 0.08, overwrite: true}),
        });

        // Spot sketches draw when they enter.
        gsap.utils.toArray<SVGGElement>('[data-draw^="icon-"]').forEach((g) => {
          const paths = prime(g);
          ScrollTrigger.create({
            trigger: g,
            start: 'top 88%',
            once: true,
            onEnter: () => draw(paths, {duration: 0.7, stagger: 0.08}),
          });
        });

        // Counters.
        gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
          const value = Number(el.dataset.count);
          const obj = {v: 0};
          ScrollTrigger.create({
            trigger: el,
            start: 'top 90%',
            once: true,
            onEnter: () =>
              gsap.to(obj, {v: value, duration: 1.2, ease: 'power2.out', onUpdate: () => (el.textContent = String(Math.round(obj.v)))}),
          });
        });

        // Journey connector draws with scroll.
        const connector = root.querySelector<SVGPathElement>('.journey-line path');
        if (connector) {
          const length = connector.getTotalLength();
          gsap.set(connector, {strokeDasharray: length, strokeDashoffset: length});
          gsap.to(connector, {strokeDashoffset: 0, ease: 'none', scrollTrigger: {trigger: '.journey', start: 'top 75%', end: 'bottom 75%', scrub: 0.5}});
        }

        // Gentle parallax on floating frames.
        gsap.utils.toArray<HTMLElement>('[data-parallax]').forEach((el) => {
          gsap.to(el, {y: () => -Number(el.dataset.parallax || 24), ease: 'none', scrollTrigger: {trigger: el, start: 'top bottom', end: 'bottom top', scrub: true}});
        });
      }, root);

      return () => {
        ctx.revert();
        root.removeEventListener('click', onAnchor);
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    });

    mm.add('(prefers-reduced-motion: reduce)', () => {
      // Everything fully drawn and visible; counters show final values.
      root.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => (el.textContent = el.dataset.count || ''));
      const progress = root.querySelector<HTMLElement>('.site-progress');
      const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('.site-nav a[data-section]'));
      const onScroll = () => {
        root.classList.toggle('past-hero', window.scrollY > (root.querySelector('.hero')?.clientHeight || 600) - 72);
        const max = document.documentElement.scrollHeight - innerHeight;
        if (progress) progress.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
        const mid = innerHeight * 0.45;
        links.forEach((a) => {
          const r = document.getElementById(a.dataset.section!)?.getBoundingClientRect();
          const active = !!r && r.top <= mid && r.bottom > mid;
          if (active) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      };
      addEventListener('scroll', onScroll, {passive: true});
      onScroll();
      return () => {
        removeEventListener('scroll', onScroll);
        if (progress) progress.style.transform = '';
        links.forEach((a) => a.removeAttribute('aria-current'));
      };
    });

    return () => mm.revert();
  }, [scope]);
}
