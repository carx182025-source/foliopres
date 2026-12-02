import React from 'react';
import type { AppRoute } from '../types';

interface FooterProps {
  navigate: (route: AppRoute) => void;
}

export function Footer({ navigate }: FooterProps) {
  return (
    <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="font-display text-base font-bold text-zinc-900 dark:text-zinc-50"
            >
              FolioPress
            </button>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xs">
              Local browser-based photo and PDF tools. Your files stay on your device for private, zero-upload processing.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Tools</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('photo-compressor')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Photo Compressor
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('photo-editor')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Photo Editor
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('pdf-compressor')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  PDF Compressor
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('pdf-editor')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  PDF Editor
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Account</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  User Dashboard
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('history')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Processing History
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('profile')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Edit Profile
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('settings')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Account Settings
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Company & Legal</h3>
            <ul className="space-y-2 text-sm text-zinc-600 dark:text-zinc-400">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('about')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  About Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('contact')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Contact Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('privacy')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('terms')}
                  className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                >
                  Terms & Conditions
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <p>© {new Date().getFullYear()} FolioPress. All file processing runs locally in your browser.</p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => navigate('privacy')} className="hover:text-zinc-900 dark:hover:text-zinc-200">
              Privacy
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => navigate('terms')} className="hover:text-zinc-900 dark:hover:text-zinc-200">
              Terms
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => navigate('contact')} className="hover:text-zinc-900 dark:hover:text-zinc-200">
              Support
            </button>
            <span aria-hidden="true">·</span>
            <span>
              Made By{' '}
              <a
                href="https://mrinal.fwh.is"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-zinc-900 dark:text-zinc-100 underline underline-offset-4 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                Mrinal
              </a>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
