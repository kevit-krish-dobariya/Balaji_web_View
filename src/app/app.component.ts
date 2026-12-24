import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { combineLatest } from 'rxjs';
import { ThemeService } from './services/theme.service';
import { ToastService } from './services/toast.service';
import { OrderService } from './services/order.service';
import { AuthService } from './services/auth.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent implements OnInit {
  readonly vm$ = combineLatest({
    isDarkMode: this.themeService.isDarkMode$,
    toastVisible: this.toastService.visible$,
    toastMessage: this.toastService.message$,
    authState: this.authService.authState$,
    placedOrder: this.authService.placedOrder$,
  });


  constructor(
    private readonly themeService: ThemeService,
    private readonly toastService: ToastService,
    private readonly orderService: OrderService,
    private readonly authService: AuthService,
  ) {}

  // Salesforce sends dates as YYYY-MM-DD; shown as DD/MM/YYYY like the rest
  // of the app. Anything else is shown as received.
  formatOrderDate(date?: string): string | undefined {
    const match = date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : date;
  }

  reload(): void {
    window.location.reload();
  }

  ngOnInit(): void {
    this.authService.verify();

    const navEntry = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    const isReload = navEntry?.type === 'reload';
    if (!isReload) {
      this.orderService.clearOrder();
    }
  }
}
