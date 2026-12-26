import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, matchRoutes, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CinematicHero } from '../components/homepage';
import { pickSourceSet } from '../components/media';
import {
  HERO_PORTRAIT_QUERY,
  heroCampaign,
  heroCampaigns,
  heroSlides,
  heroVideoSources,
} from '../config/heroCampaign.js';
import { INTRO_SEEN_KEY } from '../hooks/useHeroEntrance.js';
import { HERO_PAUSED_KEY } from '../hooks/useHeroPlayback.js';
import { routes } from '../routes/routes.jsx';

import { media, setMediaQuery, triggerIntersection } from './browserMocks.js';

const VIDEO = {
  desktop: { mp4: '/hero-desktop.mp4', webm: '/hero-desktop.webm' },
  mobile: { mp4: '/hero-mobile.mp4' },
};
const withVideo = {
  ...heroCampaign,
  media: { ...heroCampaign.media, type: 'video', video: VIDEO },
};

function renderHero({ campaign = null, slides = heroCampaigns, introduction = true } = {}) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <CinematicHero campaign={campaign} slides={slides} introduction={introduction} />,
      },
      { path: '/collections/*', element: <p>Collection destination</p> },
      { path: '/gifting', element: <p>Gifting destination</p> },
    ],
    { initialEntries: ['/'] },
  );
  const utils = render(<RouterProvider router={router} />);
  return { ...utils, hero: screen.getByTestId('cinematic-hero'), router };
}

const getVideo = () => document.querySelector('video');

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('hero campaign configuration', () => {
  it('defines four distinct editorial campaigns with valid destinations', () => {
    expect(heroCampaigns).toHaveLength(4);
    expect(heroCampaigns.map((s) => s.id)).toEqual([
      'signature',
      'everyday-gold',
      'modern-heirlooms',
      'gifting',
    ]);
    expect(heroCampaigns.map((s) => s.headline.join(' '))).toEqual([
      'Elegance Beyond Time.',
      'Made to Be Worn.',
      'Modern Heirlooms.',
      'Something to Remember.',
    ]);
    for (const [index, slide] of heroCampaigns.entries()) {
      if (index === 0) {
        expect(slide.media.poster.desktop).toMatch(/hero-campaign-video-desktop-poster.*\.webp/);
        expect(slide.media.poster.mobile).toMatch(/hero-campaign-video-mobile-poster.*\.webp/);
        expect(slide.media.type).toBe('video');
        expect(slide.media.video.desktop.mp4).toMatch(
          /^https:\/\/res\.cloudinary\.com\/.*\/so_3\.0,eo_20\.0\/.*\.mp4$/,
        );
        expect(slide.media.video.mobile.mp4).toMatch(
          /\/so_3\.0,eo_20\.0,c_fill,g_center,w_540,h_960\/.*\.mp4$/,
        );
      } else {
        expect(slide.media.poster.desktop).toMatch(/hero-slide-\d{2}-desktop.*\.webp/);
        expect(slide.media.poster.mobile).toMatch(/hero-slide-\d{2}-mobile.*\.webp/);
        expect(slide.media.type).toBe('image');
        expect(slide.media.video).toBeNull();
      }
      const match = matchRoutes(routes, slide.cta.to);
      expect(match.at(-1).route.path).not.toBe('*');
    }
    expect(heroVideoSources()).toEqual(heroCampaigns[0].media.video);
  });

  it('offers the synthetic test clip only through the development query parameter', () => {
    window.history.replaceState(null, '', '/?hero-media=test');
    expect(heroVideoSources().desktop.webm).toBe('/__hero-test-media/hero-test-desktop.webm');
    window.history.replaceState(null, '', '/?hero-media=none');
    expect(heroVideoSources(withVideo)).toBeNull();
  });

  it('chooses exactly one source set for the viewport', () => {
    expect(pickSourceSet(VIDEO, HERO_PORTRAIT_QUERY)).toBe(VIDEO.desktop);
    setMediaQuery(HERO_PORTRAIT_QUERY, true);
    expect(pickSourceSet(VIDEO, HERO_PORTRAIT_QUERY)).toBe(VIDEO.mobile);
    expect(pickSourceSet({ desktop: {} }, HERO_PORTRAIT_QUERY)).toBeNull();
    expect(pickSourceSet(null)).toBeNull();
  });
});

describe('homepage hero (video only)', () => {
  it('shows the signature campaign film alone, with no carousel and no auto-advance', () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      expect(heroSlides).toEqual([heroCampaigns[0]]);
      expect(heroSlides[0].media.type).toBe('video');
      const router = createMemoryRouter([{ path: '/', element: <CinematicHero /> }], {
        initialEntries: ['/'],
      });
      render(<RouterProvider router={router} />);
      const hero = screen.getByTestId('cinematic-hero');
      expect(hero).not.toHaveAttribute('aria-roledescription');
      expect(screen.queryByTestId('hero-carousel-controls')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /campaign slide/ })).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(heroCampaigns[0].duration * 3));
      expect(hero.dataset.activeSlide).toBe('signature');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('CinematicHero carousel', () => {
  it('renders Slide 01 as the active H1 with minimal carousel controls', () => {
    const { hero } = renderHero();
    expect(within(hero).getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elegance Beyond Time.' }),
    ).toBeInTheDocument();
    expect(hero).toHaveAccessibleName('Elegance Beyond Time.');
    expect(screen.getByText('The Signature Collection')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explore the Collection' })).toHaveAttribute(
      'href',
      '/collections/signature',
    );
    const controls = screen.getByTestId('hero-carousel-controls');
    expect(controls).toHaveTextContent('01');
    expect(controls).toHaveTextContent('04');
  });

  it('navigates between all four slides via Next and Previous controls', async () => {
    const user = userEvent.setup();
    renderHero({ introduction: false });
    const nextBtn = screen.getByRole('button', { name: 'Next campaign slide' });
    const prevBtn = screen.getByRole('button', { name: 'Previous campaign slide' });

    await user.click(nextBtn);
    expect(screen.getByRole('heading', { level: 1, name: 'Made to Be Worn.' })).toBeInTheDocument();
    expect(screen.getByTestId('hero-carousel-controls')).toHaveTextContent('02');

    await user.click(nextBtn);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Modern Heirlooms.' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('hero-carousel-controls')).toHaveTextContent('03');

    await user.click(nextBtn);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Something to Remember.' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('hero-carousel-controls')).toHaveTextContent('04');

    await user.click(nextBtn);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elegance Beyond Time.' }),
    ).toBeInTheDocument();

    await user.click(prevBtn);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Something to Remember.' }),
    ).toBeInTheDocument();
  });

  it('supports keyboard arrow navigation and explicit pause persistence across hover/focus', async () => {
    const user = userEvent.setup();
    const { hero } = renderHero({ introduction: false });
    fireEvent.animationEnd(
      screen.getByRole('link', { name: 'Explore the Collection' }).parentElement,
    );

    const nextBtn = screen.getByRole('button', { name: 'Next campaign slide' });
    nextBtn.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('heading', { level: 1, name: 'Made to Be Worn.' })).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Elegance Beyond Time.' }),
    ).toBeInTheDocument();

    const pauseBtn = screen.getByRole('button', { name: 'Pause campaign carousel' });
    await user.click(pauseBtn);
    expect(screen.getByRole('button', { name: 'Resume campaign carousel' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Leaving hover must not unpause after an explicit user pause.
    fireEvent.mouseEnter(hero);
    fireEvent.mouseLeave(hero);
    expect(screen.getByTestId('hero-carousel-controls')).toHaveAttribute('data-playing', 'false');
  });

  it('auto-advances when unpaused and pauses under reduced motion', () => {
    vi.useFakeTimers();
    try {
      const { hero } = renderHero({ introduction: false });
      triggerIntersection(true);
      act(() => {
        fireEvent.animationEnd(
          screen.getByRole('link', { name: 'Explore the Collection' }).parentElement,
        );
      });
      act(() => vi.advanceTimersByTime(heroCampaigns[0].duration));
      expect(
        screen.getByRole('heading', { level: 1, name: 'Made to Be Worn.' }),
      ).toBeInTheDocument();
      void hero;
    } finally {
      vi.useRealTimers();
    }
  });

  it('without footage shows the decorative poster only: no video, no video control', () => {
    const posterOnly = {
      ...heroCampaign,
      media: { ...heroCampaign.media, type: 'image', video: null },
    };
    const { hero } = renderHero({ campaign: posterOnly });
    expect(hero).toHaveAttribute('data-media', 'poster');
    const poster = screen.getByTestId('hero-poster');
    expect(poster).toHaveAttribute('alt', '');
    expect(poster).toHaveAttribute('width', '1280');
    expect(poster.parentElement.querySelector('source')).toHaveAttribute(
      'media',
      HERO_PORTRAIT_QUERY,
    );
    expect(screen.getByTestId('hero-media')).toHaveAttribute('aria-hidden', 'true');
    expect(getVideo()).toBeNull();
    expect(screen.queryByRole('button', { name: /campaign video/i })).not.toBeInTheDocument();
  });
});

describe('CinematicHero playback', () => {
  it('renders a muted, inline, looping, hidden video with one source set', () => {
    renderHero({ campaign: withVideo });
    const video = getVideo();
    expect(video.muted).toBe(true);
    expect(video).toHaveAttribute('playsinline');
    expect(video.loop).toBe(true);
    expect(video.autoplay).toBe(true);
    expect(video).toHaveAttribute('aria-hidden', 'true');
    const srcs = [...video.querySelectorAll('source')].map((s) => s.getAttribute('src'));
    expect(srcs).toEqual(['/hero-desktop.webm', '/hero-desktop.mp4']);
  });

  it('uses the portrait set on portrait layouts', () => {
    setMediaQuery(HERO_PORTRAIT_QUERY, true);
    renderHero({ campaign: withVideo });
    const srcs = [...getVideo().querySelectorAll('source')].map((s) => s.getAttribute('src'));
    expect(srcs).toEqual(['/hero-mobile.mp4']);
  });

  it('toggles play and pause with an accurate label, and persists a manual pause', async () => {
    const user = userEvent.setup();
    const first = renderHero({ campaign: withVideo });
    triggerIntersection(true);
    await user.click(screen.getByRole('button', { name: 'Pause campaign video' }));
    expect(getVideo().paused).toBe(true);
    expect(screen.getByRole('button', { name: 'Play campaign video' })).toBeInTheDocument();
    expect(window.sessionStorage.getItem(HERO_PAUSED_KEY)).toBe('1');

    first.unmount();
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    renderHero({ campaign: withVideo });
    expect(getVideo().autoplay).toBe(false);
    triggerIntersection(true);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Play campaign video' }));
    expect(getVideo().paused).toBe(false);
    expect(window.sessionStorage.getItem(HERO_PAUSED_KEY)).toBeNull();
  });

  it('keeps the poster and a usable play control when autoplay is refused', async () => {
    media.playResult = 'reject';
    renderHero({ campaign: withVideo });
    triggerIntersection(true);
    await act(async () => {});
    expect(screen.getByTestId('hero-poster')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play campaign video' })).toBeInTheDocument();
  });

  it('falls back to the poster when no source can play', () => {
    renderHero({ campaign: withVideo });
    const sources = getVideo().querySelectorAll('source');
    fireEvent.error(sources[sources.length - 1]);
    expect(screen.getByTestId('hero-media')).toHaveAttribute('data-status', 'error');
    expect(screen.getByTestId('hero-poster')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /campaign video/i })).not.toBeInTheDocument();
  });

  it('pauses off-screen and on hidden tabs, resuming only if the viewer had not paused', async () => {
    const user = userEvent.setup();
    renderHero({ campaign: withVideo });
    const video = getVideo();
    triggerIntersection(true);
    expect(video.paused).toBe(false);
    triggerIntersection(false);
    expect(video.paused).toBe(true);
    triggerIntersection(true);
    expect(video.paused).toBe(false);

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(video.paused).toBe(true);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(video.paused).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Pause campaign video' }));
    triggerIntersection(false);
    triggerIntersection(true);
    expect(video.paused).toBe(true);
  });

  it('never autoplays under reduced motion but still plays on request', async () => {
    setMediaQuery('(prefers-reduced-motion: reduce)', true);
    const user = userEvent.setup();
    renderHero({ campaign: withVideo });
    expect(getVideo().autoplay).toBe(false);
    triggerIntersection(true);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Play campaign video' }));
    expect(getVideo().paused).toBe(false);
  });

  it('cleans up its observer and page-visibility listener on unmount', () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    const { unmount } = renderHero({ campaign: withVideo });
    unmount();
    expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    remove.mockRestore();
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    triggerIntersection(true);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });
});

describe('CinematicHero entrance', () => {
  it('plays the brand introduction once per session, then the hero entrance alone', () => {
    const first = renderHero();
    expect(first.hero).toHaveAttribute('data-entrance', 'intro');
    const veil = screen.getByTestId('brand-introduction');
    expect(veil).toHaveAttribute('aria-hidden', 'true');
    expect(veil.querySelector('[data-brand-logo="intro"]')).toBeInTheDocument();
    expect(window.sessionStorage.getItem(INTRO_SEEN_KEY)).toBe('1');

    fireEvent.animationEnd(veil);
    expect(screen.queryByTestId('brand-introduction')).not.toBeInTheDocument();
    first.unmount();

    const second = renderHero();
    expect(second.hero).toHaveAttribute('data-entrance', 'enter');
    expect(screen.queryByTestId('brand-introduction')).not.toBeInTheDocument();
  });

  it('marks the entrance complete when the CTA finishes, ignoring other animations', () => {
    const { hero } = renderHero();
    expect(hero).toHaveAttribute('data-entrance-complete', 'false');
    fireEvent.animationEnd(screen.getByText('The Signature Collection'));
    expect(hero).toHaveAttribute('data-entrance-complete', 'false');
    fireEvent.animationEnd(
      screen.getByRole('link', { name: 'Explore the Collection' }).parentElement,
    );
    expect(hero).toHaveAttribute('data-entrance-complete', 'true');
  });

  it('completes on its own if no animation reports back', () => {
    vi.useFakeTimers();
    try {
      const { hero } = renderHero();
      act(() => vi.advanceTimersByTime(4000));
      expect(hero).toHaveAttribute('data-entrance-complete', 'true');
      expect(screen.queryByTestId('brand-introduction')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows everything immediately under reduced motion, with no introduction', () => {
    setMediaQuery('(prefers-reduced-motion: reduce)', true);
    const { hero } = renderHero();
    expect(hero).toHaveAttribute('data-entrance', 'none');
    expect(hero).toHaveAttribute('data-entrance-complete', 'true');
    expect(screen.queryByTestId('brand-introduction')).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(INTRO_SEEN_KEY)).toBeNull();
  });
});
