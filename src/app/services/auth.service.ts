import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export type AuthState = 'pending' | 'otp' | 'authorized' | 'unauthorized';

// Holds the number that passed OTP, in localStorage so every tab of this
// browser shares it (sessionStorage is per tab, so a new tab would re-prompt).
// It expires after 24h, and a different number (a new link) still has to
// verify.
const OTP_VERIFIED_KEY = 'otpVerified';
const OTP_VERIFIED_TTL_MS = 24 * 60 * 60 * 1000;

// The encrypted link payload. The OTP APIs take this instead of a raw number
// so the backend reads the number from the link, not from the client.
const LINK_TOKEN_KEY = 'linkToken';

function isOtpVerified(contactNumber: string): boolean {
  try {
    const raw = localStorage.getItem(OTP_VERIFIED_KEY);
    if (!raw) {
      return false;
    }
    const { number, expiresAt } = JSON.parse(raw);
    if (Date.now() > expiresAt) {
      localStorage.removeItem(OTP_VERIFIED_KEY);
      return false;
    }
    return number === contactNumber;
  } catch {
    // Storage blocked or bad JSON: ask for the OTP again.
    return false;
  }
}

function markOtpVerified(contactNumber: string): void {
  try {
    localStorage.setItem(
      OTP_VERIFIED_KEY,
      JSON.stringify({
        number: contactNumber,
        expiresAt: Date.now() + OTP_VERIFIED_TTL_MS,
      }),
    );
  } catch {
    // Storage blocked: this tab is still authorized, other tabs will re-prompt.
  }
}

interface DecryptedPayload {
  dealerId: string;
  contactNumber: string;
  retailerId: string;
  retailerName: string;
  dealerName: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly _authState = new BehaviorSubject<AuthState>('pending');
  readonly authState$ = this._authState.asObservable();

  contactNumber: string | null = null;

  constructor(private readonly http: HttpClient) {
    // Another tab verified the same number while this one is on the OTP
    // screen: let this tab in too. (The storage event only fires in the
    // other tabs, never in the one that wrote.)
    window.addEventListener('storage', (event) => {
      if (
        event.key === OTP_VERIFIED_KEY &&
        this._authState.value === 'otp' &&
        this.contactNumber &&
        isOtpVerified(this.contactNumber)
      ) {
        this._authState.next('authorized');
      }
    });
  }

  decryptUrlParams(): Observable<void> {
    const rawToken = new URLSearchParams(window.location.search).get(
      'aK7mQ2xP',
    );
    const token = rawToken ? rawToken.replace(/ /g, '+') : rawToken;
    if (!token) {
      return of(undefined);
    }

    return this.http
      .post<{
        dealerId: string;
        contactNumber: string;
        retailerId: string;
        name: string;
        distributorName: string;
      }>(`${environment.apiUrl}/custom/utility/decrypt-payload`, {
        encryptedPayload: token,
      })
      .pipe(
        map(
          (response): DecryptedPayload => ({
            dealerId: response.dealerId,
            contactNumber: response.contactNumber,
            retailerId: response.retailerId,
            retailerName: response.name,
            dealerName: response.distributorName,
          }),
        ),
        tap((payload) => {
          sessionStorage.setItem(LINK_TOKEN_KEY, token);
          sessionStorage.setItem('dealerId', payload.dealerId);
          sessionStorage.setItem('contactNumber', payload.contactNumber);
          sessionStorage.setItem('retailerId', payload.retailerId);
          sessionStorage.setItem('retailerName', payload.retailerName);
          sessionStorage.setItem('dealerName', payload.dealerName);
        }),
        map(() => undefined),
        catchError((err) => {
          console.error('decrypt call failed', err);
          return of(undefined);
        }),
      );
  }

  verify(): void {
    const userAgent = navigator.userAgent;
    const isWhatsApp = /\bWA(4A|iOS)\//i.test(userAgent);

    const contactNumber = sessionStorage.getItem('contactNumber');
    this.contactNumber = contactNumber;
    if (!contactNumber) {
      this._authState.next('unauthorized');
      return;
    }

    // Opened inside WhatsApp's in-app browser → straight in. Anywhere else
    // (desktop browser, or a mobile browser outside WhatsApp) the number
    // must be confirmed via OTP first.
    const needsOtp = !isWhatsApp;
    if (needsOtp && !isOtpVerified(contactNumber)) {
      this._authState.next('otp');
      return;
    }
    this._authState.next('authorized');
  }

  // Sends a fresh OTP to the number in the link (via WhatsApp). Every call,
  // including a resend, invalidates the previous OTP.
  sendOtp(): Observable<void> {
    const token = sessionStorage.getItem(LINK_TOKEN_KEY);
    if (!token) {
      return throwError(() => new Error('Missing link token'));
    }
    return this.http
      .post<{ success: boolean; expirationTime: number }>(
        `${environment.apiUrl}/custom/balaji/otp/send`,
        { token },
      )
      .pipe(map(() => undefined));
  }

  // Resolves false for a wrong/expired OTP; errors only when the check
  // itself could not be done.
  verifyOtp(otp: string): Observable<boolean> {
    const token = sessionStorage.getItem(LINK_TOKEN_KEY);
    if (!token) {
      return throwError(() => new Error('Missing link token'));
    }
    return this.http
      .post<{ success: boolean; verified: boolean }>(
        `${environment.apiUrl}/custom/balaji/otp/verify`,
        { token, otp },
      )
      .pipe(map((response) => response.verified === true));
  }

  completeOtpVerification(): void {
    if (this.contactNumber) {
      markOtpVerified(this.contactNumber);
    }
    this._authState.next('authorized');
  }

  // Called after an order is submitted. Leaves the 24h OTP marker in place
  // on purpose, so the next link opened in this browser isn't re-prompted.
  clearContactNumber(): void {
    sessionStorage.removeItem('contactNumber');
    sessionStorage.removeItem(LINK_TOKEN_KEY);
    this.contactNumber = null;
  }
}
