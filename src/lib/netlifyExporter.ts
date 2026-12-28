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
  pqPublicKeyB64?: string;
  retiredPublicKeys?: {
    keyId: string;
    publicKeyB64: string;
    pqPublicKeyB64?: string;
  }[];
  logoDataUrl?: string;
}): string {
  const org = escapeHtml(params.orgName || 'Megathil');
  const logoSrc = params.logoDataUrl || './assets/megathil.png';
  const contactEmail = 'contactus@megathil.com';

  // Public keys stay embedded silently in runtime JS for cryptographic checks — never shown in UI
  const bootConfig = JSON.stringify({
    orgName: params.orgName || 'Megathil',
    baseUrl: params.baseUrl || 'https://verify-megathil.netlify.app/',
    sheetApiUrl: (params.sheetApiUrl || '').trim(),
    allowDownloads: params.allowDownloads !== false,
    _pk: params.publicKeyB64,
    _pqPk: params.pqPublicKeyB64 || '',
    _pqAlg: 'ML-DSA-65',
    _retiredKeys: (params.retiredPublicKeys || []).map((k) => ({
      pk: k.publicKeyB64,
      pqPk: k.pqPublicKeyB64 || '',
    })),
  });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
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

    /* Signature Megathil spectrum ribbon with subtle flowing shimmer */
    .spectrum-bar {
      height: 4px;
      width: 100%;
      background: linear-gradient(90deg, #0fb89c 0%, #0b2d8a 26%, #6d28f5 54%, #e8489c 78%, #0fb89c 100%);
      background-size: 200% 100%;
      animation: spectrumFlow 9s linear infinite;
    }
    @keyframes spectrumFlow {
      0% { background-position: 0% 50%; }
      100% { background-position: 200% 50%; }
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
      height: 460px;
      pointer-events: none;
      overflow: hidden;
      background-image: radial-gradient(rgba(11, 45, 138, 0.075) 1px, transparent 1px);
      background-size: 26px 26px;
      -webkit-mask-image: radial-gradient(ellipse 68% 78% at 50% 24%, #000 30%, transparent 100%);
      mask-image: radial-gradient(ellipse 68% 78% at 50% 24%, #000 30%, transparent 100%);
    }
    .aurora-orb {
      position: absolute;
      border-radius: 50%;
      filter: blur(68px);
      pointer-events: none;
      opacity: 0.42;
      will-change: transform;
    }
    .aurora-orb.teal {
      width: 340px; height: 340px;
      top: -90px; left: -60px;
      background: rgba(15, 184, 156, 0.36);
      animation: orbFloatA 15s ease-in-out infinite alternate;
    }
    .aurora-orb.violet {
      width: 360px; height: 360px;
      top: -110px; right: -70px;
      background: rgba(109, 40, 245, 0.30);
      animation: orbFloatB 18s ease-in-out infinite alternate;
    }
    .aurora-orb.rose {
      width: 260px; height: 260px;
      top: 120px; left: 50%;
      transform: translateX(-50%);
      background: rgba(232, 72, 156, 0.16);
      animation: orbFloatC 14s ease-in-out infinite alternate;
    }
    @keyframes orbFloatA {
      0% { transform: translate3d(0, 0, 0) scale(1); }
      100% { transform: translate3d(38px, 24px, 0) scale(1.1); }
    }
    @keyframes orbFloatB {
      0% { transform: translate3d(0, 0, 0) scale(1); }
      100% { transform: translate3d(-40px, 30px, 0) scale(1.08); }
    }
    @keyframes orbFloatC {
      0% { transform: translate3d(-50%, 0, 0) scale(1); }
      100% { transform: translate3d(-46%, -22px, 0) scale(1.12); }
    }
    @keyframes fadeUp {
      from { opacity: 0; transform: translate3d(0, 14px, 0); }
      to { opacity: 1; transform: translate3d(0, 0, 0); }
    }
    .hero-inner { position: relative; z-index: 1; }
    .verify-shell {
      max-width: 740px;
      margin: 0 auto;
      text-align: center;
    }
    .verify-shell h1 {
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: clamp(2rem, 5.4vw, 3.35rem);
      font-weight: 800;
      letter-spacing: -0.035em;
      line-height: 1.08;
      color: var(--ink);
      margin: 0 0 12px;
      text-wrap: balance;
      animation: fadeUp 480ms cubic-bezier(.22, 1, .36, 1) both;
    }
    .title-accent {
      background: linear-gradient(96deg, #0b2d8a 0%, #6d28f5 48%, #0fb89c 100%);
      background-size: 160% 100%;
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      animation: spectrumFlow 10s ease-in-out infinite alternate;
    }
    .hero-sub {
      margin: 0 auto 28px;
      max-width: 520px;
      font-size: 15.5px;
      color: var(--muted);
      font-weight: 500;
      animation: fadeUp 540ms 60ms cubic-bezier(.22, 1, .36, 1) both;
    }
    .lookup-card {
      background: var(--surface);
      border: 1px solid rgba(11, 45, 138, 0.12);
      border-radius: 18px;
      padding: 8px;
      box-shadow:
        0 24px 54px -26px rgba(11, 45, 138, 0.28),
        0 4px 14px -6px rgba(15, 184, 156, 0.16);
      transition: box-shadow 200ms ease, border-color 200ms ease, transform 200ms ease;
      animation: fadeUp 580ms 110ms cubic-bezier(.22, 1, .36, 1) both;
    }
    .lookup-card:focus-within {
      border-color: rgba(109, 40, 245, 0.44);
      transform: translateY(-1px);
      box-shadow:
        0 28px 60px -26px rgba(109, 40, 245, 0.30),
        0 0 0 4px rgba(15, 184, 156, 0.16);
    }
    .lookup-card.pulse {
      animation: cardPulse 620ms ease;
    }
    @keyframes cardPulse {
      0% { box-shadow: 0 0 0 0 rgba(109, 40, 245, 0.36); }
      70% { box-shadow: 0 0 0 12px rgba(15, 184, 156, 0); }
      100% { box-shadow: 0 24px 54px -26px rgba(11, 45, 138, 0.28); }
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
      padding: 0 6px 0 14px;
    }
    .clear-btn {
      display: none;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 0;
      background: #eef2ff;
      color: var(--mgt-blue);
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      touch-action: manipulation;
      transition: background 150ms ease, transform 120ms ease;
    }
    .clear-btn.show { display: inline-flex; }
    .clear-btn:hover { background: #e0e7ff; }
    .clear-btn:active { transform: scale(0.9); }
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
      position: relative;
      overflow: hidden;
      border: 0;
      border-radius: 12px;
      padding: 12.5px 22px;
      min-height: 46px;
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
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
      box-shadow: 0 10px 22px -12px rgba(11, 45, 138, 0.6);
      transition: transform 140ms cubic-bezier(.22, 1, .36, 1), filter 160ms ease, box-shadow 160ms ease;
    }
    .btn::after {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.24) 50%, transparent 70%);
      transform: translateX(-120%);
      transition: transform 560ms ease;
      pointer-events: none;
    }
    .btn:hover::after { transform: translateX(120%); }
    .btn:hover {
      filter: brightness(1.06);
      box-shadow: 0 14px 26px -12px rgba(109, 40, 245, 0.52);
    }
    .btn:active { transform: scale(0.97); }
    .btn.secondary {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--line);
      box-shadow: none;
    }
    .btn.secondary::after { display: none; }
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
    .btn.sm { padding: 9px 14px; min-height: 38px; font-size: 13px; border-radius: 10px; }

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
      animation: fadeUp 620ms 160ms cubic-bezier(.22, 1, .36, 1) both;
    }
    .trust-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .trust-item svg { color: var(--mgt-teal-dark); flex-shrink: 0; }
    .trust-dot { color: #cbd5e1; }

    /* Interactive animated QR viewfinder */
    .scanner-box {
      margin: 16px auto 0;
      background: #071b52;
      border-radius: 16px;
      padding: 12px;
      display: none;
      max-width: 400px;
      box-shadow: 0 22px 46px -22px rgba(7, 27, 82, 0.52);
      animation: panelRise 280ms cubic-bezier(.22, 1, .36, 1) both;
    }
    .scanner-frame {
      position: relative;
      border-radius: 10px;
      overflow: hidden;
      background: #000;
    }
    .scanner-box video { width: 100%; border-radius: 10px; display: block; }
    .scan-laser {
      position: absolute;
      left: 10%;
      right: 10%;
      height: 2.5px;
      border-radius: 99px;
      background: linear-gradient(90deg, transparent, #3ef0cc, #6d28f5, transparent);
      box-shadow: 0 0 12px rgba(62, 240, 204, 0.85);
      animation: laserSweep 2.1s ease-in-out infinite alternate;
      pointer-events: none;
    }
    @keyframes laserSweep {
      0% { top: 14%; }
      100% { top: 84%; }
    }
    .scanner-corner {
      position: absolute;
      width: 22px;
      height: 22px;
      border-color: #3ef0cc;
      border-style: solid;
      pointer-events: none;
    }
    .scanner-corner.tl { top: 12px; left: 12px; border-width: 3px 0 0 3px; border-top-left-radius: 6px; }
    .scanner-corner.tr { top: 12px; right: 12px; border-width: 3px 3px 0 0; border-top-right-radius: 6px; }
    .scanner-corner.bl { bottom: 12px; left: 12px; border-width: 0 0 3px 3px; border-bottom-left-radius: 6px; }
    .scanner-corner.br { bottom: 12px; right: 12px; border-width: 0 3px 3px 0; border-bottom-right-radius: 6px; }
    .scanner-box p { color: #dbeafe; font-size: 12.5px; margin: 9px 0 2px; }

    /* Compact colorful 3-tile highlights strip */
    .highlights {
      margin-top: 48px;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }
    .highlight-card {
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 20px;
      display: flex;
      align-items: flex-start;
      gap: 14px;
      text-align: left;
      cursor: pointer;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
      box-shadow: 0 14px 32px -28px rgba(11, 45, 138, 0.3);
      transition: transform 200ms cubic-bezier(.22, 1, .36, 1), border-color 180ms ease, box-shadow 200ms ease;
      animation: fadeUp 620ms cubic-bezier(.22, 1, .36, 1) both;
    }
    .highlight-card:nth-child(1) { animation-delay: 200ms; }
    .highlight-card:nth-child(2) { animation-delay: 270ms; }
    .highlight-card:nth-child(3) { animation-delay: 340ms; }
    .highlight-card:hover {
      transform: translateY(-4px);
      border-color: rgba(11, 45, 138, 0.28);
      box-shadow: 0 22px 42px -28px rgba(11, 45, 138, 0.36);
    }
    .highlight-card:active { transform: scale(0.98); }
    .highlight-card:hover .hl-icon { transform: scale(1.08) rotate(-4deg); }
    .hl-icon {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      transition: transform 220ms cubic-bezier(.22, 1, .36, 1);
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
      width: 38px;
      height: 38px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      margin-top: 1px;
      animation: iconPop 420ms 100ms cubic-bezier(.2, 1.3, .36, 1) both;
    }
    @keyframes iconPop {
      0% { transform: scale(0.5); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }
    .status-banner.ok .status-icon { background: #ccfbf1; color: var(--ok-deep); }
    .status-banner.bad .status-icon { background: #ffe4e6; color: var(--bad); }
    .check-draw path, .check-draw polyline {
      stroke-dasharray: 28;
      stroke-dashoffset: 28;
      animation: drawCheck 460ms 220ms cubic-bezier(.22, 1, .36, 1) forwards;
    }
    @keyframes drawCheck {
      to { stroke-dashoffset: 0; }
    }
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
      transition: border-color 150ms ease, background 150ms ease, transform 140ms ease;
    }
    .fact.copyable { cursor: pointer; touch-action: manipulation; }
    .fact.copyable:hover { border-color: rgba(11, 45, 138, 0.34); background: #eef4ff; }
    .fact.copyable:active { transform: scale(0.98); }
    .fact dt {
      font-size: 11px;
      font-weight: 700;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 3px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .fact-hint { font-size: 10px; font-weight: 600; color: var(--mgt-teal-dark); text-transform: none; letter-spacing: 0; }
    .fact dd {
      margin: 0;
      font-weight: 700;
      font-size: 14px;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
      word-break: break-word;
    }

    .canvas-stage {
      position: relative;
      margin-top: 20px;
      background: linear-gradient(145deg, #f1f5fb 0%, #f5f3ff 100%);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px;
      cursor: zoom-in;
      transition: border-color 180ms ease, box-shadow 180ms ease;
    }
    .canvas-stage:hover {
      border-color: rgba(11, 45, 138, 0.28);
      box-shadow: 0 18px 34px -22px rgba(7, 27, 82, 0.3);
    }
    .zoom-hint {
      position: absolute;
      right: 22px;
      bottom: 22px;
      background: rgba(7, 27, 82, 0.8);
      color: #fff;
      font-size: 11.5px;
      font-weight: 600;
      padding: 5px 10px;
      border-radius: 8px;
      backdrop-filter: blur(6px);
      display: inline-flex;
      align-items: center;
      gap: 5px;
      pointer-events: none;
      opacity: 0.9;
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

    /* Interactive animated loading card */
    .loading-card {
      margin-top: 30px;
      padding: 32px 24px;
      background: var(--surface);
      border: 1px solid rgba(11, 45, 138, 0.12);
      border-radius: 20px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      box-shadow: 0 20px 44px -30px rgba(11, 45, 138, 0.28);
      animation: panelRise 260ms cubic-bezier(.22, 1, .36, 1) both;
    }
    .loading-row {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 15px;
      font-weight: 700;
      color: var(--ink);
    }
    .loading-bar {
      width: min(260px, 80%);
      height: 5px;
      border-radius: 99px;
      background: #e8eef8;
      overflow: hidden;
      position: relative;
    }
    .loading-bar::before {
      content: "";
      position: absolute;
      inset: 0;
      width: 45%;
      border-radius: 99px;
      background: linear-gradient(90deg, #0fb89c, #0b2d8a, #6d28f5);
      animation: barSlide 1.15s ease-in-out infinite;
    }
    @keyframes barSlide {
      0% { transform: translateX(-110%); }
      100% { transform: translateX(250%); }
    }
    .spinner {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 2.5px solid rgba(11, 45, 138, 0.14);
      border-top-color: #0fb89c;
      border-right-color: #6d28f5;
      animation: spin 0.7s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }

    /* Celebratory confetti particles */
    .confetti-layer {
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 80;
    }
    .confetti-piece {
      position: absolute;
      width: 8px;
      height: 12px;
      border-radius: 2px;
      opacity: 0;
      animation: confettiFall var(--dur, 1.5s) cubic-bezier(.15, .6, .35, 1) forwards;
    }
    @keyframes confettiFall {
      0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); opacity: 1; }
      100% { transform: translate3d(var(--dx, 0px), var(--dy, 260px), 0) rotate(var(--rot, 420deg)) scale(0.75); opacity: 0; }
    }

    /* Full-screen Certificate Lightbox */
    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 70;
      background: rgba(7, 27, 82, 0.88);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 16px;
      gap: 14px;
    }
    .lightbox.open { display: flex; animation: fadeIn 200ms ease both; }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    .lightbox img {
      max-width: 100%;
      max-height: 76vh;
      border-radius: 10px;
      background: #fff;
      box-shadow: 0 28px 80px rgba(0, 0, 0, 0.5);
      touch-action: pinch-zoom;
    }
    .lightbox-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      justify-content: center;
    }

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
    .share-toast.show {
      display: flex;
      animation: toastSlide 360ms cubic-bezier(.2, 1.25, .36, 1) both;
    }
    @keyframes toastSlide {
      from { opacity: 0; transform: translate3d(0, 22px, 0) scale(0.95); }
      to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    }
    .share-toast h4 { margin: 0 0 2px; font-family: "Plus Jakarta Sans", sans-serif; font-size: 14px; font-weight: 700; color: var(--ink); }
    .share-toast p { margin: 0 0 10px; font-size: 12.5px; color: var(--muted); }
    .toast-close {
      background: transparent;
      border: 0;
      color: #94a3b8;
      font-size: 20px;
      line-height: 1;
      cursor: pointer;
      padding: 4px;
      flex-shrink: 0;
      touch-action: manipulation;
    }
    .toast-close:hover { color: var(--ink); }

    /* LinkedIn Share Modal (becomes native-feel bottom sheet on mobile) */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 60;
      background: rgba(7, 27, 82, 0.56);
      backdrop-filter: blur(5px);
      -webkit-backdrop-filter: blur(5px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .modal-backdrop.open { display: flex; animation: fadeIn 180ms ease both; }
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
      animation: modalPop 280ms cubic-bezier(.2, 1.18, .36, 1) both;
    }
    @keyframes modalPop {
      from { opacity: 0; transform: translate3d(0, 18px, 0) scale(0.96); }
      to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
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
      .container { padding: 0 14px; }
      .topbar-inner { height: 60px; }
      .contact-link { display: none; }
      .brand-logo img { height: 34px; }
      main { padding: 28px 0 36px; }
      .hero-sub { font-size: 14.5px; margin-bottom: 20px; }
      .lookup-card { border-radius: 16px; padding: 10px; }
      .lookup-form { flex-direction: column; align-items: stretch; gap: 8px; }
      .input-wrap {
        min-width: 0;
        width: 100%;
        background: #f8faff;
        border: 1px solid var(--line);
        border-radius: 12px;
        padding: 0 8px 0 12px;
      }
      .lookup-form input { font-size: 16px; padding: 13px 4px 13px 0; }
      .lookup-form .btn { width: 100%; min-height: 48px; font-size: 14.5px; }
      .trust-row { gap: 6px 10px; font-size: 12px; }
      .highlight-card { padding: 16px; border-radius: 15px; }
      .result-panel { padding: 0 14px 18px; border-radius: 16px; }
      .result-panel::before { margin: 0 -14px 16px; }
      .status-banner { padding: 14px; }
      .status-banner h2 { font-size: 16px; }
      .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 14px; }
      .fact { padding: 10px 11px; }
      .fact.span-2 { grid-column: span 2; }
      .canvas-stage { padding: 10px; margin-top: 16px; }
      .zoom-hint { right: 16px; bottom: 16px; font-size: 11px; padding: 4px 8px; }
      .action-bar { flex-direction: column; align-items: stretch; gap: 10px; margin-top: 16px; }
      .action-buttons { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
      .action-buttons .btn.linkedin { grid-column: span 2; }
      .action-buttons .btn { width: 100%; padding: 11px 10px; font-size: 13px; }
      .timestamp { text-align: center; }
      .modal-backdrop { align-items: flex-end; padding: 0; }
      .modal {
        max-width: none;
        border-radius: 22px 22px 0 0;
        padding: 0 18px calc(18px + env(safe-area-inset-bottom, 0px));
        animation: sheetUp 300ms cubic-bezier(.22, 1, .36, 1) both;
        max-height: 90vh;
        overflow-y: auto;
      }
      @keyframes sheetUp {
        from { opacity: 0; transform: translateY(100%); }
        to { opacity: 1; transform: translateY(0); }
      }
      .modal::before { margin: 0 -18px 16px; }
      .post-box { font-size: 16px; min-height: 128px; }
      .modal-actions { grid-template-columns: 1fr; }
      .share-toast {
        left: 14px;
        right: 14px;
        bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        max-width: none;
      }
      .footer { padding: 24px 0 calc(24px + env(safe-area-inset-bottom, 0px)); }
      .footer-inner { justify-content: center; text-align: center; }
      .footer-brand { justify-content: center; }
    }
    @media (max-width: 420px) {
      .safety-label-long { display: none; }
      .safety-label-short { display: inline; }
    }
    .safety-label-short { display: none; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
      }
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
          <span class="safety-label-long">Tamper-proof registry</span>
          <span class="safety-label-short">Verified</span>
        </span>
        <a href="mailto:${contactEmail}" class="contact-link">${contactEmail}</a>
      </div>
    </div>
  </header>

  <main id="verify">
    <div class="hero-backdrop" aria-hidden="true">
      <div class="aurora-orb teal"></div>
      <div class="aurora-orb violet"></div>
      <div class="aurora-orb rose"></div>
    </div>
    <div class="container hero-inner">
      <section class="verify-shell">
        <h1>Verify a <span class="title-accent">Certificate</span></h1>
        <p class="hero-sub">Instant authenticity check for ${org} credentials issued to learners and graduates.</p>
        <div class="lookup-card" id="lookup-card">
          <form class="lookup-form" id="lookup-form">
            <div class="input-wrap">
              <svg class="input-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input id="q" type="text" inputmode="text" enterkeyhint="search" autocapitalize="characters" spellcheck="false" placeholder="Enter Certificate ID or scan QR" autocomplete="off" />
              <button type="button" class="clear-btn" id="clear-btn" aria-label="Clear input">&times;</button>
            </div>
            <button class="btn" type="submit" id="verify-btn">Verify</button>
            <button class="btn secondary" type="button" id="scan-btn" style="display:none;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="7" width="4" height="4"/><rect x="13" y="7" width="4" height="4"/><rect x="7" y="13" width="4" height="4"/><path d="M13 13h4v4h-4"/></svg>
              Scan QR
            </button>
          </form>
        </div>
        <div class="trust-row">
          <span class="trust-item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            Ed25519 + ML-DSA-65 quantum-safe
          </span>
          <span class="trust-dot">·</span>
          <span class="trust-item">Live revocation check</span>
          <span class="trust-dot">·</span>
          <span class="trust-item">Instant PDF &amp; LinkedIn share</span>
        </div>
        <div class="scanner-box" id="scanner-box">
          <div class="scanner-frame">
            <video id="scanner-video" autoplay playsinline muted></video>
            <div class="scan-laser" aria-hidden="true"></div>
            <span class="scanner-corner tl" aria-hidden="true"></span>
            <span class="scanner-corner tr" aria-hidden="true"></span>
            <span class="scanner-corner bl" aria-hidden="true"></span>
            <span class="scanner-corner br" aria-hidden="true"></span>
          </div>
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
        <span class="footer-meta">Protected by Ed25519 + ML-DSA-65 (FIPS 204) hybrid signatures · <span id="checked-at">Verified Registry</span></span>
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

  <!-- Full-screen Certificate Lightbox -->
  <div class="lightbox" id="cert-lightbox" role="dialog" aria-modal="true" aria-label="Certificate full preview">
    <img id="lightbox-img" alt="Verified certificate preview" />
    <div class="lightbox-bar">
      <button type="button" class="btn sm" id="lightbox-dl-pdf" style="display:none;">Download PDF</button>
      <button type="button" class="btn secondary sm" id="lightbox-close">Close Preview</button>
    </div>
  </div>
  <div class="confetti-layer" id="confetti-layer" aria-hidden="true"></div>

  <script src="./vendor/nacl-fast.min.js"></script>
  <script src="./vendor/mldsa65.min.js"></script>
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
            if (rec) return { found: true, _source: 'static', id: rec.id, status: rec.status || 'valid', t: rec.t, issued: rec.iss, verifyUrl: rec.verifyUrl, token: rec.token || '', pqSig: rec.pqSig || '', sigAlg: rec.sigAlg || '', row: rec.d };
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
      function getVerifyKeyCandidates() {
        var list = [];
        if (CFG._pk) list.push({ pk: CFG._pk, pqPk: CFG._pqPk || '' });
        if (Array.isArray(CFG._retiredKeys)) {
          for (var i = 0; i < CFG._retiredKeys.length; i++) {
            if (CFG._retiredKeys[i] && CFG._retiredKeys[i].pk) {
              list.push({ pk: CFG._retiredKeys[i].pk, pqPk: CFG._retiredKeys[i].pqPk || '' });
            }
          }
        }
        return list;
      }
      function verifyRecordSig(rec) {
        if (!rec || !rec.token || !window.nacl || !CFG._pk) return true;
        try {
          var tp = rec.token.split('.');
          var pBytes = b64uToBytes(tp[0]);
          var sBytes = b64uToBytes(tp[1]);
          if (sBytes.length !== 64) return false;
          var cands = getVerifyKeyCandidates();
          var hasPq = Boolean(rec.pqSig);
          var pqSigBytes = hasPq ? b64uToBytes(rec.pqSig) : null;
          if (hasPq && (!window.mgtPq || typeof window.mgtPq.verify65 !== 'function' || pqSigBytes.length !== 3309)) {
            return false;
          }
          for (var ci = 0; ci < cands.length; ci++) {
            var c = cands[ci];
            var edOk = false;
            try { edOk = window.nacl.sign.detached.verify(pBytes, sBytes, b64uToBytes(c.pk)); } catch (eEd) { edOk = false; }
            if (!edOk) continue;
            if (hasPq) {
              if (!c.pqPk) continue;
              var pqPubBytes = b64uToBytes(c.pqPk);
              if (pqPubBytes.length !== 1952) continue;
              if (!window.mgtPq.verify65(pqSigBytes, pBytes, pqPubBytes)) continue;
              rec._verifiedAlg = 'Ed25519 + ML-DSA-65';
              return true;
            }
            rec._verifiedAlg = 'Ed25519';
            return true;
          }
          return false;
        } catch (e) {
          return false;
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

      function fireConfetti() {
        try {
          if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
          var layer = $('#confetti-layer');
          if (!layer) return;
          layer.innerHTML = '';
          var colors = ['#0fb89c', '#0b2d8a', '#6d28f5', '#e8489c', '#f59e0b', '#3ef0cc'];
          var cx = Math.round(window.innerWidth * 0.5);
          var startY = Math.min(260, Math.round(window.innerHeight * 0.34));
          for (var i = 0; i < 34; i++) {
            var p = document.createElement('span');
            p.className = 'confetti-piece';
            var angle = (Math.random() - 0.5) * 2.4;
            var dist = 120 + Math.random() * 220;
            var dx = Math.round(Math.sin(angle) * dist);
            var dy = Math.round(140 + Math.random() * 260);
            p.style.left = (cx + (Math.random() - 0.5) * 140) + 'px';
            p.style.top = startY + 'px';
            p.style.background = colors[i % colors.length];
            p.style.setProperty('--dx', dx + 'px');
            p.style.setProperty('--dy', dy + 'px');
            p.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 900) + 'deg');
            p.style.setProperty('--dur', (1.1 + Math.random() * 0.7).toFixed(2) + 's');
            p.style.animationDelay = (Math.random() * 140).toFixed(0) + 'ms';
            layer.appendChild(p);
          }
          setTimeout(function () { if (layer) layer.innerHTML = ''; }, 2100);
        } catch (err) {}
      }

      function openLightbox(dataUrl, dlFn) {
        var lb = $('#cert-lightbox'), img = $('#lightbox-img'), dl = $('#lightbox-dl-pdf');
        if (!lb || !img) return;
        img.src = dataUrl;
        if (dl && dlFn && CFG.allowDownloads) {
          dl.style.display = 'inline-flex';
          dl.onclick = dlFn;
        } else if (dl) {
          dl.style.display = 'none';
        }
        lb.classList.add('open');
      }
      function closeLightbox() {
        var lb = $('#cert-lightbox');
        if (lb) lb.classList.remove('open');
      }
      (function wireLightboxAndUX() {
        var lb = $('#cert-lightbox'), lbc = $('#lightbox-close');
        if (lbc) lbc.onclick = closeLightbox;
        if (lb) lb.onclick = function (e) { if (e.target === lb) closeLightbox(); };
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeLightbox(); });
        var q = $('#q'), clr = $('#clear-btn'), card = $('#lookup-card');
        if (q && clr) {
          var syncClear = function () { clr.classList.toggle('show', !!q.value.trim()); };
          q.addEventListener('input', syncClear);
          clr.onclick = function () {
            q.value = '';
            syncClear();
            q.focus();
          };
          syncClear();
        }
        var hlCards = document.querySelectorAll('.highlight-card');
        hlCards.forEach(function (hc) {
          hc.onclick = function () {
            if (q) {
              q.focus();
              q.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            if (card) {
              card.classList.remove('pulse');
              void card.offsetWidth;
              card.classList.add('pulse');
            }
          };
        });
      })();

      async function showResult(ok, title, desc, metaRows, tpl, certRow, qrUrl, cid, liveLabel) {
        hideShareToast();
        var hlStrip = $('#highlights-strip');
        if (hlStrip) hlStrip.style.display = 'none';
        var box = $('#result'); box.innerHTML = '';
        var panel = document.createElement('div'); panel.className = 'result-panel';
        var st = document.createElement('div'); st.className = 'status-banner ' + (ok ? 'ok' : 'bad');
        var iconSvg = ok
          ? '<svg class="check-draw" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
          : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
        st.innerHTML = '<div class="status-left"><div class="status-icon">' + iconSvg + '</div><div><h2>' + escapeText(title) + '</h2><p>' + escapeText(desc) + '</p></div></div>';
        panel.appendChild(st);
        if (metaRows && metaRows.length) {
          var dl = document.createElement('dl'); dl.className = 'facts';
          metaRows.forEach(function (m) {
            var isId = String(m[0] || '').toLowerCase().indexOf('id') !== -1;
            var d = document.createElement('div');
            d.className = 'fact' + (isId ? ' span-2 copyable' : '');
            d.innerHTML = '<dt>' + escapeText(m[0]) + (isId ? '<span class="fact-hint">Tap to copy</span>' : '') + '</dt><dd>' + escapeText(m[1]) + '</dd>';
            if (isId) {
              d.onclick = function () {
                if (navigator.clipboard) navigator.clipboard.writeText(String(m[1] || '')).catch(function () {});
                var h = d.querySelector('.fact-hint');
                if (h) { h.textContent = 'Copied!'; setTimeout(function () { h.textContent = 'Tap to copy'; }, 1400); }
              };
            }
            dl.appendChild(d);
          });
          panel.appendChild(dl);
        }
        var ts = null;
        if (ok && tpl && certRow) {
          var cw = document.createElement('div'); cw.className = 'canvas-stage';
          var cv = document.createElement('canvas'); cv.id = 'cert-cv';
          var zh = document.createElement('span'); zh.className = 'zoom-hint';
          zh.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg> Tap to zoom';
          cw.appendChild(cv); cw.appendChild(zh); panel.appendChild(cw);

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

          // Wire tap-to-zoom lightbox on certificate preview
          cw.onclick = function () {
            try { openLightbox(cv.toDataURL('image/png'), doDownloadPdf); } catch (e) {}
          };

          // Append verified banner & details IMMEDIATELY before canvas paints
          box.appendChild(panel);
          $('#checked-at').textContent = 'Last checked ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          fireConfetti();
          if (window.innerWidth <= 720) {
            setTimeout(function () { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
          }

          renderCert(cv, tpl, certRow, qrUrl).catch(function () {});

          setTimeout(function () {
            if (activeShareCtx && activeShareCtx.cid === cid && !$('#li-modal').classList.contains('open')) {
              $('#share-toast').classList.add('show');
            }
          }, 700);
          return;
        }
        box.appendChild(panel);
        $('#checked-at').textContent = 'Last checked ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }

      var currentVerifySeq = 0;
      async function runVerify(rawInput) {
        var inp = String(rawInput || '').trim(); if (!inp) return;
        var mySeq = ++currentVerifySeq;
        var clr = $('#clear-btn'); if (clr) clr.classList.add('show');
        var hlStrip = $('#highlights-strip');
        if (hlStrip) hlStrip.style.display = 'none';
        var resEl = $('#result');
        resEl.innerHTML = '<div class="loading-card"><div class="loading-row"><span class="spinner" aria-hidden="true"></span><span>Verifying credential...</span></div><div class="loading-bar" aria-hidden="true"></div></div>';
        if (window.innerWidth <= 720) {
          setTimeout(function () { resEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 60);
        }
        hideShareToast();
        var tokenMatch = inp.match(/#p=([A-Za-z0-9\\-_]+\\.[A-Za-z0-9\\-_]+)/) || inp.match(/([A-Za-z0-9\\-_]{16,}\\.[A-Za-z0-9\\-_]{40,})/);
        var templatesPromise = loadTemplates();

        if (tokenMatch) {
          var parts = tokenMatch[1].split('.');
          try {
            var payloadBytes = b64uToBytes(parts[0]), sigBytes = b64uToBytes(parts[1]);
            var validSig = false;
            var tokCands = getVerifyKeyCandidates();
            if (window.nacl && sigBytes.length === 64) {
              for (var ti = 0; ti < tokCands.length; ti++) {
                try {
                  if (window.nacl.sign.detached.verify(payloadBytes, sigBytes, b64uToBytes(tokCands[ti].pk))) {
                    validSig = true;
                    break;
                  }
                } catch (eTok) {}
              }
            }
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
          var sMeta = [['Certificate ID', staticRec.id], ['Issued Date', staticRec.issued || '—'], ['Status', 'Verified & Active'], ['Security', staticRec._verifiedAlg || 'Ed25519']];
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
        if (staticRec && staticRec.pqSig && !rec.pqSig) {
          rec.pqSig = staticRec.pqSig;
          rec.sigAlg = staticRec.sigAlg;
        }
        if (!verifyRecordSig(rec)) {
          showResult(false, 'Certificate signature mismatch', 'Hybrid signature check failed — record could not be verified.', [['Certificate ID', rec.id]], null, null, '', '');
          return;
        }
        if (rec.status === 'revoked') { showResult(false, 'This certificate has been revoked', 'Certificate ID ' + rec.id + ' is no longer valid.', [['Certificate ID', rec.id]], null, null, '', ''); return; }
        var row2 = Object.assign({ 'Certificate ID': rec.id, 'Issued Date': rec.issued || '' }, rec.row || {});
        var meta2 = [['Certificate ID', rec.id], ['Issued Date', rec.issued || '—'], ['Status', 'Verified & Active'], ['Security', rec._verifiedAlg || 'Ed25519']];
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
        scanBtn.style.display = 'inline-flex';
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
  pqPublicKeyB64?: string;
  retiredPublicKeys?: {
    keyId: string;
    publicKeyB64: string;
    pqPublicKeyB64?: string;
  }[];
  templates: CertTemplate[];
  records: SignedCertificate[];
}): Promise<Blob> {
  const { site, publicKeyB64, pqPublicKeyB64, retiredPublicKeys, templates, records } = params;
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
      pqPublicKeyB64,
      retiredPublicKeys,
      logoDataUrl,
    })
  );
  zip.file('vendor/nacl-fast.min.js', naclFastRaw);
  try {
    const pqRes = await fetch('/vendor/mldsa65.min.js');
    if (pqRes.ok) {
      zip.file('vendor/mldsa65.min.js', await pqRes.text());
    }
  } catch {
    // non-fatal if absent
  }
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
      ...(r.pqSig ? { pqSig: r.pqSig } : {}),
      sigAlg: r.sigAlg || (r.pqSig ? 'Ed25519+ML-DSA-65' : 'Ed25519'),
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
