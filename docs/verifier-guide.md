# Certificate Verification Guide (Students & Employers)

[← User Manual](./user-guide.md) · [Docs Index](./README.md) · [Next: Architecture →](./architecture.md)

**Verification Portal:** `https://verify-megathil.netlify.app/`  
**Support Email:** `contactus@megathil.com`

---

## 1. How to Verify a Certificate

No account or login is required.

### Option A: Scan the QR Code (Fastest)
- **iPhone / Android:** Open your standard phone camera, point it at the QR code on the certificate, and tap the link.
- **Chrome / Edge / Android Browser:** Open `https://verify-megathil.netlify.app/`, click **Scan QR**, allow camera access, and center the QR code.

### Option B: Enter the Certificate ID
1. Open `https://verify-megathil.netlify.app/`.
2. Type or paste the **Certificate ID** printed below the QR code (e.g., `MGT-2026-0001-K7Q2M9`) or the full verification link.
3. Click **Verify Credential**.

---

## 2. Understanding Verification Results

| Result Banner | Color | Meaning |
| --- | --- | --- |
| **Digitally verified by Megathil Endeavours** | Green | Authentic, cryptographically verified, and active. |
| **This certificate has been revoked** | Red | Withdrawn by Megathil Endeavours and no longer valid. |
| **Certificate not found** | Red | No matching ID found. Double-check for typos or extra spaces. |
| **Certificate signature invalid / mismatch** | Red | The link or payload was altered and fails signature verification. Do **not** accept it. |

> **Timestamp Legend:**
> - `Checking live status...` — Verified immediately via CDN cache; confirming live revocation status in the background.
> - `Verified live <time>` — Live status confirmed against the official register.

---

## 3. Downloading & Printing

On any green **Verified** result:
- **Download PDF** — Print-ready PDF matching original dimensions.
- **Download PNG** — High-resolution image copy for resumes, email, or social posts.
- **Print** — Formatted browser print dialog.
- **Copy Link** — Permanent verification URL for employers and colleges.

---

## 4. Sharing Your Certificate to LinkedIn

1. Click the blue **Share on LinkedIn** button (or use the prompt toast after verification / automatic modal after downloading PDF or PNG).
2. Review or edit the pre-filled post caption (includes Program, Department, Certificate ID, verification link, and hashtags).
3. Choose:
   - **Post on LinkedIn** — Copies the caption and opens LinkedIn's composer pre-filled.
   - **Add to Profile** — Opens LinkedIn's **Licenses & Certifications** form pre-populated with Program Name, Organization (`Megathil Endeavours`), Issue Month/Year, Credential ID, and Credential URL.
   - **Copy Text** — Copies the caption for WhatsApp, email, or other channels.
   - **Download PDF** — Saves the PDF directly from the modal to attach to your post.

---

## 5. Safety & Privacy

- **Tamper-Evident Security:** Every certificate is protected by an Ed25519 digital signature; altering even one character invalidates verification.
- **Private Data Protected:** Only essential credential details (Name, Department, Year, Program, Issued Date, Certificate ID) appear publicly. Phone numbers, personal emails, ID numbers, and bank details are never published.
- **Official Domain Check:** Always confirm the address bar shows `verify-megathil.netlify.app`.
- **Support:** Email **`contactus@megathil.com`** with the Certificate ID and a photo/PDF if a genuine certificate fails verification or contains a typo.

---

[← User Manual](./user-guide.md) · [Docs Index](./README.md) · [Next: Architecture →](./architecture.md)
