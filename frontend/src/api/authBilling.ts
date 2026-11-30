import { apiClient } from './client';
import type { ApiResponse } from '@/types';

export interface AuthUser {
  id: string;
  email: string;
  status: string;
  created_at?: string;
}

export interface Entitlement {
  user_id: string;
  quota_images_remaining: number;
  quota_shells_remaining: number;
  updated_at?: string;
}

export interface BillingPlan {
  id: string;
  code: string;
  name: string;
  price_cents: number;
  currency: string;
  quota_images: number;
  quota_shells: number;
  active: boolean;
}

export interface BillingOrder {
  id: string;
  user_id: string;
  plan_id: string | null;
  plan?: BillingPlan | null;
  amount_cents: number;
  currency: string;
  status: string;
  provider?: string | null;
  provider_ref?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface EpayCheckout {
  provider: string;
  channel: string;
  pay_url: string;
  method: 'POST' | 'GET';
  params: Record<string, string>;
}

export const registerAccount = async (
  email: string,
  password: string
): Promise<ApiResponse<{ user: AuthUser; token: string; entitlement: Entitlement | null }>> => {
  const response = await apiClient.post('/api/auth/register', { email, password });
  return response.data;
};

export const loginAccount = async (
  email: string,
  password: string
): Promise<ApiResponse<{ user: AuthUser; token: string; entitlement: Entitlement | null }>> => {
  const response = await apiClient.post('/api/auth/login', { email, password });
  return response.data;
};

export const fetchMe = async (): Promise<
  ApiResponse<{ user: AuthUser; entitlement: Entitlement | null }>
> => {
  const response = await apiClient.get('/api/auth/me');
  return response.data;
};

export const listBillingPlans = async (): Promise<ApiResponse<{ plans: BillingPlan[] }>> => {
  const response = await apiClient.get('/api/billing/plans');
  return response.data;
};

export const createBillingOrder = async (payload: {
  plan_id?: string;
  plan_code?: string;
  provider?: 'mock' | 'alipay' | 'epay';
}): Promise<ApiResponse<{ order: BillingOrder; payment?: EpayCheckout; epay_ready?: boolean }>> => {
  const response = await apiClient.post('/api/billing/orders', payload);
  return response.data;
};

export const listBillingOrders = async (): Promise<ApiResponse<{ orders: BillingOrder[] }>> => {
  const response = await apiClient.get('/api/billing/orders');
  return response.data;
};

export const getBillingOrder = async (
  orderId: string
): Promise<ApiResponse<{ order: BillingOrder }>> => {
  const response = await apiClient.get(`/api/billing/orders/${orderId}`);
  return response.data;
};

export const getEpayStatus = async (): Promise<
  ApiResponse<{
    configured: boolean;
    pid_set: boolean;
    key_set: boolean;
    submit_url?: string | null;
    notify_url?: string | null;
    return_url?: string | null;
  }>
> => {
  const response = await apiClient.get('/api/billing/epay/status');
  return response.data;
};

/** Submit a signed epay form to the payment gateway (browser navigation). */
export function submitEpayCheckout(payment: EpayCheckout): void {
  const form = document.createElement('form');
  form.method = payment.method || 'POST';
  form.action = payment.pay_url;
  form.style.display = 'none';
  Object.entries(payment.params || {}).forEach(([key, value]) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = key;
    input.value = String(value ?? '');
    form.appendChild(input);
  });
  document.body.appendChild(form);
  form.submit();
}
