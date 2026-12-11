import React, { useState } from 'react';
import {
  BookOpen,
  Video,
  ListVideo,
  Layers,
  Settings,
  HelpCircle,
  ChevronDown,
  CheckCircle2,
  Cloud,
  HardDriveDownload,
} from 'lucide-react';

const INPUT_GUIDE = [
  {
    id: 'single',
    icon: Video,
    title: 'Single Media',
    badge: '1 URL at a time',
    whatToEnter: 'Paste one full video, audio, or direct media URL starting with https://',
    examples: [
      'https://www.youtube.com/watch?v=...',
      'https://youtu.be/...  or  /shorts/...',
      'Vimeo, TikTok, X/Twitter, SoundCloud, .mp4 / .mp3 links',
    ],
    steps: 'Click Fetch Stream -> verify size estimate -> pick MP4 or MP3/M4A/WAV -> Start Download -> Save to Device.',
  },
  {
    id: 'playlist',
    icon: ListVideo,
    title: 'Playlist',
    badge: 'Needs ?list=...',
    whatToEnter: 'Paste a full playlist link containing the list= parameter',
    examples: [
      'https://www.youtube.com/playlist?list=PL...',
      'Works with public or unlisted playlists (50-200+ tracks)',
    ],
    steps: 'Click Extract Playlist -> filter or uncheck tracks -> pick format -> Download -> Download All as ZIP.',
  },
  {
    id: 'bulk',
    icon: Layers,
    title: 'Bulk Links',
    badge: '1 URL per line',
    whatToEnter: 'Paste multiple https:// links separated by Enter (new line)',
    examples: [
      'Line 1: https://www.youtube.com/watch?v=...',
      'Line 2: https://vimeo.com/...',
      'Line 3: https://example.com/audio.mp3',
    ],
    steps: 'Choose Video or Audio preset -> click Download All -> monitor per-link telemetry -> export individually or as ZIP.',
  },
  {
    id: 'settings',
    icon: Settings,
    title: 'Settings & Auth',
    badge: 'Optional / If blocked',
    whatToEnter: 'Usually nothing — upload cookies.txt only if YouTube blocks a cloud IP',
    examples: [
      'Green pill ("Auth: Server cookies.txt") -> ready, enter nothing',
      'If YouTube bot check triggers -> upload cookies.txt in Auth Settings',
    ],
    steps: 'Install "Get cookies.txt LOCALLY" -> export on youtube.com -> upload in Auth Settings (kept in your browser session only).',
  },
];

const FAQS = [
  {
    q: 'Do I need to enter any password, API key, or cookies when using MediaVault online?',
    a: 'You never create an account or enter passwords. Normally the server handles auth via cookies.txt automatically, but if YouTube flags a shared cloud IP for bot verification, the error box gives you a direct button to upload/paste your own session cookies.txt (via "Get cookies.txt LOCALLY") or switch the server back to cookies.txt.',
  },
  {
    q: 'Why does the header show "Waking Engine..." for ~45-60 seconds sometimes?',
    a: 'The cloud API runs on Render Free Tier, which puts idle containers to sleep after 15 minutes of no traffic. Once it wakes up, the badge turns green (Engine Ready) and all extractions run at normal speed.',
  },
  {
    q: 'Where do downloaded files go after clicking Start Download?',
    a: 'MediaVault processes and merges the video/audio on the backend first (so 4K MP4 merging and 320 kbps MP3 ID3 tagging work reliably), then stores it in the Library tab. Click Save to Device or Download All as ZIP to transfer it onto your computer or phone.',
  },
  {
    q: 'What should I do if a playlist link is pasted into Single Media by mistake?',
    a: 'MediaVault automatically detects playlist URLs in Single Media and shows an "Open in Playlist Extractor" button so you can switch modes in one click without re-typing.',
  },
];

export default function UserGuide() {
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <section id="online-guide" aria-labelledby="guide-heading" className="w-full max-w-6xl mx-auto px-4 mt-10 space-y-5">
      <div className="studio-panel p-5 sm:p-8 space-y-6">
        {/* Guide Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-subtle">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 id="guide-heading" className="text-lg sm:text-xl font-bold text-heading tracking-tight">
                Online User Guide — What to Enter &amp; How It Works
              </h2>
              <p className="text-xs text-muted">
                Quick reference for first-time visitors using MediaVault Studio online
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-500">
              <CheckCircle2 className="w-3.5 h-3.5" /> Zero Account Signup
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-accent-soft text-accent border">
              <HardDriveDownload className="w-3.5 h-3.5" /> Direct Save &amp; ZIP
            </span>
          </div>
        </div>

        {/* Input Checklist Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {INPUT_GUIDE.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.id} className="studio-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-accent-soft text-accent border">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-heading">{item.title}</h3>
                  </div>
                  <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-md bg-subtle border border-subtle text-muted">
                    {item.badge}
                  </span>
                </div>

                <p className="text-xs sm:text-sm font-medium text-heading">{item.whatToEnter}</p>

                <ul className="space-y-1 text-xs font-mono-num text-muted bg-[var(--input-bg)] border border-subtle rounded-xl p-3">
                  {item.examples.map((ex, i) => (
                    <li key={i} className="truncate">
                      {ex}
                    </li>
                  ))}
                </ul>

                <p className="text-xs text-body leading-relaxed">{item.steps}</p>
              </article>
            );
          })}
        </div>

        {/* Online Cloud Note */}
        <div className="studio-card p-4 flex items-start gap-3 text-xs sm:text-sm">
          <Cloud className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <p className="text-body leading-relaxed">
            <strong className="text-heading">Important for online downloads:</strong> Files finish converting on the cloud server first, then download to your device when you click <strong className="text-heading">Save to Device</strong> or <strong className="text-heading">Download All as ZIP</strong>. Cloud storage resets periodically, so save important files promptly.
          </p>
        </div>

        {/* Expandable FAQ */}
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center gap-2 mb-1">
            <HelpCircle className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-bold text-heading uppercase tracking-wider">
              Frequently Asked Questions
            </h3>
          </div>

          <div className="space-y-2">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="studio-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                    className="w-full p-3.5 sm:p-4 text-left flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--surface-hover)] transition-colors"
                  >
                    <span className="text-xs sm:text-sm font-semibold text-heading">{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-muted shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-3.5 sm:px-4 pb-4 pt-1 text-xs sm:text-sm text-body leading-relaxed border-t border-subtle">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
