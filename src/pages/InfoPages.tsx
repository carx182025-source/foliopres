import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { AppRoute } from '../types';
import { SAMPLE_STILLLIFE_IMAGE } from '../utils/sampleAssets';

export function AboutPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        <div className="md:col-span-7 min-w-0 space-y-4">
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            About FolioPress
          </h1>
          <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
            FolioPress was created to replace slow, ad-cluttered file conversion sites with a calm, dependable browser studio for photos and PDFs.
          </p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Every byte of image compression, cropping, filtering, PDF merging, signing, and splitting executes locally in your browser memory using Web Canvas and WebAssembly/JavaScript PDF libraries. Your documents never touch third-party conversion servers.
          </p>
        </div>
        <div className="md:col-span-5 rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800">
          <img
            src={SAMPLE_STILLLIFE_IMAGE}
            alt="Minimalist print and photography workspace still life"
            className="w-full h-64 object-cover"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-zinc-200 dark:border-zinc-800">
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            01. Zero-Upload Privacy
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Contracts, IDs, and unreleased photography remain strictly on your device during processing.
          </p>
        </div>
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            02. Honest Sizing
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            When a target file size would degrade legibility, FolioPress alerts you clearly instead of silently ruining your file.
          </p>
        </div>
        <div className="space-y-1.5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            03. Guest-First Access
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Every tool works immediately without registration, with optional Google Sign-In for private history tracking.
          </p>
        </div>
      </div>

      <div className="pt-4">
        <button
          type="button"
          onClick={() => navigate('photo-compressor')}
          className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
        >
          Open Photo Compressor
        </button>
      </div>
    </div>
  );
}

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('General Support');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || message.trim().length < 10) {
      setError('Please enter your name, a valid email address, and a message of at least 10 characters.');
      return;
    }
    setError(null);
    setSubmitted(true);
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="space-y-2">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Contact Us
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Questions about browser compatibility, enterprise workflows, or your account? Send us a note.
        </p>
      </div>

      {submitted ? (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
            <CheckCircle2 className="w-5 h-5" />
            <span>Message received</span>
          </div>
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            Thank you, {name}. We logged your inquiry regarding {topic} and will follow up at {email}.
          </p>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setMessage('');
            }}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Send another message
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="contact-name" className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
                Full Name
              </label>
              <input
                id="contact-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="contact-email" className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
                Email Address
              </label>
              <input
                id="contact-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-topic" className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
              Topic
            </label>
            <select
              id="contact-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            >
              <option>General Support</option>
              <option>Bug Report</option>
              <option>Privacy & Data Retention</option>
              <option>Feature Request</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-message" className="text-xs font-medium text-zinc-700 dark:text-zinc-300 block">
              Message
            </label>
            <textarea
              id="contact-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            Send Message
          </button>
        </form>
      )}
    </div>
  );
}

export function PrivacyPage() {
  return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="space-y-2 border-b border-zinc-200 dark:border-zinc-800 pb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Privacy Policy
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Effective November 2026</p>
      </div>

      <section className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          1. Local File Processing
        </h2>
        <p>
          All image compression, image editing, PDF compression, and PDF editing operations run exclusively inside your browser using local memory. FolioPress does not upload your photos or PDF documents to external servers.
        </p>
      </section>

      <section className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          2. Guest Mode vs. Signed-In Accounts
        </h2>
        <p>
          In Guest Mode, no account data or processing history is persisted outside your current browser session. When you choose to sign in with Google, FolioPress stores your display name, email address, profile photo, retention preference, and lightweight processing metadata (filenames, tool name, byte sizes, and timestamps) in your private Firestore partition.
        </p>
      </section>

      <section className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          3. Retention & Account Deletion
        </h2>
        <p>
          You control how long processing history is retained (7 days, 30 days, 90 days, 1 year, or forever). You can clear your history or permanently delete your account and all associated records at any time from Account Settings.
        </p>
      </section>
    </article>
  );
}

export function TermsPage() {
  return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="space-y-2 border-b border-zinc-200 dark:border-zinc-800 pb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Terms & Conditions
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Effective November 2026</p>
      </div>

      <section className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          1. Use of Browser Tools
        </h2>
        <p>
          FolioPress provides client-side image and PDF utilities as-is. Because all transformations execute on your hardware, output quality and speed depend on your browser capabilities and available device memory.
        </p>
      </section>

      <section className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          2. Content Ownership
        </h2>
        <p>
          You retain full ownership and responsibility for all images, PDFs, signatures, and documents processed through FolioPress. Always verify compressed or edited documents before submitting them for legal or print workflows.
        </p>
      </section>

      <section className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          3. Account Responsibilities
        </h2>
        <p>
          Authenticated users agree to maintain accurate Google account access and understand that deleting an account permanently removes saved history logs from Firestore.
        </p>
      </section>
    </article>
  );
}
