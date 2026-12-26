import React, { useState, useEffect, useRef } from 'react';
import { StaffMember } from '../../types';
import { api } from '../../services/api';
import { getLiveUsdToInrRate, useLiveUsdToInrRate } from '../../utils/currencyHelper';
import {
  X,
  ShoppingBag,
  User,
  Mail,
  Phone,
  DollarSign,
  Clock,
  Sparkles,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
  Layers,
  Gem,
  Tag,
  FileText,
  Percent,
  Check,
  Send,
  Trash2,
  XCircle,
  MapPin,
  Building,
  MessageSquare,
  MessageCircle,
  ExternalLink,
  Upload,
  Image as ImageIcon,
  Mic,
  Square,
  Volume2,
  Search,
  Users,
  ShieldCheck,
  Briefcase
} from 'lucide-react';

export const COMMON_CATEGORIES = [
  'Rings',
  'Solitaire Rings',
  'Band Rings',
  'Earrings',
  'Necklaces',
  'Pendants',
  'Bracelets & Bangles',
  'Bangles',
  'Bracelets',
  'Nosepins',
  'Mangalsutra',
  'Brooches',
  'Cufflinks',
  'Custom Bespoke'
];

export const COMMON_METALS = [
  'Platinum 950',
  '24K',
  '22K Yellow Gold',
  '20K',
  '18K Yellow Gold',
  '18K White Gold',
  '18K Rose Gold',
  '14K Yellow Gold',
  '14K White Gold',
  '14K Rose Gold',
  '9K',
  '925 Sterling Silver',
  'Dual Tone (18K White + Yellow)',
  'Custom Alloy'
];

export const ORDER_STATUS_CHOICES = [
  { value: 'in_design', label: 'In Open Pool (Awaiting Designer)' },
  { value: 'with_designer', label: 'With CAD Designer' },
  { value: 'pending_review', label: 'Pending Admin Quality Review (QC)' },
  { value: 'preview_ready', label: 'Design Preview Ready for Client' },
  { value: 'revision_requested', label: 'Changes Requested — In Revision' },
  { value: 'pending_final_payment', label: 'Pending Final Payment' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'awaiting_payment', label: 'Awaiting Booking Payment' },
];

export const RING_SIZE_STANDARDS = [
  { value: 'US', label: 'US / Canada' },
  { value: 'UK', label: 'UK / Australia / South Africa' },
  { value: 'IN', label: 'Indian Standard' },
  { value: 'EU', label: 'European / ISO' },
  { value: 'MM', label: 'Diameter (mm)' },
];

interface StaffAssignmentPickerProps {
  value: string;
  onChange: (staffId: string) => void;
  staffList: StaffMember[];
  staffManagers: any[];
}

const StaffAssignmentPicker: React.FC<StaffAssignmentPickerProps> = ({
  value,
  onChange,
  staffList,
  staffManagers,
}) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'managers' | 'freelance'>('all');

  const q = search.trim().toLowerCase();

  const filteredManagers = staffManagers.filter((mgr) => {
    if (filterType === 'freelance') return false;
    if (!q) return true;
    const name = `${mgr.first_name || ''} ${mgr.last_name || ''}`.trim().toLowerCase();
    return name.includes(q) || String(mgr.username || '').toLowerCase().includes(q);
  });

  const filteredStaff = staffList.filter((stf) => {
    if (filterType === 'managers') return false;
    if (!q) return true;
    return (
      String(stf.name || '').toLowerCase().includes(q) ||
      String(stf.role || '').toLowerCase().includes(q)
    );
  });

  const selectedManager = staffManagers.find((m) => String(m.id) === value);
  const selectedStaff = staffList.find((s) => s.id.replace('STF-', '') === value);

  return (
    <div className="space-y-2.5">
      {/* Selected Summary Banner */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {selectedManager ? (
            <>
              <ShieldCheck className="w-4 h-4 text-[#17345C] shrink-0" />
              <div className="truncate">
                <span className="font-bold text-[#17243B]">
                  {`${selectedManager.first_name || ''} ${selectedManager.last_name || ''}`.trim() || selectedManager.username}
                </span>
                <span className="ml-2 px-2 py-0.5 rounded-full bg-[#17345C] text-[#F5E7A3] text-[10px] font-mono font-bold">
                  Salaried Staff Manager • Skips Pool
                </span>
              </div>
            </>
          ) : selectedStaff ? (
            <>
              <Briefcase className="w-4 h-4 text-[#B88732] shrink-0" />
              <div className="truncate">
                <span className="font-bold text-[#17243B]">{selectedStaff.name}</span>
                <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-mono font-bold">
                  Freelance ({selectedStaff.currentLoad}/{selectedStaff.maxJobLimit} active)
                </span>
              </div>
            </>
          ) : (
            <>
              <Users className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold text-emerald-800">
                Open Job Pool — Any eligible freelance modeller can claim
              </span>
            </>
          )}
        </div>

        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            Send to Pool
          </button>
        )}
      </div>

      {/* Search + Role Filter Pills */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff or manager by name, username, or skill..."
            className="w-full pl-8 pr-7 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#E8D7B7] text-[11px] shrink-0">
          {[
            { id: 'all', label: `All (${staffManagers.length + staffList.length})` },
            { id: 'managers', label: `Managers (${staffManagers.length})` },
            { id: 'freelance', label: `Freelance (${staffList.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id as any)}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                filterType === tab.id
                  ? 'bg-[#17345C] text-[#F5E7A3]'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable People List */}
      <div className="max-h-48 overflow-y-auto rounded-xl border border-[#E8D7B7] bg-white divide-y divide-[#E8D7B7]/60">
        {!q && filterType === 'all' && (
          <button
            type="button"
            onClick={() => onChange('')}
            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
              !value ? 'bg-emerald-50/80' : 'hover:bg-[#FAF9F5]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Users className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="font-bold text-[#17243B]">Release to Open Job Pool</div>
                <div className="text-[10px] text-slate-500">Visible to all eligible freelance CAD modellers</div>
              </div>
            </div>
            {!value && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
          </button>
        )}

        {filteredManagers.map((mgr) => {
          const mgrId = String(mgr.id);
          const mgrName = `${mgr.first_name || ''} ${mgr.last_name || ''}`.trim() || mgr.username;
          const isSelected = value === mgrId;
          return (
            <button
              key={`pick-mgr-${mgr.id}`}
              type="button"
              onClick={() => onChange(mgrId)}
              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                isSelected ? 'bg-[#FFF9EB]' : 'hover:bg-[#FAF9F5]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-full bg-[#17345C] text-[#F5E7A3] font-serif font-bold text-[11px] flex items-center justify-center shrink-0">
                  {mgrName.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[#17243B] truncate flex items-center gap-1.5">
                    <span>{mgrName}</span>
                    <span className="text-[10px] font-mono text-slate-400">@{mgr.username}</span>
                  </div>
                  <div className="text-[10px] text-[#17345C] font-mono">
                    Salaried Staff Manager • Direct Assign (Skips Pool)
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-[#17345C]/10 text-[#17345C] font-mono font-bold text-[10px]">
                  {(mgr.active_orders_count ?? 0)} active
                </span>
                {isSelected && <Check className="w-4 h-4 text-[#B88732]" />}
              </div>
            </button>
          );
        })}

        {filteredStaff.map((stf) => {
          const stfId = stf.id.replace('STF-', '');
          const isSelected = value === stfId;
          const isFull = stf.currentLoad >= stf.maxJobLimit;
          return (
            <button
              key={`pick-stf-${stf.id}`}
              type="button"
              onClick={() => onChange(stfId)}
              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                isSelected ? 'bg-[#FFF9EB]' : 'hover:bg-[#FAF9F5]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-900 font-serif font-bold text-[11px] flex items-center justify-center shrink-0">
                  {stf.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[#17243B] truncate">{stf.name}</div>
                  <div className="text-[10px] text-slate-500 truncate">
                    Freelance • {stf.role}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full font-mono font-bold text-[10px] ${
                    isFull
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {stf.currentLoad}/{stf.maxJobLimit} jobs
                </span>
                {isSelected && <Check className="w-4 h-4 text-[#B88732]" />}
              </div>
            </button>
          );
        })}

        {filteredManagers.length === 0 && filteredStaff.length === 0 && (
          <div className="py-6 text-center text-xs text-slate-500">
            No matching staff or staff managers found for "{search}".
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. PLACE ORDER FOR CUSTOMER MODAL (ADMIN)
// ─────────────────────────────────────────────────────────────────────────────

export interface AdminCreateOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newOrder: any) => void;
  staffList: StaffMember[];
  initialValues?: any;
}

export const AdminCreateOrderModal: React.FC<AdminCreateOrderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  staffList,
  initialValues,
}) => {
  const [customerMode, setCustomerMode] = useState<'new' | 'existing' | 'direct'>('new');
  const [clients, setClients] = useState<any[]>([]);
  const [loadingClients, setLoadingClients] = useState<boolean>(false);
  const [selectedClientId, setSelectedClientId] = useState<string>('');

  // Customer Details
  const [clientName, setClientName] = useState<string>('');
  const [clientEmail, setClientEmail] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>('');
  const [clientTelegram, setClientTelegram] = useState<string>('');
  const [companyName, setCompanyName] = useState<string>('');
  const [clientAddress, setClientAddress] = useState<string>('');

  // Jewelry & Order Specs
  const [title, setTitle] = useState<string>('');
  const [category, setCategory] = useState<string>('Rings');
  const [metalAlloy, setMetalAlloy] = useState<string>('18K Yellow Gold');
  const [customMetalAlloy, setCustomMetalAlloy] = useState<string>('');
  const liveUsdToInr = useLiveUsdToInrRate();
  const [ringSize, setRingSize] = useState<string>('');
  const [ringSizeStandard, setRingSizeStandard] = useState<string>('US');
  const [targetWeightGrams, setTargetWeightGrams] = useState<string>('');
  const [gemstoneNotes, setGemstoneNotes] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [neededByDate, setNeededByDate] = useState<string>('');

  // Commercials & Deadlines
  const [totalPrice, setTotalPrice] = useState<string>('250.00');
  const [commissionPct, setCommissionPct] = useState<number>(20);
  const [advanceAmount, setAdvanceAmount] = useState<string>('50.00');
  const [advancePaid, setAdvancePaid] = useState<boolean>(true);
  const [deadlineHours, setDeadlineHours] = useState<number>(72);
  const [assignedStaffId, setAssignedStaffId] = useState<string>('');
  const [staffManagers, setStaffManagers] = useState<any[]>([]);
  const [adminCallNotes, setAdminCallNotes] = useState<string>('');
  const [referencePhotos, setReferencePhotos] = useState<{ file: File; previewUrl: string }[]>([]);
  const [voiceNoteFile, setVoiceNoteFile] = useState<File | null>(null);
  const [voiceNotePreviewUrl, setVoiceNotePreviewUrl] = useState<string | null>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setLoadingClients(true);
      api
        .getAdminClients()
        .then((res) => {
          if (Array.isArray(res)) setClients(res);
        })
        .catch(() => {})
        .finally(() => setLoadingClients(false));

      api
        .getStaffManagers()
        .then((res) => {
          if (Array.isArray(res)) setStaffManagers(res.filter((m: any) => m.is_active !== false));
        })
        .catch(() => {});

      // Apply initial values if provided
      if (initialValues) {
        if (initialValues.client_id || initialValues.clientId) {
          setSelectedClientId(String(initialValues.client_id || initialValues.clientId));
          setCustomerMode('existing');
        } else {
          setCustomerMode('new');
        }
        setClientName(initialValues.contact_name || initialValues.client_name || initialValues.clientName || '');
        setClientEmail(initialValues.contact_email || initialValues.client_email || initialValues.clientEmail || '');
        setClientPhone(initialValues.contact_phone || initialValues.client_phone || initialValues.clientPhone || '');
        setClientTelegram(initialValues.contact_telegram || initialValues.telegram_handle || initialValues.telegram || '');
        setCompanyName(initialValues.company_name || initialValues.company || '');
        setClientAddress(initialValues.client_address || initialValues.address || '');

        const initTitle = initialValues.special_instructions || initialValues.title || (initialValues.category_name ? `Bespoke ${initialValues.category_name}` : '');
        setTitle(initTitle);
        if (initialValues.category_name) setCategory(initialValues.category_name);
        else if (initialValues.category) setCategory(String(initialValues.category));

        const initMetal = initialValues.metal_alloy_name || (initialValues.metal_alloy ? String(initialValues.metal_alloy) : '');
        if (initMetal) {
          if (COMMON_METALS.includes(initMetal) && initMetal !== 'Custom Alloy') {
            setMetalAlloy(initMetal);
            setCustomMetalAlloy('');
          } else if (initMetal === 'Custom Alloy') {
            setMetalAlloy('Custom Alloy');
            setCustomMetalAlloy('');
          } else {
            setMetalAlloy('Custom Alloy');
            setCustomMetalAlloy(initMetal);
          }
        }

        setRingSize(initialValues.ring_size || '');
        setRingSizeStandard(initialValues.ring_size_standard || 'US');
        setTargetWeightGrams(initialValues.target_weight_grams ? String(initialValues.target_weight_grams) : '');
        setDescription(initialValues.description || '');
        setNeededByDate(initialValues.needed_by_date || '');

        const initPrice = initialValues.agreed_price || initialValues.total_price || initialValues.estimated_price_shown;
        if (initPrice) {
          const numP = parseFloat(String(initPrice));
          if (!isNaN(numP) && numP > 0) {
            const dollarP = numP > 500 ? Number((numP / getLiveUsdToInrRate()).toFixed(2)) : numP;
            setTotalPrice(dollarP.toFixed(2));
            setAdvanceAmount((dollarP * 0.1).toFixed(2));
          }
        }
        setAdminCallNotes(initialValues.admin_call_notes || '');
      } else {
        // Reset defaults
        setCustomerMode('new');
        setSelectedClientId('');
        setClientName('');
        setClientEmail('');
        setClientPhone('');
        setClientTelegram('');
        setCompanyName('');
        setClientAddress('');
        setTitle('');
        setCategory('Rings');
        setMetalAlloy('18K Yellow Gold');
        setCustomMetalAlloy('');
        setRingSize('');
        setRingSizeStandard('US');
        setTargetWeightGrams('');
        setGemstoneNotes('');
        setDescription('');
        setNeededByDate('');
        setTotalPrice('250.00');
        setCommissionPct(20);
        setAdvanceAmount('50.00');
        setAdvancePaid(true);
        setDeadlineHours(72);
        setAssignedStaffId('');
        setAdminCallNotes('');
      }
      setReferencePhotos((prev) => {
        prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
        return [];
      });
      if (voiceNotePreviewUrl) URL.revokeObjectURL(voiceNotePreviewUrl);
      setVoiceNoteFile(null);
      setVoiceNotePreviewUrl(null);
      setIsRecordingVoice(false);
      setErrorMsg(null);
    }
  }, [isOpen, initialValues]);

  const handleAddReferenceFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const validImages = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (validImages.length === 0) {
      setErrorMsg('Please select valid image files (JPG, PNG, WEBP, etc.).');
      return;
    }
    const nextItems = validImages.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setReferencePhotos((prev) => [...prev, ...nextItems]);
  };

  const handleRemoveReferencePhoto = (idx: number) => {
    setReferencePhotos((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleStartVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `admin-voice-brief-${Date.now()}.webm`, { type: 'audio/webm' });
        if (voiceNotePreviewUrl) URL.revokeObjectURL(voiceNotePreviewUrl);
        setVoiceNoteFile(file);
        setVoiceNotePreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoice(true);
    } catch {
      setErrorMsg('Microphone access denied or unavailable. You can upload an audio file instead.');
    }
  };

  const handleStopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
  };

  const handleUploadVoiceFile = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.type.startsWith('audio/')) {
      setErrorMsg('Please select a valid audio file (MP3, WAV, M4A, WEBM, OGG).');
      return;
    }
    if (voiceNotePreviewUrl) URL.revokeObjectURL(voiceNotePreviewUrl);
    setVoiceNoteFile(file);
    setVoiceNotePreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveVoiceNote = () => {
    if (voiceNotePreviewUrl) URL.revokeObjectURL(voiceNotePreviewUrl);
    setVoiceNoteFile(null);
    setVoiceNotePreviewUrl(null);
  };

  if (!isOpen) return null;

  const numPrice = parseFloat(totalPrice) || 0;
  const commissionVal = Number(((numPrice * commissionPct) / 100).toFixed(2));
  const staffPayoutVal = Number(Math.max(0, numPrice - commissionVal).toFixed(2));

  const handleClientSelect = (clientId: string) => {
    setSelectedClientId(clientId);
    const chosen = clients.find((c) => c.id.toString() === clientId);
    if (chosen) {
      setClientName(`${chosen.first_name || ''} ${chosen.last_name || ''}`.trim() || chosen.username);
      setClientEmail(chosen.email || '');
      setClientPhone(chosen.phone_number || '');
    }
  };

  const cleanPhoneForLink = clientPhone.replace(/\D/g, '');
  const cleanTelegramForLink = clientTelegram.replace(/^@/, '').replace(/\s+/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (customerMode === 'new') {
      if (!clientEmail.trim()) {
        setErrorMsg('Please enter customer email address.');
        return;
      }
      if (!clientName.trim()) {
        setErrorMsg('Please enter customer full name.');
        return;
      }
    } else if (customerMode === 'direct') {
      if (!clientName.trim()) {
        setErrorMsg('Please enter customer full name.');
        return;
      }
      if (!clientPhone.trim()) {
        setErrorMsg('Please enter customer WhatsApp number.');
        return;
      }
    } else {
      if (!selectedClientId) {
        setErrorMsg('Please choose an existing registered customer.');
        return;
      }
    }

    if (!title.trim()) {
      setErrorMsg('Please provide an Order / Design Title.');
      return;
    }

    const resolvedMetalAlloy = metalAlloy === 'Custom Alloy' ? customMetalAlloy.trim() : metalAlloy;
    if (metalAlloy === 'Custom Alloy' && !resolvedMetalAlloy) {
      setErrorMsg('Please specify the custom metal alloy.');
      return;
    }

    if (numPrice <= 0) {
      setErrorMsg('Please enter a valid total order price greater than $0.');
      return;
    }

    setIsSubmitting(true);
    try {
      const isDirectMode = customerMode === 'direct';
      const payload: any = {
        custom_request_id: initialValues?.custom_request_id || initialValues?.id || undefined,
        client_id: customerMode === 'existing' ? selectedClientId : undefined,
        client_name: clientName.trim(),
        client_email: isDirectMode ? '' : clientEmail.trim(),
        client_phone: clientPhone.trim(),
        client_telegram: isDirectMode ? '' : clientTelegram.trim(),
        company_name: isDirectMode ? '' : companyName.trim(),
        client_address: isDirectMode ? '' : clientAddress.trim(),
        title: title.trim(),
        category: category,
        metal_alloy: resolvedMetalAlloy,
        ring_size: ringSize.trim(),
        ring_size_standard: ringSizeStandard,
        target_weight_grams: targetWeightGrams ? parseFloat(targetWeightGrams) : null,
        description: [
          description.trim(),
          gemstoneNotes ? `Gemstone Specs: ${gemstoneNotes.trim()}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        needed_by_date: neededByDate || null,
        total_price: numPrice,
        admin_commission_percentage: commissionPct,
        advance_amount: parseFloat(advanceAmount) || Math.round(numPrice * 0.1),
        advance_paid: advancePaid,
        deadline_hours: deadlineHours,
        assigned_staff_id: assignedStaffId || null,
        admin_call_notes: adminCallNotes.trim(),
      };

      let requestBody: any = payload;
      if (referencePhotos.length > 0 || voiceNoteFile) {
        const formData = new FormData();
        Object.entries(payload).forEach(([key, val]) => {
          if (val !== undefined && val !== null) {
            formData.append(key, String(val));
          }
        });
        if (referencePhotos.length > 0) {
          formData.append('reference_image', referencePhotos[0].file);
          referencePhotos.forEach((p) => {
            formData.append('reference_images', p.file);
          });
        }
        if (voiceNoteFile) {
          formData.append('voice_note', voiceNoteFile);
        }
        requestBody = formData;
      }

      const created = await api.adminCreateOrder(requestBody);
      onSuccess(created);
      onClose();
    } catch (err: any) {
      console.error('Failed to create order for customer:', err);
      setErrorMsg(err?.message || 'Failed to place order. Please review inputs and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-[#E8D7B7] rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl space-y-6 text-[#17243B] max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#12204D] text-[#F5E7A3] text-[10px] font-mono font-bold uppercase tracking-wider">
                Admin Placement Desk
              </span>
              <span className="text-xs text-slate-500 font-mono">• Direct Order Entry &amp; Full Customer Spec</span>
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#17243B] tracking-tight mt-1 flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[#C9A227]" />
              Place Order for Customer
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="flex-1">{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="text-rose-700 font-bold underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6 text-xs">
          
          {/* 1. CUSTOMER ALL DETAILS */}
          <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#E8D7B7] space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
                <User className="w-4 h-4 text-[#C9A227]" /> Customer All Details &amp; Contact Records
              </span>
              <div className="flex flex-wrap rounded-lg bg-slate-200/80 p-0.5 text-[11px] font-mono font-semibold">
                <button
                  type="button"
                  onClick={() => setCustomerMode('new')}
                  className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                    customerMode === 'new' ? 'bg-white text-[#09112B] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  New Customer
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('direct')}
                  className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                    customerMode === 'direct' ? 'bg-white text-[#09112B] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Name &amp; WhatsApp Only
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('existing')}
                  className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                    customerMode === 'existing' ? 'bg-white text-[#09112B] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Existing Registered ({clients.length})
                </button>
              </div>
            </div>

            {customerMode === 'existing' && (
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Select Customer Account *</label>
                <select
                  value={selectedClientId}
                  onChange={(e) => handleClientSelect(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs font-medium focus:outline-none focus:border-[#C9A227]"
                >
                  <option value="">-- Choose Existing Client --</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.first_name ? `${c.first_name} ${c.last_name || ''}`.trim() : c.username} — ({c.email}) {c.phone_number ? `• ${c.phone_number}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={`grid grid-cols-1 ${customerMode === 'direct' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-3`}>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Customer Full Name *</label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. Vikram Malhotra"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              {customerMode !== 'direct' && (
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Customer Email *</label>
                  <input
                    type="email"
                    required
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="client@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                  />
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Phone / WhatsApp Number {customerMode === 'direct' ? '*' : ''}
                </label>
                <input
                  type="text"
                  required={customerMode === 'direct'}
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="+91 98201 00000"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>
            </div>

            {customerMode !== 'direct' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1 flex items-center gap-1">
                    <Send className="w-3 h-3 text-sky-600" /> Telegram Handle / Phone
                  </label>
                  <input
                    type="text"
                    value={clientTelegram}
                    onChange={(e) => setClientTelegram(e.target.value)}
                    placeholder="@username or phone number"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1 flex items-center gap-1">
                    <Building className="w-3 h-3 text-[#C9A227]" /> Company / Brand / Studio Name
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Royal Gems Atelier Ltd."
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-rose-500" /> Studio / Delivery Address
                  </label>
                  <input
                    type="text"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    placeholder="Street, City, State, Country, Zip"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2. ORDER & JEWELRY SPECIFICATIONS */}
          <div className="p-4 rounded-2xl bg-white border border-[#E8D7B7] space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
              <Gem className="w-4 h-4 text-[#C9A227]" /> Jewellery Design Specifications
            </span>

            <div>
              <label className="font-semibold text-[#17243B] block mb-1">Order Title / Item Description *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Royal Nizam Solitaire Diamond Ring with Micropave Halo"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs font-semibold focus:outline-none focus:border-[#C9A227]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Jewellery Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                >
                  {category && !COMMON_CATEGORIES.includes(category) && (
                    <option value={category}>{category}</option>
                  )}
                  {COMMON_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Metal Alloy &amp; Purity *</label>
                <select
                  value={metalAlloy}
                  onChange={(e) => {
                    setMetalAlloy(e.target.value);
                    if (e.target.value !== 'Custom Alloy') {
                      setCustomMetalAlloy('');
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                >
                  {COMMON_METALS.map((met) => (
                    <option key={met} value={met}>
                      {met}
                    </option>
                  ))}
                </select>
                {metalAlloy === 'Custom Alloy' && (
                  <div className="mt-2">
                    <input
                      type="text"
                      required
                      value={customMetalAlloy}
                      onChange={(e) => setCustomMetalAlloy(e.target.value)}
                      placeholder="Specify custom alloy (e.g. 20K Champagne Gold, 950 Palladium)..."
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#C9A227] text-xs font-medium text-[#17243B] focus:outline-none focus:ring-2 focus:ring-[#C9A227]/30"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Ring Size</label>
                <input
                  type="text"
                  value={ringSize}
                  onChange={(e) => setRingSize(e.target.value)}
                  placeholder="e.g. 7, 14, 52, 17.3"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Size Standard</label>
                <select
                  value={ringSizeStandard}
                  onChange={(e) => setRingSizeStandard(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                >
                  {RING_SIZE_STANDARDS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Target Metal Wt (g)</label>
                <input
                  type="number"
                  step="0.01"
                  value={targetWeightGrams}
                  onChange={(e) => setTargetWeightGrams(e.target.value)}
                  placeholder="e.g. 14.50"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Gemstones &amp; Diamonds Architecture</label>
                <input
                  type="text"
                  value={gemstoneNotes}
                  onChange={(e) => setGemstoneNotes(e.target.value)}
                  placeholder="e.g. 2.0ct Oval Center + 42 micropave round D-F VS"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Design Brief &amp; Tolerances</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="CAD notes, prong style, wall thickness, hollow azures..."
                  className="w-full px-3.5 py-1.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>
            </div>

            {/* Reference Photos / Sketches for Assigned Staff */}
            <div className="pt-2 border-t border-[#E8D7B7]/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-[#17243B] flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#C9A227]" />
                  Reference Photos / Sketches for Modeller
                </label>
                <span className="text-[11px] text-slate-500">
                  Visible to assigned staff &amp; Staff Pool
                </span>
              </div>

              {initialValues && (initialValues.reference_image || (Array.isArray(initialValues.sketches) && initialValues.sketches.length > 0)) && (
                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7]">
                  <span className="text-[11px] font-medium text-[#7A6648] mr-1">Existing request photos:</span>
                  {initialValues.reference_image && (
                    <img
                      src={initialValues.reference_image}
                      alt="Existing reference"
                      className="w-11 h-11 rounded-lg object-cover border border-[#E8D7B7]"
                    />
                  )}
                  {Array.isArray(initialValues.sketches) &&
                    initialValues.sketches.map((sk: any, idx: number) => {
                      const src = sk?.image_url || sk?.image;
                      if (!src || src === initialValues.reference_image) return null;
                      return (
                        <img
                          key={sk?.id || idx}
                          src={src}
                          alt={`Existing sketch ${idx + 1}`}
                          className="w-11 h-11 rounded-lg object-cover border border-[#E8D7B7]"
                        />
                      );
                    })}
                </div>
              )}

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleAddReferenceFiles(e.dataTransfer.files);
                }}
                className="flex flex-col items-center justify-center gap-1.5 px-4 py-4 rounded-xl border-2 border-dashed border-[#D8C59B] bg-[#FAF9F5] hover:bg-[#F5EFE0] hover:border-[#C9A227] transition-colors cursor-pointer text-center"
              >
                <Upload className="w-5 h-5 text-[#B88732]" />
                <span className="text-xs font-semibold text-[#17243B]">
                  Click to upload or drag &amp; drop reference images
                </span>
                <span className="text-[11px] text-slate-500">
                  PNG, JPG, WEBP — upload one or multiple angles/sketches
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    handleAddReferenceFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              {referencePhotos.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 pt-1">
                  {referencePhotos.map((item, idx) => (
                    <div
                      key={`${item.file.name}-${idx}`}
                      className="relative group rounded-xl overflow-hidden border border-[#E8D7B7] bg-white aspect-square"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveReferencePhoto(idx)}
                        title="Remove image"
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                      <div className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[9px] px-1.5 py-0.5 truncate">
                        {idx === 0 ? 'Primary • ' : ''}{item.file.name}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Voice Note / Audio Recording for Modeller */}
            <div className="pt-2 border-t border-[#E8D7B7]/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-[#17243B] flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#C9A227]" />
                  Voice Brief / Audio Recording (Optional)
                </label>
                <span className="text-[11px] text-slate-500">
                  Record live or upload audio instructions
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {!isRecordingVoice ? (
                  <button
                    type="button"
                    onClick={handleStartVoiceRecording}
                    className="px-3.5 py-2 rounded-xl bg-[#12204D] hover:bg-[#1a2e6d] text-[#F5E7A3] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>Record Voice</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStopVoiceRecording}
                    className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer animate-pulse"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Recording</span>
                  </button>
                )}

                <label className="px-3.5 py-2 rounded-xl bg-[#FAF9F5] hover:bg-[#F5EFE0] border border-[#D8C59B] text-[#17243B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[#B88732]" />
                  <span>Upload Recording</span>
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      handleUploadVoiceFile(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>

                {voiceNoteFile && (
                  <span className="text-[11px] font-mono text-emerald-700 font-semibold truncate max-w-[220px]">
                    {voiceNoteFile.name}
                  </span>
                )}
              </div>

              {voiceNotePreviewUrl && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7]">
                  <audio controls src={voiceNotePreviewUrl} className="w-full h-8" />
                  <button
                    type="button"
                    onClick={handleRemoveVoiceNote}
                    title="Remove recording"
                    className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 3. COMMERCIALS, COMMISSION & DEADLINE */}
          <div className="p-4 rounded-2xl bg-[#09112B] text-white border border-[#D4AF37]/40 space-y-3 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-xs uppercase tracking-wider text-[#F5E7A3] font-mono flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-[#D4AF37]" /> Commercials, Payout &amp; Production Deadline
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[10px] font-mono text-[#F5E7A3]">
                Live Market Rate: $1 = ₹{liveUsdToInr.toFixed(2)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-slate-300 block mb-1">Total Client Price ($) *</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-amber-400">$</span>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={totalPrice}
                    onChange={(e) => setTotalPrice(e.target.value)}
                    placeholder="250.00"
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono font-bold text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <p className="mt-1 text-[11px] font-mono text-[#F5E7A3]/90">
                  ≈ ₹{Math.round(numPrice * liveUsdToInr).toLocaleString('en-IN')} INR
                </p>
              </div>

              <div>
                <label className="font-semibold text-slate-300 block mb-1">Admin Commission (%)</label>
                <div className="relative">
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">%</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={commissionPct}
                    onChange={(e) => setCommissionPct(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono font-bold text-sm text-purple-300 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <p className="mt-1 text-[11px] font-mono text-purple-300/90">
                  ${commissionVal.toFixed(2)} (≈ ₹{Math.round(commissionVal * liveUsdToInr).toLocaleString('en-IN')})
                </p>
              </div>

              <div>
                <label className="font-semibold text-slate-300 block mb-1">Staff Modeller Payout</label>
                <div className="px-3.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-mono font-bold text-sm flex items-center justify-between">
                  <span>${staffPayoutVal.toFixed(2)}</span>
                  <span className="text-[10px] text-emerald-400">({100 - commissionPct}%)</span>
                </div>
                <p className="mt-1 text-[11px] font-mono text-emerald-300/90">
                  ≈ ₹{Math.round(staffPayoutVal * liveUsdToInr).toLocaleString('en-IN')} INR
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-white/10">
              <div>
                <label className="font-semibold text-slate-300 block mb-1">Booking Deposit / Advance ($)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">$</span>
                  <input
                    type="number"
                    step="0.01"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono text-xs text-white focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] font-mono text-[#F5E7A3]/85">
                  ≈ ₹{Math.round((parseFloat(advanceAmount) || 0) * liveUsdToInr).toLocaleString('en-IN')} INR
                </p>
              </div>

              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-white select-none">
                  <input
                    type="checkbox"
                    checked={advancePaid}
                    onChange={(e) => setAdvancePaid(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-500 focus:ring-0 cursor-pointer"
                  />
                  <span>Mark Booking Deposit as PAID now</span>
                </label>
              </div>

              <div>
                <label className="font-semibold text-slate-300 block mb-1">Deadline Duration</label>
                <select
                  value={deadlineHours}
                  onChange={(e) => setDeadlineHours(parseInt(e.target.value) || 72)}
                  className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-xs font-mono text-white focus:outline-none"
                >
                  <option value={24} className="bg-slate-900">24 Hours (Urgent Rush)</option>
                  <option value={48} className="bg-slate-900">48 Hours (Express)</option>
                  <option value={72} className="bg-slate-900">72 Hours (Standard 3-Day)</option>
                  <option value={96} className="bg-slate-900">96 Hours (4 Days)</option>
                  <option value={120} className="bg-slate-900">120 Hours (5 Days)</option>
                  <option value={168} className="bg-slate-900">7 Days (Standard Week)</option>
                </select>
              </div>
            </div>
          </div>

          {/* 4. MODELLER WORKBENCH ASSIGNMENT */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#C9A227]" /> Modeller Workbench Assignment
            </span>

            <div>
              <label className="font-semibold text-slate-700 block mb-1.5">Assign Directly or Release to Pool</label>
              <StaffAssignmentPicker
                value={assignedStaffId}
                onChange={setAssignedStaffId}
                staffList={staffList}
                staffManagers={staffManagers}
              />
            </div>
          </div>

          {/* 5. ADMIN CONSULTATION NOTES WITH WHATSAPP & TELEGRAM OPTIONS */}
          <div className="p-4 rounded-2xl bg-amber-50/70 border-2 border-amber-300/80 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs uppercase tracking-wider text-amber-950 font-mono flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-amber-700" /> Admin Consultation Notes &amp; CRM
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-200 text-amber-900 font-bold">
                  Private CRM
                </span>
              </div>

              {/* Direct WhatsApp & Telegram Action Links */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {cleanPhoneForLink && (
                  <a
                    href={`https://wa.me/${cleanPhoneForLink}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-mono font-bold hover:bg-emerald-700 transition-colors shadow-xs"
                    title="Open WhatsApp chat"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </a>
                )}
                {(cleanTelegramForLink || cleanPhoneForLink) && (
                  <a
                    href={cleanTelegramForLink ? `https://t.me/${cleanTelegramForLink}` : `https://t.me/+${cleanPhoneForLink}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 text-white text-[10px] font-mono font-bold hover:bg-sky-700 transition-colors shadow-xs"
                    title="Open Telegram chat"
                  >
                    <Send className="w-3 h-3" />
                    <span>Telegram</span>
                  </a>
                )}
              </div>
            </div>

            {/* Quick Tag Pills */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] font-mono text-amber-900/60 uppercase font-bold">Quick Tag:</span>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[💬 WhatsApp (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 transition-colors cursor-pointer flex items-center gap-1 font-bold"
              >
                <MessageSquare className="w-2.5 h-2.5 text-emerald-600" /> + WhatsApp Note
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[✈️ Telegram (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 transition-colors cursor-pointer flex items-center gap-1 font-bold"
              >
                <Send className="w-2.5 h-2.5 text-sky-600" /> + Telegram Note
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[📞 Phone Call (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
              >
                + Call Log
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[📝 Customer Spec Preference]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
              >
                + Spec Note
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[⏰ Delivery Commitment]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
              >
                + Delivery Note
              </button>
            </div>

            <textarea
              rows={3}
              value={adminCallNotes}
              onChange={(e) => setAdminCallNotes(e.target.value)}
              placeholder="Log customer consultation, Telegram discussions, WhatsApp chat commitments, or special order agreements here..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-300 text-xs focus:outline-none focus:border-amber-500 font-mono resize-y"
            />
          </div>

          {/* Footer Submit Buttons */}
          <div className="pt-4 flex items-center justify-between border-t border-[#E8D7B7]">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-gold-luxury px-6 py-2.5 rounded-xl font-bold uppercase text-xs tracking-wider shadow-md flex items-center gap-2 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Placing Order...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm &amp; Place Order</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};


// ─────────────────────────────────────────────────────────────────────────────
// 2. EDIT ALL ORDER DETAILS MODAL (ADMIN)
// ─────────────────────────────────────────────────────────────────────────────

export interface AdminEditOrderModalProps {
  isOpen: boolean;
  order: any;
  onClose: () => void;
  onSuccess: (updatedOrder: any) => void;
  staffList: StaffMember[];
  onCancelOrder?: (order: any) => void;
  onDeleteOrder?: (order: any) => void;
}

export const AdminEditOrderModal: React.FC<AdminEditOrderModalProps> = ({
  isOpen,
  order,
  onClose,
  onSuccess,
  staffList,
  onCancelOrder,
  onDeleteOrder,
}) => {
  const req = order?.custom_request;

  // Form states
  const [title, setTitle] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [clientEmail, setClientEmail] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>('');
  const [clientTelegram, setClientTelegram] = useState<string>('');
  const [companyName, setCompanyName] = useState<string>('');
  const [clientAddress, setClientAddress] = useState<string>('');

  const [category, setCategory] = useState<string>('');
  const [metalAlloy, setMetalAlloy] = useState<string>('');
  const [ringSize, setRingSize] = useState<string>('');
  const [ringSizeStandard, setRingSizeStandard] = useState<string>('US');
  const [targetWeightGrams, setTargetWeightGrams] = useState<string>('');
  const [gemstoneNotes, setGemstoneNotes] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [neededByDate, setNeededByDate] = useState<string>('');

  const [totalPrice, setTotalPrice] = useState<string>('');
  const [commissionPct, setCommissionPct] = useState<number>(20);
  const [advanceAmount, setAdvanceAmount] = useState<string>('');
  const [advancePaid, setAdvancePaid] = useState<boolean>(false);
  const [deadlineHours, setDeadlineHours] = useState<number>(72);
  const [dueAt, setDueAt] = useState<string>('');
  const [status, setStatus] = useState<string>('in_design');
  const [assignedStaffId, setAssignedStaffId] = useState<string>('');
  const [editStaffManagers, setEditStaffManagers] = useState<any[]>([]);

  useEffect(() => {
    if (isOpen) {
      api
        .getStaffManagers()
        .then((res) => {
          if (Array.isArray(res)) setEditStaffManagers(res.filter((m: any) => m.is_active !== false));
        })
        .catch(() => {});
    }
  }, [isOpen]);

  const [adminCallNotes, setAdminCallNotes] = useState<string>('');
  const [adminReviewNotes, setAdminReviewNotes] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const applyPresetHours = (hrs: number) => {
    setDeadlineHours(hrs);
    const target = new Date(Date.now() + hrs * 3600 * 1000);
    const localIso = new Date(target.getTime() - target.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setDueAt(localIso);
  };

  const handleNeededByDateChange = (dateVal: string) => {
    setNeededByDate(dateVal);
    if (dateVal) {
      try {
        const target = new Date(`${dateVal}T23:59:59`);
        const now = new Date();
        const diffHrs = Math.max(1, Math.round((target.getTime() - now.getTime()) / (3600 * 1000)));
        setDeadlineHours(diffHrs);
        const localIso = new Date(target.getTime() - target.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        setDueAt(localIso);
      } catch {}
    }
  };

  const handleDueAtChange = (val: string) => {
    setDueAt(val);
    if (val) {
      try {
        const target = new Date(val);
        const now = new Date();
        const diffHrs = Math.max(1, Math.round((target.getTime() - now.getTime()) / (3600 * 1000)));
        setDeadlineHours(diffHrs);
      } catch {}
    }
  };

  useEffect(() => {
    if (order) {
      const cr = order.custom_request;
      setTitle(cr?.special_instructions || (cr?.category_name ? `Bespoke ${cr.category_name}` : `Custom Order #${order.id}`));
      
      const cName = cr?.contact_name || (order.client?.first_name ? `${order.client.first_name} ${order.client.last_name || ''}`.trim() : order.client?.username || '');
      setClientName(cName);
      setClientEmail(cr?.contact_email || order.client?.email || '');
      setClientPhone(cr?.contact_phone || order.client?.phone_number || '');
      setClientTelegram(cr?.contact_telegram || cr?.telegram || order.client?.telegram || '');
      setCompanyName(cr?.company_name || cr?.company || '');
      setClientAddress(cr?.client_address || cr?.address || '');

      setCategory(cr?.category_name || (typeof cr?.category === 'string' ? cr.category : 'Rings'));
      setMetalAlloy(cr?.metal_alloy_name || (typeof cr?.metal_alloy === 'string' ? cr.metal_alloy : '18K Yellow Gold'));
      setRingSize(cr?.ring_size || '');
      setRingSizeStandard(cr?.ring_size_standard || 'US');
      setTargetWeightGrams(cr?.target_weight_grams ? String(cr.target_weight_grams) : '');
      setDescription(cr?.description || '');
      setNeededByDate(cr?.needed_by_date || '');

      setTotalPrice(order.total_price ? String(order.total_price) : '250.00');
      setCommissionPct(order.admin_commission_percentage != null ? Number(order.admin_commission_percentage) : 20);
      setAdvanceAmount(order.advance_amount ? String(order.advance_amount) : '0');
      setAdvancePaid(Boolean(order.advance_paid));
      setDeadlineHours(order.deadline_hours || 72);

      if (order.due_at) {
        try {
          const d = new Date(order.due_at);
          const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
          setDueAt(localIso);
        } catch {
          setDueAt('');
        }
      } else {
        const target = new Date(Date.now() + (order.deadline_hours || 72) * 3600 * 1000);
        const localIso = new Date(target.getTime() - target.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        setDueAt(localIso);
      }

      setStatus(order.status || 'in_design');
      setAssignedStaffId(order.assigned_staff?.id ? String(order.assigned_staff.id) : '');

      setAdminCallNotes(order.admin_call_notes || cr?.admin_call_notes || '');
      setAdminReviewNotes(order.admin_review_notes || '');
      setErrorMsg(null);
    }
  }, [order]);

  if (!isOpen || !order) return null;

  const numPrice = parseFloat(totalPrice) || 0;
  const commissionVal = Number(((numPrice * commissionPct) / 100).toFixed(2));
  const staffPayoutVal = Number(Math.max(0, numPrice - commissionVal).toFixed(2));

  const cleanPhoneForLink = clientPhone.replace(/\D/g, '');
  const cleanTelegramForLink = clientTelegram.replace(/^@/, '').replace(/\s+/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (numPrice <= 0) {
      setErrorMsg('Price must be greater than $0.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        title: title.trim(),
        client_name: clientName.trim(),
        client_email: clientEmail.trim(),
        client_phone: clientPhone.trim(),
        client_telegram: clientTelegram.trim(),
        company_name: companyName.trim(),
        client_address: clientAddress.trim(),
        category: category,
        metal_alloy: metalAlloy,
        ring_size: ringSize.trim(),
        ring_size_standard: ringSizeStandard,
        target_weight_grams: targetWeightGrams ? parseFloat(targetWeightGrams) : null,
        description: description.trim(),
        needed_by_date: neededByDate || null,
        total_price: numPrice,
        admin_commission_percentage: commissionPct,
        advance_amount: parseFloat(advanceAmount) || 0,
        advance_paid: advancePaid,
        deadline_hours: deadlineHours,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        status: status,
        assigned_staff_id: assignedStaffId || null,
        admin_call_notes: adminCallNotes.trim(),
        admin_review_notes: adminReviewNotes.trim(),
      };

      const updated = await api.adminUpdateOrder(order.id, payload);
      onSuccess(updated);
      onClose();
    } catch (err: any) {
      console.error('Failed to update order:', err);
      setErrorMsg(err?.message || 'Failed to update order details. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-[#E8D7B7] rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl space-y-6 text-[#17243B] max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#12204D] text-[#F5E7A3] text-[10px] font-mono font-bold uppercase tracking-wider">
                Admin Master Edit
              </span>
              <span className="text-xs text-slate-500 font-mono">• ORD-{order.id}</span>
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#17243B] tracking-tight mt-1 flex items-center gap-2">
              Edit Master Order Details
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="flex-1">{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="text-rose-700 font-bold underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6 text-xs">
          
          {/* Customer Details */}
          <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#E8D7B7] space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
              <User className="w-4 h-4 text-[#C9A227]" /> Customer Profile &amp; Contact Records
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Customer Full Name</label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Customer Email</label>
                <input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Phone / WhatsApp</label>
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="font-semibold text-slate-700 block mb-1 flex items-center gap-1">
                  <Send className="w-3 h-3 text-sky-600" /> Telegram Handle / Phone
                </label>
                <input
                  type="text"
                  value={clientTelegram}
                  onChange={(e) => setClientTelegram(e.target.value)}
                  placeholder="@username or phone"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1 flex items-center gap-1">
                  <Building className="w-3 h-3 text-[#C9A227]" /> Company / Brand Name
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Royal Gems Atelier"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-rose-500" /> Delivery Address
                </label>
                <input
                  type="text"
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                  placeholder="Street, City, Country, Zip"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>
            </div>
          </div>

          {/* Design Specs */}
          <div className="p-4 rounded-2xl bg-white border border-[#E8D7B7] space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
              <Gem className="w-4 h-4 text-[#C9A227]" /> Jewellery Specifications
            </span>

            <div>
              <label className="font-semibold text-[#17243B] block mb-1">Order Title / Item Name</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs font-semibold focus:outline-none focus:border-[#C9A227]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                >
                  {COMMON_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Metal Alloy</label>
                <select
                  value={metalAlloy}
                  onChange={(e) => setMetalAlloy(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                >
                  {COMMON_METALS.map((met) => (
                    <option key={met} value={met}>
                      {met}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Ring Size</label>
                <input
                  type="text"
                  value={ringSize}
                  onChange={(e) => setRingSize(e.target.value)}
                  placeholder="e.g. 7 / 17.3 mm"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Size Standard</label>
                <select
                  value={ringSizeStandard}
                  onChange={(e) => setRingSizeStandard(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                >
                  {RING_SIZE_STANDARDS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Target Weight (g)</label>
                <input
                  type="number"
                  step="0.01"
                  value={targetWeightGrams}
                  onChange={(e) => setTargetWeightGrams(e.target.value)}
                  placeholder="e.g. 14.50"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Needed By Date (Customer Target)</label>
                <input
                  type="date"
                  value={neededByDate}
                  onChange={(e) => handleNeededByDateChange(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-[#17243B] block mb-1">Design Brief &amp; Tolerances</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Prong style, thickness, tolerance..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
              />
            </div>
          </div>

          {/* Commercials */}
          <div className="p-4 rounded-2xl bg-[#09112B] text-white border border-[#D4AF37]/40 space-y-3 shadow-md">
            <span className="font-bold text-xs uppercase tracking-wider text-[#F5E7A3] font-mono flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-[#D4AF37]" /> Commercials, Payout &amp; Production Deadline
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-slate-300 block mb-1">Total Client Price ($)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-amber-400">$</span>
                  <input
                    type="number"
                    step="0.01"
                    value={totalPrice}
                    onChange={(e) => setTotalPrice(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono font-bold text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-300 block mb-1">Admin Commission (%)</label>
                <div className="relative">
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">%</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={commissionPct}
                    onChange={(e) => setCommissionPct(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono font-bold text-sm text-purple-300 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-300 block mb-1">Staff Modeller Payout</label>
                <div className="px-3.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-mono font-bold text-sm flex items-center justify-between">
                  <span>${staffPayoutVal.toFixed(2)}</span>
                  <span className="text-[10px] text-emerald-400">({100 - commissionPct}%)</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-white/10">
              <div>
                <label className="font-semibold text-slate-300 block mb-1">Advance Deposit ($)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">$</span>
                  <input
                    type="number"
                    step="0.01"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-white select-none">
                  <input
                    type="checkbox"
                    checked={advancePaid}
                    onChange={(e) => setAdvancePaid(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-500 focus:ring-0 cursor-pointer"
                  />
                  <span>Advance Deposit Paid</span>
                </label>
              </div>
            </div>

            {/* Dedicated Modeller SLA Deadline & Realtime Timer Block */}
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-amber-500/30 space-y-3 mt-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-amber-300 text-xs flex items-center gap-1.5 font-mono">
                  <Clock className="w-3.5 h-3.5 text-amber-400" /> Modeller SLA Deadline &amp; Realtime Timer
                </label>
                <span className="text-[10px] font-mono text-slate-300">
                  Timer ticks in real time on staff workbench
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-slate-300 block mb-1">Deadline Duration (Hours)</label>
                  <input
                    type="number"
                    value={deadlineHours}
                    onChange={(e) => {
                      const val = parseInt(e.target.value) || 24;
                      setDeadlineHours(val);
                      const target = new Date(Date.now() + val * 3600 * 1000);
                      const localIso = new Date(target.getTime() - target.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
                      setDueAt(localIso);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono text-xs text-white focus:outline-none focus:border-amber-400"
                  />

                  {/* 1-Click Quick Presets */}
                  <div className="flex items-center gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => applyPresetHours(24)}
                      className={`px-2 py-1 rounded text-[10px] font-mono font-semibold transition-all cursor-pointer ${deadlineHours === 24 ? 'bg-amber-500 text-slate-950 font-bold shadow-sm' : 'bg-white/10 text-slate-300 hover:bg-white/20'}`}
                    >
                      24h (1 Day)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetHours(48)}
                      className={`px-2 py-1 rounded text-[10px] font-mono font-semibold transition-all cursor-pointer ${deadlineHours === 48 ? 'bg-amber-500 text-slate-950 font-bold shadow-sm' : 'bg-white/10 text-slate-300 hover:bg-white/20'}`}
                    >
                      48h (2 Days)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetHours(72)}
                      className={`px-2 py-1 rounded text-[10px] font-mono font-semibold transition-all cursor-pointer ${deadlineHours === 72 ? 'bg-amber-500 text-slate-950 font-bold shadow-sm' : 'bg-white/10 text-slate-300 hover:bg-white/20'}`}
                    >
                      72h (3 Days)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-slate-300 block mb-1">Target Due Date &amp; Time (due_at)</label>
                  <input
                    type="datetime-local"
                    value={dueAt}
                    onChange={(e) => handleDueAtChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/20 font-mono text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Exact date &amp; time deadline expires
                  </span>
                </div>
              </div>

              {/* Realtime Live Preview */}
              <div className="p-2.5 rounded-lg bg-black/50 border border-amber-500/20 flex items-center justify-between text-xs font-mono">
                <span className="text-slate-300 flex items-center gap-1.5 text-[11px]">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Staff Workbench Timer Preview:
                </span>
                <span className="text-amber-400 font-bold">
                  {Math.floor(deadlineHours / 24)}d {deadlineHours % 24}h 00m remaining
                </span>
              </div>
            </div>
          </div>

          {/* Workflow Status & Assigned Modeller */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#C9A227]" /> Production Lifecycle &amp; Assignment
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Current Order Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs font-semibold focus:outline-none focus:border-[#C9A227]"
                >
                  {ORDER_STATUS_CHOICES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1.5">Assigned CAD Modeller / Staff Manager</label>
                <StaffAssignmentPicker
                  value={assignedStaffId}
                  onChange={setAssignedStaffId}
                  staffList={staffList}
                  staffManagers={editStaffManagers}
                />
              </div>
            </div>
          </div>

          {/* Admin Consultation & QC Notes with WhatsApp & Telegram */}
          <div className="p-4 rounded-2xl bg-amber-50/70 border-2 border-amber-300/80 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="font-bold text-xs uppercase tracking-wider text-amber-950 font-mono flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-700" /> Admin Consultation &amp; QC Review Notes
              </span>

              {/* Direct links */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {cleanPhoneForLink && (
                  <a
                    href={`https://wa.me/${cleanPhoneForLink}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-mono font-bold hover:bg-emerald-700 transition-colors shadow-xs"
                    title="Open WhatsApp chat"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </a>
                )}
                {(cleanTelegramForLink || cleanPhoneForLink) && (
                  <a
                    href={cleanTelegramForLink ? `https://t.me/${cleanTelegramForLink}` : `https://t.me/+${cleanPhoneForLink}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 text-white text-[10px] font-mono font-bold hover:bg-sky-700 transition-colors shadow-xs"
                    title="Open Telegram chat"
                  >
                    <Send className="w-3 h-3" />
                    <span>Telegram</span>
                  </a>
                )}
              </div>
            </div>

            {/* Quick Stamp Tag Pills */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <span className="text-[10px] font-mono text-amber-900/60 uppercase font-bold">Quick Tag:</span>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[💬 WhatsApp (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 transition-colors cursor-pointer flex items-center gap-1 font-bold"
              >
                <MessageSquare className="w-2.5 h-2.5 text-emerald-600" /> + WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[✈️ Telegram (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 transition-colors cursor-pointer flex items-center gap-1 font-bold"
              >
                <Send className="w-2.5 h-2.5 text-sky-600" /> + Telegram
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[📞 Phone Call (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
              >
                + Call Log
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[📝 Customer Spec Note]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
              >
                + Spec Note
              </button>
            </div>

            <div>
              <label className="font-semibold text-amber-900 block mb-1">Customer Consultation Notes</label>
              <textarea
                rows={2}
                value={adminCallNotes}
                onChange={(e) => setAdminCallNotes(e.target.value)}
                placeholder="Call logs, WhatsApp / Telegram notes, customer promises..."
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-xs focus:outline-none font-mono resize-y"
              />
            </div>

            <div>
              <label className="font-semibold text-amber-900 block mb-1">Admin QC Review Notes</label>
              <textarea
                rows={2}
                value={adminReviewNotes}
                onChange={(e) => setAdminReviewNotes(e.target.value)}
                placeholder="Quality inspection feedback or revision instructions for staff..."
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-xs focus:outline-none font-mono resize-y"
              />
            </div>
          </div>

          {/* Footer Action Buttons with Edit, Cancel & Delete */}
          <div className="pt-4 flex items-center justify-between border-t border-[#E8D7B7] flex-wrap gap-3">
            <div className="flex items-center gap-2">
              {onCancelOrder && status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => onCancelOrder(order)}
                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 font-semibold text-xs transition-colors flex items-center gap-1 cursor-pointer"
                  title="Cancel Order"
                >
                  <XCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Cancel Order</span>
                </button>
              )}

              {onDeleteOrder && (
                <button
                  type="button"
                  onClick={() => onDeleteOrder(order)}
                  className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 font-semibold text-xs transition-colors flex items-center gap-1 cursor-pointer"
                  title="Delete Order Permanently"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>Delete Order</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors"
              >
                Close
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-gold-luxury px-6 py-2.5 rounded-xl font-bold uppercase text-xs tracking-wider shadow-md flex items-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving Updates...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save All Order Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};


// ─────────────────────────────────────────────────────────────────────────────
// 3. EDIT CUSTOM REQUEST / RFQ MODAL (ADMIN)
// ─────────────────────────────────────────────────────────────────────────────

export interface AdminEditCustomRequestModalProps {
  isOpen: boolean;
  requestItem: any;
  onClose: () => void;
  onSuccess: (updated: any) => void;
  onConvertToOrder?: (req: any) => void;
  onCancelRequest?: (req: any) => void;
  onDeleteRequest?: (req: any) => void;
}

export const AdminEditCustomRequestModal: React.FC<AdminEditCustomRequestModalProps> = ({
  isOpen,
  requestItem,
  onClose,
  onSuccess,
  onConvertToOrder,
  onCancelRequest,
  onDeleteRequest,
}) => {
  const [contactName, setContactName] = useState<string>('');
  const [contactPhone, setContactPhone] = useState<string>('');
  const [contactEmail, setContactEmail] = useState<string>('');
  const [category, setCategory] = useState<string>('Rings');
  const [metalAlloy, setMetalAlloy] = useState<string>('18K Yellow Gold');
  const [customMetalAlloy, setCustomMetalAlloy] = useState<string>('');
  const liveUsdToInr = useLiveUsdToInrRate();
  const [ringSize, setRingSize] = useState<string>('');
  const [ringSizeStandard, setRingSizeStandard] = useState<string>('US');
  const [targetWeightGrams, setTargetWeightGrams] = useState<string>('');
  const [neededByDate, setNeededByDate] = useState<string>('');
  const [budgetRange, setBudgetRange] = useState<string>('');
  const [agreedPrice, setAgreedPrice] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [specialInstructions, setSpecialInstructions] = useState<string>('');
  const [status, setStatus] = useState<string>('new');
  const [adminCallNotes, setAdminCallNotes] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (requestItem) {
      setContactName(requestItem.contact_name || requestItem.client_name || '');
      setContactPhone(requestItem.contact_phone || '');
      setContactEmail(requestItem.contact_email || '');
      setCategory(requestItem.category_name || (typeof requestItem.category === 'string' ? requestItem.category : 'Rings'));
      setMetalAlloy(requestItem.metal_alloy_name || (typeof requestItem.metal_alloy === 'string' ? requestItem.metal_alloy : '18K Yellow Gold'));
      setRingSize(requestItem.ring_size || '');
      setRingSizeStandard(requestItem.ring_size_standard || 'US');
      setTargetWeightGrams(requestItem.target_weight_grams ? String(requestItem.target_weight_grams) : '');
      setNeededByDate(requestItem.needed_by_date || '');
      setBudgetRange(requestItem.budget_range || '');
      setAgreedPrice(requestItem.agreed_price ? String(requestItem.agreed_price) : requestItem.estimated_price_shown ? String(requestItem.estimated_price_shown) : '');
      setDescription(requestItem.description || '');
      setSpecialInstructions(requestItem.special_instructions || '');
      setStatus(requestItem.status || 'new');
      setAdminCallNotes(requestItem.admin_call_notes || '');
      setErrorMsg(null);
    }
  }, [requestItem]);

  if (!isOpen || !requestItem) return null;

  const cleanPhoneForLink = contactPhone.replace(/\D/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const payload: any = {
        contact_name: contactName.trim(),
        contact_phone: contactPhone.trim(),
        contact_email: contactEmail.trim(),
        category: category,
        metal_alloy: metalAlloy,
        ring_size: ringSize.trim(),
        ring_size_standard: ringSizeStandard,
        target_weight_grams: targetWeightGrams ? parseFloat(targetWeightGrams) : null,
        needed_by_date: neededByDate || null,
        budget_range: budgetRange.trim(),
        agreed_price: agreedPrice ? parseFloat(agreedPrice) : null,
        description: description.trim(),
        special_instructions: specialInstructions.trim(),
        status: status,
        admin_call_notes: adminCallNotes.trim(),
      };

      const updated = await api.updateCustomRequest(requestItem.id, payload);
      onSuccess(updated);
      onClose();
    } catch (err: any) {
      console.error('Failed to update custom request:', err);
      setErrorMsg(err?.message || 'Failed to update custom request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-[#E8D7B7] rounded-3xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl space-y-6 text-[#17243B] max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#12204D] text-[#F5E7A3] text-[10px] font-mono font-bold uppercase tracking-wider">
                Custom Request Editor
              </span>
              <span className="text-xs text-slate-500 font-mono">• REQ #{requestItem.id}</span>
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#17243B] tracking-tight mt-1 flex items-center gap-2">
              Edit Custom Request &amp; Client Details
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="flex-1">{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="text-rose-700 font-bold underline text-[11px]">
              Dismiss
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6 text-xs">
          
          {/* Customer Details */}
          <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#E8D7B7] space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
              <User className="w-4 h-4 text-[#C9A227]" /> Client Details
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Contact Name</label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Phone / WhatsApp</label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Email</label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D7B7] text-xs focus:outline-none focus:border-[#C9A227]"
                />
              </div>
            </div>
          </div>

          {/* Specifications */}
          <div className="p-4 rounded-2xl bg-white border border-[#E8D7B7] space-y-3">
            <span className="font-bold text-xs uppercase tracking-wider text-[#09112B] font-mono flex items-center gap-1.5">
              <Gem className="w-4 h-4 text-[#C9A227]" /> Design Specifications &amp; Commercials
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                >
                  {COMMON_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Metal Alloy</label>
                <select
                  value={metalAlloy}
                  onChange={(e) => setMetalAlloy(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                >
                  {COMMON_METALS.map((met) => (
                    <option key={met} value={met}>
                      {met}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Ring Size</label>
                <input
                  type="text"
                  value={ringSize}
                  onChange={(e) => setRingSize(e.target.value)}
                  placeholder="e.g. 7"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Size Standard</label>
                <select
                  value={ringSizeStandard}
                  onChange={(e) => setRingSizeStandard(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                >
                  {RING_SIZE_STANDARDS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Target Weight (g)</label>
                <input
                  type="number"
                  step="0.01"
                  value={targetWeightGrams}
                  onChange={(e) => setTargetWeightGrams(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Needed By Date</label>
                <input
                  type="date"
                  value={neededByDate}
                  onChange={(e) => setNeededByDate(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Agreed / Quoted Price (₹ / $)</label>
                <input
                  type="number"
                  step="0.01"
                  value={agreedPrice}
                  onChange={(e) => setAgreedPrice(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs font-mono font-bold focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Budget Range</label>
                <input
                  type="text"
                  value={budgetRange}
                  onChange={(e) => setBudgetRange(e.target.value)}
                  placeholder="e.g. ₹20,000 - ₹35,000"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-[#17243B] block mb-1">Pipeline Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs font-semibold focus:outline-none"
                >
                  <option value="new">New</option>
                  <option value="quoted">Price Quoted</option>
                  <option value="negotiating">Negotiating</option>
                  <option value="agreed">Agreed &amp; Accepted</option>
                  <option value="rejected">Rejected / Cancelled</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-semibold text-[#17243B] block mb-1">Client Design Brief</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#E8D7B7] text-xs focus:outline-none"
              />
            </div>
          </div>

          {/* Consultation Notes with WhatsApp & Telegram */}
          <div className="p-4 rounded-2xl bg-amber-50/70 border-2 border-amber-300/80 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="font-bold text-xs uppercase tracking-wider text-amber-950 font-mono flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-700" /> Admin Consultation Notes &amp; CRM Logs
              </span>

              {cleanPhoneForLink && (
                <div className="flex items-center gap-1.5">
                  <a
                    href={`https://wa.me/${cleanPhoneForLink}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[10px] font-mono font-bold hover:bg-emerald-700 transition-colors"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </a>
                  <a
                    href={`https://t.me/+${cleanPhoneForLink}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 text-white text-[10px] font-mono font-bold hover:bg-sky-700 transition-colors"
                  >
                    <Send className="w-3 h-3" />
                    <span>Telegram</span>
                  </a>
                </div>
              )}
            </div>

            {/* Quick stamp pills */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <span className="text-[10px] font-mono text-amber-900/60 uppercase font-bold">Quick Tag:</span>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[💬 WhatsApp (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 transition-colors cursor-pointer flex items-center gap-1 font-bold"
              >
                <MessageSquare className="w-2.5 h-2.5 text-emerald-600" /> + WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[✈️ Telegram (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-800 transition-colors cursor-pointer flex items-center gap-1 font-bold"
              >
                <Send className="w-2.5 h-2.5 text-sky-600" /> + Telegram
              </button>
              <button
                type="button"
                onClick={() => {
                  const stamp = `\n[📞 Phone Call (${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})]: `;
                  setAdminCallNotes((prev) => (prev ? prev.trim() + '\n' + stamp : stamp.trimStart()));
                }}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white hover:bg-amber-100/80 border border-amber-300 text-amber-900 transition-colors cursor-pointer"
              >
                + Call Log
              </button>
            </div>

            <textarea
              rows={3}
              value={adminCallNotes}
              onChange={(e) => setAdminCallNotes(e.target.value)}
              placeholder="Private notes from phone consultation, WhatsApp chat, Telegram discussions..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-300 text-xs focus:outline-none font-mono resize-y"
            />
          </div>

          {/* Footer Action Buttons with Edit, Convert, Cancel & Delete */}
          <div className="pt-4 flex items-center justify-between border-t border-[#E8D7B7] flex-wrap gap-3">
            <div className="flex items-center gap-2">
              {onConvertToOrder && (
                <button
                  type="button"
                  onClick={() => onConvertToOrder(requestItem)}
                  className="btn-gold-luxury px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-1 shadow-sm cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Place Master Order</span>
                </button>
              )}

              {onCancelRequest && status !== 'rejected' && (
                <button
                  type="button"
                  onClick={() => onCancelRequest(requestItem)}
                  className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 font-semibold text-xs transition-colors flex items-center gap-1 cursor-pointer"
                  title="Cancel / Reject Request"
                >
                  <XCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Cancel Request</span>
                </button>
              )}

              {onDeleteRequest && (
                <button
                  type="button"
                  onClick={() => onDeleteRequest(requestItem)}
                  className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 font-semibold text-xs transition-colors flex items-center gap-1 cursor-pointer"
                  title="Delete Request Permanently"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors"
              >
                Close
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2.5 rounded-xl bg-[#09112B] text-white hover:bg-[#12204D] font-bold uppercase text-xs tracking-wider shadow-md flex items-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 text-[#C9A227]" />
                    <span>Save Request Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
