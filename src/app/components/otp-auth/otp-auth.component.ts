import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  QueryList,
  ViewChildren,
} from '@angular/core';
import { finalize } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';

const OTP_LENGTH = 6;
const MAX_RESENDS = 2;
const RESEND_COOLDOWN_SECONDS = 30;

@Component({
  selector: 'app-otp-auth',
  templateUrl: './otp-auth.component.html',
  styleUrls: ['./otp-auth.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OtpAuthComponent implements OnDestroy {
  @ViewChildren('otpBox') otpBoxes!: QueryList<ElementRef<HTMLInputElement>>;

  step: 'send' | 'verify' = 'send';
  digits: string[] = Array(OTP_LENGTH).fill('');
  sending = false;
  verifying = false;
  resendsLeft = MAX_RESENDS;
  cooldown = 0;
  errorMsg = '';
  infoMsg = '';

  private cooldownTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly authService: AuthService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnDestroy(): void {
    this.stopCooldown();
  }

  get contactNumber(): string {
    return this.authService.contactNumber ?? '';
  }

  get displayNumber(): string {
    const n = this.contactNumber;
    if (n.length === 12 && n.startsWith('91')) {
      return `+91 ${n.slice(2, 7)} ${n.slice(7)}`;
    }
    return n;
  }

  get otpComplete(): boolean {
    return this.digits.every((d) => d !== '');
  }

  trackByIndex(index: number): number {
    return index;
  }

  sendOtp(): void {
    this.requestOtp(() => {
      this.step = 'verify';
      this.infoMsg = `OTP sent on WhatsApp to ${this.displayNumber}`;
      setTimeout(() => this.focusBox(0));
    });
  }

  resendOtp(): void {
    if (this.resendsLeft <= 0 || this.cooldown > 0 || this.sending) {
      return;
    }
    this.requestOtp(() => {
      this.resendsLeft--;
      this.digits = Array(OTP_LENGTH).fill('');
      this.infoMsg = `OTP resent on WhatsApp to ${this.displayNumber}`;
      setTimeout(() => this.focusBox(0));
    });
  }

  private requestOtp(onSent: () => void): void {
    this.sending = true;
    this.errorMsg = '';
    this.authService
      .sendOtp()
      .pipe(
        finalize(() => {
          this.sending = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: () => {
          onSent();
          this.startCooldown();
        },
        error: (err) => {
          console.error('Send OTP failed', err);
          this.errorMsg = 'Could not send OTP. Please try again.';
        },
      });
  }

  verifyOtp(): void {
    if (!this.otpComplete || this.verifying) {
      return;
    }
    this.verifying = true;
    this.errorMsg = '';
    this.authService
      .verifyOtp(this.digits.join(''))
      .pipe(
        finalize(() => {
          this.verifying = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (ok) => {
          if (ok) {
            this.authService.completeOtpVerification();
            return;
          }
          this.errorMsg = 'Incorrect OTP. Please try again.';
          this.digits = Array(OTP_LENGTH).fill('');
          setTimeout(() => this.focusBox(0));
        },
        error: (err) => {
          console.error('Verify OTP failed', err);
          this.errorMsg = 'Could not verify OTP. Please try again.';
        },
      });
  }

  onDigitInput(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const typed = input.value.replace(/\D/g, '');
    // More than one digit at once means paste or iOS/Android SMS autofill
    // dropping the whole code into this box — spread it across the boxes.
    if (typed.length > 1) {
      this.fillFrom(index, typed);
      return;
    }
    this.digits[index] = typed;
    input.value = typed;
    this.errorMsg = '';
    if (typed && index < OTP_LENGTH - 1) {
      this.focusBox(index + 1);
    }
  }

  onDigitKeyDown(index: number, event: KeyboardEvent): void {
    if (event.key === 'Backspace' && !this.digits[index] && index > 0) {
      event.preventDefault();
      this.digits[index - 1] = '';
      this.focusBox(index - 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.focusBox(index - 1);
    } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault();
      this.focusBox(index + 1);
    } else if (event.key === 'Enter') {
      this.verifyOtp();
    }
  }

  onPaste(index: number, event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text') ?? '';
    const digits = pasted.replace(/\D/g, '');
    if (!digits) {
      return;
    }
    event.preventDefault();
    this.fillFrom(index, digits);
  }

  private fillFrom(start: number, digits: string): void {
    const next = [...this.digits];
    let i = start;
    for (const d of digits) {
      if (i >= OTP_LENGTH) break;
      next[i++] = d;
    }
    this.digits = next;
    this.errorMsg = '';
    this.cdr.markForCheck();
    setTimeout(() => this.focusBox(Math.min(i, OTP_LENGTH - 1)));
  }

  private focusBox(index: number): void {
    const box = this.otpBoxes?.get(index)?.nativeElement;
    box?.focus();
    box?.select();
  }

  private startCooldown(): void {
    this.stopCooldown();
    this.cooldown = RESEND_COOLDOWN_SECONDS;
    this.cooldownTimer = setInterval(() => {
      this.cooldown--;
      if (this.cooldown <= 0) {
        this.stopCooldown();
      }
      this.cdr.markForCheck();
    }, 1000);
  }

  private stopCooldown(): void {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = undefined;
    }
  }
}
