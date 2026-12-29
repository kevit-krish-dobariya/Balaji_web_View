import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Product } from '../products.data';
import { environment } from '../../environments/environment';

export interface ProductsResponse {
  totalCount: number;
  success: boolean;
  products: Product[];
}

export interface OrderUnit {
  unitType: 'Packet' | 'Patti' | 'Box Bunch';
  quantity: number;
}

export interface OrderProduct {
  productCode: string;
  productName: string;
  units: OrderUnit[];
}

export interface CreateOrderPayload {
  retailerId: string;
  dealerId: string;
  products: OrderProduct[];
  source: string;
  // The link's uuid (from decrypt-payload): one link can only place one order.
  uuid: string;
}

// An order that already exists for this link (from /balaji/order/status, or
// the 409 body of /balaji/order).
export interface PlacedOrder {
  orderId?: string;
  orderNumber?: string;
  status?: string;
  createdDate?: string;
}

export type OrderStatusResponse =
  | { orderPlaced: false }
  | ({ orderPlaced: true } & PlacedOrder);

// True when /balaji/order was rejected because this link already has an order.
export function isOrderAlreadyPlacedError(
  err: unknown,
): err is HttpErrorResponse & { error: PlacedOrder & { code: string } } {
  return (
    err instanceof HttpErrorResponse &&
    err.status === 409 &&
    err.error?.code === 'ORDER_ALREADY_PLACED'
  );
}

export interface SubmitOrderResponse {
  status: string;
  order_Name: string;
  order_ID: string;
}

export interface OrderAcknowledgementItem {
  item_name: string;
  box_qty: number;
  patti_qty: number;
  pkt_qty: number;
  amount_inr: number;
}

export interface OrderAcknowledgementPayload {
  retailerName: string;
  dealerName: string;
  // Salesforce's order_Name (e.g. O-719734), shown on the PDF.
  orderNumber: string;
  // Salesforce's order_ID (record id), passed on to the webhook.
  orderId: string;
  orderDate: string;
  contactNumber: string;
  // Dealer details shown in the WhatsApp acknowledgement message.
  dealerPhone: string;
  dealerCity: string;
  dealerState: string;
  total_amount_inr: number;
  items: OrderAcknowledgementItem[];
}

@Injectable({ providedIn: 'root' })
export class ProductApiService {
  private readonly baseUrl = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  fetchProducts(dealerId: string): Observable<ProductsResponse> {
    return this.http.post<ProductsResponse>(
      `${this.baseUrl}/custom/balaji/products`,
      { dealerId },
    );
  }

  getOrderStatus(uuid: string): Observable<OrderStatusResponse> {
    return this.http.post<OrderStatusResponse>(
      `${this.baseUrl}/custom/balaji/order/status`,
      { uuid },
    );
  }

  submitOrder(payload: CreateOrderPayload): Observable<SubmitOrderResponse> {
    return this.http.post<SubmitOrderResponse>(
      `${this.baseUrl}/custom/balaji/order`,
      payload,
    );
  }

  generateOrderAcknowledgement(
    payload: OrderAcknowledgementPayload,
  ): Observable<unknown> {
    return this.http.post<unknown>(
      `${this.baseUrl}/custom/balaji/pdf/acknowledgement`,
      payload,
    );
  }
}
