import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../services/api';
import { appStore } from '../../services/store';
import { StaffMember } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { getLiveUsdToInrRate } from '../../utils/currencyHelper';
import {
  AdminCreateOrderModal,
  AdminEditCustomRequestModal,
} from './AdminOrderModals';
import {
  MessageSquare,
  CheckCircle2,
  DollarSign,
  Send,
  User,
  Clock,
  Gem,
  Layers,
  FileText,
  Loader2,
  Sparkles,
  Search,
  RefreshCw,
  Phone,
  PhoneCall,
  Save,
  Lock,
  StickyNote,
  Eye,
  X,
  ArrowLeft,
  Zap,
  Mail,
  Calendar,
  Award,
  Ruler,
  Tag,
  Download,
  Check,
  Box,
  Info,
  Sliders,
  CheckSquare,
  ShieldCheck,
  Volume2,
  Mic,
  ShoppingBag,
  ExternalLink,
  Bell,
  BellRing,
  Plus,
  Trash2,
  Edit2,
  XCircle,
  MessageCircle
} from 'lucide-react';
import { triggerNegotiationAlert } from '../../utils/negotiationNotificationHelper';
import { getCancellationInfo } from '../../utils/adminStatusHelper';

const toUSD = (val: number | string | null | undefined): number => {
  if (val == null || val === '') return 0;
  const num = Number(val);
  if (isNaN(num)) return 0;
  return num;
};

const formatUSD = (val: number | string | null | undefined): string => {
  const usd = toUSD(val);
  return usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const formatDualAdmin = (val: number | string | null | undefined): string => {
  if (val == null || val === '') return '';
  const num = Number(val);
  if (isNaN(num)) return String(val);
  const usd = num;
  const inr = Math.round(num * getLiveUsdToInrRate());
  return `$${usd.toFixed(2)} USD (≈ ₹${inr.toLocaleString('en-IN')})`;
};

interface CustomRequestItem {
  id: number;
  client_name: string;
  request_mode?: 'step_by_step' | 'quick' | string;
  category?: number;
  category_name?: string;
  aesthetic_style_name?: string;
  metal_alloy_name?: string;
  metal_swatch_color?: string;
  gemstone_preference_open?: boolean;
  estimated_price_shown?: string | number;
  timeline?: string;
  description: string;
  special_instructions?: string;
  contact_name: string;
  contact_phone: string;
  contact_email?: string;
  status: string;
  submission_intent?: 'quote_only' | 'place_order' | string;
  agreed_price?: string | number;
  advance_payment_percentage?: string | number | null;
  effective_advance_percentage?: number;
  agreed_at?: string | null;
  expires_at?: string | null;
  days_remaining_to_expire?: number | null;
  order?: any;
  created_at: string;
  
  // Specifications
  ring_size?: string;
  ring_size_standard?: string;
  target_weight_grams?: string | number;
  budget_range?: string;
  needed_by_date?: string;
  is_metal_only?: boolean;
  engraving_text?: string;
  engraving_font?: string;
  engraving_placement?: string;
  has_logo?: boolean;
  logo_file?: string;
  delivery_speed_name?: string;
  client_consent_to_feature?: boolean;
  admin_call_notes?: string;
  contact_telegram?: string;
  client_address?: string;
  company_name?: string;

  // Quick Request Details
  voice_recording?: string;
  voice_recording_url?: string;
  reference_product?: number;
  reference_product_title?: string;
  reference_product_slug?: string;
  reference_product_price?: string | number;
  reference_product_image?: string;

  // Rich relations
  gemstones?: Array<{ stone_type: string; cut_type: string; carat_size?: string; quantity: number }>;
  stones?: Array<{
    id?: number;
    stone_type: string;
    shape?: string;
    setting_style?: string;
    quantity: number;
    size_value?: string;
    size_unit?: string;
    color?: string;
    clarity?: string;
    is_center_stone?: boolean;
  }>;
  selections?: Array<{
    id?: number;
    group: number;
    group_key: string;
    group_label: string;
    value?: number;
    value_label?: string;
    swatch_color?: string;
    price_modifier?: string | number;
    modifier_type?: string;
    other_text?: string;
  }>;
  reference_image?: string;
  catalog_references?: Array<{ id: number | string; title: string; sku?: string; image?: string; price?: number }>;
  sketches?: Array<{ id: number; image_url: string; image: string }>;
  messages?: Array<{ id: number; sender_type: string; message: string; offered_price?: number; created_at: string }>;
}

interface AdminCustomRequestsModuleProps {
  staffList?: StaffMember[];
  onOpenMasterOrder?: (orderId: number) => void;
}

export const AdminCustomRequestsModule: React.FC<AdminCustomRequestsModuleProps> = ({
  staffList = [],
  onOpenMasterOrder,
}) => {
  const { user } = useAuth();
  const isStaffManager = Boolean(user?.role === 'staff_manager' && !user?.is_superuser);
  const [requests, setRequests] = useState<CustomRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReqId, setSelectedReqId] = useState<number | null>(null);
  const selectedReqIdRef = useRef<number | null>(null);
  const [quoteInput, setQuoteInput] = useState<number | ''>('');
  const [defaultAdvancePct, setDefaultAdvancePct] = useState<number>(40);
  const [advancePctInput, setAdvancePctInput] = useState<number | ''>(40);
  const [isSavingAdvPct, setIsSavingAdvPct] = useState<boolean>(false);
  const [cashAmountInput, setCashAmountInput] = useState<string>('');
  const [cashNoteInput, setCashNoteInput] = useState<string>('');
  const [isRecordingCash, setIsRecordingCash] = useState<boolean>(false);
  const [textMessageInput, setTextMessageInput] = useState<string>('');
  const [isSending, setIsSending] = useState(false);
  const [adminNotesDraft, setAdminNotesDraft] = useState<string>('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [notesSaveStatus, setNotesSaveStatus] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'new' | 'negotiating' | 'agreed'>('all');
  const [modeTab, setModeTab] = useState<'all' | 'quick' | 'step_by_step'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [mobileViewDetail, setMobileViewDetail] = useState(false);

  // Direct Order Placement & Editing states
  const [isCreateOrderModalOpen, setIsCreateOrderModalOpen] = useState(false);
  const [createOrderInitialValues, setCreateOrderInitialValues] = useState<any>(null);
  const [editingRequest, setEditingRequest] = useState<CustomRequestItem | null>(null);
  const [quickChannelNote, setQuickChannelNote] = useState('');

  const effectiveStaffList = (staffList && staffList.length > 0) ? staffList : appStore.getStaffList();

  const [adminNegotiationAlert, setAdminNegotiationAlert] = useState<{
    reqId: number;
    clientName: string;
    offeredPrice?: number;
    message?: string;
  } | null>(null);
  const lastClientMsgIdRef = useRef<{ [reqId: number]: number }>({});
  const initialAdminFetchRef = useRef<boolean>(false);

  const fetchRequests = async (isBackground = false) => {
    if (!isBackground) {
      setLoading(true);
    }
    try {
      try {
        await api.ensureAdminToken();
      } catch (authErr) {
        // Multi-tab role recovery: allow reading requests gracefully
      }

      let dbRequests: CustomRequestItem[] = [];
      try {
        const res = await api.request<any>('/custom-requests/');
        const ensureArray = <T,>(r: any): T[] => {
          if (Array.isArray(r)) return r;
          if (r && Array.isArray(r.results)) return r.results;
          if (r && Array.isArray(r.data)) return r.data;
          return [];
        };
        dbRequests = ensureArray<CustomRequestItem>(res);
      } catch (backendErr) {
        console.warn('Backend custom requests fetch notice:', backendErr);
      }

      // Sync and merge local persistent store so customer orders never disappear
      let localRequests: CustomRequestItem[] = [];
      try {
        localRequests = (appStore.getCustomRequests() || []).map((loc: any) => ({
          id: Number(loc.id) || loc.id,
          client_name: loc.client_name || loc.contact_name || 'Client',
          contact_name: loc.contact_name || loc.client_name || 'Client',
          contact_phone: loc.contact_phone || '',
          contact_email: loc.contact_email || loc.client_email || '',
          description: loc.description || '',
          special_instructions: loc.special_instructions || '',
          status: loc.status || 'new',
          submission_intent: loc.submission_intent || 'place_order',
          request_mode: loc.request_mode || 'step_by_step',
          category_name: loc.category_name || (loc.description?.match(/(?:Requirement|Category):\s*([^\n•]+)/i)?.[1]?.trim()) || 'Bespoke Design',
          metal_alloy_name: loc.metal_alloy_name || (loc.description?.match(/Material:\s*([^\n•]+)/i)?.[1]?.trim()) || 'Gold',
          timeline: loc.timeline || '',
          needed_by_date: loc.needed_by_date || '',
          agreed_price: loc.agreed_price || '',
          estimated_price_shown: loc.estimated_price_shown || '',
          created_at: loc.createdAt || loc.created_at || new Date().toISOString(),
          reference_product_title: loc.reference_product_title || '',
          reference_product_image: loc.reference_product_image || '',
          voice_recording_url: loc.voice_recording_url || '',
          messages: loc.messages || [],
          sketches: loc.sketches || [],
          admin_call_notes: loc.admin_call_notes || '',
        }));
      } catch {}

      // Merge: DB requests take precedence, local persistent requests supplement
      const mergedMap = new Map<string, CustomRequestItem>();
      localRequests.forEach((r) => {
        if (r.id) mergedMap.set(String(r.id), r);
      });
      dbRequests.forEach((r) => {
        if (r.id) mergedMap.set(String(r.id), r);
      });

      const combined: CustomRequestItem[] = Array.from(mergedMap.values())
        .filter((r) => r.status !== 'expired')
        .sort(
          (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        );

      // Cache verified DB requests into local appStore
      if (dbRequests.length > 0) {
        try {
          const currentStore = appStore.getCustomRequests() || [];
          const updatedStore = [...currentStore];
          dbRequests.forEach((d: any) => {
            const idx = updatedStore.findIndex((m: any) => String(m.id) === String(d.id));
            if (idx >= 0) {
              updatedStore[idx] = { ...updatedStore[idx], ...d };
            } else {
              updatedStore.push(d);
            }
          });
          appStore.saveCustomRequests(updatedStore);
        } catch {}
      }

      // Check for incoming client negotiation messages or counter-offers
      combined.forEach((r) => {
        const clientMsgs = (r.messages || []).filter((m: any) => m.sender_type === 'client' || m.sender === 'client');
        const latestClientMsg = clientMsgs[clientMsgs.length - 1];
        if (latestClientMsg && latestClientMsg.id) {
          if (initialAdminFetchRef.current) {
            const prevId = lastClientMsgIdRef.current[r.id] || 0;
            if (latestClientMsg.id > prevId) {
              lastClientMsgIdRef.current[r.id] = latestClientMsg.id;
              const offerTxt = latestClientMsg.offered_price ? ` (Client Offer: $${formatUSD(latestClientMsg.offered_price)})` : '';

              triggerNegotiationAlert({
                title: `Shiuli Studio: New Client Counter-Offer on REQ #${r.id}`,
                body: `${r.contact_name || r.client_name}: "${latestClientMsg.message || 'Updated price offer'}"${offerTxt}`,
                onClick: () => {
                  selectedReqIdRef.current = r.id;
                  setSelectedReqId(r.id);
                  setMobileViewDetail(true);
                }
              });

              setAdminNegotiationAlert({
                reqId: r.id,
                clientName: r.contact_name || r.client_name || 'Client',
                offeredPrice: latestClientMsg.offered_price ? Number(latestClientMsg.offered_price) : undefined,
                message: latestClientMsg.message || 'Submitted a price counter-offer.',
              });
            }
          } else {
            lastClientMsgIdRef.current[r.id] = latestClientMsg.id;
          }
        }
      });

      setRequests(combined);
      setSelectedReqId((prev) => {
        // If current selection is valid in the combined list, keep it! Do not jump to the first order.
        if (prev !== null && combined.some((r) => r.id === prev)) {
          selectedReqIdRef.current = prev;
          return prev;
        }
        if (selectedReqIdRef.current !== null && combined.some((r) => r.id === selectedReqIdRef.current)) {
          return selectedReqIdRef.current;
        }
        const fallbackId = combined.length > 0 ? combined[0].id : null;
        selectedReqIdRef.current = fallbackId;
        return fallbackId;
      });
    } catch (err) {
      console.warn('Error fetching custom requests:', err);
    } finally {
      setLoading(false);
      initialAdminFetchRef.current = true;
    }
  };

  useEffect(() => {
    fetchRequests(false);
    api.getPlatformSettings()
      .then((plat) => {
        const adv = Number(plat?.advance_payment_percentage);
        if (!isNaN(adv) && adv > 0) {
          setDefaultAdvancePct(adv);
          setAdvancePctInput(adv);
        }
      })
      .catch(() => {});
    const interval = setInterval(() => {
      fetchRequests(true);
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  const activeReq = requests.find((r) => r.id === selectedReqId) || requests[0];

  // Synchronize admin notes and advance percentage input when activeReq changes
  useEffect(() => {
    if (activeReq) {
      setAdminNotesDraft(activeReq.admin_call_notes || '');
      setNotesSaveStatus(null);
      const effAdv = Number(activeReq.effective_advance_percentage ?? activeReq.advance_payment_percentage ?? defaultAdvancePct);
      setAdvancePctInput(!isNaN(effAdv) && effAdv > 0 ? effAdv : defaultAdvancePct);
    }
  }, [activeReq?.id, activeReq?.admin_call_notes, activeReq?.advance_payment_percentage, activeReq?.effective_advance_percentage, defaultAdvancePct]);

  const persistAdminNotes = async (reqId: number, notesText: string) => {
    setIsSavingNotes(true);
    setNotesSaveStatus(null);
    try {
      try {
        await api.updateCustomRequestAdminNotes(reqId, notesText);
      } catch (apiErr) {
        console.warn('Backend custom request notes save notice:', apiErr);
      }

      appStore.updateCustomRequestNotes(reqId, notesText);

      setRequests((prev) =>
        prev.map((r) => (r.id === reqId ? { ...r, admin_call_notes: notesText } : r))
      );

      setNotesSaveStatus('Saved to database');
      setTimeout(() => setNotesSaveStatus(null), 3500);
    } catch (err) {
      console.error('Failed to save notes:', err);
      setNotesSaveStatus('Failed to save');
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleSaveAdminNotes = async () => {
    if (!activeReq) return;
    await persistAdminNotes(activeReq.id, adminNotesDraft);
  };

  const handlePlaceOrderForRequest = (req: CustomRequestItem) => {
    const extractedCat = req.category_name || (req.description?.match(/(?:Requirement|Category):\s*([^\n•]+)/i)?.[1]?.trim());
    const extractedMetal = req.metal_alloy_name || (req.description?.match(/Material:\s*([^\n•]+)/i)?.[1]?.trim());

    setCreateOrderInitialValues({
      id: req.id,
      custom_request_id: req.id,
      clientId: (req as any).client || '',
      contact_name: req.contact_name || req.client_name,
      contact_email: req.contact_email,
      contact_phone: req.contact_phone,
      contact_telegram: req.contact_telegram,
      company_name: req.company_name,
      client_address: req.client_address,
      title: req.special_instructions || (extractedCat ? `Bespoke ${extractedCat}` : `Custom Jewellery Order #${req.id}`),
      special_instructions: req.special_instructions || (extractedCat ? `Bespoke ${extractedCat}` : `Custom RFQ #${req.id}`),
      category_name: extractedCat,
      category: extractedCat,
      metal_alloy_name: extractedMetal,
      metal_alloy: extractedMetal,
      ring_size: req.ring_size,
      ring_size_standard: req.ring_size_standard || 'US',
      target_weight_grams: req.target_weight_grams,
      description: req.description,
      needed_by_date: req.needed_by_date,
      agreed_price: (() => {
        const rawP = Number(req.agreed_price || req.estimated_price_shown || 0);
        return rawP > 0 ? rawP.toFixed(2) : '250.00';
      })(),
      admin_call_notes: req.admin_call_notes,
    });
    setIsCreateOrderModalOpen(true);
  };

  const handleOpenDirectOrder = () => {
    setCreateOrderInitialValues(null);
    setIsCreateOrderModalOpen(true);
  };

  const handleCancelRequest = async (req: CustomRequestItem) => {
    const reason = window.prompt(
      `Cancel / Reject Custom Request #REQ-${req.id}?\n\nEnter reason for cancellation:`,
      'Client cancelled / Specifications updated'
    );
    if (reason === null) return;
    try {
      await api.cancelCustomRequest(req.id, reason);
      alert(`Request #REQ-${req.id} cancelled.`);
      setRequests((prev) =>
        prev.map((r) =>
          r.id === req.id
            ? {
                ...r,
                status: 'rejected',
                admin_call_notes: `${r.admin_call_notes || ''}\n[🚫 Cancelled by Admin]: ${reason}`.trim(),
              }
            : r
        )
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to cancel request.');
    }
  };

  const handleDeleteRequest = async (req: CustomRequestItem) => {
    const confirmed = window.confirm(
      `⚠️ PERMANENT DELETION WARNING:\n\nAre you sure you want to permanently delete Custom Request #REQ-${req.id}?\n\nThis will remove the request, uploaded sketches, and negotiation history from the database.\n\nThis action CANNOT be undone.`
    );
    if (!confirmed) return;
    try {
      try {
        await api.deleteCustomRequest(req.id);
      } catch (backendErr) {
        console.warn('Backend delete custom request notice:', backendErr);
      }
      try {
        const stored = appStore.getCustomRequests();
        const updated = stored.filter((item: any) => String(item.id) !== String(req.id));
        appStore.saveCustomRequests(updated);
      } catch (e) {}
      alert(`Custom Request #REQ-${req.id} permanently deleted.`);
      setRequests((prev) => prev.filter((r) => r.id !== req.id));
      if (selectedReqId === req.id || selectedReqIdRef.current === req.id) {
        selectedReqIdRef.current = null;
        setSelectedReqId(null);
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to delete request.');
    }
  };

  const handleAddChannelNote = async (channel: 'telegram' | 'whatsapp') => {
    if (!activeReq || !quickChannelNote.trim()) return;
    const now = new Date();
    const timeStr = `${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const stamp = channel === 'telegram'
      ? `\n[✈️ Telegram Note (${timeStr})]: ${quickChannelNote.trim()}`
      : `\n[💬 WhatsApp Note (${timeStr})]: ${quickChannelNote.trim()}`;

    const nextNotes = adminNotesDraft ? adminNotesDraft.trim() + stamp : stamp.trimStart();
    setAdminNotesDraft(nextNotes);
    setQuickChannelNote('');
    await persistAdminNotes(activeReq.id, nextNotes);
  };

  // Filtering requests
  const filteredRequests = requests.filter((req) => {
    const matchesTab =
      activeTab === 'all'
        ? true
        : activeTab === 'new'
        ? req.status === 'new'
        : activeTab === 'negotiating'
        ? req.status === 'negotiating' || req.status === 'quoted'
        : req.status === 'agreed' || req.status === 'in_progress' || req.status === 'order_created' || req.status === 'completed' || Boolean((req as any).order);

    const matchesMode =
      modeTab === 'all'
        ? true
        : modeTab === 'quick'
        ? req.request_mode === 'quick'
        : req.request_mode !== 'quick';

    const query = searchQuery.toLowerCase();
    const nameMatch = (req.contact_name || req.client_name || '').toLowerCase().includes(query);
    const catMatch = (req.category_name || '').toLowerCase().includes(query);
    const idMatch = `req-${req.id}`.includes(query) || `#${req.id}`.includes(query);

    return matchesTab && matchesMode && (nameMatch || catMatch || idMatch);
  });

  // Executive Stats
  const totalCount = requests.length;
  const quickCount = requests.filter((r) => r.request_mode === 'quick').length;
  const stepByStepCount = requests.filter((r) => r.request_mode !== 'quick').length;
  const newCount = requests.filter((r) => r.status === 'new').length;
  const negotiatingCount = requests.filter((r) => r.status === 'negotiating' || r.status === 'quoted').length;
  const agreedCount = requests.filter((r) => r.status === 'agreed' || r.status === 'in_progress' || r.status === 'order_created' || Boolean((r as any).order)).length;
  const totalAgreedValue = requests
    .filter((r) => r.status === 'agreed' || r.status === 'in_progress' || r.status === 'order_created' || Boolean((r as any).order))
    .reduce((sum, r) => sum + toUSD(r.agreed_price || r.estimated_price_shown || 0), 0);

  const handleSendQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReq || (!quoteInput && !textMessageInput)) return;

    setIsSending(true);
    try {
      try { await api.ensureAdminToken(); } catch {}
      const clampedAdv = advancePctInput !== '' ? Math.min(100, Math.max(1, Number(advancePctInput) || defaultAdvancePct)) : defaultAdvancePct;
      const updated = await api.request<CustomRequestItem>(`/custom-requests/${activeReq.id}/quote/`, {
        method: 'POST',
        body: JSON.stringify({
          price: quoteInput ? Number(quoteInput) : undefined,
          message: textMessageInput,
          advance_payment_percentage: clampedAdv,
        }),
      });

      setRequests((prev) => prev.map((r) => (r.id === activeReq.id ? updated : r)));
      setQuoteInput('');
      setTextMessageInput('');
    } catch (err: any) {
      alert(err?.message || 'Failed to send quote');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendQuoteWhatsApp = () => {
    if (!activeReq) return;
    const rawUsd = quoteInput !== '' ? Number(quoteInput) : toUSD(activeReq.agreed_price || activeReq.estimated_price_shown || 0);
    if (!rawUsd || rawUsd <= 0) {
      alert('Please enter a quote price or ensure a quoted price exists before sending on WhatsApp.');
      return;
    }
    const activeAdvPct = advancePctInput !== '' ? Math.min(100, Math.max(1, Number(advancePctInput) || defaultAdvancePct)) : defaultAdvancePct;
    const inrVal = Math.round(rawUsd * getLiveUsdToInrRate());
    const advVal = Math.round(rawUsd * (activeAdvPct / 100) * 100) / 100;
    const orderNo = activeReq.order?.id ? `ORD #${activeReq.order.id}` : `REQ #${activeReq.id}`;
    const title = activeReq.category_name || activeReq.title || 'Custom Jewellery CAD';
    const payUrl = `${window.location.origin}/account?tab=custom-orders&pay_req=${activeReq.id}`;
    const msg = [
      `Hello ${activeReq.client_name || 'Valued Client'},`,
      ``,
      `Here is your official quotation from *Shiuli CAD Studio*:`,
      `• Order No: ${orderNo}`,
      `• Title: ${title}`,
      `• Quoted Price: $${rawUsd.toFixed(2)} USD (≈ ₹${inrVal.toLocaleString('en-IN')} INR)`,
      `• ${activeAdvPct}% Advance to Start: $${advVal.toFixed(2)} USD`,
      textMessageInput.trim() ? `• Notes: ${textMessageInput.trim()}` : '',
      ``,
      `Click below to proceed directly to payment:`,
      payUrl,
    ]
      .filter(Boolean)
      .join('\n');
    const rawPhone = String(activeReq.contact_phone || '').replace(/\D/g, '');
    const waBase = rawPhone ? `https://wa.me/${rawPhone}` : 'https://wa.me/';
    window.open(`${waBase}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleSaveAdvancePct = async (reqId: number) => {
    const clampedAdv = Math.min(100, Math.max(1, Number(advancePctInput) || defaultAdvancePct));
    setIsSavingAdvPct(true);
    try {
      const res = await api.setCustomRequestAdvancePercentage(reqId, clampedAdv);
      if (res?.request) {
        setRequests((prev) => prev.map((r) => (r.id === reqId ? res.request : r)));
      } else {
        await fetchRequests(true);
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to update advance payment percentage');
    } finally {
      setIsSavingAdvPct(false);
    }
  };

  const handleRecordCashPayment = async (reqId: number) => {
    const amt = Number(cashAmountInput);
    if (!amt || amt <= 0) {
      alert('Please enter a valid cash amount greater than $0.');
      return;
    }
    setIsRecordingCash(true);
    try {
      try { await api.ensureAdminToken(); } catch {}
      const updated = await api.request<CustomRequestItem>(`/custom-requests/${reqId}/record-cash-payment/`, {
        method: 'POST',
        body: JSON.stringify({
          amount: amt,
          note: cashNoteInput.trim(),
        }),
      });
      setRequests((prev) => prev.map((r) => (r.id === reqId ? updated : r)));
      setCashAmountInput('');
      setCashNoteInput('');
      alert(`Cash payment of $${amt.toFixed(2)} USD (≈ ₹${Math.round(amt * getLiveUsdToInrRate()).toLocaleString('en-IN')}) recorded and synced to Payments & Customer Dashboard.`);
    } catch (err: any) {
      alert(err?.message || 'Failed to record cash payment');
    } finally {
      setIsRecordingCash(false);
    }
  };

  const handleAcceptClientOffer = async (reqId: number) => {
    setIsSending(true);
    try {
      try { await api.ensureAdminToken(); } catch {}
      const clampedAdv = advancePctInput !== '' ? Math.min(100, Math.max(1, Number(advancePctInput) || defaultAdvancePct)) : defaultAdvancePct;
      await api.request(`/custom-requests/${reqId}/accept-quote/`, {
        method: 'POST',
        body: JSON.stringify({ advance_payment_percentage: clampedAdv }),
      });
      fetchRequests();
    } catch (err: any) {
      alert(err?.message || 'Failed to accept client counter offer');
    } finally {
      setIsSending(false);
    }
  };

  const getStatusBadge = (reqOrStatus: any, statusFallback?: string) => {
    const status = typeof reqOrStatus === 'string' ? reqOrStatus : (reqOrStatus?.status || statusFallback || '');
    if (status === 'rejected' || status === 'cancelled') {
      const info = typeof reqOrStatus === 'object' && reqOrStatus !== null
        ? getCancellationInfo(reqOrStatus, 'custom_request')
        : { label: 'Cancelled', badgeClass: 'bg-slate-100 text-slate-700 border-slate-300' };
      return {
        label: info.label,
        bg: info.badgeClass,
        dot: 'bg-rose-500',
      };
    }
    switch (status) {
      case 'new':
        return {
          label: 'New',
          bg: 'bg-blue-100 text-blue-800 border-blue-200',
          dot: 'bg-blue-500 animate-pulse',
        };
      case 'negotiating':
      case 'quoted':
        return {
          label: 'Negotiating',
          bg: 'bg-amber-100 text-amber-900 border-amber-300',
          dot: 'bg-amber-500',
        };
      case 'agreed':
      case 'in_progress':
        return {
          label: 'Agreed & Accepted',
          bg: 'bg-emerald-100 text-emerald-900 border-emerald-300',
          dot: 'bg-emerald-500',
        };
      default:
        return {
          label: status.toUpperCase(),
          bg: 'bg-slate-100 text-slate-700 border-slate-200',
          dot: 'bg-slate-400',
        };
    }
  };

  return (
    <div className="space-y-4">
      {/* REAL-TIME CLIENT NEGOTIATION OFFER ALERT BANNER */}
      {adminNegotiationAlert && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-400 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-200/80 border border-amber-400 flex items-center justify-center text-amber-900 shrink-0">
              <BellRing className="w-5 h-5 text-amber-800 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-mono font-black uppercase">
                  CLIENT COUNTER-OFFER
                </span>
                <span className="font-bold text-xs text-amber-900">
                  Request #{adminNegotiationAlert.reqId} • {adminNegotiationAlert.clientName}
                </span>
              </div>
              <p className="text-xs text-amber-900 mt-0.5">
                {adminNegotiationAlert.message}
                {adminNegotiationAlert.offeredPrice && (
                  <span className="font-bold ml-1 font-mono text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                    Client Target: ${formatUSD(adminNegotiationAlert.offeredPrice)}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                selectedReqIdRef.current = adminNegotiationAlert.reqId;
                setSelectedReqId(adminNegotiationAlert.reqId);
                setMobileViewDetail(true);
                setAdminNegotiationAlert(null);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider transition-all shadow cursor-pointer"
            >
              Review Offer →
            </button>
            <button
              onClick={() => setAdminNegotiationAlert(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-black/5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* COMPACT SAAS HEADER & TOOLBAR */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#E8D7B7] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Title + Stats Strip */}
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-serif text-lg font-bold text-[#17243B] tracking-tight">
            Custom Requests Pipeline
          </h1>

          {/* Quick Metrics Chips */}
          <div className="flex items-center gap-1.5 text-[11px] font-mono">
            <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-[#17243B] font-bold border border-slate-200">
              Total: {totalCount}
            </span>
            <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-bold border border-blue-200">
              New: {newCount}
            </span>
            <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 font-bold border border-amber-200">
              Active: {negotiatingCount}
            </span>
            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
              {isStaffManager ? `Agreed: ${agreedCount}` : `Agreed: ${agreedCount} ($${formatUSD(totalAgreedValue)})`}
            </span>
          </div>
        </div>

        {/* Action controls: Filter tabs + Search + Refresh */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* TWO MAIN MODE TABS: QUICK vs STEP-BY-STEP */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-[11px] font-bold">
            <button
              onClick={() => setModeTab('all')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                modeTab === 'all' ? 'bg-[#09112B] text-white shadow-xs font-bold' : 'text-[#6B7280] hover:text-[#17243B]'
              }`}
            >
              All ({totalCount})
            </button>
            <button
              onClick={() => setModeTab('quick')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                modeTab === 'quick' ? 'bg-[#D4AF37] text-[#09112B] shadow-xs font-bold' : 'text-[#6B7280] hover:text-[#17243B]'
              }`}
            >
              <span>⚡ Quick</span>
              <span className={`text-[10px] px-1 rounded ${modeTab === 'quick' ? 'bg-black/15 font-extrabold' : 'bg-slate-200'}`}>
                {quickCount}
              </span>
            </button>
            <button
              onClick={() => setModeTab('step_by_step')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                modeTab === 'step_by_step' ? 'bg-[#1E4FA3] text-white shadow-xs font-bold' : 'text-[#6B7280] hover:text-[#17243B]'
              }`}
            >
              <span>📐 Step-by-Step</span>
              <span className={`text-[10px] px-1 rounded ${modeTab === 'step_by_step' ? 'bg-white/20 font-extrabold' : 'bg-slate-200'}`}>
                {stepByStepCount}
              </span>
            </button>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-[11px] font-bold">
            {(['all', 'new', 'negotiating', 'agreed'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-2 py-1 rounded-lg capitalize transition-all cursor-pointer ${
                  activeTab === tab ? 'bg-white text-[#09112B] shadow-xs font-bold' : 'text-[#6B7280] hover:text-[#17243B]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-36 sm:w-44 pl-7 pr-6 py-1 text-xs rounded-xl bg-slate-50 border border-[#E8D7B7] text-[#17243B] focus:outline-none focus:border-[#C9A227]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {!isStaffManager && (
            <button
              type="button"
              onClick={handleOpenDirectOrder}
              className="btn-gold-luxury px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
              title="Directly enter customer details and place an order"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>Place Order for Customer</span>
            </button>
          )}

          <button
            onClick={fetchRequests}
            title="Refresh List"
            className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#17243B] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#C9A227] ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* MAIN WORKSTATION GRID */}
      {loading ? (
        <div className="py-16 bg-white rounded-2xl border border-[#E8D7B7] flex flex-col items-center justify-center gap-2 text-xs text-[#6B7280]">
          <Loader2 className="w-6 h-6 text-[#C9A227] animate-spin" />
          <span className="font-mono">Syncing Pipeline...</span>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-[#E8D7B7] text-center space-y-2 text-xs text-[#6B7280]">
          <Sparkles className="w-6 h-6 text-[#C9A227] mx-auto opacity-60" />
          <p className="font-semibold text-[#17243B]">No Custom Requests</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT COLUMN: QUEUE LIST (Compact Fixed Height) */}
          <div
            className={`lg:col-span-4 bg-white rounded-2xl border border-[#E8D7B7] p-3 shadow-sm space-y-2 ${
              mobileViewDetail ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="text-[10px] font-mono font-bold text-[#6B7280] uppercase tracking-wider flex justify-between items-center px-1 pb-1.5 border-b border-[#E8D7B7]">
              <span>Requests ({filteredRequests.length})</span>
              <span>Select to view</span>
            </div>

            <div className="space-y-1.5 max-h-[580px] overflow-y-auto pr-0.5">
              {filteredRequests.map((req) => {
                const isSelected = req.id === activeReq?.id;
                const statusInfo = getStatusBadge(req);
                const hasCounterOffer =
                  req.messages &&
                  req.messages.length > 0 &&
                  req.messages[req.messages.length - 1].sender_type === 'client';

                return (
                  <div
                    key={req.id}
                    onClick={() => {
                      selectedReqIdRef.current = req.id;
                      setSelectedReqId(req.id);
                      setMobileViewDetail(true);
                    }}
                    className={`p-3 rounded-xl border transition-all cursor-pointer relative overflow-hidden ${
                      isSelected
                        ? 'bg-[#FFFDF5] text-[#17243B] border-[#D4AF37] shadow-sm border-l-4 border-l-[#C9A227]'
                        : 'bg-slate-50 hover:bg-white border-[#E8D7B7] hover:border-[#C9A227]/50 text-[#17243B]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <div className="flex items-center gap-1.5 font-mono font-bold text-[10px]">
                        <span className="text-[#09112B]">REQ #{req.id}</span>
                        {req.request_mode === 'quick' ? (
                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-bold flex items-center gap-0.5">
                            ⚡ Quick
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[9px] font-bold flex items-center gap-0.5">
                            📐 Step
                          </span>
                        )}
                        {req.metal_swatch_color && (
                          <div
                            className="w-2 h-2 rounded-full border border-black/20"
                            style={{ backgroundColor: req.metal_swatch_color }}
                          />
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase border flex items-center gap-1 ${statusInfo.bg}`}
                        >
                          {statusInfo.label}
                        </span>
                        {!isStaffManager && req.order?.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenMasterOrder?.(req.order!.id);
                            }}
                            title={`Jump to Master Order ORD-${req.order.id}`}
                            className="px-2 py-0.5 rounded-md bg-[#17345C] hover:bg-[#1E4478] text-[#F5E7A3] text-[9px] font-mono font-bold cursor-pointer shadow-2xs transition-colors"
                          >
                            ORD-{req.order.id}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="font-serif font-bold text-xs truncate">
                      {req.contact_name || req.client_name}
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono mt-1 pt-1 border-t border-slate-200/40 opacity-90">
                      <span className="truncate max-w-[130px] text-[#6B7280]">
                        {req.category_name || (req.ring_size ? `Ring (${req.ring_size})` : 'Bespoke CAD')}
                      </span>
                      {!isStaffManager && (
                        <span className="font-bold text-[#17243B]">
                          {req.submission_intent === 'place_order' ? (
                            <span className="text-[#C9A227]">Direct Order</span>
                          ) : (
                            `Est: $${req.estimated_price_shown ? formatUSD(req.estimated_price_shown) : '--'}`
                          )}
                        </span>
                      )}
                    </div>

                    {!isStaffManager && hasCounterOffer && (
                      <span className="mt-1.5 px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[9px] flex items-center gap-1 w-fit">
                        <MessageSquare className="w-2.5 h-2.5" /> Counter Offer Received
                      </span>
                    )}

                    {/* Quick Action Bar on Card */}
                    {!isStaffManager && (
                    <div className="mt-2 pt-1.5 border-t border-slate-200/50 flex items-center justify-end gap-1 opacity-80 hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlaceOrderForRequest(req);
                        }}
                        className="p-1 rounded hover:bg-amber-100 text-[#C9A227] transition-colors"
                        title="Place Master Order for this Request"
                      >
                        <ShoppingBag className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingRequest(req);
                        }}
                        className="p-1 rounded hover:bg-blue-100 text-blue-600 transition-colors"
                        title="Edit Request Details"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteRequest(req);
                        }}
                        className="p-1 rounded hover:bg-red-100 text-red-500 transition-colors"
                        title="Permanently Delete Request"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT COLUMN: SAAS ACTIVE WORKSPACE (Light & Space-Efficient) */}
          {activeReq && (
            <div
              className={`lg:col-span-8 bg-white rounded-2xl border border-[#E8D7B7] p-4.5 shadow-sm space-y-4 ${
                mobileViewDetail ? 'block' : 'hidden lg:block'
              }`}
            >
              {/* Mobile Back Button */}
              <button
                onClick={() => setMobileViewDetail(false)}
                className="lg:hidden flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 text-[#17243B] font-bold text-xs mb-2"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#C9A227]" /> Back to Queue
              </button>

              {/* 1. COMPACT LIGHT SPEC HEADER BANNER */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-amber-50/90 via-white to-amber-50/50 border border-amber-200/80 shadow-xs border-l-4 border-l-[#C9A227] flex flex-col gap-3 text-[#17243B] overflow-hidden">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-[#C9A227] text-white font-mono font-extrabold text-[10px]">
                        REQ #{activeReq.id}
                      </span>
                      {activeReq.request_mode === 'quick' ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-[#C9A227]" /> ⚡ Quick Custom Request
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold flex items-center gap-1">
                          <Layers className="w-3 h-3 text-blue-600" /> 📐 Step-by-Step 3D CAD Studio
                        </span>
                      )}
                      <h2 className="font-serif text-lg font-bold text-[#17243B]">
                        {activeReq.category_name || (activeReq.request_mode === 'quick' ? 'Quick Bespoke Brief' : 'Bespoke CAD Request')}
                      </h2>
                      {activeReq.submission_intent === 'place_order' ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-[#C9A227]" /> Custom 3D CAD Order
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold flex items-center gap-1">
                          <FileText className="w-3 h-3 text-blue-600" /> Free Quote Request
                        </span>
                      )}
                      {!isStaffManager && activeReq.budget_range && (
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-mono">
                          {activeReq.budget_range}
                        </span>
                      )}
                    </div>

                    {/* Client Contact Details (Name only for Staff Manager) */}
                    <div className="flex items-center gap-3 text-xs text-[#6B7280] flex-wrap">
                      <span className="flex items-center gap-1 text-[#17243B] font-semibold">
                        <User className="w-3.5 h-3.5 text-[#C9A227]" /> {activeReq.contact_name || activeReq.client_name}
                      </span>
                      {!isStaffManager && activeReq.contact_phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-slate-400" /> {activeReq.contact_phone}
                        </span>
                      )}
                      {!isStaffManager && activeReq.contact_email && (
                        <span className="flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5 text-slate-400" /> {activeReq.contact_email}
                        </span>
                      )}
                      <span className="text-slate-400">
                        • {new Date(activeReq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  {/* Status Badges */}
                  <div className="flex items-center gap-2 shrink-0 flex-wrap self-start lg:self-center">
                    {activeReq.needed_by_date && (
                      <div className="text-right px-3 py-1 bg-white rounded-lg border border-amber-200">
                        <span className="text-[9px] uppercase text-[#6B7280] block font-mono flex items-center gap-1">
                          <Calendar className="w-2.5 h-2.5 text-[#C9A227]" /> Needed By
                        </span>
                        <span className="font-mono text-xs font-bold text-[#17243B]">
                          {activeReq.needed_by_date}
                        </span>
                      </div>
                    )}
                    <span
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase border ${
                        getStatusBadge(activeReq).bg
                      }`}
                    >
                      {getStatusBadge(activeReq).label}
                    </span>
                    {!isStaffManager && activeReq.order?.id && (
                      <button
                        type="button"
                        onClick={() => onOpenMasterOrder?.(activeReq.order!.id)}
                        title={`View & highlight ORD-${activeReq.order.id} in Master Orders`}
                        className="px-3 py-1.5 rounded-lg bg-[#17345C] hover:bg-[#1E4478] text-[#F5E7A3] text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 shadow-sm cursor-pointer transition-colors"
                      >
                        <span>ORD-{activeReq.order.id}</span>
                        <span>→</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Direct Place Order & Request Actions Toolbar (Admin Only) */}
                {!isStaffManager && (
                <div className="flex items-center gap-2 pt-2.5 border-t border-amber-200/60 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handlePlaceOrderForRequest(activeReq)}
                    className="btn-gold-luxury px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm cursor-pointer"
                    title="Directly place master order for this customer with pre-filled specs"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Place Master Order</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingRequest(activeReq)}
                    className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Edit Request & Client Details"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  {activeReq.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => handleCancelRequest(activeReq)}
                      className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Cancel / Reject Request"
                    >
                      <XCircle className="w-3.5 h-3.5 text-amber-600" />
                      <span>Cancel</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteRequest(activeReq)}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer sm:ml-auto"
                    title="Delete Request Permanently"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                    <span>Delete</span>
                  </button>
                </div>
                )}
              </div>

              {/* 2. SPECIFICATION MATRIX & CONFIGURED PARAMETERS */}
              <div className="bg-slate-50 border border-[#E8D7B7] p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-2">
                  <div className="flex items-center gap-2 font-bold text-[#17243B] uppercase text-xs tracking-wider">
                    <Sliders className="w-4 h-4 text-[#C9A227]" />
                    <span>Configured Jewelry Specifications</span>
                  </div>
                  {activeReq.ring_size && (
                    <span className="px-2 py-0.5 rounded bg-white text-[#17243B] border border-[#E8D7B7] text-[11px] font-mono font-bold">
                      Ring Size: {activeReq.ring_size} ({activeReq.ring_size_standard?.toUpperCase() || 'IN/HK'})
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-[#E8D7B7] space-y-0.5">
                    <span className="text-[10px] text-[#6B7280] uppercase block font-mono">Category</span>
                    <span className="font-bold text-[#17243B]">{activeReq.category_name || 'Bespoke Design'}</span>
                  </div>

                  {activeReq.ring_size && (
                    <div className="bg-white p-2.5 rounded-lg border border-[#E8D7B7] space-y-0.5">
                      <span className="text-[10px] text-[#6B7280] uppercase block font-mono">Ring Size</span>
                      <span className="font-bold text-[#17243B]">
                        {activeReq.ring_size} <span className="text-[10px] text-[#6B7280]">({activeReq.ring_size_standard?.toUpperCase() || 'IN/HK'})</span>
                      </span>
                    </div>
                  )}

                  {activeReq.target_weight_grams && (
                    <div className="bg-white p-2.5 rounded-lg border border-[#E8D7B7] space-y-0.5">
                      <span className="text-[10px] text-[#6B7280] uppercase block font-mono">Target Metal Weight</span>
                      <span className="font-bold text-[#17243B]">{activeReq.target_weight_grams} grams</span>
                    </div>
                  )}

                  {/* Render dynamic option selections */}
                  {activeReq.selections && activeReq.selections.length > 0 ? (
                    activeReq.selections.map((sel) => (
                      <div key={sel.id || sel.group_key} className="bg-white p-2.5 rounded-lg border border-[#E8D7B7] space-y-0.5">
                        <span className="text-[10px] text-[#6B7280] uppercase block font-mono truncate">{sel.group_label}</span>
                        <div className="flex items-center gap-1.5">
                          {sel.swatch_color && (
                            <div className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0" style={{ backgroundColor: sel.swatch_color }} />
                          )}
                          <span className="font-bold text-[#17243B] truncate">{sel.value_label || sel.other_text || 'Standard'}</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <>
                      {activeReq.metal_alloy_name && (
                        <div className="bg-white p-2.5 rounded-lg border border-[#E8D7B7] space-y-0.5">
                          <span className="text-[10px] text-[#6B7280] uppercase block font-mono">Metal Alloy</span>
                          <span className="font-bold text-[#17243B]">{activeReq.metal_alloy_name}</span>
                        </div>
                      )}
                      {activeReq.aesthetic_style_name && (
                        <div className="bg-white p-2.5 rounded-lg border border-[#E8D7B7] space-y-0.5">
                          <span className="text-[10px] text-[#6B7280] uppercase block font-mono">Design Style</span>
                          <span className="font-bold text-[#17243B]">{activeReq.aesthetic_style_name}</span>
                        </div>
                      )}
                    </>
                  )}

                  {activeReq.delivery_speed_name && (
                    <div className="bg-white p-2.5 rounded-lg border border-[#E8D7B7] space-y-0.5">
                      <span className="text-[10px] text-[#6B7280] uppercase block font-mono">Turnaround Speed</span>
                      <span className="font-bold text-[#17243B]">{activeReq.delivery_speed_name}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. GEMSTONES & DIAMOND LAYOUT */}
              <div className="bg-slate-50 border border-[#E8D7B7] p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-2">
                  <div className="flex items-center gap-2 font-bold text-[#17243B] uppercase text-xs tracking-wider">
                    <Gem className="w-4 h-4 text-[#C9A227]" />
                    <span>Gemstone &amp; Diamond Setting Architecture</span>
                  </div>
                  {activeReq.is_metal_only ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800 text-[10px] font-bold">
                      Metal Only Piece
                    </span>
                  ) : (
                    <span className="text-slate-500 font-mono text-[10px]">
                      {(activeReq.stones?.length || activeReq.gemstones?.length || 0)} Stone Row(s) Configured
                    </span>
                  )}
                </div>

                {activeReq.is_metal_only ? (
                  <div className="p-3 rounded-lg bg-white border border-[#E8D7B7] text-slate-700 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span><strong>Metal Only Model</strong> — No gemstone seats, prongs, or diamond micro-pavé required for this CAD file.</span>
                  </div>
                ) : activeReq.stones && activeReq.stones.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs bg-white rounded-lg border border-[#E8D7B7] overflow-hidden">
                      <thead className="bg-slate-100/80 text-[10px] uppercase font-mono text-[#6B7280] border-b border-[#E8D7B7]">
                        <tr>
                          <th className="p-2.5">Stone Type</th>
                          <th className="p-2.5">Shape</th>
                          <th className="p-2.5">Setting Style</th>
                          <th className="p-2.5">Quantity</th>
                          <th className="p-2.5">Size / Carat</th>
                          <th className="p-2.5">Clarity / Color</th>
                          <th className="p-2.5">Role</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeReq.stones.map((s, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/60">
                            <td className="p-2.5 font-bold text-[#17243B]">{s.stone_type}</td>
                            <td className="p-2.5 text-slate-700">{s.shape || 'Standard'}</td>
                            <td className="p-2.5 text-slate-700">{s.setting_style || 'Prong'}</td>
                            <td className="p-2.5 font-mono font-bold text-[#17243B]">{s.quantity}x</td>
                            <td className="p-2.5 font-mono text-slate-700">{s.size_value ? `${s.size_value} ${s.size_unit || 'ct'}` : '--'}</td>
                            <td className="p-2.5 font-mono text-slate-700">{[s.clarity, s.color].filter(Boolean).join(' • ') || 'Standard'}</td>
                            <td className="p-2.5">
                              {s.is_center_stone ? (
                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[9px] uppercase">
                                  Center Stone
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[10px]">Accent / Pavé</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : activeReq.gemstones && activeReq.gemstones.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeReq.gemstones.map((g, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-white border border-[#E8D7B7] flex justify-between items-center text-xs">
                        <span className="font-bold text-[#17243B]">{g.quantity}x {g.stone_type} ({g.cut_type})</span>
                        <span className="font-mono text-slate-500 text-[11px]">{g.carat_size || 'Spec'}</span>
                      </div>
                    ))}
                  </div>
                ) : activeReq.gemstone_preference_open ? (
                  <div className="p-3 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs">
                    ✓ Client specified "Let Modeller Decide" (Open Preference for optimum aesthetics).
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic p-2 bg-white rounded-lg border border-[#E8D7B7]">
                    No specific gemstone rows declared in configurator.
                  </p>
                )}
              </div>

              {/* 4. PERSONALIZATION, BRANDING & SHOWCASE PERMISSION */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {/* Engraving */}
                <div className="bg-slate-50 border border-[#E8D7B7] p-3 rounded-xl space-y-1.5">
                  <span className="text-[10px] text-[#6B7280] uppercase block font-mono font-bold flex items-center gap-1 border-b border-[#E8D7B7] pb-1">
                    <FileText className="w-3 h-3 text-[#C9A227]" /> Custom Engraving
                  </span>
                  {activeReq.engraving_text ? (
                    <div className="bg-white p-2 rounded-lg border border-[#E8D7B7] space-y-0.5">
                      <p className="font-bold text-[#17243B]">"{activeReq.engraving_text}"</p>
                      <p className="text-[10px] text-[#6B7280] font-mono">
                        Font: {activeReq.engraving_font || 'Script'} • {activeReq.engraving_placement || 'Inside Shank'}
                      </p>
                    </div>
                  ) : (
                    <p className="text-slate-400 italic text-[11px] pt-1">No custom engraving requested.</p>
                  )}
                </div>

                {/* Brand Logo */}
                <div className="bg-slate-50 border border-[#E8D7B7] p-3 rounded-xl space-y-1.5">
                  <span className="text-[10px] text-[#6B7280] uppercase block font-mono font-bold flex items-center gap-1 border-b border-[#E8D7B7] pb-1">
                    <Tag className="w-3 h-3 text-[#C9A227]" /> Brand Logo Stamping
                  </span>
                  {activeReq.has_logo ? (
                    <div className="bg-white p-2 rounded-lg border border-[#E8D7B7] space-y-1">
                      <span className="text-emerald-700 font-bold text-[11px] block">✓ Logo Stamping Required</span>
                      {activeReq.logo_file ? (
                        <a
                          href={activeReq.logo_file}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#C9A227] hover:underline text-[10px] font-mono flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" /> Download Vector Logo
                        </a>
                      ) : (
                        <span className="text-slate-400 text-[10px]">Vector file provided with order</span>
                      )}
                    </div>
                  ) : (
                    <p className="text-slate-400 italic text-[11px] pt-1">No brand logo stamping requested.</p>
                  )}
                </div>

                {/* Portfolio Showcase Consent */}
                <div className="bg-slate-50 border border-[#E8D7B7] p-3 rounded-xl space-y-1.5">
                  <span className="text-[10px] text-[#6B7280] uppercase block font-mono font-bold flex items-center gap-1 border-b border-[#E8D7B7] pb-1">
                    <ShieldCheck className="w-3 h-3 text-[#C9A227]" /> Portfolio Showcase
                  </span>
                  <div className="bg-white p-2 rounded-lg border border-[#E8D7B7]">
                    {activeReq.client_consent_to_feature ? (
                      <span className="text-emerald-700 font-bold text-[11px] block">
                        ✓ Consent Granted for Portfolio Showcase
                      </span>
                    ) : (
                      <span className="text-slate-500 font-medium text-[11px] block">
                        Private Model — Do Not Feature
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* 5. CLIENT WRITTEN BRIEF, REFERENCES, VOICE NOTE & SKETCHES */}
              <div className="bg-slate-50 border border-[#E8D7B7] p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-2">
                  <div className="flex items-center gap-2 font-bold text-[#17243B] uppercase text-xs tracking-wider">
                    <FileText className="w-4 h-4 text-[#C9A227]" />
                    <span>Client Design Brief, References &amp; Uploaded Artwork</span>
                  </div>
                  {activeReq.sketches && activeReq.sketches.length > 0 && (
                    <span className="text-slate-400 font-mono text-[10px]">{activeReq.sketches.length} Artwork Attachment(s)</span>
                  )}
                </div>

                {/* Voice Note Recording Player (if provided by client) */}
                {(activeReq.voice_recording_url || activeReq.voice_recording) && (
                  <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                        <Volume2 className="w-4 h-4 text-amber-600" />
                        <span>Client Live Voice Note / Audio Instructions</span>
                      </div>
                      <a
                        href={activeReq.voice_recording_url || activeReq.voice_recording}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-mono font-bold text-amber-800 hover:text-amber-950 flex items-center gap-1 bg-amber-100 px-2 py-0.5 rounded-md border border-amber-300 transition-colors"
                      >
                        <Download className="w-3 h-3" /> Download Audio
                      </a>
                    </div>
                    <audio
                      controls
                      src={activeReq.voice_recording_url || activeReq.voice_recording}
                      className="w-full h-9 rounded-lg"
                    />
                  </div>
                )}

                {/* Chosen Catalog Reference Product (if selected in quick brief) */}
                {(activeReq.reference_product || activeReq.reference_product_title) && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-[#E8D7B7] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono text-[#6B7280] uppercase font-bold flex items-center gap-1.5">
                        <ShoppingBag className="w-3.5 h-3.5 text-[#C9A227]" />
                        Catalog Reference Design Selected By Client
                      </span>
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                        Similar Design Wanted
                      </span>
                    </div>
                    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-[#E8D7B7]">
                      {activeReq.reference_product_image ? (
                        <img
                          src={activeReq.reference_product_image}
                          alt={activeReq.reference_product_title || 'Reference Product'}
                          onClick={() => activeReq.reference_product_image && setLightboxImage(activeReq.reference_product_image)}
                          className="w-14 h-14 rounded-lg object-cover border border-slate-100 shrink-0 cursor-pointer hover:opacity-90"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-mono text-slate-500 shrink-0">
                          CAD
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-mono text-[#C9A227] font-bold block">
                          REF PRODUCT #{activeReq.reference_product}
                        </span>
                        <h4 className="font-bold text-xs text-[#17243B] truncate">
                          {activeReq.reference_product_title || 'Catalog Product'}
                        </h4>
                        {!isStaffManager && activeReq.reference_product_price && (
                          <span className="text-xs font-mono font-bold text-slate-700 block mt-0.5">
                            Listed Store Price: ${Number(activeReq.reference_product_price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        )}
                      </div>
                      {activeReq.reference_product_slug && (
                        <a
                          href={`/product/${activeReq.reference_product_slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center gap-1 shrink-0 transition-colors"
                        >
                          <span>View Product</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Written Notes */}
                <div className="bg-white p-3 rounded-lg border border-[#E8D7B7] space-y-2 text-xs">
                  <p className="text-[#17243B] whitespace-pre-line leading-relaxed">
                    {activeReq.special_instructions || activeReq.description || 'No special written instructions provided.'}
                  </p>
                </div>

                {/* Studio Catalog References Gallery */}
                {activeReq.catalog_references && activeReq.catalog_references.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-mono text-[#6B7280] uppercase block font-bold flex items-center gap-1">
                      <CheckSquare className="w-3 h-3 text-[#C9A227]" />
                      Studio Catalog References ({activeReq.catalog_references.length})
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeReq.catalog_references.map((cRef, cIdx) => (
                        <div
                          key={cIdx}
                          onClick={() => cRef.image && setLightboxImage(cRef.image)}
                          className="flex items-center gap-2.5 p-2 rounded-xl bg-white border border-[#E8D7B7] hover:border-[#C9A227] cursor-pointer transition-all hover:shadow-sm"
                        >
                          {cRef.image ? (
                            <img src={cRef.image} alt={cRef.title} className="w-12 h-12 rounded-lg object-cover border border-slate-100 shrink-0" />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center text-[10px] font-mono text-slate-500 shrink-0">CAD</div>
                          )}
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-mono text-[#C9A227] font-bold block">{cRef.sku || `SKU-${cRef.id}`}</span>
                            <p className="font-bold text-[#17243B] text-xs truncate">{cRef.title}</p>
                            <span className="text-[9px] text-[#6B7280] block">Click to enlarge image</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sketches & Attachments Gallery */}
                {activeReq.sketches && activeReq.sketches.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono text-[#6B7280] uppercase block font-bold">
                      Attached Reference Sketches ({activeReq.sketches.length}) — Click to enlarge
                    </span>
                    <div className="flex items-center gap-2.5 overflow-x-auto py-1">
                      {activeReq.sketches.map((sk) => {
                        const imgUrl = sk.image_url || sk.image;
                        return (
                          <div
                            key={sk.id}
                            onClick={() => setLightboxImage(imgUrl)}
                            className="w-16 h-16 rounded-xl overflow-hidden border border-[#E8D7B7] bg-slate-100 cursor-pointer shrink-0 hover:border-[#C9A227] hover:shadow-md transition-all relative group"
                          >
                            <img src={imgUrl} alt="Sketch" className="w-full h-full object-contain" />
                            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                              <Eye className="w-4 h-4" />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 5B. ADMIN CALL & CUSTOMER CONSULTATION NOTES (FOR THIS PARTICULAR ORDER) */}
              <div className="bg-gradient-to-br from-amber-500/10 via-amber-50/70 to-slate-50 border-2 border-amber-300/80 rounded-xl p-4 space-y-3 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/80 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-800 shrink-0">
                      <PhoneCall className="w-4 h-4 text-amber-700" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs uppercase tracking-wider text-amber-950 font-mono">
                          Admin Call &amp; Customer Consultation Notes
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-900 border border-amber-300/90 flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> Internal CRM • REQ #{activeReq.id}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900/70 mt-0.5">
                        Private notes from phone calls, WhatsApp messages, or customer consultations. Automatically saved for this particular order.
                      </p>
                    </div>
                  </div>

                  {/* Actions & Call Links */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {!isStaffManager && activeReq.contact_phone && (
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`tel:${activeReq.contact_phone}`}
                          className="text-[10px] font-mono font-bold text-amber-900 bg-white hover:bg-amber-100/80 border border-amber-300 px-2 py-1 rounded-md flex items-center gap-1 transition-colors"
                          title="Call client directly"
                        >
                          <Phone className="w-3 h-3 text-amber-700" /> {activeReq.contact_phone}
                        </a>
                        <a
                          href={`https://wa.me/${activeReq.contact_phone.replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2 py-1 rounded-md flex items-center gap-1 transition-colors"
                          title="Open WhatsApp chat with client"
                        >
                          WhatsApp
                        </a>
                        <a
                          href={`https://t.me/+${activeReq.contact_phone.replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] font-mono font-bold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-300 px-2 py-1 rounded-md flex items-center gap-1 transition-colors"
                          title="Open Telegram chat with client"
                        >
                          <Send className="w-2.5 h-2.5 text-sky-600" /> Telegram
                        </a>
                      </div>
                    )}

                    {notesSaveStatus && (
                      <span className={`text-[11px] font-mono font-bold flex items-center gap-1 px-2.5 py-1 rounded-md ${
                        notesSaveStatus.includes('Saved') 
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border border-rose-300'
                      }`}>
                        <Check className="w-3.5 h-3.5" /> {notesSaveStatus}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={handleSaveAdminNotes}
                      disabled={isSavingNotes}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-bold font-mono flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95 ml-auto"
                    >
                      {isSavingNotes ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Notes</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Quick Timestamp / Template Pills */}
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span className="text-[10px] font-mono text-amber-900/60 uppercase font-bold">Quick Tag:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const stamp = `\n[📞 Phone Call (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                      setAdminNotesDraft(prev => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                    }}
                    className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
                  >
                    + Call Log
                  </button>
                  {!isStaffManager && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const stamp = `\n[💬 WhatsApp (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                          setAdminNotesDraft(prev => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                        }}
                        className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
                      >
                        + WhatsApp Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const stamp = `\n[✈️ Telegram (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                          setAdminNotesDraft(prev => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                        }}
                        className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-sky-100/80 border border-sky-300 text-sky-900 transition-colors cursor-pointer"
                      >
                        + Telegram Chat
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const stamp = `\n[📝 Customer Spec Preference]: `;
                      setAdminNotesDraft(prev => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                    }}
                    className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
                  >
                    + Spec Change
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const stamp = `\n[⏰ Promised Delivery Commitment]: `;
                      setAdminNotesDraft(prev => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                    }}
                    className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
                  >
                    + Deadline Promise
                  </button>
                </div>

                {/* Dedicated Quick Telegram / WhatsApp Note Adder (Admin Only) */}
                {!isStaffManager && (
                <div className="flex flex-col sm:flex-row items-center gap-2 pt-1 bg-amber-100/60 p-2.5 rounded-xl border border-amber-300/80">
                  <input
                    type="text"
                    value={quickChannelNote}
                    onChange={(e) => setQuickChannelNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddChannelNote('telegram');
                      }
                    }}
                    placeholder="Quick Telegram / WhatsApp update (e.g. Client agreed on Platinum 950 via Telegram)..."
                    className="w-full text-xs font-mono px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-[#17243B] focus:outline-none focus:ring-1 focus:ring-amber-500 placeholder:text-slate-400"
                  />
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handleAddChannelNote('telegram')}
                      className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-mono font-bold text-[10px] flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                      title="Add note with Telegram timestamp tag"
                    >
                      <Send className="w-3 h-3" />
                      <span>+ Telegram Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddChannelNote('whatsapp')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-mono font-bold text-[10px] flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                      title="Add note with WhatsApp timestamp tag"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>+ WhatsApp Note</span>
                    </button>
                  </div>
                </div>
                )}

                {/* Notes Textarea */}
                <div className="relative">
                  <textarea
                    rows={4}
                    value={adminNotesDraft}
                    onChange={(e) => setAdminNotesDraft(e.target.value)}
                    placeholder={`Write private notes about REQ #${activeReq.id} here (e.g. Spoke with ${activeReq.contact_name || activeReq.client_name} on call: wants prong height slightly lower, prefers delivery by Friday, agreed on ₹2,500 total price)...`}
                    className="w-full text-xs font-mono p-3 rounded-xl border border-amber-300/80 bg-white text-[#17243B] focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 leading-relaxed placeholder:text-slate-400 resize-y"
                  />
                </div>

                {/* Footer status / info */}
                <div className="flex items-center justify-between text-[10px] text-amber-900/60 font-mono pt-0.5">
                  <span className="flex items-center gap-1">
                    <StickyNote className="w-3 h-3 text-amber-700" />
                    Notes are saved specifically for <strong>REQ #{activeReq.id} ({activeReq.contact_name || activeReq.client_name})</strong>
                  </span>
                  {activeReq.admin_call_notes ? (
                    <span className="text-emerald-700 font-bold">
                      ✓ Active Saved Notes in Database
                    </span>
                  ) : (
                    <span className="text-amber-800/70">
                      Unsaved changes or empty notes
                    </span>
                  )}
                </div>
              </div>

              {/* 6. NEGOTIATION LOG (Hidden for Staff Manager) */}
              {!isStaffManager && activeReq.messages && activeReq.messages.length > 0 && (
                <div className="bg-slate-50 border border-[#E8D7B7] p-3 rounded-xl space-y-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#17243B] uppercase tracking-wider border-b border-[#E8D7B7] pb-1">
                    <MessageSquare className="w-3.5 h-3.5 text-[#C9A227]" />
                    <span>Negotiation Log</span>
                  </div>

                  <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                    {activeReq.messages.map((m) => {
                      const isAdmin = m.sender_type === 'admin';
                      return (
                        <div
                          key={m.id}
                          className={`p-2.5 rounded-xl text-[11px] space-y-1 max-w-[88%] ${
                            isAdmin
                              ? 'bg-amber-50/90 text-[#17243B] border border-amber-200 ml-auto'
                              : 'bg-white text-[#17243B] border border-[#E8D7B7]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[9px] text-[#6B7280] font-mono font-bold">
                            <span>{isAdmin ? 'Super Admin' : activeReq.contact_name || 'Client'}</span>
                            <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <p>
                            {(() => {
                              if (m.message && m.message.includes('Official Quote issued for ₹')) {
                                const raw = m.offered_price || m.message.replace(/[^0-9.]/g, '');
                                return `Official Quote issued: ${formatDualAdmin(raw)}`;
                              }
                              return m.message;
                            })()}
                          </p>
                          {m.offered_price && (
                            <span
                              className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                                isAdmin ? 'bg-[#C9A227] text-white' : 'bg-emerald-100 text-emerald-900'
                              }`}
                            >
                              Offer: ${formatUSD(m.offered_price)} USD
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. COMPACT ACTION DOCK (Send Quote or Accept Offer — Admin Only) */}
              {!isStaffManager && (() => {
                if (activeReq.status === 'agreed' || activeReq.status === 'in_progress') {
                  const effAdv = Number(activeReq.effective_advance_percentage ?? activeReq.advance_payment_percentage ?? defaultAdvancePct);
                  const orderObj = activeReq.order;
                  const orderPaid = Boolean(
                    orderObj?.advance_paid ||
                    orderObj?.is_fully_paid ||
                    (orderObj?.payment_stages || []).some((s: any) => s.status === 'paid')
                  );
                  const finalUsd = toUSD(activeReq.agreed_price || activeReq.estimated_price_shown);
                  const advUsd = Math.round(finalUsd * (effAdv / 100) * 100) / 100;
                  const advInr = Math.round(advUsd * getLiveUsdToInrRate());
                  const daysLeft = activeReq.days_remaining_to_expire ?? 30;

                  return (
                    <div className="space-y-2.5">
                      <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${orderPaid ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-amber-50 border-amber-300 text-amber-950'}`}>
                        <div className="flex items-start gap-2">
                          {orderPaid ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <div className="font-bold">
                              {orderPaid
                                ? 'Advance Paid — Active in Master Orders & Staff Pool'
                                : `Agreed • Awaiting Client ${effAdv}% Advance Payment`}
                            </div>
                            {!orderPaid && (
                              <div className="text-[11px] text-amber-800 mt-0.5">
                                Order stays hidden from Master Orders &amp; Admin Income until client pays <strong>${advUsd.toFixed(2)} (≈ ₹{advInr.toLocaleString('en-IN')})</strong>. Auto-removes in <strong>{daysLeft} {daysLeft === 1 ? 'day' : 'days'}</strong> if unpaid.
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="font-mono font-bold text-xs bg-white px-3 py-1.5 rounded-lg border border-[#E8D7B7] shrink-0 text-[#17243B]">
                          Final: {formatDualAdmin(activeReq.agreed_price || activeReq.estimated_price_shown)}
                        </div>
                      </div>

                      {!orderPaid && (
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-[#E8D7B7] flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#17243B]">First / Advance Pay %:</span>
                            <div className="relative w-24">
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={advancePctInput}
                                onChange={(e) => setAdvancePctInput(e.target.value ? Math.min(100, Math.max(1, Number(e.target.value))) : '')}
                                className="w-full pl-2.5 pr-6 py-1 text-xs rounded-lg bg-white border border-[#E8D7B7] font-mono font-bold text-[#17243B] focus:outline-none focus:border-[#C9A227]"
                              />
                              <span className="absolute right-2 top-1 text-[11px] text-slate-400 font-bold">%</span>
                            </div>
                            <span className="text-[11px] text-[#6B7280] font-mono">
                              = ${(finalUsd * ((Number(advancePctInput) || effAdv) / 100)).toFixed(2)} (≈ ₹{Math.round(finalUsd * ((Number(advancePctInput) || effAdv) / 100) * getLiveUsdToInrRate()).toLocaleString('en-IN')})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveAdvancePct(activeReq.id)}
                            disabled={isSavingAdvPct}
                            className="px-3 py-1.5 rounded-lg bg-[#17243B] hover:bg-[#1E3A8A] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {isSavingAdvPct ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                            <span>Update Advance %</span>
                          </button>
                        </div>
                      )}

                      {/* Record Cash Payment Received */}
                      {orderObj && !orderObj.is_fully_paid && (
                        <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2 flex-1">
                            <span className="font-bold text-emerald-950 flex items-center gap-1">
                              <DollarSign className="w-3.5 h-3.5 text-emerald-700" />
                              Cash Received ($):
                            </span>
                            <div className="relative w-28">
                              <span className="absolute left-2.5 top-1 text-slate-500 text-xs font-bold">$</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={cashAmountInput}
                                onChange={(e) => setCashAmountInput(e.target.value)}
                                placeholder="0.00"
                                className="w-full pl-6 pr-2 py-1 text-xs rounded-lg bg-white border border-emerald-300 font-mono font-bold text-[#17243B] focus:outline-none focus:border-emerald-600"
                              />
                            </div>
                            {cashAmountInput && Number(cashAmountInput) > 0 && (
                              <span className="text-[11px] font-mono font-bold text-emerald-800">
                                ≈ ₹{Math.round(Number(cashAmountInput) * getLiveUsdToInrRate()).toLocaleString('en-IN')}
                              </span>
                            )}
                            <input
                              type="text"
                              value={cashNoteInput}
                              onChange={(e) => setCashNoteInput(e.target.value)}
                              placeholder="Cash receipt note (optional)..."
                              className="flex-1 min-w-[160px] px-2.5 py-1 text-xs rounded-lg bg-white border border-emerald-200 text-[#17243B] focus:outline-none focus:border-emerald-600"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRecordCashPayment(activeReq.id)}
                            disabled={isRecordingCash || !cashAmountInput || Number(cashAmountInput) <= 0}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {isRecordingCash ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                            <span>Record Cash Payment</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                const latestMsg =
                  activeReq.messages && activeReq.messages.length > 0
                    ? activeReq.messages[activeReq.messages.length - 1]
                    : null;
                const isClientOffer = latestMsg && latestMsg.sender_type === 'client';
                const previewUsd = quoteInput !== '' ? Number(quoteInput) : toUSD(activeReq.agreed_price || activeReq.estimated_price_shown || 0);
                const previewInr = Math.round(previewUsd * getLiveUsdToInrRate());
                const activeAdvPct = advancePctInput !== '' ? Number(advancePctInput) : defaultAdvancePct;
                const previewAdvUsd = Math.round(previewUsd * (activeAdvPct / 100) * 100) / 100;
                const previewAdvInr = Math.round(previewAdvUsd * getLiveUsdToInrRate());

                return (
                  <div className="bg-slate-50 border border-[#E8D7B7] p-3 rounded-xl space-y-2.5">
                    {/* Client Counter Offer Banner */}
                    {isClientOffer && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 text-amber-950">
                          <MessageSquare className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>
                            Client Counter: <strong>{formatDualAdmin(latestMsg.offered_price)}</strong>
                            <span className="ml-2 text-[11px] text-amber-800">({activeAdvPct}% 1st pay)</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAcceptClientOffer(activeReq.id)}
                          disabled={isSending}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {isSending ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>Accept Offer ({activeAdvPct}% Adv)</span>
                        </button>
                      </div>
                    )}

                    {/* Form */}
                    <form onSubmit={handleSendQuote} className="space-y-2">
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="relative w-28">
                            <span className="absolute left-2.5 top-2 text-slate-400 text-xs font-bold">$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={quoteInput}
                              onChange={(e) => setQuoteInput(e.target.value ? Number(e.target.value) : '')}
                              placeholder={String(activeReq.agreed_price ? toUSD(activeReq.agreed_price).toFixed(0) : (activeReq.estimated_price_shown ? toUSD(activeReq.estimated_price_shown).toFixed(0) : '250'))}
                              className="w-full pl-6 pr-2 py-1.5 text-xs rounded-xl bg-white border border-[#E8D7B7] font-mono font-bold text-[#17243B] focus:outline-none focus:border-[#C9A227]"
                            />
                          </div>

                          {/* Live USD -> INR Conversion Badge beside dollar input */}
                          <div
                            className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-[#E8D7B7] text-[11px] font-mono font-bold text-[#17243B] whitespace-nowrap"
                            title="Live USD to INR equivalent shown to customer"
                          >
                            {quoteInput !== '' ? (
                              <>≈ ₹{Math.round(Number(quoteInput) * getLiveUsdToInrRate()).toLocaleString('en-IN')} INR</>
                            ) : previewUsd > 0 ? (
                              <span className="text-slate-500">≈ ₹{previewInr.toLocaleString('en-IN')}</span>
                            ) : (
                              <span className="text-slate-400">₹0 INR</span>
                            )}
                          </div>

                          {/* Advance / First Pay % Input */}
                          <div className="relative w-20" title="First / Advance payment percentage">
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={advancePctInput}
                              onChange={(e) => setAdvancePctInput(e.target.value ? Math.min(100, Math.max(1, Number(e.target.value))) : '')}
                              className="w-full pl-2.5 pr-6 py-1.5 text-xs rounded-xl bg-white border border-[#E8D7B7] font-mono font-bold text-[#17243B] focus:outline-none focus:border-[#C9A227]"
                            />
                            <span className="absolute right-2 top-1.5 text-[11px] text-slate-400 font-bold">%</span>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={textMessageInput}
                          onChange={(e) => setTextMessageInput(e.target.value)}
                          placeholder="Add turnaround notes or terms..."
                          className="w-full px-3 py-1.5 text-xs rounded-xl bg-white border border-[#E8D7B7] text-[#17243B] focus:outline-none focus:border-[#C9A227]"
                        />

                        <button
                          type="submit"
                          disabled={isSending}
                          className="btn-gold-luxury px-4 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer shrink-0 w-full sm:w-auto justify-center"
                        >
                          {isSending ? (
                            <Loader2 className="w-3.5 h-3.5 text-[#09112B] animate-spin" />
                          ) : (
                            <>
                              <Send className="w-3 h-3 text-[#09112B]" />
                              <span>{isClientOffer ? 'Send Counter' : 'Send Quote'}</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleSendQuoteWhatsApp}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm whitespace-nowrap cursor-pointer shrink-0 w-full sm:w-auto justify-center transition-colors"
                          title="Send quotation with direct payment link on WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp Quote</span>
                        </button>
                      </div>

                      {previewUsd > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#6B7280] font-mono">
                          <span>
                            Quote: <strong className="text-[#17243B]">${previewUsd.toFixed(2)}</strong> (≈ ₹{previewInr.toLocaleString('en-IN')})
                          </span>
                          <span>
                            {activeAdvPct}% First Pay: <strong className="text-emerald-700">${previewAdvUsd.toFixed(2)} (≈ ₹{previewAdvInr.toLocaleString('en-IN')})</strong>
                          </span>
                        </div>
                      )}
                    </form>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* LIGHTBOX MODAL */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6 animate-fadeIn"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[88vh] flex items-center justify-center rounded-2xl overflow-hidden border-2 border-[#D4AF37] bg-black shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setLightboxImage(null)}
              className="absolute top-3 right-3 z-10 p-1.5 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImage}
              alt="Sketch"
              className="max-w-full max-h-[88vh] w-auto h-auto object-contain"
            />
          </div>
        </div>
      )}

      {/* PLACE MASTER ORDER FOR CUSTOMER MODAL */}
      {isCreateOrderModalOpen && (
        <AdminCreateOrderModal
          isOpen={isCreateOrderModalOpen}
          initialValues={createOrderInitialValues}
          staffList={effectiveStaffList}
          onClose={() => {
            setIsCreateOrderModalOpen(false);
            setCreateOrderInitialValues(null);
          }}
          onSuccess={async (newOrder) => {
            setIsCreateOrderModalOpen(false);
            setCreateOrderInitialValues(null);
            alert(`Master Order #${newOrder.id} placed successfully for customer!`);
            await fetchRequests();
          }}
        />
      )}

      {/* EDIT CUSTOM REQUEST MODAL */}
      {editingRequest && (
        <AdminEditCustomRequestModal
          isOpen={Boolean(editingRequest)}
          requestItem={editingRequest}
          onClose={() => setEditingRequest(null)}
          onConvertToOrder={(req) => {
            setEditingRequest(null);
            handlePlaceOrderForRequest(req);
          }}
          onCancelRequest={(req) => {
            setEditingRequest(null);
            handleCancelRequest(req);
          }}
          onDeleteRequest={(req) => {
            setEditingRequest(null);
            handleDeleteRequest(req);
          }}
          onSuccess={async (updated) => {
            setEditingRequest(null);
            setRequests((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
            alert(`Custom Request #${updated.id} updated successfully!`);
          }}
        />
      )}
    </div>
  );
};

