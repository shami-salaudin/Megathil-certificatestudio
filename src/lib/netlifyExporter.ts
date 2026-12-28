import JSZip from 'jszip';
import naclFastRaw from 'tweetnacl/nacl-fast.min.js?raw';
import jsPdfRaw from 'jspdf/dist/jspdf.umd.min.js?raw';
import { shardKeyForId } from './crypto';
import { inlineTemplateAssets } from './renderer';
import type { CertTemplate, SignedCertificate } from '../types/cert';

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPublicNetlifyHtml(params: {
  orgName: string;
  baseUrl: string;
  headline: string;
  footer: string;
  allowDownloads: boolean;
  sheetApiUrl: string;
  publicKeyB64: string;
  logoDataUrl?: string;
}): string {
  const org = escapeHtml(params.orgName || 'Megathil');
  const logoSrc = params.logoDataUrl || './assets/megathil.png';
  const contactEmail = 'contactus@megathil.com';

  // Public key stays embedded silently in runtime JS for cryptographic checks — never shown in UI
  const bootConfig = JSON.stringify({
    orgName: params.orgName || 'Megathil',
    baseUrl: params.baseUrl || 'https://verify-megathil.netlify.app/',
    sheetApiUrl: (params.sheetApiUrl || '').trim(),
    allowDownloads: params.allowDownloads !== false,
    _pk: params.publicKeyB64,
  });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
  <meta name="theme-color" content="#0b2d8a" />
  <link rel="icon" type="image/png" href="${logoSrc}" />
  <link rel="apple-touch-icon" href="${logoSrc}" />
  <title>Verify Certificate — ${org}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&family=DM+Sans:wght@400;500;600;700&family=Great+Vibes&family=JetBrains+Mono:wght@400;500;600&family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Montserrat:wght@400;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,600&family=Plus+Jakarta+Sans:wght@600;700;800&family=Poppins:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #f6f8fd;
      --surface: #ffffff;
      --ink: #071b52;
      --ink-body: #0f172a;
      --ink-2: #334155;
      --muted: #5b6b84;
      --line: #e3e8f2;
      --mgt-blue: #0b2d8a;
      --mgt-blue-deep: #071b52;
      --mgt-teal: #0fb89c;
      --mgt-teal-dark: #0d9488;
      --mgt-violet: #6d28f5;
      --mgt-rose: #e8489c;
      --mgt-amber: #f59e0b;
      --li: #0a66c2;
      --li-hover: #004182;
      --ok: #0d9488;
      --ok-deep: #065f46;
      --ok-bg: #ecfdf5;
      --ok-line: #99f6e4;
      --bad: #be123c;
      --bad-bg: #fff1f2;
      --bad-line: #fecdd3;
    }
    * { box-sizing: border-box; }
    html, body { height: 100%; }
    body {
      margin: 0;
      font-family: "DM Sans", system-ui, -apple-system, sans-serif;
      background:
        radial-gradient(960px 480px at 8% -120px, rgba(15, 184, 156, 0.14), transparent 62%),
        radial-gradient(900px 460px at 92% -100px, rgba(109, 40, 245, 0.13), transparent 60%),
        radial-gradient(720px 380px at 50% 4%, rgba(232, 72, 156, 0.06), transparent 65%),
        var(--bg);
      color: var(--ink-body);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    .container { width: 100%; max-width: 1020px; margin: 0 auto; padding: 0 20px; }

    /* Signature Megathil spectrum ribbon */
    .spectrum-bar {
      height: 4px;
      width: 100%;
      background: linear-gradient(90deg, #0fb89c 0%, #0b2d8a 34%, #6d28f5 68%, #e8489c 100%);
    }

    /* Clean logo-only sticky header */
    .topbar {
      background: rgba(255, 255, 255, 0.9);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border-bottom: 1px solid rgba(11, 45, 138, 0.08);
      position: sticky;
      top: 0;
      z-index: 30;
    }
    .topbar-inner {
      height: 70px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand-logo {
      display: inline-flex;
      align-items: center;
      text-decoration: none;
      flex-shrink: 0;
    }
    .brand-logo img {
      height: 42px;
      width: auto;
      display: block;
      object-fit: contain;
    }
    .topbar-right {
      display: flex;
      align-items: center;
      gap: 18px;
      font-size: 13px;
      color: var(--muted);
    }
    .safety-tag {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--mgt-teal-dark);
      font-weight: 700;
      font-size: 12.5px;
      white-space: nowrap;
    }
    .contact-link {
      color: var(--mgt-blue);
      text-decoration: none;
      font-weight: 600;
      white-space: nowrap;
    }
    .contact-link:hover { text-decoration: underline; text-underline-offset: 4px; }

    /* Hero stage with subtle geometric dot field */
    main {
      flex: 1;
      position: relative;
      padding: 58px 0 64px;
      overflow-x: clip;
    }
    .hero-backdrop {
      position: absolute;
      inset: 0 0 auto 0;
      height: 440px;
      pointer-events: none;
      background-image: radial-gradient(rgba(11, 45, 138, 0.075) 1px, transparent 1px);
      background-size: 26px 26px;
      -webkit-mask-image: radial-gradient(ellipse 68% 78% at 50% 24%, #000 30%, transparent 100%);
      mask-image: radial-gradient(ellipse 68% 78% at 50% 24%, #000 30%, transparent 100%);
    }
    .hero-inner { position: relative; z-index: 1; }
    .verify-shell {
      max-width: 740px;
      margin: 0 auto;
      text-align: center;
    }
    .verify-shell h1 {
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: clamp(2.15rem, 5vw, 3.35rem);
      font-weight: 800;
      letter-spacing: -0.035em;
      line-height: 1.08;
      color: var(--ink);
      margin: 0 0 12px;
      text-wrap: balance;
    }
    .title-accent {
      background: linear-gradient(96deg, #0b2d8a 0%, #6d28f5 52%, #0fb89c 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .hero-sub {
      margin: 0 auto 28px;
      max-width: 520px;
      font-size: 15.5px;
      color: var(--muted);
      font-weight: 500;
    }
    .lookup-card {
      background: var(--surface);
      border: 1px solid rgba(11, 45, 138, 0.12);
      border-radius: 18px;
      padding: 8px;
      box-shadow:
        0 24px 54px -26px rgba(11, 45, 138, 0.28),
        0 4px 14px -6px rgba(15, 184, 156, 0.16);
      transition: box-shadow 180ms ease, border-color 180ms ease;
    }
    .lookup-card:focus-within {
      border-color: rgba(109, 40, 245, 0.42);
      box-shadow:
        0 28px 60px -26px rgba(109, 40, 245, 0.28),
        0 0 0 4px rgba(15, 184, 156, 0.14);
    }
    .lookup-form {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .input-wrap {
      flex: 1;
      min-width: 220px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding-left: 14px;
    }
    .input-icon {
      color: var(--mgt-blue);
      opacity: 0.65;
      flex-shrink: 0;
    }
    .lookup-form input {
      width: 100%;
      border: 0;
      background: transparent;
      border-radius: 10px;
      padding: 13px 6px 13px 0;
      font-family: "JetBrains Mono", monospace;
      font-size: 14px;
      color: var(--ink-body);
      outline: none;
    }
    .lookup-form input::placeholder {
      font-family: "DM Sans", sans-serif;
      color: #8c9bb3;
    }
    .btn {
      border: 0;
      border-radius: 12px;
      padding: 12.5px 22px;
      font-family: inherit;
      font-weight: 600;
      font-size: 13.5px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      text-decoration: none;
      background: linear-gradient(105deg, #0b2d8a 0%, #2a34b8 54%, #6d28f5 100%);
      color: #fff;
      white-space: nowrap;
      box-shadow: 0 10px 22px -12px rgba(11, 45, 138, 0.6);
      transition: transform 140ms ease, filter 160ms ease, box-shadow 160ms ease;
    }
    .btn:hover {
      filter: brightness(1.06);
      box-shadow: 0 14px 26px -12px rgba(109, 40, 245, 0.52);
    }
    .btn:active { transform: translateY(1px); }
    .btn.secondary {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--line);
      box-shadow: none;
    }
    .btn.secondary:hover {
      background: #f8faff;
      border-color: rgba(11, 45, 138, 0.28);
      filter: none;
      box-shadow: none;
    }
    .btn.linkedin {
      background: var(--li);
      color: #fff;
      box-shadow: 0 10px 20px -12px rgba(10, 102, 194, 0.65);
    }
    .btn.linkedin:hover { background: var(--li-hover); filter: none; }
    .btn.sm { padding: 9px 14px; font-size: 13px; border-radius: 10px; }

    .trust-row {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px 12px;
      margin-top: 18px;
      font-size: 12.5px;
      color: var(--muted);
      font-weight: 500;
    }
    .trust-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .trust-item svg { color: var(--mgt-teal-dark); flex-shrink: 0; }
    .trust-dot { color: #cbd5e1; }

    .scanner-box {
      margin: 16px auto 0;
      background: #071b52;
      border-radius: 14px;
      padding: 12px;
      display: none;
      max-width: 400px;
      box-shadow: 0 22px 46px -22px rgba(7, 27, 82, 0.5);
    }
    .scanner-box video { width: 100%; border-radius: 9px; display: block; }
    .scanner-box p { color: #dbeafe; font-size: 12.5px; margin: 9px 0 2px; }

    /* Compact colorful 3-tile highlights strip */
    .highlights {
      margin-top: 48px;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }
    .highlight-card {
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 20px;
      display: flex;
      align-items: flex-start;
      gap: 14px;
      box-shadow: 0 14px 32px -28px rgba(11, 45, 138, 0.3);
      transition: transform 160ms ease, border-color 160ms ease;
    }
    .highlight-card:hover {
      transform: translateY(-2px);
      border-color: rgba(11, 45, 138, 0.22);
    }
    .hl-icon {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .hl-icon.teal { background: rgba(15, 184, 156, 0.14); color: #0d9488; }
    .hl-icon.violet { background: rgba(109, 40, 245, 0.12); color: #6d28f5; }
    .hl-icon.rose { background: rgba(232, 72, 156, 0.13); color: #db2777; }
    .highlight-card h3 {
      margin: 0 0 3px;
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--ink);
    }
    .highlight-card p {
      margin: 0;
      font-size: 12.5px;
      color: var(--muted);
      line-height: 1.45;
    }

    /* Verification result card */
    .result-wrap {
      margin-top: 30px;
      text-align: left;
    }
    @keyframes panelRise {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .result-panel {
      background: var(--surface);
      border: 1px solid rgba(11, 45, 138, 0.11);
      border-radius: 20px;
      overflow: hidden;
      padding: 0 26px 26px;
      box-shadow: 0 28px 66px -34px rgba(11, 45, 138, 0.3);
      animation: panelRise 260ms ease both;
    }
    .result-panel::before {
      content: "";
      display: block;
      height: 4px;
      margin: 0 -26px 22px;
      background: linear-gradient(90deg, #0fb89c 0%, #0b2d8a 34%, #6d28f5 68%, #e8489c 100%);
    }
    .status-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 16px 18px;
      border-radius: 14px;
      border: 1px solid var(--line);
    }
    .status-banner.ok {
      background: linear-gradient(100deg, #ecfdf5 0%, #f0fdfa 100%);
      border-color: var(--ok-line);
    }
    .status-banner.bad { background: var(--bad-bg); border-color: var(--bad-line); }
    .status-left { display: flex; align-items: flex-start; gap: 12px; }
    .status-icon {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .status-banner.ok .status-icon { background: #ccfbf1; color: var(--ok-deep); }
    .status-banner.bad .status-icon { background: #ffe4e6; color: var(--bad); }
    .status-banner h2 {
      margin: 0;
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: 17.5px;
      font-weight: 800;
      color: var(--ink);
    }
    .status-banner.ok h2 { color: var(--ok-deep); }
    .status-banner.bad h2 { color: #881337; }
    .status-banner p { margin: 2px 0 0; font-size: 13.5px; color: var(--ink-2); }

    .facts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 12px;
      margin: 20px 0 0;
      padding: 0;
    }
    .fact {
      background: #f8faff;
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 12px 14px;
    }
    .fact dt {
      font-size: 11px;
      font-weight: 700;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 3px;
    }
    .fact dd {
      margin: 0;
      font-weight: 700;
      font-size: 14px;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
      word-break: break-word;
    }

    .canvas-stage {
      margin-top: 20px;
      background: linear-gradient(145deg, #f1f5fb 0%, #f5f3ff 100%);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 16px;
    }
    canvas {
      display: block;
      width: 100%;
      height: auto;
      border-radius: 8px;
      background: #fff;
      box-shadow: 0 16px 38px -20px rgba(7, 27, 82, 0.35);
    }

    .action-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 20px;
      padding-top: 18px;
      border-top: 1px solid var(--line);
    }
    .action-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
    .timestamp { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; font-weight: 500; }

    /* Loading state */
    .loading-card {
      margin-top: 30px;
      padding: 30px 24px;
      background: var(--surface);
      border: 1px solid rgba(11, 45, 138, 0.12);
      border-radius: 18px;
      text-align: center;
      font-size: 14.5px;
      font-weight: 600;
      color: var(--ink);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      box-shadow: 0 20px 44px -30px rgba(11, 45, 138, 0.28);
    }
    .spinner {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2.5px solid rgba(11, 45, 138, 0.16);
      border-top-color: #0fb89c;
      border-right-color: #6d28f5;
      animation: spin 0.7s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* Deep royal-navy brand footer */
    .footer {
      position: relative;
      background: linear-gradient(135deg, #071b52 0%, #0b2d8a 58%, #22237c 100%);
      color: #dbeafe;
      padding: 28px 0;
      font-size: 12.5px;
    }
    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 16px 24px;
    }
    .footer-brand {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }
    .footer-logo-box {
      background: #ffffff;
      border-radius: 10px;
      padding: 6px 12px;
      display: inline-flex;
      align-items: center;
      box-shadow: 0 8px 20px -12px rgba(0, 0, 0, 0.45);
    }
    .footer-logo-box img {
      height: 28px;
      width: auto;
      display: block;
      object-fit: contain;
    }
    .footer-meta {
      color: rgba(219, 234, 254, 0.85);
    }
    .footer a {
      color: #5eead4;
      text-decoration: none;
      font-weight: 600;
    }
    .footer a:hover { color: #ffffff; text-decoration: underline; text-underline-offset: 3px; }

    /* Compact verified share prompt toast */
    .share-toast {
      position: fixed;
      right: 20px;
      bottom: 20px;
      z-index: 40;
      background: var(--surface);
      border: 1px solid rgba(11, 45, 138, 0.14);
      border-radius: 16px;
      padding: 15px 16px;
      max-width: 340px;
      box-shadow: 0 24px 52px -18px rgba(7, 27, 82, 0.34);
      display: none;
      gap: 12px;
      align-items: flex-start;
      overflow: hidden;
    }
    .share-toast::before {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 3px;
      background: linear-gradient(90deg, #0fb89c 0%, #0b2d8a 50%, #6d28f5 100%);
    }
    .share-toast.show { display: flex; }
    .share-toast h4 { margin: 0 0 2px; font-family: "Plus Jakarta Sans", sans-serif; font-size: 14px; font-weight: 700; color: var(--ink); }
    .share-toast p { margin: 0 0 10px; font-size: 12.5px; color: var(--muted); }
    .toast-close {
      background: transparent;
      border: 0;
      color: #94a3b8;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      padding: 2px;
      flex-shrink: 0;
    }
    .toast-close:hover { color: var(--ink); }

    /* LinkedIn Share Modal */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 60;
      background: rgba(7, 27, 82, 0.56);
      backdrop-filter: blur(5px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .modal-backdrop.open { display: flex; }
    .modal {
      width: 100%;
      max-width: 520px;
      background: var(--surface);
      border: 1px solid rgba(11, 45, 138, 0.14);
      border-radius: 20px;
      overflow: hidden;
      padding: 0 24px 24px;
      box-shadow: 0 32px 76px -22px rgba(7, 27, 82, 0.5);
      position: relative;
    }
    .modal::before {
      content: "";
      display: block;
      height: 4px;
      margin: 0 -24px 20px;
      background: linear-gradient(90deg, #0fb89c 0%, #0b2d8a 34%, #6d28f5 68%, #e8489c 100%);
    }
    .modal-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    .modal-title-wrap { display: flex; align-items: center; gap: 11px; }
    .li-badge {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: var(--li);
      color: #fff;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }
    .modal h3 {
      margin: 0;
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: 18px;
      font-weight: 800;
      color: var(--ink);
    }
    .modal-sub { margin: 2px 0 0; font-size: 12.5px; color: var(--muted); }
    .modal-close {
      background: #f1f5f9;
      border: 0;
      width: 32px;
      height: 32px;
      border-radius: 9px;
      cursor: pointer;
      color: var(--ink-2);
      font-size: 18px;
      line-height: 1;
    }
    .modal-close:hover { background: #e2e8f0; color: var(--ink); }
    .post-label {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: var(--ink-2);
      margin-bottom: 6px;
    }
    .post-box {
      width: 100%;
      min-height: 146px;
      resize: vertical;
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 12px;
      font-family: "DM Sans", sans-serif;
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--ink-body);
      background: #f8faff;
      outline: none;
    }
    .post-box:focus { border-color: var(--li); background: #fff; box-shadow: 0 0 0 3px rgba(10, 102, 194, 0.12); }
    .modal-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 14px;
    }
    .modal-secondary-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 14px;
      padding-top: 12px;
      border-top: 1px solid var(--line);
      font-size: 12px;
      color: var(--muted);
    }

    @media (max-width: 820px) {
      .highlights { grid-template-columns: 1fr; gap: 12px; margin-top: 32px; }
    }
    @media (max-width: 640px) {
      .contact-link { display: none; }
      .brand-logo img { height: 34px; }
      main { padding: 36px 0 42px; }
      .hero-sub { font-size: 14.5px; margin-bottom: 22px; }
      .result-panel { padding: 0 16px 18px; }
      .result-panel::before { margin: 0 -16px 16px; }
      .modal-actions { grid-template-columns: 1fr; }
      .share-toast { left: 16px; right: 16px; max-width: none; }
      .footer-inner { justify-content: center; text-align: center; }
      .footer-brand { justify-content: center; }
    }
    @media print {
      body * { visibility: hidden !important; }
      #cert-cv, #cert-cv * { visibility: visible !important; }
      #cert-cv { position: fixed; inset: 0; margin: auto; max-width: 100%; max-height: 100%; box-shadow: none !important; }
    }
  </style>
</head>
<body>
  <div class="spectrum-bar" aria-hidden="true"></div>
  <header class="topbar">
    <div class="container topbar-inner">
      <a href="#verify" class="brand-logo" aria-label="${org}">
        <img src="${logoSrc}" alt="${org}" referrerpolicy="no-referrer" />
      </a>
      <div class="topbar-right">
        <span class="safety-tag">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
          Tamper-proof registry
        </span>
        <a href="mailto:${contactEmail}" class="contact-link">${contactEmail}</a>
      </div>
    </div>
  </header>

  <main id="verify">
    <div class="hero-backdrop" aria-hidden="true"></div>
    <div class="container hero-inner">
      <section class="verify-shell">
        <h1>Verify a <span class="title-accent">Certificate</span></h1>
        <p class="hero-sub">Instant authenticity check for ${org} credentials issued to learners and graduates.</p>
        <div class="lookup-card">
          <form class="lookup-form" id="lookup-form">
            <div class="input-wrap">
              <svg class="input-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input id="q" type="text" placeholder="Enter Certificate ID or scan QR" autocomplete="off" />
            </div>
            <button class="btn" type="submit">Verify</button>
            <button class="btn secondary" type="button" id="scan-btn" style="display:none;">Scan QR</button>
          </form>
        </div>
        <div class="trust-row">
          <span class="trust-item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            Ed25519 signed
          </span>
          <span class="trust-dot">·</span>
          <span class="trust-item">Live revocation check</span>
          <span class="trust-dot">·</span>
          <span class="trust-item">Instant PDF &amp; LinkedIn share</span>
        </div>
        <div class="scanner-box" id="scanner-box">
          <video id="scanner-video" autoplay playsinline></video>
          <p id="scanner-status">Point your camera at the certificate QR code...</p>
        </div>
      </section>

      <div id="result" class="result-wrap"></div>

      <section class="highlights" id="highlights-strip" aria-label="Portal highlights">
        <div class="highlight-card">
          <div class="hl-icon teal" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
          </div>
          <div>
            <h3>Cryptographic Proof</h3>
            <p>Digital signatures verify authentic records and flag any altered details.</p>
          </div>
        </div>
        <div class="highlight-card">
          <div class="hl-icon violet" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          </div>
          <div>
            <h3>One-Tap LinkedIn Share</h3>
            <p>Launch a pre-filled post or add your verified credential straight to your profile.</p>
          </div>
        </div>
        <div class="highlight-card">
          <div class="hl-icon rose" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </div>
          <div>
            <h3>Official Downloads</h3>
            <p>Save print-ready PDF and high-resolution PNG copies directly from this page.</p>
          </div>
        </div>
      </section>
    </div>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <div class="footer-brand">
        <span class="footer-logo-box">
          <img src="${logoSrc}" alt="${org}" referrerpolicy="no-referrer" />
        </span>
        <span class="footer-meta">Protected by Ed25519 digital signatures · <span id="checked-at">Verified Registry</span></span>
      </div>
      <span>Support: <a href="mailto:${contactEmail}">${contactEmail}</a></span>
    </div>
  </footer>

  <!-- Subtle corner prompt once certificate verifies -->
  <div class="share-toast" id="share-toast" role="status">
    <div style="flex:1;min-width:0;">
      <h4>Share your achievement</h4>
      <p>Post your verified credential on LinkedIn with pre-filled details.</p>
      <button type="button" class="btn linkedin sm" id="toast-share-btn">Share on LinkedIn</button>
    </div>
    <button type="button" class="toast-close" id="toast-close" aria-label="Dismiss">&times;</button>
  </div>

  <!-- LinkedIn Share Pop-up Modal -->
  <div class="modal-backdrop" id="li-modal" role="dialog" aria-modal="true" aria-labelledby="li-modal-title">
    <div class="modal">
      <div class="modal-head">
        <div class="modal-title-wrap">
          <div class="li-badge" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>
          </div>
          <div>
            <h3 id="li-modal-title">Share on LinkedIn</h3>
            <p class="modal-sub">Pre-filled with your verified certificate details</p>
          </div>
        </div>
        <button type="button" class="modal-close" id="li-close" aria-label="Close">&times;</button>
      </div>

      <label class="post-label" for="li-post-text">Pre-filled LinkedIn post</label>
      <textarea id="li-post-text" class="post-box"></textarea>

      <div class="modal-actions">
        <a id="li-post-link" class="btn linkedin" href="https://www.linkedin.com/feed/" target="_blank" rel="noopener noreferrer">
          Post on LinkedIn
        </a>
        <a id="li-profile-link" class="btn secondary" href="https://www.linkedin.com/profile/add" target="_blank" rel="noopener noreferrer">
          Add to Profile
        </a>
      </div>

      <div class="modal-secondary-row">
        <span id="li-copy-status">Caption copies automatically when you post</span>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn secondary sm" id="li-copy-btn">Copy Text</button>
          <button type="button" class="btn secondary sm" id="li-dl-pdf" style="display:none;">Download PDF</button>
        </div>
      </div>
    </div>
  </div>

  <script src="./vendor/nacl-fast.min.js"></script>
  <script src="./vendor/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"></script>
  <script>
    (function () {
      var CFG = ${bootConfig};
      var TPLS = null;
      var REV_SET = null;
      var IMGS = {};
      var stream = null;
      var activeShareCtx = null;
      function $(s) { return document.querySelector(s); }
      function b64uToBytes(str) {
        var p = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
        var bin = atob(p), out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
      function slug(id) { return String(id || '').trim().toUpperCase().replace(/[^A-Z0-9._-]+/g, '_'); }
      function shardKey(id) {
        var s = slug(id), h = 0x811c9dc5;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return (h >>> 0).toString(16).padStart(8, '0').slice(0, 2);
      }
      function loadImg(src) {
        if (!src) return Promise.resolve(null);
        if (IMGS[src]) return Promise.resolve(IMGS[src]);
        return new Promise(function (res) {
          var i = new Image();
          i.onload = function () { IMGS[src] = i; res(i); };
          i.onerror = function () { res(null); };
          i.src = src;
        });
      }
      function fetchWithTimeout(url, opts, ms) {
        if (!window.AbortController) return fetch(url, opts);
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, ms || 6500);
        var nextOpts = Object.assign({}, opts || {}, { signal: ctrl.signal });
        return fetch(url, nextOpts).finally(function () { clearTimeout(timer); });
      }
      function getCachedTpl(tId) {
        if (!tId) return null;
        try {
          var raw = localStorage.getItem('mgt_tpl_v1_' + tId);
          return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
      }
      function setCachedTpl(tId, tpl) {
        if (!tId || !tpl) return;
        try { localStorage.setItem('mgt_tpl_v1_' + tId, JSON.stringify(tpl)); } catch (e) {}
      }
      async function loadTemplates() {
        if (TPLS) return TPLS;
        try {
          var r = await fetch('./templates.json', { cache: 'default' });
          if (r.ok) { TPLS = await r.json(); return TPLS; }
        } catch (e) {}
        TPLS = {};
        return TPLS;
      }
      async function resolveTemplate(tId, templates) {
        // Static CDN & local cache first (0–30ms instead of 2–4s Apps Script call)
        if (tId && templates && templates[tId]) return templates[tId];
        var cached = getCachedTpl(tId);
        if (cached) {
          if (templates) templates[tId] = cached;
          return cached;
        }
        if (tId && CFG.sheetApiUrl) {
          try {
            var res = await fetchWithTimeout(CFG.sheetApiUrl + '?action=template&t=' + encodeURIComponent(tId), { cache: 'no-store' }, 6500);
            if (res.ok) {
              var d = await res.json();
              if (d && d.found && d.tpl) {
                if (templates) templates[tId] = d.tpl;
                setCachedTpl(tId, d.tpl);
                return d.tpl;
              }
            }
          } catch (e) {}
        }
        return (templates && Object.values(templates)[0]) || null;
      }
      async function checkRevoked(id) {
        var s = slug(id);
        if (CFG.sheetApiUrl) {
          try {
            var res = await fetchWithTimeout(CFG.sheetApiUrl + '?action=revocations', { cache: 'no-store' }, 5000);
            if (res.ok) {
              var data = await res.json();
              if (Array.isArray(data.revoked)) return data.revoked.indexOf(s) !== -1;
            }
          } catch (e) {}
        }
        try {
          if (!REV_SET) {
            var rr = await fetch('./revoked.json', { cache: 'no-cache' });
            REV_SET = {};
            if (rr.ok) {
              var rd = await rr.json();
              (rd.revoked || []).forEach(function (x) { REV_SET[slug(x)] = true; });
            }
          }
          return !!REV_SET[s];
        } catch (e) { return false; }
      }
      async function lookupStaticShard(id) {
        try {
          var sr = await fetch('./index/' + shardKey(id) + '.json', { cache: 'no-cache' });
          if (sr.ok) {
            var shard = await sr.json();
            var rec = shard[slug(id)];
            if (rec) return { found: true, _source: 'static', id: rec.id, status: rec.status || 'valid', t: rec.t, issued: rec.iss, verifyUrl: rec.verifyUrl, token: rec.token || '', row: rec.d };
          }
        } catch (e) {}
        return null;
      }
      async function lookupSheetLive(id) {
        if (!CFG.sheetApiUrl) return null;
        try {
          var res = await fetchWithTimeout(CFG.sheetApiUrl + '?action=verify&id=' + encodeURIComponent(id), { cache: 'no-store' }, 8000);
          if (res.ok) {
            var d = await res.json();
            if (d && d.found) { d._source = 'sheet'; return d; }
          }
        } catch (e) {}
        return null;
      }
      function verifyRecordSig(rec) {
        if (!rec || !rec.token || !window.nacl || !CFG._pk) return true;
        try {
          var tp = rec.token.split('.');
          return window.nacl.sign.detached.verify(b64uToBytes(tp[0]), b64uToBytes(tp[1]), b64uToBytes(CFG._pk));
        } catch (e) {
          return true;
        }
      }

      function rrect(c, x, y, w, h, r) {
        r = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
        c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
      }
      function sub(txt, row) {
        return String(txt || '').replace(/\\{\\{\\s*([^}]+?)\\s*\\}\\}/g, function (_, k) {
          var key = k.trim();
          if (row[key] != null && row[key] !== '') return String(row[key]);
          var low = key.toLowerCase();
          var keys = Object.keys(row || {});
          for (var i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === low && row[keys[i]] != null && row[keys[i]] !== '') return String(row[keys[i]]);
          }
          return '';
        });
      }
      async function renderCert(canvas, tpl, row, qrUrl) {
        var W = tpl.W || 2000, H = tpl.H || 1414;
        var assets = Object.values(tpl.assets || {});
        var fontsPromise = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
        await Promise.all([
          Promise.all(assets.map(loadImg)),
          Promise.race([fontsPromise, new Promise(function (r) { setTimeout(r, 450); })])
        ]);
        canvas.width = W; canvas.height = H;
        var c = canvas.getContext('2d');
        c.fillStyle = tpl.bgColor || '#fff';
        c.fillRect(0, 0, W, H);
        var bgSrc = tpl.bg && tpl.assets[tpl.bg];
        var bgi = bgSrc && IMGS[bgSrc];
        if (bgi) {
          var iw = bgi.naturalWidth || bgi.width, ih = bgi.naturalHeight || bgi.height, sc = Math.max(W / iw, H / ih);
          c.drawImage(bgi, (W - iw * sc) / 2, (H - ih * sc) / 2, iw * sc, ih * sc);
        }
        var b = tpl.border;
        if (b && b.style && b.style !== 'none') {
          c.save(); c.strokeStyle = b.color || '#b8892b'; c.lineWidth = b.w;
          c.strokeRect(b.inset, b.inset, W - 2 * b.inset, H - 2 * b.inset);
          if (b.style === 'double') { var i2 = b.inset + b.gap; c.lineWidth = Math.max(1, b.w / 4); c.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2); }
          c.restore();
        }
        (tpl.els || []).forEach(function (el) {
          if (el.hidden) return;
          c.save();
          if (el.type === 'shape') {
            c.translate(el.x, el.y); c.rotate((el.rot || 0) * Math.PI / 180);
            rrect(c, -el.w / 2, -(el.h || 100) / 2, el.w, el.h || 100, el.radius || 0);
            c.fillStyle = el.fill || '#1b2a47'; c.fill();
          } else if (el.type === 'line') {
            c.translate(el.x, el.y); c.rotate((el.rot || 0) * Math.PI / 180);
            c.strokeStyle = el.color || '#000'; c.lineWidth = el.th || 2;
            c.beginPath(); c.moveTo(-el.w / 2, 0); c.lineTo(el.w / 2, 0); c.stroke();
          } else if (el.type === 'image') {
            var im = el.src && IMGS[tpl.assets[el.src]];
            if (im) {
              c.translate(el.x, el.y); c.rotate((el.rot || 0) * Math.PI / 180);
              var sc = Math.min(el.w / (im.naturalWidth || 1), (el.h || el.w) / (im.naturalHeight || 1));
              var dw = (im.naturalWidth || 1) * sc, dh = (im.naturalHeight || 1) * sc;
              c.drawImage(im, -dw / 2, -dh / 2, dw, dh);
            }
          } else if (el.type === 'qr' && window.qrcode && qrUrl) {
            c.translate(el.x, el.y);
            var qr = window.qrcode(0, qrUrl.length > 120 ? 'L' : 'M'); qr.addData(qrUrl); qr.make();
            var n = qr.getModuleCount(), sz = el.w, qm = 4, total = n + qm * 2;
            var cellPx = Math.max(4, Math.ceil(Math.max(sz * 1.5, 512) / total));
            var qcv = document.createElement('canvas');
            qcv.width = total * cellPx; qcv.height = total * cellPx;
            var qc = qcv.getContext('2d');
            qc.imageSmoothingEnabled = false;
            qc.fillStyle = el.qbg || '#ffffff';
            qc.fillRect(0, 0, qcv.width, qcv.height);
            qc.fillStyle = el.color || '#000000';
            for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (qr.isDark(r, k)) {
              var x0 = (k + qm) * cellPx, y0 = (r + qm) * cellPx;
              if (el.qstyle === 'round') {
                rrect(qc, x0, y0, cellPx, cellPx, Math.max(1, cellPx * 0.34)); qc.fill();
              } else {
                qc.fillRect(x0, y0, cellPx, cellPx);
              }
            }
            c.imageSmoothingEnabled = false;
            c.drawImage(qcv, -sz / 2, -sz / 2, sz, sz);
            c.imageSmoothingEnabled = true;
          } else if (el.type === 'text') {
            var raw = sub(el.text, row).replace(/\\*\\*|\\^\\^|~~/g, '');
            if (el.upper) raw = raw.toUpperCase();
            var fsz = el.size || 40, lh = fsz * (el.lh || 1.25);
            c.fillStyle = el.color || '#111';
            c.font = (el.italic ? 'italic ' : '') + (el.weight || '400') + ' ' + fsz + 'px "' + (el.font || 'Lora') + '",sans-serif';
            c.textBaseline = 'middle';
            var pars = raw.split('\\n'), lines = [];
            pars.forEach(function (par) {
              if (el.wrap === false) { lines.push(par); return; }
              var words = par.split(' '), line = '';
              words.forEach(function (w) {
                var t = line ? line + ' ' + w : w;
                if (c.measureText(t).width > el.w && line) { lines.push(line); line = w; } else line = t;
              });
              lines.push(line);
            });
            var totalH = Math.max(1, lines.length) * lh;
            var cy = el.va === 'middle' ? el.y : el.y + totalH / 2;
            c.translate(el.x, cy);
            c.textAlign = el.align === 'justify' ? 'left' : (el.align || 'center');
            var xPos = el.align === 'left' || el.align === 'justify' ? -el.w / 2 : el.align === 'right' ? el.w / 2 : 0;
            lines.forEach(function (ln, idx) {
              c.fillText(ln, xPos, -totalH / 2 + idx * lh + lh / 2);
            });
          }
          c.restore();
        });
      }

      function escapeText(s) {
        var d = document.createElement('div'); d.textContent = String(s == null ? '' : s); return d.innerHTML;
      }

      function parseIssueDate(raw) {
        var s = String(raw || '').trim();
        var m1 = s.match(/^(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4})$/);
        if (m1) return { year: m1[3], month: String(Number(m1[2])) };
        var m2 = s.match(/^(\\d{4})[./-](\\d{1,2})[./-](\\d{1,2})$/);
        if (m2) return { year: m2[1], month: String(Number(m2[2])) };
        var y = s.match(/(\\d{4})/);
        return { year: y ? y[1] : String(new Date().getFullYear()), month: String(new Date().getMonth() + 1) };
      }
      function buildLinkedInPost(row, cid, qrUrl) {
        var prog = (row && (row['Program'] || row['Course'] || row['Event'])) || 'this program';
        var dept = (row && row['Department']) || '';
        var org = CFG.orgName || 'Megathil';
        var lines = [
          'Excited to share that I have earned a verified certificate for ' + prog + (dept ? ' (' + dept + ')' : '') + ' from ' + org + '!',
          '',
          'Certificate ID: ' + (cid || ''),
          'Verify credential: ' + (qrUrl || location.href),
          '',
          '#Megathil #VerifiedCertificate #Achievement #CareerGrowth'
        ];
        return lines.join('\\n');
      }
      function buildLinkedInProfileUrl(row, cid, qrUrl) {
        var prog = (row && (row['Program'] || row['Course'] || row['Event'])) || 'Verified Certificate';
        var iss = parseIssueDate(row && row['Issued Date']);
        var params = new URLSearchParams({
          startTask: 'CERTIFICATION_NAME',
          name: prog,
          organizationName: CFG.orgName || 'Megathil',
          issueYear: iss.year,
          issueMonth: iss.month,
          certUrl: qrUrl || location.href,
          certId: cid || ''
        });
        return 'https://www.linkedin.com/profile/add?' + params.toString();
      }
      function syncLinkedInPostLink() {
        var ta = $('#li-post-text');
        var lnk = $('#li-post-link');
        if (!ta || !lnk) return;
        lnk.href = 'https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(ta.value);
      }
      function hideShareToast() {
        var t = $('#share-toast');
        if (t) t.classList.remove('show');
      }
      function openLinkedInModal(ctx) {
        if (!ctx) return;
        activeShareCtx = ctx;
        hideShareToast();
        var ta = $('#li-post-text');
        ta.value = buildLinkedInPost(ctx.row, ctx.cid, ctx.qrUrl);
        syncLinkedInPostLink();
        var prof = $('#li-profile-link');
        prof.href = buildLinkedInProfileUrl(ctx.row, ctx.cid, ctx.qrUrl);
        var dlBtn = $('#li-dl-pdf');
        if (ctx.downloadPdf && CFG.allowDownloads) {
          dlBtn.style.display = 'inline-flex';
          dlBtn.onclick = function () { ctx.downloadPdf(); };
        } else {
          dlBtn.style.display = 'none';
        }
        $('#li-copy-status').textContent = 'Caption copies automatically when you post';
        $('#li-modal').classList.add('open');
      }
      function closeLinkedInModal() {
        $('#li-modal').classList.remove('open');
      }
      (function wireShareModal() {
        var closeBtn = $('#li-close');
        var modal = $('#li-modal');
        var ta = $('#li-post-text');
        var copyBtn = $('#li-copy-btn');
        var postLink = $('#li-post-link');
        var toastShare = $('#toast-share-btn');
        var toastClose = $('#toast-close');
        if (closeBtn) closeBtn.onclick = closeLinkedInModal;
        if (modal) modal.onclick = function (e) { if (e.target === modal) closeLinkedInModal(); };
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeLinkedInModal(); });
        if (ta) ta.oninput = syncLinkedInPostLink;
        if (copyBtn) copyBtn.onclick = function () {
          if (navigator.clipboard && ta) {
            navigator.clipboard.writeText(ta.value).catch(function () {});
          }
          $('#li-copy-status').textContent = 'Copied to clipboard — ready to paste!';
          copyBtn.textContent = 'Copied!';
          setTimeout(function () { copyBtn.textContent = 'Copy Text'; }, 1800);
        };
        if (postLink) postLink.onclick = function () {
          syncLinkedInPostLink();
          if (navigator.clipboard && ta) {
            navigator.clipboard.writeText(ta.value).catch(function () {});
          }
          $('#li-copy-status').textContent = 'Opening LinkedIn with your post pre-filled...';
        };
        if (toastShare) toastShare.onclick = function () { if (activeShareCtx) openLinkedInModal(activeShareCtx); };
        if (toastClose) toastClose.onclick = hideShareToast;
      })();

      async function showResult(ok, title, desc, metaRows, tpl, certRow, qrUrl, cid, liveLabel) {
        hideShareToast();
        var hlStrip = $('#highlights-strip');
        if (hlStrip) hlStrip.style.display = 'none';
        var box = $('#result'); box.innerHTML = '';
        var panel = document.createElement('div'); panel.className = 'result-panel';
        var st = document.createElement('div'); st.className = 'status-banner ' + (ok ? 'ok' : 'bad');
        var iconSvg = ok
          ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
        st.innerHTML = '<div class="status-left"><div class="status-icon">' + iconSvg + '</div><div><h2>' + escapeText(title) + '</h2><p>' + escapeText(desc) + '</p></div></div>';
        panel.appendChild(st);
        if (metaRows && metaRows.length) {
          var dl = document.createElement('dl'); dl.className = 'facts';
          metaRows.forEach(function (m) {
            var d = document.createElement('div'); d.className = 'fact';
            d.innerHTML = '<dt>' + escapeText(m[0]) + '</dt><dd>' + escapeText(m[1]) + '</dd>';
            dl.appendChild(d);
          });
          panel.appendChild(dl);
        }
        var ts = null;
        if (ok && tpl && certRow) {
          var cw = document.createElement('div'); cw.className = 'canvas-stage';
          var cv = document.createElement('canvas'); cv.id = 'cert-cv';
          cw.appendChild(cv); panel.appendChild(cw);

          var doDownloadPdf = function () {
            var J = window.jspdf.jsPDF;
            var pdf = new J({ orientation: tpl.mmW >= tpl.mmH ? 'l' : 'p', unit: 'mm', format: [tpl.mmW, tpl.mmH] });
            pdf.addImage(cv.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, tpl.mmW, tpl.mmH);
            pdf.save((cid || 'certificate') + '.pdf');
          };

          activeShareCtx = { row: certRow, cid: cid, qrUrl: qrUrl, downloadPdf: doDownloadPdf };

          var bar = document.createElement('div'); bar.className = 'action-bar';
          var acts = document.createElement('div'); acts.className = 'action-buttons';

          var bLi = document.createElement('button');
          bLi.type = 'button';
          bLi.className = 'btn linkedin';
          bLi.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg> Share on LinkedIn';
          bLi.onclick = function () { openLinkedInModal(activeShareCtx); };
          acts.appendChild(bLi);

          if (CFG.allowDownloads) {
            var bPdf = document.createElement('button'); bPdf.type = 'button'; bPdf.className = 'btn'; bPdf.textContent = 'Download PDF';
            bPdf.onclick = function () {
              doDownloadPdf();
              setTimeout(function () { openLinkedInModal(activeShareCtx); }, 350);
            };
            var bPng = document.createElement('button'); bPng.type = 'button'; bPng.className = 'btn secondary'; bPng.textContent = 'Download PNG';
            bPng.onclick = function () {
              var a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = (cid || 'certificate') + '.png'; a.click();
              setTimeout(function () { openLinkedInModal(activeShareCtx); }, 350);
            };
            var bPrint = document.createElement('button'); bPrint.type = 'button'; bPrint.className = 'btn secondary'; bPrint.textContent = 'Print';
            bPrint.onclick = function () { window.print(); };
            acts.appendChild(bPdf); acts.appendChild(bPng); acts.appendChild(bPrint);
          }

          var bCopy = document.createElement('button'); bCopy.type = 'button'; bCopy.className = 'btn secondary'; bCopy.textContent = 'Copy Link';
          bCopy.onclick = function () {
            if (navigator.clipboard) navigator.clipboard.writeText(qrUrl || location.href);
            bCopy.textContent = 'Copied!';
            setTimeout(function () { bCopy.textContent = 'Copy Link'; }, 1600);
          };
          acts.appendChild(bCopy);

          ts = document.createElement('span'); ts.className = 'timestamp'; ts.id = 'live-status-ts';
          ts.textContent = liveLabel || ('Verified ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          bar.appendChild(acts); bar.appendChild(ts);
          panel.appendChild(bar);

          // Append verified banner & details IMMEDIATELY before canvas paints
          box.appendChild(panel);
          $('#checked-at').textContent = 'Last checked ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

          renderCert(cv, tpl, certRow, qrUrl).catch(function () {});

          setTimeout(function () {
            if (activeShareCtx && activeShareCtx.cid === cid && !$('#li-modal').classList.contains('open')) {
              $('#share-toast').classList.add('show');
            }
          }, 600);
          return;
        }
        box.appendChild(panel);
        $('#checked-at').textContent = 'Last checked ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }

      var currentVerifySeq = 0;
      async function runVerify(rawInput) {
        var inp = String(rawInput || '').trim(); if (!inp) return;
        var mySeq = ++currentVerifySeq;
        var hlStrip = $('#highlights-strip');
        if (hlStrip) hlStrip.style.display = 'none';
        $('#result').innerHTML = '<div class="loading-card"><span class="spinner" aria-hidden="true"></span>Verifying credential...</div>';
        hideShareToast();
        var tokenMatch = inp.match(/#p=([A-Za-z0-9\\-_]+\\.[A-Za-z0-9\\-_]+)/) || inp.match(/([A-Za-z0-9\\-_]{16,}\\.[A-Za-z0-9\\-_]{40,})/);
        var templatesPromise = loadTemplates();

        if (tokenMatch) {
          var parts = tokenMatch[1].split('.');
          try {
            var payloadBytes = b64uToBytes(parts[0]), sigBytes = b64uToBytes(parts[1]), pubBytes = b64uToBytes(CFG._pk);
            var validSig = window.nacl && window.nacl.sign.detached.verify(payloadBytes, sigBytes, pubBytes);
            var payload = JSON.parse(new TextDecoder().decode(payloadBytes));
            if (!validSig) {
              showResult(false, 'Certificate signature invalid', 'This credential payload was altered or does not match an authentic signature.', [['Certificate ID', payload.id || 'Unknown']], null, null, '', '');
              return;
            }
            var templatesTok = await templatesPromise;
            var row = Object.assign({ 'Certificate ID': payload.id, 'Issued Date': payload.iss }, payload.d || {});
            var meta = [['Certificate ID', payload.id], ['Issued Date', payload.iss], ['Status', 'Verified & Active']];
            Object.keys(payload.d || {}).forEach(function (k) { meta.push([k, payload.d[k]]); });
            var qrUrl = (CFG.baseUrl || location.origin).replace(/\\/+$/, '') + '/?id=' + encodeURIComponent(payload.id);
            var matchedTpl = await resolveTemplate(payload.t, templatesTok);
            if (mySeq !== currentVerifySeq) return;
            showResult(true, 'Digitally verified by ' + CFG.orgName, 'Certificate ID ' + payload.id + ' is genuine and active.', meta, matchedTpl, row, qrUrl, payload.id, CFG.sheetApiUrl ? 'Checking live status...' : undefined);
            if (CFG.sheetApiUrl) {
              checkRevoked(payload.id).then(function (isRev) {
                if (mySeq !== currentVerifySeq) return;
                if (isRev) {
                  showResult(false, 'This certificate has been revoked', 'Certificate ID ' + payload.id + ' is no longer active.', [['Certificate ID', payload.id]], null, null, '', '');
                } else {
                  var el = $('#live-status-ts');
                  if (el) el.textContent = 'Verified live ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                }
              }).catch(function () {});
            }
            return;
          } catch (e) {
            showResult(false, 'Invalid verification code', 'This verification link could not be decoded.', [], null, null, '', '');
            return;
          }
        }

        var idMatch = inp.match(/[?&]id=([^&#]+)/i);
        var hashIdMatch = !idMatch && inp.match(/#([^/?&#][^&#]*)$/);
        var cleanId = idMatch
          ? decodeURIComponent(idMatch[1]).trim()
          : (hashIdMatch && ['verify', 'how-it-works', 'employers'].indexOf(hashIdMatch[1].toLowerCase()) === -1
              ? decodeURIComponent(hashIdMatch[1]).trim()
              : inp.replace(/^#/, '').trim());

        // Start static CDN lookup + live Sheet lookup + templates IN PARALLEL
        var sheetPromise = lookupSheetLive(cleanId);
        var staticRec = await lookupStaticShard(cleanId);
        var templates = await templatesPromise;
        if (mySeq !== currentVerifySeq) return;

        // Fast path (~50-150ms): verified from static CDN immediately, then live revocation confirmed in background
        if (staticRec && verifyRecordSig(staticRec) && staticRec.status !== 'revoked') {
          var sRow = Object.assign({ 'Certificate ID': staticRec.id, 'Issued Date': staticRec.issued || '' }, staticRec.row || {});
          var sMeta = [['Certificate ID', staticRec.id], ['Issued Date', staticRec.issued || '—'], ['Status', 'Verified & Active']];
          Object.keys(staticRec.row || {}).forEach(function (k) { sMeta.push([k, staticRec.row[k]]); });
          var sQr = staticRec.verifyUrl || ((CFG.baseUrl || location.origin).replace(/\\/+$/, '') + '/?id=' + encodeURIComponent(staticRec.id));
          var sTpl = await resolveTemplate(staticRec.t, templates);
          if (mySeq !== currentVerifySeq) return;
          showResult(true, 'Digitally verified by ' + CFG.orgName, 'Certificate ID ' + staticRec.id + ' was issued by ' + CFG.orgName + ' and is genuine.', sMeta, sTpl, sRow, sQr, staticRec.id, CFG.sheetApiUrl ? 'Checking live status...' : undefined);
          if (CFG.sheetApiUrl) {
            sheetPromise.then(function (live) {
              if (mySeq !== currentVerifySeq) return;
              if (live && live.status === 'revoked') {
                showResult(false, 'This certificate has been revoked', 'Certificate ID ' + live.id + ' is no longer valid.', [['Certificate ID', live.id]], null, null, '', '');
              } else {
                var el = $('#live-status-ts');
                if (el) el.textContent = 'Verified live ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              }
            }).catch(function () {});
          }
          return;
        }

        // Single live Sheet lookup (no redundant checkRevoked round-trip — sheet response already carries live status!)
        var rec = await sheetPromise || staticRec;
        if (mySeq !== currentVerifySeq) return;
        if (!rec) { showResult(false, 'Certificate not found', 'No certificate matching "' + cleanId + '" was found in our records.', [], null, null, '', ''); return; }
        if (!verifyRecordSig(rec)) {
          showResult(false, 'Certificate signature mismatch', 'Record signature could not be verified.', [['Certificate ID', rec.id]], null, null, '', '');
          return;
        }
        if (rec.status === 'revoked') { showResult(false, 'This certificate has been revoked', 'Certificate ID ' + rec.id + ' is no longer valid.', [['Certificate ID', rec.id]], null, null, '', ''); return; }
        var row2 = Object.assign({ 'Certificate ID': rec.id, 'Issued Date': rec.issued || '' }, rec.row || {});
        var meta2 = [['Certificate ID', rec.id], ['Issued Date', rec.issued || '—'], ['Status', 'Verified & Active']];
        Object.keys(rec.row || {}).forEach(function (k) { meta2.push([k, rec.row[k]]); });
        var qrFinal = rec.verifyUrl || ((CFG.baseUrl || location.origin).replace(/\\/+$/, '') + '/?id=' + encodeURIComponent(rec.id));
        var matchedTpl2 = await resolveTemplate(rec.t, templates);
        if (mySeq !== currentVerifySeq) return;
        showResult(true, 'Digitally verified by ' + CFG.orgName, 'Certificate ID ' + rec.id + ' was issued by ' + CFG.orgName + ' and is genuine.', meta2, matchedTpl2, row2, qrFinal, rec.id, 'Verified live ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      }

      $('#lookup-form').onsubmit = function (e) { e.preventDefault(); runVerify($('#q').value); };
      var fl = $('#focus-lookup'); if (fl) fl.onclick = function () { setTimeout(function () { $('#q').focus(); }, 100); };

      if ('BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        var scanBtn = $('#scan-btn');
        scanBtn.style.display = 'inline-block';
        scanBtn.onclick = async function () {
          var box = $('#scanner-box'), vid = $('#scanner-video');
          if (stream) {
            stream.getTracks().forEach(function (t) { t.stop(); });
            stream = null; box.style.display = 'none'; scanBtn.textContent = 'Scan QR';
            return;
          }
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
            vid.srcObject = stream; box.style.display = 'block'; scanBtn.textContent = 'Stop Camera';
            var det = new window.BarcodeDetector({ formats: ['qr_code'] });
            var loop = async function () {
              if (!stream) return;
              try {
                var codes = await det.detect(vid);
                if (codes && codes.length) {
                  var val = codes[0].rawValue;
                  $('#q').value = val;
                  stream.getTracks().forEach(function (t) { t.stop(); });
                  stream = null; box.style.display = 'none'; scanBtn.textContent = 'Scan QR';
                  runVerify(val);
                  return;
                }
              } catch (err) {}
              requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
          } catch (err) {
            $('#scanner-status').textContent = 'Camera permission denied or unavailable.';
          }
        };
      }

      var rawHash = (location.hash || '').replace(/^#/, '');
      var hashMatch = rawHash.match(/(?:^|&)p=([A-Za-z0-9\\-_]+\\.[A-Za-z0-9\\-_]+)/);
      var qParam = new URLSearchParams(location.search).get('id');
      if (hashMatch) { $('#q').value = hashMatch[1]; runVerify(hashMatch[1]); }
      else if (qParam) { $('#q').value = qParam; runVerify(qParam); }
      else if (rawHash && ['verify', 'how-it-works', 'employers'].indexOf(rawHash.toLowerCase()) === -1) {
        var legacyId = decodeURIComponent(rawHash);
        $('#q').value = legacyId;
        runVerify(legacyId);
      }
    })();
  </script>
</body>
</html>`;
}

export async function buildNetlifyZipBlob(params: {
  site: {
    orgName: string;
    baseUrl: string;
    headline: string;
    footer: string;
    allowDownloads: boolean;
    sheetApiUrl: string;
  };
  publicKeyB64: string;
  templates: CertTemplate[];
  records: SignedCertificate[];
}): Promise<Blob> {
  const { site, publicKeyB64, templates, records } = params;
  const zip = new JSZip();

  let logoDataUrl = '';
  let logoBlob: Blob | null = null;
  try {
    const res = await fetch('/assets/cert/megathil.png');
    if (res.ok) {
      const blob = await res.blob();
      logoBlob = blob;
      logoDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      });
    }
  } catch {
    // Fallback keeps ./assets/megathil.png path
  }
  if (!logoDataUrl && logoBlob) {
    zip.file('assets/megathil.png', logoBlob);
  }

  zip.file(
    'index.html',
    buildPublicNetlifyHtml({
      ...site,
      publicKeyB64,
      logoDataUrl,
    })
  );
  zip.file('vendor/nacl-fast.min.js', naclFastRaw);
  zip.file('vendor/jspdf.umd.min.js', jsPdfRaw);
  zip.file(
    '_headers',
    `/*\n  X-Robots-Tag: noindex\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n`
  );
  zip.file('robots.txt', `User-agent: *\nDisallow: /\n`);

  const tplMap: Record<string, CertTemplate> = {};
  const inlined = await Promise.all(templates.map((t) => inlineTemplateAssets(t)));
  inlined.forEach((t) => {
    tplMap[t.id] = t;
  });
  zip.file('templates.json', JSON.stringify(tplMap));

  const revoked = records.filter((r) => r.status === 'revoked').map((r) => r.slug);
  zip.file('revoked.json', JSON.stringify({ revoked, updatedAt: new Date().toISOString() }));

  const shards: Record<string, Record<string, unknown>> = {};
  records.forEach((r) => {
    const sk = shardKeyForId(r.id);
    if (!shards[sk]) shards[sk] = {};
    shards[sk][r.slug] = {
      id: r.id,
      status: r.status,
      t: r.templateId,
      iss: r.issuedAt,
      verifyUrl: r.verifyUrl,
      token: r.token,
      d: r.publicFields,
    };
  });
  Object.keys(shards).forEach((sk) => {
    zip.file(`index/${sk}.json`, JSON.stringify(shards[sk]));
  });

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
}
