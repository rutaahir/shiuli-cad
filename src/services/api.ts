const API_BASE_URL = '/api';

export interface ApiErrorResponse {
  message: string;
  fieldErrors?: Record<string, string[]>;
}

export interface AestheticStyleOption {
  id: number;
  name: string;
  price_addon: string | number;
  display_order: number;
}

export interface MetalAlloyOption {
  id: number;
  name: string;
  swatch_color: string;
  price_multiplier: string | number;
  display_order: number;
}

export interface GemstoneOption {
  id: number;
  stone_type: string;
  cut_type: string;
  price_per_unit: string | number;
}

export interface OptionValueData {
  id: number;
  group: number;
  group_key: string;
  key: string;
  label: string;
  description: string;
  swatch_color: string;
  price_modifier: string | number;
  modifier_type: 'FLAT' | 'PERCENT';
  display_order: number;
  is_active: boolean;
}

export interface OptionGroupData {
  id: number;
  key: string;
  label: string;
  description: string;
  display_order: number;
  is_required: boolean;
  options: OptionValueData[];
}

export interface CustomRequestStonePayload {
  stone_type: string;
  shape?: string;
  setting_style?: string;
  size_value?: string | number;
  size_unit?: string;
  clarity?: string;
  quantity: number;
  is_center_stone?: boolean;
}

export interface CustomRequestSelectionPayload {
  option_group: number | string;
  option_value: number;
}

export interface EstimateRequestPayload {
  category_id?: number | string;
  category?: number | string;
  option_value_ids?: number[];
  selected_value_ids?: number[];
  selections?: { group_key?: string; value: number }[];
  stones?: CustomRequestStonePayload[];
  is_metal_only?: boolean;
  delivery_speed_id?: number;
}

export interface EstimateResponseData {
  estimated_price: number;
  currency: string;
  breakdown: { label: string; amount: number }[];
}

export interface PricingRuleOption {
  id: number;
  category: number;
  category_name?: string;
  base_price: string | number;
}

class ApiClient {
  private getHeaders(extraHeaders: Record<string, string> = {}, isFormData: boolean = false): HeadersInit {
    const token = localStorage.getItem('shiuli_access_token');
    const headers: Record<string, string> = { ...extraHeaders };
    if (!isFormData && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  private async handleResponse<T>(response: Response): Promise<T> {
    if (!response.ok) {
      let errorData: any = {};
      try {
        errorData = await response.json();
      } catch {
        errorData = { detail: response.statusText || 'An unexpected error occurred.' };
      }

      let errorMessage =
        errorData.detail ||
        errorData.error ||
        (typeof errorData === 'string' ? errorData : null);

      // Determine if error is from an auth endpoint (login/register) vs an authenticated session call
      const isAuthEndpoint = Boolean(
        response.url &&
        (response.url.includes('/auth/login') ||
         response.url.includes('/auth/register') ||
         response.url.includes('/auth/token'))
      );

      const isGDriveEndpoint = Boolean(response.url && response.url.includes('gdrive'));
      const isGDriveAuthError = errorData?.code === 'gdrive_auth_required';

      // Intercept cryptic JWT token validation errors only for existing authenticated sessions
      if (
        !isAuthEndpoint &&
        !isGDriveEndpoint &&
        !isGDriveAuthError &&
        (
          response.status === 401 ||
          errorMessage === 'Given token not valid for any token type' ||
          errorData?.code === 'token_not_valid' ||
          (typeof errorMessage === 'string' && errorMessage.toLowerCase().includes('token not valid')) ||
          (typeof errorMessage === 'string' && errorMessage.toLowerCase().includes('token is invalid'))
        )
      ) {
        this.clearSession();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('shiuli:auth_expired'));
        }
        errorMessage = 'Your session has expired. Please sign in again to continue.';
      }

      const fieldErrors: Record<string, string[]> = {};
      if (typeof errorData === 'object' && errorData !== null) {
        const errorPairs: string[] = [];
        for (const [key, value] of Object.entries(errorData)) {
          if (Array.isArray(value)) {
            fieldErrors[key] = value.map(String);
            const keyLabel = key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            errorPairs.push(`${keyLabel}: ${value.join(' ')}`);
          } else if (typeof value === 'string') {
            fieldErrors[key] = [value];
            const keyLabel = key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            errorPairs.push(`${keyLabel}: ${value}`);
          }
        }
        if (!errorMessage && errorPairs.length > 0) {
          errorMessage = errorPairs.join(' | ');
        }
      }

      if (!errorMessage) {
        errorMessage = 'Request failed. Please check your input.';
      }

      const err: any = new Error(errorMessage);
      err.status = response.status;
      err.fieldErrors = fieldErrors;
      err.data = errorData;
      if (response.status === 401) {
        err.isAuthExpired = true;
      }
      throw err;
    }

    if (response.status === 204) {
      return {} as T;
    }

    return response.json();
  }

  private refreshingPromise: Promise<string> | null = null;

  // Attempt to refresh JWT access token silently
  async refreshToken(): Promise<string> {
    if (this.refreshingPromise) return this.refreshingPromise;

    const refresh = localStorage.getItem('shiuli_refresh_token');
    if (!refresh) {
      const err: any = new Error('No refresh token available');
      err.isAuthExpired = true;
      err.status = 401;
      throw err;
    }

    this.refreshingPromise = (async () => {
      try {
        const response = await fetch('/api/auth/refresh/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh }),
        });

        if (!response.ok) {
          // If server confirmed token is invalid or expired (400/401)
          if (response.status === 401 || response.status === 400) {
            this.clearSession();
            const authErr: any = new Error('Refresh token expired or invalid');
            authErr.status = response.status;
            authErr.isAuthExpired = true;
            throw authErr;
          }
          const serverErr: any = new Error(`Token refresh failed with status ${response.status}`);
          serverErr.status = response.status;
          throw serverErr;
        }

        const data = await response.json();
        if (data.access) {
          localStorage.setItem('shiuli_access_token', data.access);
          // When ROTATE_REFRESH_TOKENS=True, SimpleJWT returns new refresh token
          if (data.refresh) {
            localStorage.setItem('shiuli_refresh_token', data.refresh);
          }
          return data.access;
        } else {
          this.clearSession();
          const authErr: any = new Error('No access token returned');
          authErr.isAuthExpired = true;
          throw authErr;
        }
      } catch (err: any) {
        if (err?.isAuthExpired) {
          this.clearSession();
        }
        throw err;
      } finally {
        this.refreshingPromise = null;
      }
    })();

    return this.refreshingPromise;
  }

  clearSession() {
    localStorage.removeItem('shiuli_access_token');
    localStorage.removeItem('shiuli_refresh_token');
    localStorage.removeItem('shiuli_user');
    localStorage.removeItem('access_token');
    localStorage.removeItem('token');
    localStorage.removeItem('shiuli_contact_email');
    localStorage.removeItem('shiuli_last_submitted_req_id');
    localStorage.removeItem('shiuli_store_user_accounts');
    sessionStorage.clear();
  }

  // Generic Request Method with automatic 401 token refresh & transient GET retries
  async request<T>(endpoint: string, options: RequestInit = {}, retryCount = 0, transientRetry = 0): Promise<T> {
    const sanitizedEndpoint = endpoint.startsWith('/api/') ? endpoint.substring(4) : (endpoint.startsWith('/') ? endpoint : '/' + endpoint);
    const url = `${API_BASE_URL}${sanitizedEndpoint}`;
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const method = (options.method || 'GET').toUpperCase();
    const isIdempotent = method === 'GET' || method === 'HEAD';

    let headers = this.getHeaders(options.headers as Record<string, string>, isFormData);

    const controller = typeof AbortController !== 'undefined' && !options.signal ? new AbortController() : null;
    const timeoutMs = isFormData ? 45000 : 20000;
    const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      let response = await fetch(url, {
        ...options,
        headers,
        signal: options.signal || controller?.signal,
      });

      if (
        isIdempotent &&
        transientRetry < 2 &&
        (response.status === 500 || response.status === 502 || response.status === 503 || response.status === 504)
      ) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (transientRetry + 1)));
        return this.request<T>(endpoint, options, retryCount, transientRetry + 1);
      }

      if (response.status === 401 && retryCount === 0 && !endpoint.includes('/auth/login/') && !endpoint.includes('/auth/refresh/')) {
        try {
          await this.refreshToken();
          headers = this.getHeaders(options.headers as Record<string, string>, isFormData);
          response = await fetch(url, {
            ...options,
            headers,
          });
        } catch (refreshErr: any) {
          if (refreshErr?.isAuthExpired || refreshErr?.status === 401) {
            this.clearSession();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('shiuli:auth_expired'));
            }
            const sessionErr: any = new Error('Your session has expired. Please sign in again.');
            sessionErr.status = 401;
            sessionErr.isAuthExpired = true;
            throw sessionErr;
          }
          throw refreshErr;
        }
      }

      return await this.handleResponse<T>(response);
    } catch (error: any) {
      if (error?.name === 'AbortError') {
        const timeoutErr: any = new Error(
          'Request timed out. Please check that the backend server is running and try again.'
        );
        timeoutErr.status = 408;
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }
      if (error instanceof TypeError && error.message.includes('fetch')) {
        if (isIdempotent && transientRetry < 2) {
          await new Promise((resolve) => setTimeout(resolve, 600 * (transientRetry + 1)));
          return this.request<T>(endpoint, options, retryCount, transientRetry + 1);
        }
        const netErr: any = new Error(
          'Django REST API server is offline or unreachable at http://localhost:8000.'
        );
        netErr.status = 0;
        netErr.isNetworkError = true;
        throw netErr;
      }
      throw error;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  async post<T>(endpoint: string, body?: any, options: RequestInit = {}): Promise<T> {

    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async get<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'GET',
    });
  }

  // Auth Endpoints

  async login(username: string, password: string) {
    const data = await this.request<{
      access: string;
      refresh: string;
      role: string;
      user: any;
    }>('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({ username: username?.trim(), password }),
    });

    if (data?.access) {
      localStorage.setItem('shiuli_access_token', data.access);
      localStorage.setItem('shiuli_refresh_token', data.refresh);
      localStorage.setItem('shiuli_user', JSON.stringify(data.user));
    }
    return data;
  }

  async registerClient(fields: {
    name: string;
    email: string;
    password: string;
    phone_number?: string;
  }) {
    const nameParts = fields.name.trim().split(' ');
    const first_name = nameParts[0] || 'Client';
    const last_name = nameParts.slice(1).join(' ') || '';
    const username = fields.email.split('@')[0] + '_' + Math.floor(Math.random() * 1000);

    const regData = await this.request<any>('/auth/register/', {
      method: 'POST',
      body: JSON.stringify({
        username,
        email: fields.email,
        password: fields.password,
        first_name,
        last_name,
        phone_number: fields.phone_number || '',
      }),
    });

    // Auto-login after successful registration
    const loginData = await this.login(fields.email, fields.password);
    return loginData;
  }

  async sendRegistrationOtp(email: string, name?: string) {
    try {
      const res = await this.request<any>('/auth/register/send-otp/', {
        method: 'POST',
        body: JSON.stringify({ email, name }),
      });
      return res;
    } catch (err: any) {
      // Re-throw validation errors (e.g. 400 "account already exists", 429 rate limit)
      if (err?.status && err.status < 500) {
        throw err;
      }
      console.warn('[sendRegistrationOtp] Backend offline, falling back to Vite Gmail SMTP plugin:', err?.message);
      const fallbackOtp = Math.floor(100000 + Math.random() * 900000).toString();
      sessionStorage.setItem(`shiuli_reg_otp_${email.toLowerCase().trim()}`, fallbackOtp);

      await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: email,
          subject: 'Verify Your Email Address - Shiuli CAD Studio Registration',
          html: `
            <div style="font-family: sans-serif; background: #060B1E; color: #FAF8F3; padding: 32px; border-radius: 12px;">
              <h2 style="color: #D4AF37;">Shiuli CAD Studio — Registration Verification</h2>
              <p>Welcome, ${name || 'Client'}. Use the 6-digit verification code below to complete your registration:</p>
              <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #F5E7A3; background: #0B1330; padding: 16px; border-radius: 8px; text-align: center; margin: 24px 0; border: 1px solid #D4AF37;">
                ${fallbackOtp}
              </div>
              <p style="font-size: 12px; color: #C9C2A6;">This code expires in 10 minutes.</p>
            </div>
          `,
        }),
      }).catch((e) => console.warn('Vite mailer notice:', e));

      return {
        message: `Verification code dispatched to ${email}.`,
        email,
        expires_in_seconds: 600,
        debug_otp: fallbackOtp,
      };
    }
  }

  async verifyRegistrationOtp(fields: {
    email: string;
    code: string;
    name: string;
    password: string;
    phone_number?: string;
  }) {
    const res = await this.request<any>('/auth/register/verify-otp/', {
      method: 'POST',
      body: JSON.stringify(fields),
    });
    if (res?.access) {
      localStorage.setItem('shiuli_access_token', res.access);
      localStorage.setItem('shiuli_refresh_token', res.refresh);
      localStorage.setItem('shiuli_user', JSON.stringify(res.user));
    }
    return res;
  }

  async logout() {
    const refresh = localStorage.getItem('shiuli_refresh_token');
    try {
      if (refresh) {
        await this.request('/auth/logout/', {
          method: 'POST',
          body: JSON.stringify({ refresh }),
        });
      }
    } catch {
      // Ignore logout API failures
    } finally {
      this.clearSession();
    }
  }

  async getMe() {
    return this.request<any>('/auth/me/');
  }

  async submitCustomRequest(formData: FormData | Record<string, any>) {
    return this.request<any>('/custom-requests/', {
      method: 'POST',
      body: formData instanceof FormData ? formData : JSON.stringify(formData),
    });
  }

  async submitRevisionRequest(orderId: number | string, data: FormData | Record<string, any>) {
    if (data instanceof FormData) {
      const token = localStorage.getItem('shiuli_access_token');
      const response = await fetch(`/api/orders/${orderId}/revision-requests/`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: data,
      });
      return await this.handleResponse<any>(response);
    } else {
      return this.request<any>(`/orders/${orderId}/revision-requests/`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }
  }

  async getOrderRevisionRequests(orderId: number | string) {
    return this.request<any[]>(`/orders/${orderId}/revision-requests/`);
  }

  ensureAdminToken() {
    const token = localStorage.getItem('shiuli_access_token');
    const userStr = localStorage.getItem('shiuli_user');
    let user: any = null;
    try {
      user = userStr ? JSON.parse(userStr) : null;
    } catch {}

    const role = user?.role ? String(user.role).toLowerCase() : '';
    const isStaffOrAdmin =
      ['admin', 'staff', 'staff_manager', 'superadmin', 'administrator'].includes(role) ||
      Boolean(user?.is_staff) ||
      Boolean(user?.is_superuser);

    if (!isStaffOrAdmin || !token) {
      throw new Error('Administrator or Staff authentication required.');
    }
  }

  // Staff Management Endpoints
  async getStaffList() {
    this.ensureAdminToken();
    return await this.request<any[]>('/staff/');
  }

  async createStaff(staffData: {
    username: string;
    email: string;
    password: string;
    first_name: string;
    last_name: string;
    phone_number: string;
    max_concurrent_jobs: number;
    specialty_tags?: string;
    bio?: string;
  }) {
    this.ensureAdminToken();
    return await this.request<any>('/staff/', {
      method: 'POST',
      body: JSON.stringify(staffData),
    });
  }

  async deleteStaff(staffId: number | string) {
    this.ensureAdminToken();
    return await this.request<any>(`/staff/${staffId}/`, {
      method: 'DELETE',
    });
  }

  // Admin-Only Staff Manager Accounts CRUD
  async getStaffManagers() {
    this.ensureAdminToken();
    return await this.request<any[]>('/staff/managers/');
  }

  async createStaffManager(data: {
    username: string;
    password: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    phone_number?: string;
    is_active?: boolean;
  }) {
    this.ensureAdminToken();
    return await this.request<any>('/staff/managers/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateStaffManager(
    id: number | string,
    data: Partial<{
      username: string;
      password: string;
      first_name: string;
      last_name: string;
      email: string;
      phone_number: string;
      is_active: boolean;
    }>
  ) {
    this.ensureAdminToken();
    return await this.request<any>(`/staff/managers/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async toggleStaffManagerActive(id: number | string) {
    this.ensureAdminToken();
    return await this.request<{ id: number; username: string; is_active: boolean; message: string }>(
      `/staff/managers/${id}/toggle-active/`,
      { method: 'POST' }
    );
  }

  async deleteStaffManager(id: number | string) {
    this.ensureAdminToken();
    return await this.request<any>(`/staff/managers/${id}/`, {
      method: 'DELETE',
    });
  }

  async getAdminClients() {
    this.ensureAdminToken();
    return await this.request<any[]>('/auth/admin/clients/');
  }

  async getGatewayLogs() {
    this.ensureAdminToken();
    return await this.request<any[]>('/payments/gateway-log/');
  }

  async getStaffCatalogSales(staffId?: number | string, mine?: boolean) {
    const params = new URLSearchParams();
    if (staffId) params.set('staff_id', String(staffId));
    if (mine) params.set('mine', '1');
    const q = params.toString() ? `?${params.toString()}` : '';
    return await this.request<{
      sales: any[];
      count: number;
      total_gross_usd: number;
      total_staff_net_usd: number;
      total_admin_fee_usd: number;
    }>(`/payments/staff-catalog-sales/${q}`);
  }

  async resetFinancialAudit(options?: { keep_orders?: boolean; clear_clients?: boolean; clear_pending_approvals?: boolean }) {
    await this.ensureAdminToken();
    return await this.request<any>('/payments/admin/reset-financial-audit/', {
      method: 'POST',
      body: JSON.stringify(options || {}),
    });
  }


  async adminApprovePurchase(purchaseId: number | string) {
    this.ensureAdminToken();
    return await this.request<any>(`/payments/purchases/${purchaseId}/admin-approve/`, {
      method: 'POST',
    });
  }

  async adminDeclinePurchase(purchaseId: number | string, reason?: string) {
    this.ensureAdminToken();
    return await this.request<any>(`/payments/purchases/${purchaseId}/admin-decline/`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Payment proof verification declined.' }),
    });
  }

  async resubmitPurchaseProof(purchaseId: number | string, data: { payment_transaction_id?: string; utr_number?: string; payment_method?: string; payment_details?: string; payment_screenshot?: string }) {
    return await this.request<any>(`/payments/purchases/${purchaseId}/resubmit-proof/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async togglePurchaseDownloadPermission(purchaseId: number | string, enabled?: boolean) {
    this.ensureAdminToken();
    return await this.request<any>(`/payments/purchases/${purchaseId}/toggle-download-permission/`, {
      method: 'POST',
      body: JSON.stringify(enabled !== undefined ? { enabled } : {}),
    });
  }

  async toggleOrderDownloadPermission(orderId: number | string, enabled?: boolean) {
    this.ensureAdminToken();
    return await this.request<any>(`/orders/${orderId}/toggle-download-permission/`, {
      method: 'POST',
      body: JSON.stringify(enabled !== undefined ? { enabled } : {}),
    });
  }

  async adminApprovePayment(paymentId: number | string) {
    this.ensureAdminToken();
    return await this.request<any>(`/payments/${paymentId}/admin-approve/`, {
      method: 'POST',
    });
  }

  async adminDeclinePayment(paymentId: number | string, reason?: string) {
    this.ensureAdminToken();
    return await this.request<any>(`/payments/${paymentId}/admin-decline/`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Payment proof verification declined.' }),
    });
  }

  async updateStaff(
    staffId: number | string,
    updates: {
      first_name?: string;
      last_name?: string;
      phone_number?: string;
      is_active_staff?: boolean;
      max_concurrent_jobs?: number;
      specialty_tags?: string;
      bio?: string;
    }
  ) {
    this.ensureAdminToken();
    return await this.request<any>(`/staff/${staffId}/`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  async getStaffPerformance(staffId: number | string) {
    return this.request<any>(`/staff/${staffId}/performance/`);
  }

  async getStaffDashboard() {
    return this.request<any>('/staff/me/dashboard/');
  }

  // Admin Order Placement & Management Endpoints
  async adminCreateOrder(orderData: any) {
    this.ensureAdminToken();
    const isFormData = typeof FormData !== 'undefined' && orderData instanceof FormData;
    return await this.request<any>('/orders/admin-create/', {
      method: 'POST',
      body: isFormData ? orderData : JSON.stringify(orderData),
    });
  }

  async getMyAssignedOrders() {
    return await this.request<any[]>('/orders/my-assigned/');
  }

  async createWhatsAppShareLink(orderId: number | string, deliverableIds: number[]) {
    this.ensureAdminToken();
    return await this.request<{ share_token: string; count: number }>(`/orders/${orderId}/whatsapp-share-link/`, {
      method: 'POST',
      body: JSON.stringify({ deliverable_ids: deliverableIds }),
    });
  }

  // Staff Credit Wallet & Payout Request Endpoints
  async getStaffWalletSummary(mine = false) {
    if (!mine) {
      this.ensureAdminToken();
    }
    return await this.request<any>(`/settlements/wallet-summary/${mine ? '?mine=1' : ''}`);
  }

  async requestStaffPayout(data: { amount: number; payment_method: string; payout_details?: string }) {
    return await this.request<any>('/settlements/request-payout/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async payStaffPayoutRequest(
    reqId: number,
    data: { transaction_ref?: string; payment_method?: string; admin_note?: string }
  ) {
    this.ensureAdminToken();
    return await this.request<any>(`/settlements/payout-requests/${reqId}/pay/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async rejectStaffPayoutRequest(reqId: number, admin_note?: string) {
    this.ensureAdminToken();
    return await this.request<any>(`/settlements/payout-requests/${reqId}/reject/`, {
      method: 'POST',
      body: JSON.stringify({ admin_note: admin_note || '' }),
    });
  }

  async adminUpdateOrder(orderId: number | string, orderData: any) {
    this.ensureAdminToken();
    return await this.request<any>(`/orders/${orderId}/admin-update/`, {
      method: 'PATCH',
      body: JSON.stringify(orderData),
    });
  }

  async cancelOrder(orderId: number | string, reason?: string) {
    this.ensureAdminToken();
    return await this.request<any>(`/orders/${orderId}/cancel/`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Cancelled by Studio Super Admin.' }),
    });
  }

  async deleteOrder(orderId: number | string) {
    this.ensureAdminToken();
    return await this.request<any>(`/orders/${orderId}/`, {
      method: 'DELETE',
    });
  }

  // Catalog Endpoints
  async getCategories(flat: boolean = false) {
    return this.request<any[]>(`/catalog/categories/${flat ? '?flat=true' : ''}`);
  }

  async createCategory(categoryData: {
    name: string;
    slug?: string;
    parent?: number | null;
    display_order?: number;
    commission_percentage?: number;
    image_url?: string;
    image?: File | null;
    tagline?: string;
  } | FormData) {
    await this.ensureAdminToken();
    let body: any;
    if (typeof FormData !== 'undefined' && categoryData instanceof FormData) {
      body = categoryData;
    } else if (categoryData && (categoryData as any).image instanceof File) {
      const fd = new FormData();
      Object.entries(categoryData).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          fd.append(k, v instanceof File ? v : String(v));
        }
      });
      body = fd;
    } else {
      body = JSON.stringify(categoryData);
    }

    return await this.request<any>('/catalog/categories/', {
      method: 'POST',
      body,
    });
  }

  async updateCategory(categoryId: number | string, categoryData: {
    name?: string;
    slug?: string;
    parent?: number | null;
    display_order?: number;
    commission_percentage?: number;
    image_url?: string;
    image?: File | null;
    tagline?: string;
  } | FormData) {
    await this.ensureAdminToken();
    let body: any;
    if (typeof FormData !== 'undefined' && categoryData instanceof FormData) {
      body = categoryData;
    } else if (categoryData && (categoryData as any).image instanceof File) {
      const fd = new FormData();
      Object.entries(categoryData).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          fd.append(k, v instanceof File ? v : String(v));
        }
      });
      body = fd;
    } else {
      body = JSON.stringify(categoryData);
    }

    return await this.request<any>(`/catalog/categories/${categoryId}/`, {
      method: 'PATCH',
      body,
    });
  }

  async deleteCategory(categoryId: number | string, force: boolean = false, reassign: boolean = false) {
    await this.ensureAdminToken();
    const params = new URLSearchParams();
    if (force) params.append('force', 'true');
    if (reassign) params.append('reassign', 'true');
    const queryString = params.toString() ? `?${params.toString()}` : '';
    const endpoint = `/catalog/categories/${categoryId}/${queryString}`;
    return await this.request<any>(endpoint, {
      method: 'DELETE',
    });
  }

  async getDesignStyles() {
    return this.request<any[]>('/catalog/styles/');
  }

  async createDesignStyle(name: string) {
    await this.ensureAdminToken();
    return await this.request<any>('/catalog/styles/', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  }

  async getProducts(params: Record<string, string> = {}) {
    const query = new URLSearchParams(params).toString();
    const endpoint = query ? `/catalog/products/?${query}` : '/catalog/products/';
    return this.request<any>(endpoint);
  }

  async getMyProducts(params: Record<string, string> = {}) {
    return this.getProducts({ ...params, scope: 'mine' });
  }

  async getProductBySlug(slug: string) {
    return this.request<any>(`/catalog/products/${slug}/`);
  }

  async toggleProductActive(slug: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/catalog/products/${slug}/toggle-active/`, {
      method: 'POST',
    });
  }

  async toggleProductFeatured(slug: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/catalog/products/${slug}/toggle-featured/`, {
      method: 'POST',
    });
  }

  async pushProductToPortfolio(slug: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/catalog/products/${slug}/push-to-portfolio/`, {
      method: 'POST',
    });
  }

  async toggleProductAboutUs(slug: string) {
    await this.ensureAdminToken();
    return this.request<{
      id: number;
      slug: string;
      title: string;
      show_in_about: boolean;
      about_display_order: number | null;
      about_count: number;
      max_limit: number;
      about_photos: Array<{
        id: number;
        slug: string;
        title: string;
        category_name?: string;
        primary_image: string | null;
        about_display_order: number;
      }>;
      message: string;
    }>(`/catalog/products/${slug}/toggle-about-us/`, {
      method: 'POST',
    });
  }

  async getAboutUsPhotos() {
    return this.request<
      Array<{
        id: number;
        slug: string;
        title: string;
        category_name?: string;
        primary_image: string | null;
        about_display_order: number;
      }>
    >('/catalog/products/about-us-photos/');
  }

  async createProduct(productData: {
    title: string;
    category: number;
    style_tags?: number[];
    price: number;
    compare_at_price?: number;
    staff_price?: number;
    commission_rate?: number;
    commission_amount?: number;
    agreed_terms?: boolean;
    is_active?: boolean;
    description: string;
    metal_weight_grams?: number;
    stone_count?: number;
    is_bestseller?: boolean;
    is_new?: boolean;
  }) {
    await this.ensureAdminToken();
    return await this.request<any>('/catalog/products/', {
      method: 'POST',
      body: JSON.stringify(productData),
    });
  }

  async updateProduct(
    slug: string,
    productData: {
      title?: string;
      category?: number;
      style_tags?: number[];
      price?: number;
      compare_at_price?: number;
      staff_price?: number;
      commission_rate?: number;
      commission_amount?: number;
      agreed_terms?: boolean;
      is_active?: boolean;
      commercial_price_markup?: number;
      atelier_license_desc?: string;
      commercial_license_desc?: string;
      description?: string;
      metal_weight_grams?: number;
      stone_count?: number;
      is_bestseller?: boolean;
      is_new?: boolean;
      is_featured?: boolean;
      casting_tips?: string;
      specs?: any;
      formats_available?: string[];
      status?: string;
    }
  ) {
    await this.ensureAdminToken();
    return await this.request<any>(`/catalog/products/${slug}/`, {
      method: 'PATCH',
      body: JSON.stringify(productData),
    });
  }

  async uploadProductImage(
    slug: string,
    file: File,
    isPrimary: boolean = false,
    displayOrder: number = 0
  ) {
    await this.ensureAdminToken();
    const formData = new FormData();
    formData.append('image', file);
    formData.append('is_primary', String(isPrimary));
    formData.append('display_order', String(displayOrder));

    return this.request<any>(`/catalog/products/${slug}/upload-image/`, {
      method: 'POST',
      body: formData,
    });
  }

  async deleteProductImage(slug: string, imageId: number) {
    await this.ensureAdminToken();
    return this.request<any>(`/catalog/products/${slug}/delete-image/${imageId}/`, {
      method: 'DELETE',
    });
  }

  private cadStorageConfig: { storage_backend: string; is_gdrive: boolean } | null = null;

  async getCadStorageConfig(): Promise<{ storage_backend: string; is_gdrive: boolean }> {
    if (this.cadStorageConfig) {
      return this.cadStorageConfig;
    }
    try {
      const config = await this.request<{ storage_backend: string; is_gdrive: boolean }>(
        '/catalog/products/storage-config/'
      );
      this.cadStorageConfig = config;
      return config;
    } catch {
      return { storage_backend: 'local', is_gdrive: false };
    }
  }

  async createGDriveUploadSession(
    slug: string,
    file: File,
    fileType: '3dm' | 'stl' | 'render' | 'video' | 'zip'
  ): Promise<{ session_uri: string; file_type: string; filename: string }> {
    await this.ensureAdminToken();
    return this.request<{ session_uri: string; file_type: string; filename: string }>(
      `/catalog/products/${slug}/gdrive-upload-session/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          file_type: fileType,
          file_size: file.size,
          mime_type: file.type || 'application/octet-stream',
        }),
      }
    );
  }

  async completeGDriveUpload(
    slug: string,
    driveFileId: string,
    fileType: '3dm' | 'stl' | 'render' | 'video' | 'zip',
    originalFilename?: string
  ): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(
      `/catalog/products/${slug}/gdrive-upload-complete/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drive_file_id: driveFileId,
          file_type: fileType,
          original_filename: originalFilename || '',
        }),
      }
    );
  }

  async uploadProductFile(
    slug: string,
    file: File,
    fileType: '3dm' | 'stl' | 'render' | 'video' | 'zip',
    onProgress?: (percent: number) => void
  ): Promise<any> {
    await this.ensureAdminToken();

    // Check if Google Drive storage is enabled and authorized
    try {
      const config = await this.getCadStorageConfig();
      if (config.is_gdrive) {
        return await this.uploadProductFileToGDrive(slug, file, fileType, onProgress);
      }
    } catch (gdriveCheckErr) {
      console.warn('Google Drive direct upload not available, falling back to direct server upload:', gdriveCheckErr);
    }

    return this.uploadProductFileDirect(slug, file, fileType, onProgress);
  }

  async uploadProductFileToGDrive(
    slug: string,
    file: File,
    fileType: '3dm' | 'stl' | 'render' | 'video' | 'zip',
    onProgress?: (percent: number) => void
  ): Promise<any> {
    // 1. Request resumable upload session URI from Django
    const sessionData = await this.createGDriveUploadSession(slug, file, fileType);
    const sessionUri = sessionData.session_uri;

    // 2. Upload file directly to Google Drive session URI (Zero server RAM buffering)
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      });

      xhr.addEventListener('load', async () => {
        if (xhr.status === 200 || xhr.status === 201) {
          try {
            const driveData = JSON.parse(xhr.responseText || '{}');
            const driveFileId = driveData.id;
            if (!driveFileId) {
              throw new Error('Google Drive upload response did not include a valid file ID.');
            }
            // 3. Finalize upload with backend to create ProductFile record
            const completed = await this.completeGDriveUpload(slug, driveFileId, fileType, file.name);
            resolve(completed);
          } catch (err) {
            reject(err);
          }
        } else {
          reject(new Error(`Google Drive upload failed with status ${xhr.status}: ${xhr.responseText}`));
        }
      });

      xhr.addEventListener('error', () =>
        reject(new Error(`Network error uploading "${file.name}" to Google Drive.`))
      );
      xhr.addEventListener('timeout', () =>
        reject(new Error(`Upload timed out for "${file.name}" to Google Drive.`))
      );
      xhr.timeout = 60 * 60 * 1000; // 1 hour timeout for large CAD files

      xhr.open('PUT', sessionUri);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.send(file);
    });
  }

  async uploadProductFileDirect(
    slug: string,
    file: File,
    fileType: '3dm' | 'stl' | 'render' | 'video' | 'zip',
    onProgress?: (percent: number) => void
  ): Promise<any> {
    await this.ensureAdminToken();
    let token = localStorage.getItem('shiuli_access_token');
    if (!token) {
      try {
        token = await this.refreshToken();
      } catch {
        // Fallback to token if present
      }
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('file_type', fileType);

    // Use XMLHttpRequest to support upload progress events for large files
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      });

      xhr.addEventListener('load', async () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            resolve({});
          }
        } else {
          const fileSizeMB = (file.size / (1024 * 1024)).toFixed(1);
          if (xhr.status === 413) {
            reject(
              new Error(
                `File too large for live server (HTTP 413 Request Entity Too Large). The server or proxy rejected "${file.name}" (${fileSizeMB} MB). Live Nginx client_max_body_size or Cloudflare payload limit exceeded.`
              )
            );
            return;
          }
          if (xhr.status === 504 || xhr.status === 524) {
            reject(
              new Error(
                `Upload timed out on live server (HTTP ${xhr.status}). Uploading "${file.name}" (${fileSizeMB} MB) took longer than the server / Cloudflare timeout limit.`
              )
            );
            return;
          }
          try {
            const errData = JSON.parse(xhr.responseText || '{}');
            reject(new Error(errData.error || errData.detail || `CAD File upload failed (${xhr.status}).`));
          } catch {
            reject(new Error(`CAD File upload failed (${xhr.status}).`));
          }
        }
      });

      xhr.addEventListener('error', () => reject(new Error(`Network error uploading "${file.name}". Connection was terminated by the server.`)));
      xhr.addEventListener('timeout', () => reject(new Error(`Upload timed out for "${file.name}". The file may be too large for your internet connection speed.`)));
      xhr.timeout = 30 * 60 * 1000; // 30 minutes timeout for very large files

      xhr.open('POST', `${API_BASE_URL}/catalog/products/${slug}/upload-file/`);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);
    });
  }

  async deleteProductFile(slug: string, fileId: number) {
    await this.ensureAdminToken();
    return this.request<any>(`/catalog/products/${slug}/delete-file/${fileId}/`, {
      method: 'DELETE',
    });
  }

  async approveProduct(slug: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/catalog/products/${slug}/approve/`, {
      method: 'POST',
    });
  }

  async rejectProduct(slug: string, rejection_reason: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/catalog/products/${slug}/reject/`, {
      method: 'POST',
      body: JSON.stringify({ rejection_reason }),
    });
  }

  async adminReviewOrder(orderId: string | number, decision: 'approve' | 'reject', notes: string = '') {
    await this.ensureAdminToken();
    return this.request<any>(`/orders/${orderId}/admin-review/`, {
      method: 'POST',
      body: JSON.stringify({ decision, notes }),
    });
  }

  async deleteProduct(slug: string | number) {
    await this.ensureAdminToken();
    const encoded = encodeURIComponent(slug);
    return await this.request<any>(`/catalog/products/${encoded}/`, {
      method: 'DELETE',
    });
  }

  // Custom Orders & Job Pool Endpoints
  async getCustomRequests() {
    return this.get<any[]>('/custom-requests/');
  }

  async updateClientCustomRequest(requestId: number | string, data: FormData | Record<string, any>) {
    return this.request<any>(`/custom-requests/${requestId}/`, {
      method: 'PATCH',
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  }

  async updateCustomRequestAdminNotes(requestId: number | string, notes: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/${requestId}/update-notes/`, {
      method: 'POST',
      body: JSON.stringify({ admin_call_notes: notes }),
    });
  }

  async updateCustomRequest(requestId: number | string, data: any) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/${requestId}/admin-update/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async setCustomRequestAdvancePercentage(requestId: number | string, advance_payment_percentage: number) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/${requestId}/set-advance-percentage/`, {
      method: 'POST',
      body: JSON.stringify({ advance_payment_percentage }),
    });
  }

  async cancelCustomRequest(requestId: number | string, reason?: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/${requestId}/cancel/`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Cancelled by Studio Super Admin.' }),
    });
  }

  async deleteCustomRequest(requestId: number | string) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/${requestId}/`, {
      method: 'DELETE',
    });
  }

  async updateOrderAdminNotes(orderId: number | string, notes: string) {
    await this.ensureAdminToken();
    return this.request<any>(`/orders/${orderId}/update-notes/`, {
      method: 'POST',
      body: JSON.stringify({ admin_call_notes: notes }),
    });
  }

  async getJobPool() {
    return this.request<any>('/orders/pool/');
  }

  async acceptJob(orderId: number | string) {
    return this.request<any>(`/orders/${orderId}/accept/`, {
      method: 'POST',
    });
  }

  async completeJob(orderId: number | string) {
    return this.request<any>(`/orders/${orderId}/complete/`, {
      method: 'POST',
    });
  }

  // Configurator Options & Estimate Endpoints
  async getAestheticStyles() {
    return this.request<AestheticStyleOption[]>('/custom-requests/aesthetic-styles/');
  }

  async createAestheticStyle(data: { name: string; price_addon: number; display_order?: number }) {
    await this.ensureAdminToken();
    return this.request<AestheticStyleOption>('/custom-requests/aesthetic-styles/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateAestheticStyle(id: number, data: Partial<{ name: string; price_addon: number; display_order: number }>) {
    await this.ensureAdminToken();
    return this.request<AestheticStyleOption>(`/custom-requests/aesthetic-styles/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteAestheticStyle(id: number) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/aesthetic-styles/${id}/`, {
      method: 'DELETE',
    });
  }

  async getMetalAlloys() {
    return this.request<MetalAlloyOption[]>('/custom-requests/metal-alloys/');
  }

  async createMetalAlloy(data: { name: string; swatch_color: string; price_multiplier: number; display_order?: number }) {
    await this.ensureAdminToken();
    return this.request<MetalAlloyOption>('/custom-requests/metal-alloys/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateMetalAlloy(id: number, data: Partial<{ name: string; swatch_color: string; price_multiplier: number; display_order: number }>) {
    await this.ensureAdminToken();
    return this.request<MetalAlloyOption>(`/custom-requests/metal-alloys/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteMetalAlloy(id: number) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/metal-alloys/${id}/`, {
      method: 'DELETE',
    });
  }

  async getGemstoneOptions() {
    return this.request<GemstoneOption[]>('/custom-requests/gemstone-options/');
  }

  async createGemstoneOption(data: { stone_type: string; cut_type: string; price_per_unit: number }) {
    await this.ensureAdminToken();
    return this.request<GemstoneOption>('/custom-requests/gemstone-options/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateGemstoneOption(id: number, data: Partial<{ stone_type: string; cut_type: string; price_per_unit: number }>) {
    await this.ensureAdminToken();
    return this.request<GemstoneOption>(`/custom-requests/gemstone-options/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteGemstoneOption(id: number) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/gemstone-options/${id}/`, {
      method: 'DELETE',
    });
  }

  async getPricingRules() {
    return this.request<PricingRuleOption[]>('/custom-requests/pricing-rules/');
  }

  async updatePricingRule(id: number, data: { base_price: number }) {
    await this.ensureAdminToken();
    return this.request<PricingRuleOption>(`/custom-requests/pricing-rules/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async createPricingRule(data: { category: number; base_price: number }) {
    await this.ensureAdminToken();
    return this.request<PricingRuleOption>('/custom-requests/pricing-rules/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deletePricingRule(id: number) {
    await this.ensureAdminToken();
    return this.request<any>(`/custom-requests/pricing-rules/${id}/`, {
      method: 'DELETE',
    });
  }

  async uploadDraftSketch(file: File) {
    const token = localStorage.getItem('shiuli_access_token');
    const formData = new FormData();
    formData.append('image', file);

    const response = await fetch('/api/custom-requests/upload-sketch/', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });
    return await this.handleResponse<{ id: number; image: string; image_url?: string }>(response);
  }

  async calculateEstimate(payload: {
    category_id?: number | null;
    aesthetic_style_id?: number | null;
    metal_alloy_id?: number | null;
    gemstones?: Array<{ stone_type: string; cut_type: string; carat_size?: string; quantity: number }>;
    gemstone_preference_open?: boolean;
  }) {
    return this.request<{ estimated_price: number; currency: string }>('/custom-requests/estimate/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // Platform Settings Endpoints
  async getPlatformSettings() {
    return this.request<any>('/platform-settings/');
  }

  async updatePlatformSettings(settings: Partial<{
    studio_name: string;
    timezone: string;
    default_max_job_limit: number;
    assignment_mode: string;
    auto_escalation_minutes: number;
    advance_payment_percentage: number;
    studio_upi_id: string;
    studio_qr_code_url: string;
    cash_check_instructions: string;
    free_revisions_allowed: number;
    extra_revision_fee: number;
    bank_beneficiary_name: string;
    bank_name: string;
    bank_account_number: string;
    bank_ifsc_code: string;
    bank_swift_code: string;
    bank_branch: string;
    bank_account_type: string;
    bank_notes: string;
    smtp_email: string;
    smtp_app_password: string;
  }>) {
    await this.ensureAdminToken();
    return this.request<any>('/platform-settings/', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
  }

  async testSmtpEmail(data: { smtp_email?: string; smtp_app_password?: string; recipient?: string }) {
    await this.ensureAdminToken();
    return this.request<{ success: boolean; detail: string }>('/platform-settings/test-email/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }


  // Staff & Profile Helper Endpoints
  async updateMe(data: Partial<{
    first_name: string;
    last_name: string;
    email: string;
    phone_number: string;
    profile_photo: string;
    staff_profile?: Partial<{
      specialty_tags: string;
      bio: string;
      max_concurrent_jobs: number;
    }>;
  }>) {
    return this.request<any>('/auth/me/', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }


  async requestPasswordResetEmail(email: string) {
    return this.request<{ detail: string }>('/auth/reset-password-email/', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async changePassword(oldPassword: string, newPassword: string) {
    return this.request<{ detail: string }>('/auth/change-password/', {
      method: 'POST',
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
    });
  }


  async addOrderMilestone(orderId: string | number, stage: string) {
    return this.request<any>(`/orders/${orderId}/milestone/`, {
      method: 'POST',
      body: JSON.stringify({ stage }),
    });
  }

  async createOrderDeliverableGDriveSession(
    orderId: string | number,
    file: File,
    fileType: string
  ): Promise<{ session_uri: string; file_type: string; filename: string }> {
    return this.request<{ session_uri: string; file_type: string; filename: string }>(
      `/orders/${orderId}/gdrive-upload-session/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          file_type: fileType,
          file_size: file.size,
          mime_type: file.type || 'application/octet-stream',
        }),
      }
    );
  }

  async completeOrderDeliverableGDrive(
    orderId: string | number,
    driveFileId: string,
    fileType: string,
    originalFilename?: string,
    fileSize?: number
  ): Promise<any> {
    return this.request<any>(
      `/orders/${orderId}/gdrive-upload-complete/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drive_file_id: driveFileId,
          file_type: fileType,
          original_filename: originalFilename || '',
          file_size: fileSize || 0,
        }),
      }
    );
  }

  async uploadOrderDeliverableToGDrive(
    orderId: string | number,
    file: File,
    fileType: string,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal
  ): Promise<any> {
    // 1. Request resumable upload session URI from Django
    const sessionData = await this.createOrderDeliverableGDriveSession(orderId, file, fileType);
    const sessionUri = sessionData.session_uri;

    // 2. Upload file directly to Google Drive session URI (Zero server RAM buffering)
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      if (signal) {
        signal.addEventListener('abort', () => {
          xhr.abort();
          reject(new DOMException('Upload aborted by user', 'AbortError'));
        });
      }

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      });

      xhr.addEventListener('load', async () => {
        if (xhr.status === 200 || xhr.status === 201) {
          try {
            const driveData = JSON.parse(xhr.responseText || '{}');
            const driveFileId = driveData.id;
            if (!driveFileId) {
              throw new Error('Google Drive upload response did not include a valid file ID.');
            }
            // 3. Finalize upload with backend to create OrderDeliverable record
            const completed = await this.completeOrderDeliverableGDrive(
              orderId,
              driveFileId,
              fileType,
              file.name,
              file.size
            );
            resolve(completed);
          } catch (err) {
            reject(err);
          }
        } else {
          reject(new Error(`Google Drive upload failed with status ${xhr.status}: ${xhr.responseText}`));
        }
      });

      xhr.addEventListener('error', () =>
        reject(new Error(`Network error uploading "${file.name}" directly to Google Drive.`))
      );
      xhr.addEventListener('timeout', () =>
        reject(new Error(`Upload timed out for "${file.name}" to Google Drive.`))
      );
      xhr.timeout = 60 * 60 * 1000; // 1 hour timeout for large CAD files

      xhr.open('PUT', sessionUri);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.send(file);
    });
  }

  async uploadOrderDeliverable(
    orderId: string | number,
    file: File,
    fileType: string,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal
  ) {
    // If file is large (>= 10MB) or CAD/video/archive, prioritize Google Drive direct upload
    const isLargeOrCad = file.size >= 10 * 1024 * 1024 || ['3dm', 'stl', 'video', 'zip'].includes(fileType);

    if (isLargeOrCad) {
      try {
        const config = await this.getCadStorageConfig();
        if (config.is_gdrive || file.size >= 10 * 1024 * 1024) {
          return await this.uploadOrderDeliverableToGDrive(orderId, file, fileType, onProgress, signal);
        }
      } catch (gdriveErr: any) {
        console.warn('Direct Google Drive upload failed or unavailable, falling back to server upload:', gdriveErr);
        // Fall back to direct server upload below
      }
    }

    // Direct server upload fallback (with XHR progress if onProgress provided)
    return new Promise((resolve, reject) => {
      const token = localStorage.getItem('shiuli_access_token');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('file_type', fileType);

      const xhr = new XMLHttpRequest();

      if (signal) {
        signal.addEventListener('abort', () => {
          xhr.abort();
          reject(new DOMException('Upload aborted by user', 'AbortError'));
        });
      }

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText || '{}');
            resolve(data);
          } catch (e) {
            resolve(xhr.responseText);
          }
        } else {
          try {
            const errData = JSON.parse(xhr.responseText || '{}');
            reject(new Error(errData.error || errData.detail || `Upload failed with status ${xhr.status}`));
          } catch {
            reject(new Error(`Upload failed with status ${xhr.status}`));
          }
        }
      });

      xhr.addEventListener('error', () =>
        reject(new Error(`Network error uploading "${file.name}" to server.`))
      );

      xhr.open('POST', `/api/orders/${orderId}/deliverables/`);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);
    });
  }

  async completeOrder(orderId: string | number) {
    return this.request<any>(`/orders/${orderId}/complete/`, {
      method: 'POST',
    });
  }

  async getMySubmissions() {
    return this.request<any[]>('/catalog/products/');
  }

  // Dynamic Custom Option Groups & Values
  async getOptionGroups(): Promise<OptionGroupData[]> {
    return this.request<OptionGroupData[]>('/option-groups/');
  }

  async getOptionValues(): Promise<OptionValueData[]> {
    return this.request<OptionValueData[]>('/option-values/');
  }

  async createOptionGroup(data: Partial<OptionGroupData>): Promise<OptionGroupData> {
    await this.ensureAdminToken();
    return this.request<OptionGroupData>('/option-groups/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateOptionGroup(id: number, data: Partial<OptionGroupData>): Promise<OptionGroupData> {
    await this.ensureAdminToken();
    return this.request<OptionGroupData>(`/option-groups/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteOptionGroup(id: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/option-groups/${id}/`, {
      method: 'DELETE',
    });
  }

  async createOptionValue(data: Partial<OptionValueData>): Promise<OptionValueData> {
    await this.ensureAdminToken();
    return this.request<OptionValueData>('/option-values/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateOptionValue(id: number, data: Partial<OptionValueData>): Promise<OptionValueData> {
    await this.ensureAdminToken();
    return this.request<OptionValueData>(`/option-values/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteOptionValue(id: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/option-values/${id}/`, {
      method: 'DELETE',
    });
  }

  async estimateCustomRequest(payload: EstimateRequestPayload): Promise<EstimateResponseData> {
    return this.request<EstimateResponseData>('/custom-requests/estimate/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async createCustomRequest(data: any): Promise<any> {
    return this.request<any>('/custom-requests/', {
      method: 'POST',
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  }

  // Restructure API Endpoints
  async getServicePages(section?: string): Promise<any[]> {
    const url = section ? `/services/pages/?section=${section}&page_size=1000` : '/services/pages/?page_size=1000';
    const res = await this.request<any>(url);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async getServicePage(slug: string): Promise<any> {
    return this.request<any>(`/services/pages/${slug}/`);
  }

  async getModificationTypes(): Promise<any[]> {
    const res = await this.request<any>('/file-edits/modification-types/');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async createModificationType(data: any): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>('/file-edits/modification-types/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateModificationType(id: number, data: any): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/file-edits/modification-types/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteModificationType(id: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/file-edits/modification-types/${id}/`, {
      method: 'DELETE',
    });
  }

  async createFileEditRequest(data: any): Promise<any> {
    const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
    return this.request<any>('/file-edits/requests/', {
      method: 'POST',
      body: isFormData ? data : JSON.stringify(data),
    });
  }

  async getFileEditRequests(): Promise<any[]> {
    const res = await this.request<any>('/file-edits/requests/');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async updateFileEditRequestStatus(id: number, data: any): Promise<any> {
    return this.request<any>(`/file-edits/requests/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async createFileEditGDriveSession(file: File): Promise<{ session_uri: string; filename: string }> {
    return this.request<{ session_uri: string; filename: string }>(
      '/file-edits/requests/gdrive-upload-session/',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          file_size: file.size,
          mime_type: file.type || 'application/octet-stream',
        }),
      }
    );
  }

  async uploadFileEditToGDrive(
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<{ drive_file_id: string; webViewLink?: string }> {
    const sessionData = await this.createFileEditGDriveSession(file);
    const sessionUri = sessionData.session_uri;

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable && onProgress) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status === 200 || xhr.status === 201) {
          try {
            const driveData = JSON.parse(xhr.responseText || '{}');
            const driveFileId = driveData.id;
            if (!driveFileId) {
              throw new Error('Google Drive upload response did not include a valid file ID.');
            }
            resolve({
              drive_file_id: driveFileId,
              webViewLink: driveData.webViewLink,
            });
          } catch (err) {
            reject(err);
          }
        } else {
          reject(new Error(`Google Drive upload failed with status ${xhr.status}: ${xhr.responseText}`));
        }
      });

      xhr.addEventListener('error', () =>
        reject(new Error(`Network error uploading "${file.name}" to Google Drive.`))
      );
      xhr.addEventListener('timeout', () =>
        reject(new Error(`Upload timed out for "${file.name}" to Google Drive.`))
      );
      xhr.timeout = 60 * 60 * 1000; // 1 hour timeout for large CAD files

      xhr.open('PUT', sessionUri);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.send(file);
    });
  }

  async quoteFileEditRequest(id: number, price: number, message?: string, currency?: string): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/file-edits/requests/${id}/quote/`, {
      method: 'POST',
      body: JSON.stringify({ price, message: message || '', currency: currency || 'USD' }),
    });
  }

  async negotiateFileEditRequest(id: number, payload: { price?: number; message?: string; currency?: string }): Promise<any> {
    return this.request<any>(`/file-edits/requests/${id}/negotiate/`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async acceptFileEditQuote(id: number): Promise<any> {
    return this.request<any>(`/file-edits/requests/${id}/accept-quote/`, {
      method: 'POST',
    });
  }

  async approveFileEditRequest(id: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/file-edits/requests/${id}/approve/`, {
      method: 'POST',
    });
  }

  async rejectFileEditRequest(id: number, reason?: string): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/file-edits/requests/${id}/reject/`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || '' }),
    });
  }

  async updateFileEditNotes(id: number, notes: string): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/file-edits/requests/${id}/update-notes/`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    });
  }


  async getContactMessages(): Promise<any[]> {
    await this.ensureAdminToken();
    const res = await this.request<any>('/contact/');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async markContactMessageRead(id: number, isRead: boolean = true): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/contact/${id}/read/`, {
      method: 'POST',
      body: JSON.stringify({ is_read: isRead }),
    });
  }

  async deleteContactMessage(id: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/contact/${id}/`, {
      method: 'DELETE',
    });
  }

  async getAnalyticsSummary(): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>('/analytics/summary/');
  }

  async generateAIConcepts(payload: { input_text?: string; input_type?: string }): Promise<any> {
    return this.request<any>('/ai-jewellery/concepts/generate/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getPortfolioItems(category?: string, projectType?: string): Promise<any[]> {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (projectType) params.set('project_type', projectType);
    const queryString = params.toString() ? `?${params.toString()}` : '';
    const res = await this.request<any>(`/portfolio/items/${queryString}`);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async promoteOrderToPortfolio(orderId: string | number, payload?: any): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>('/portfolio/items/promote-order/', {
      method: 'POST',
      body: JSON.stringify({ order_id: orderId, ...payload }),
    });
  }

  async createPortfolioItem(data: any): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>('/portfolio/items/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updatePortfolioItem(id: number | string, data: any): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/portfolio/items/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deletePortfolioItem(id: number | string): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/portfolio/items/${id}/`, {
      method: 'DELETE',
    });
  }

  // Testimonials & FAQs
  async getTestimonials(): Promise<any[]> {
    const res = await this.request<any>('/testimonials/');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async submitTestimonial(payload: {
    name: string;
    role_or_company?: string;
    quote: string;
    rating: number;
    project_type?: string;
  }): Promise<any> {
    return this.request<any>('/testimonials/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async toggleTestimonialApprove(id: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/testimonials/${id}/toggle-approve/`, {
      method: 'POST',
    });
  }

  async deleteTestimonial(id: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/testimonials/${id}/`, {
      method: 'DELETE',
    });
  }

  async getFaqs(category?: string): Promise<any[]> {
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    const res = await this.request<any>(`/faqs/${query}`);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  // Blog Endpoints
  async getBlogPosts(params?: Record<string, string>): Promise<any[]> {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    const res = await this.request<any>(`/blog/posts/${query}`);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async getBlogPost(slug: string): Promise<any> {
    return this.request<any>(`/blog/posts/${slug}/`);
  }

  async getBlogTags(): Promise<any[]> {
    const res = await this.request<any>('/blog/tags/');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  // Captcha & CAD Designer Self-Registration Endpoints
  async getCaptcha(): Promise<{ key: string; question: string; expires_in_seconds: number }> {
    return this.request<{ key: string; question: string; expires_in_seconds: number }>('/auth/captcha/');
  }

  async applyAsDesigner(formData: FormData): Promise<any> {
    const token = localStorage.getItem('shiuli_access_token');
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await fetch(`${API_BASE_URL}/auth/designer-applications/apply/`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!response.ok) {
      let errData: any = {};
      try {
        errData = await response.json();
      } catch (e) {
        // ignore
      }
      throw new Error(errData.error || errData.message || `Submission failed with status ${response.status}`);
    }
    return response.json();
  }

  async getDesignerApplications(status?: string): Promise<any[]> {
    const q = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    const res = await this.request<any>(`/auth/designer-applications/${q}`);
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.results)) return res.results;
    return [];
  }

  async approveDesignerApplication(id: number | string): Promise<any> {
    return this.request<any>(`/auth/designer-applications/${id}/approve/`, {
      method: 'POST',
    });
  }

  async declineDesignerApplication(id: number | string, reason?: string): Promise<any> {
    return this.request<any>(`/auth/designer-applications/${id}/decline/`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async resendDesignerApplicationCredentials(id: number | string): Promise<any> {
    return this.request<any>(`/auth/designer-applications/${id}/resend-credentials/`, {
      method: 'POST',
    });
  }

  async requestPasswordResetOtp(email?: string): Promise<{ message: string; email?: string; debug_otp?: string }> {
    return this.request<any>('/auth/request-password-reset-otp/', {
      method: 'POST',
      body: JSON.stringify(email ? { email } : {}),
    });
  }

  async verifyPasswordResetOtp(code: string, newPassword: string, email?: string): Promise<{ detail: string }> {
    return this.request<any>('/auth/verify-password-reset-otp/', {
      method: 'POST',
      body: JSON.stringify({ code, new_password: newPassword, ...(email ? { email } : {}) }),
    });
  }

  // ─── Prepaid Wallet & Postpaid Corporate Credit Line ────────────────────────
  async getClientCreditAccount(): Promise<{
    wallet: any;
    credit_account: any;
    transactions: any[];
  }> {
    return this.request<any>('/payments/client-credit-account/');
  }

  async submitWalletTopup(formData: FormData): Promise<any> {
    const token = localStorage.getItem('shiuli_access_token') || localStorage.getItem('access_token');
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const res = await fetch('/api/payments/wallet/topup/', {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || err.message || 'Failed to submit wallet topup.');
    }
    return res.json();
  }

  async submitCreditRepayment(formData: FormData): Promise<any> {
    const token = localStorage.getItem('shiuli_access_token') || localStorage.getItem('access_token');
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const res = await fetch('/api/payments/credit/repay/', {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || err.message || 'Failed to submit credit repayment.');
    }
    return res.json();
  }

  // --- Standard Razorpay Integration Endpoints ---
  async createRazorpayOrder(payload: {
    amount: number; // in paise
    currency?: string;
    receipt?: string;
    notes?: any;
    order_id?: number | string;
    stage_id?: number | string;
    payment_type?: string;
  }): Promise<{
    order_id: string;
    amount: number;
    currency: string;
    key_id: string;
    receipt?: string;
    razorpay_order_id: string;
  }> {
    return this.request<any>('/create-order/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async verifyRazorpayPayment(payload: {
    order_id?: string;
    razorpay_order_id?: string;
    payment_id?: string;
    razorpay_payment_id?: string;
    signature?: string;
    razorpay_signature?: string;
  }): Promise<{
    status: string;
    message: string;
    order_id: string;
    payment_id: string;
  }> {
    return this.request<any>('/verify-payment/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async createRazorpayCreditRepaymentOrder(payload: {
    amount: number | string;
    currency?: string;
    amount_usd?: number | string;
  }): Promise<any> {
    return this.request<any>('/payments/credit/razorpay/create-order/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async verifyRazorpayCreditRepayment(payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature?: string;
    amount_usd?: number | string;
    amount_inr?: number | string;
  }): Promise<any> {
    return this.request<any>('/payments/credit/razorpay/verify/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async createRazorpayWalletTopupOrder(payload: {
    amount: number | string;
    currency?: string;
    amount_usd?: number | string;
  }): Promise<any> {
    return this.request<any>('/payments/wallet/razorpay/create-order/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async verifyRazorpayWalletTopup(payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature?: string;
    amount_usd?: number | string;
    amount_inr?: number | string;
  }): Promise<any> {
    return this.request<any>('/payments/wallet/razorpay/verify/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async checkoutWithWallet(payload: {
    type: 'product' | 'order_stage' | 'cart' | 'order' | 'custom_order';
    product_id?: number | string;
    product_ids?: (number | string)[];
    license_type?: string;
    stage_id?: number | string;
    order_id?: number | string;
  }): Promise<any> {
    return this.request<any>('/payments/checkout-wallet/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async checkoutWithCredit(payload: {
    type: 'product' | 'order_stage' | 'cart' | 'order' | 'custom_order';
    product_id?: number | string;
    product_ids?: (number | string)[];
    license_type?: string;
    stage_id?: number | string;
    order_id?: number | string;
  }): Promise<any> {
    return this.request<any>('/payments/checkout-credit/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async applySplitPayment(payload: {
    credit_amount_usd?: number | string;
    wallet_amount_usd?: number | string;
    notes?: string;
  }): Promise<any> {
    return this.request<any>('/payments/apply-split-payment/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async getAdminClientCredits(): Promise<{
    metrics: any;
    clients: any[];
    pending_verifications: any[];
    recent_audit_transactions: any[];
  }> {
    return this.request<any>('/payments/admin/client-credits/');
  }

  async adminSetCreditLimit(payload: {
    client_id: number;
    credit_limit?: number;
    status?: string;
    notes?: string;
    timeline_type?: 'hours' | 'days' | 'custom_datetime' | 'unlimited';
    timeline_value?: number;
    expires_at?: string | null;
    validity_duration?: string;
  }): Promise<any> {
    return this.request<any>('/payments/admin/client-credits/set-limit/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async adminAdjustWallet(payload: {
    client_id: number;
    amount: number;
    action: 'credit' | 'debit';
    notes?: string;
  }): Promise<any> {
    return this.request<any>('/payments/admin/client-credits/adjust-wallet/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async adminVerifyCreditTransaction(payload: {
    transaction_id: number;
    decision: 'approve' | 'decline';
    reason?: string;
  }): Promise<any> {
    return this.request<any>('/payments/admin/client-credits/verify-transaction/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async adminClearAllClients(): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>('/payments/admin/client-credits/clear-all/', {
      method: 'POST',
    });
  }

  async adminDeleteClient(clientId: number): Promise<any> {
    await this.ensureAdminToken();
    return this.request<any>(`/payments/admin/client-credits/${clientId}/delete/`, {
      method: 'DELETE',
    });
  }
}

export const api = new ApiClient();
